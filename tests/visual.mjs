/**
 * The maker tools, end to end: two drafts that do not overwrite each other, the
 * three edit failures pi reports, and a real render that hands the PNG back as
 * an image block so the subagent can see what it drew.
 *
 * Uses the host's `mmdc` and ImageMagick, so this is the slow test on purpose —
 * a render that silently produces nothing is the failure worth catching.
 */

import assert from 'node:assert/strict'
import { mkdtempSync, readdirSync, statSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'

import { apply } from '../lib/visual-tools.js'

const cwd = mkdtempSync(join(tmpdir(), 'learn-visual-'))
const tools = new Map()

const ctx = {
  logger: { debug() {}, warn() {}, info() {} },
  get(name) {
    if (name === 'workingDirectory') return { get: () => cwd }
    if (name === 'attachments') {
      return { saveImage: async ({ data, mediaType, name }) => ({ type: 'attachment', name, mediaType, bytes: data.length }) }
    }
    return undefined
  },
  tools: {
    register(definition) {
      tools.set(definition.name, definition)
    },
  },
}

apply(ctx)

const exec = { agent: { id: 'session-visual' }, callId: 'call-1', signal: new AbortController().signal }
const call = (name, args) => {
  const tool = tools.get(name)
  assert.ok(tool, `${name} must be registered`)
  return tool.execute(args, exec)
}

assert.equal(tools.size, 6, 'six tools: write/edit/render for both kinds')

// --- two drafts, one session ------------------------------------------------
const svg = '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 120 60"><rect x="10" y="10" width="100" height="40" fill="#eef"/></svg>'
await call('write_svg', { source: svg })
await call('write_mermaid', { source: 'graph TD\n  A[start] --> B[end]' })
// The mermaid write must not have touched the svg draft.
await call('edit_svg', { old_text: 'fill="#eef"', new_text: 'fill="#fe9"' })
await call('edit_mermaid', { old_text: 'B[end]', new_text: 'B[finish]' })

// --- the three edit failures pi names ---------------------------------------
await assert.rejects(() => call('edit_svg', { old_text: '', new_text: 'x' }), /`old_text` is required/)
await assert.rejects(() => call('edit_svg', { old_text: 'same', new_text: 'same' }), /nothing to change/)
await assert.rejects(() => call('edit_svg', { old_text: 'not-there', new_text: 'x' }), /not found/)
await call('write_svg', { source: svg })
await assert.rejects(
  () => call('edit_svg', { old_text: '<svg', new_text: '<svg' }),
  /nothing to change/,
)
await call('write_svg', { source: '<svg viewBox="0 0 10 10"><g/><g/></svg>' })
await assert.rejects(() => call('edit_svg', { old_text: '<g/>', new_text: '<g />' }), /appears 2 times/)

// --- a render hands back the pixels -----------------------------------------
await call('write_svg', { source: svg })
const preview = await call('render_svg', {})
assert.equal(preview.image?.mediaType, 'image/png')
assert.ok(preview.image.bytes > 0, 'the rendered PNG has bytes')
const tool = tools.get('render_svg')
const blocks = tool.output.render({}, preview)
assert.equal(blocks[0].type, 'text')
assert.equal(blocks[1].type, 'image', 'the model gets an image block, not just a sentence')
assert.equal(blocks[1].attachment.mediaType, 'image/png')

const published = await call('render_svg', { save_as: 'line-art' })
assert.ok(statSync(published.published.path).size > 0)
assert.match(published.published.filename, /^viz-line-art-\d+\.png$/)
assert.equal(readdirSync(join(cwd, 'viz')).length, 1)

// --- mermaid goes through mmdc ----------------------------------------------
await call('write_mermaid', { source: 'graph TD\n  A[one] --> B[two]' })
const mermaidPreview = await call('render_mermaid', { save_as: 'flow' })
assert.equal(mermaidPreview.image?.mediaType, 'image/png')
assert.match(mermaidPreview.text, /RESULT:\nfilename: viz-flow-\d+\.png/)
assert.equal(readdirSync(join(cwd, 'viz')).length, 2)

console.log('visual checks passed')
