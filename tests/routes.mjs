// The two HTTP routes are the only part of this package that lives outside a
// preset, so they must refuse every Session that is not a learning Session.
import assert from 'node:assert/strict'
import { mkdtempSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'

import { apply } from '../lib/index.js'
import { addFigure, setRoadmap } from '../lib/state.js'

const routes = new Map()

const webServer = {
  register(route) {
    routes.set(route.path, route)
    return () => routes.delete(route.path)
  },
}

const ctx = {
  // The real row injects the service; applied directly it is a plain property.
  webServer,
  get(name) {
    if (name === 'sessionController') {
      // Only a started Session has a live Agent; anything else resolves to nothing.
      return {
        resolveAgent: (sessionId) => {
          const preset = { lesson: 'learn', chat: 'standard' }[sessionId]
          return preset === undefined ? undefined : { session: { id: sessionId }, ctx: { preset } }
        },
      }
    }
    if (name === 'agentPresets') {
      return { composedPreset: (agentContext) => agentContext.preset }
    }
    if (name === 'webServer') return webServer
    return undefined
  },
  effect(callback) {
    return callback()
  },
  logger: { debug() {} },
}

apply(ctx)

function call(url, method = 'GET') {
  const route = [...routes.values()].find((candidate) =>
    candidate.kind === 'prefix' ? url.startsWith(candidate.path) : url.split('?')[0] === candidate.path)
  assert.ok(route, `no route for ${url}`)
  const result = { status: 0, headers: {}, body: undefined }
  const res = {
    set statusCode(value) { result.status = value },
    get statusCode() { return result.status },
    setHeader(name, value) { result.headers[name] = value },
    end(body) { result.body = body },
  }
  return route.handler({ method, url }, res).then(() => result)
}

const state = await call('/dsh-learn/state?session=lesson')
assert.equal(state.status, 200)
assert.equal(JSON.parse(state.body).preset, 'learn')

const other = await call('/dsh-learn/state?session=chat')
assert.equal(other.status, 404, 'a Session that does not run 学习模式 gets nothing')

const unknown = await call('/dsh-learn/state?session=nowhere')
assert.equal(unknown.status, 404, 'no preset, no state — nothing to serve')

const missing = await call('/dsh-learn/state')
assert.equal(missing.status, 400)

const wrongMethod = await call('/dsh-learn/state?session=lesson', 'POST')
assert.equal(wrongMethod.status, 405)

// State written by the preset alone is accepted even when the Session is not
// live (e.g. the browser just reloaded and the Agent has not been re-resolved).
setRoadmap('offline-lesson', { goal: 'why retransmit' })
const offline = await call('/dsh-learn/state?session=offline-lesson')
assert.equal(offline.status, 200)
assert.equal(JSON.parse(offline.body).state.goal, 'why retransmit')

// Figures follow the same gate.
const dir = mkdtempSync(join(tmpdir(), 'dsh-learn-routes-'))
const file = join(dir, 'viz-a.png')
writeFileSync(file, Buffer.from([0x89, 0x50, 0x4e, 0x47]))
addFigure('lesson', { kind: 'png', caption: 'a', file })
addFigure('offline-lesson', { kind: 'png', caption: 'b', file })

const png = await call('/dsh-learn/figure/lesson/f1')
assert.equal(png.status, 200)
assert.equal(png.headers['content-type'], 'image/png')

const blocked = await call('/dsh-learn/figure/chat/f1')
assert.equal(blocked.status, 404, 'no figure for a Session that never ran the preset')

setRoadmap('chat', { goal: 'not a lesson' })
const smuggled = await call('/dsh-learn/figure/chat/f1')
assert.equal(smuggled.status, 404, 'a stray state row does not unlock another preset’s figures')

console.log('\nroute checks passed')
