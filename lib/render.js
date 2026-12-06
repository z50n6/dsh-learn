/**
 * Renderer plumbing for the maker tools: source files live in a per-session
 * temp dir, the rendered PNG is both handed back to the model (so it can look
 * at its own work) and — when the maker asks to publish — copied into
 * <cwd>/viz/ under a unique name.
 */

import { spawn } from 'node:child_process'
import { copyFileSync, existsSync, mkdirSync, mkdtempSync, readFileSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { basename, join } from 'node:path'

const WINDOWS = process.platform === 'win32'
const RENDER_TIMEOUT_MS = 120_000

const dirs = new Map()

export function sessionDir(group) {
  if (!dirs.has(group)) {
    dirs.set(group, mkdtempSync(join(tmpdir(), `dsh-learn-${group}-`)))
  }
  return dirs.get(group)
}

export function writeSource(group, fileName, source) {
  const dir = sessionDir(group)
  const path = join(dir, fileName)
  writeFileSync(path, source, 'utf8')
  return path
}

function quote(value) {
  const text = String(value)
  return /[\s"]/u.test(text) ? `"${text.replace(/"/g, '\\"')}"` : text
}

function run(command, args = [], { timeoutMs = RENDER_TIMEOUT_MS, cwd } = {}) {
  return new Promise((resolve) => {
    let stdout = ''
    let stderr = ''
    let settled = false
    // Windows resolves `mmdc` / `magick` through the shell, and `shell: true`
    // with an args array loses the quoting — so quote the line ourselves and
    // pass a single string there.
    const child = WINDOWS
      ? spawn([quote(command), ...args.map(quote)].join(' '), { cwd, shell: true, windowsHide: true })
      : spawn(command, args, { cwd, windowsHide: true })

    const finish = (result) => {
      if (settled) return
      settled = true
      clearTimeout(timer)
      resolve(result)
    }
    const timer = setTimeout(() => {
      child.kill('SIGKILL')
      // A killed child does not always emit `close`; settle anyway.
      setTimeout(() => finish({ ok: false, code: -1, stdout, stderr: `${stderr}\n(timed out after ${timeoutMs}ms)` }), 2000).unref?.()
    }, timeoutMs)

    child.stdout?.on('data', (chunk) => {
      stdout += chunk
    })
    child.stderr?.on('data', (chunk) => {
      stderr += chunk
    })
    child.on('error', (error) => finish({ ok: false, code: -1, stdout, stderr: String(error?.message ?? error) }))
    child.on('close', (code) => finish({ ok: code === 0, code, stdout, stderr }))
  })
}

function firstExisting(candidates) {
  for (const candidate of candidates) if (candidate && existsSync(candidate)) return candidate
  return undefined
}

function chromePath() {
  return firstExisting([
    process.env.LEARN_CHROME,
    'C:\\Program Files\\Google\\Chrome\\Application\\chrome.exe',
    'C:\\Program Files (x86)\\Google\\Chrome\\Application\\chrome.exe',
    'C:\\Program Files (x86)\\Microsoft\\Edge\\Application\\msedge.exe',
    '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome',
    '/usr/bin/google-chrome',
    '/usr/bin/chromium',
  ])
}

function puppeteerConfig() {
  const executablePath = chromePath()
  const path = join(sessionDir('mermaid'), 'pptr.json')
  writeFileSync(
    path,
    JSON.stringify({
      ...(executablePath ? { executablePath } : {}),
      args: ['--no-sandbox', '--disable-gpu', '--disable-dev-shm-usage'],
    }),
    'utf8',
  )
  return path
}

const tail = (text, lines = 20) => text.trim().split(/\r?\n/).slice(-lines).join('\n')

export async function renderMermaid(group, sourcePath) {
  const out = join(sessionDir(group), 'preview.png')
  const result = await run('mmdc', ['-i', sourcePath, '-o', out, '-p', puppeteerConfig(), '-s', '2', '-b', 'white'])
  if (!result.ok || !existsSync(out)) {
    return { ok: false, error: `${result.stderr || result.stdout || `mmdc exited ${result.code}`}`.trim() }
  }
  return { ok: true, path: out }
}

export async function renderSvg(group, sourcePath) {
  const out = join(sessionDir(group), 'preview.png')
  const attempts = [
    ['magick', ['-density', '192', '-background', 'white', sourcePath, out]],
    ['rsvg-convert', ['-z', '2', '-o', out, sourcePath]],
  ]
  let lastError = ''
  for (const [command, args] of attempts) {
    const result = await run(command, args, { timeoutMs: 60_000 })
    if (result.ok && existsSync(out)) return { ok: true, path: out }
    lastError = `${command}: ${result.stderr || result.stdout || `exited ${result.code}`}`
  }
  return { ok: false, error: lastError }
}

export function slugify(text) {
  const slug = String(text ?? '')
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '')
    .slice(0, 48)
  return slug || 'diagram'
}

export function publish(pngPath, slug, cwd) {
  const dir = join(cwd, 'viz')
  mkdirSync(dir, { recursive: true })
  const filename = `viz-${slugify(slug)}-${Date.now()}.png`
  const path = join(dir, filename)
  copyFileSync(pngPath, path)
  return { filename, path }
}

export function pngBytes(path) {
  return new Uint8Array(readFileSync(path))
}

export function fileNameOf(path) {
  return basename(path)
}

export { tail }
