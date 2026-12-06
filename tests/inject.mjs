/**
 * Every `ctx.<service>` property read needs a matching `inject` entry — Cordis
 * throws "cannot get property ... without inject" otherwise, and the whole
 * preset fails its mount audit. `ctx.get('x')` is exempt by design.
 */
import { readFileSync, readdirSync } from 'node:fs'
import { join } from 'node:path'
import { pathToFileURL } from 'node:url'

const CORE = new Set(['on', 'get', 'effect', 'logger', 'inject', 'root', 'scope', 'fiber', 'dispose'])
const dir = new URL('../lib/', import.meta.url)
let checked = 0

for (const file of readdirSync(dir)) {
  if (!file.endsWith('.js')) continue
  const source = readFileSync(new URL(file, dir), 'utf8')
  if (!/\bexport function apply\s*\(/.test(source)) continue
  const used = new Set()
  for (const match of source.matchAll(/\bctx\.([A-Za-z_$][\w$]*)\s*[.?]/g)) {
    if (!CORE.has(match[1])) used.add(match[1])
  }
  const module = await import(pathToFileURL(join(dir.pathname.slice(1), file)).href)
  const declared = new Set(module.inject ?? [])
  for (const name of used) {
    if (!declared.has(name)) throw new Error(`${file}: reads ctx.${name} but does not export inject with "${name}"`)
  }
  checked += 1
}

if (checked === 0) throw new Error('no plugin module found to check')
console.log(`${checked} plugin modules declare inject for every ctx property they read`)
