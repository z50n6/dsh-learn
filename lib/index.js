/**
 * dsh-learn host entry (global row): serves the learning state and the rendered
 * figures to the browser. The learning tools themselves live in ./teach.js and
 * are mounted by the presets only, so nothing here depends on a preset.
 */
import { readFile } from 'node:fs/promises'

import { figureOf, readState } from './state.js'

export const name = 'dsh-learn'

/** The browser reads these routes; without a web server there is nothing to serve. */
export const inject = ['webServer']

const STATE_PATH = '/dsh-learn/state'
const FIGURE_PREFIX = '/dsh-learn/figure/'

function sendJson(res, status, body) {
  res.statusCode = status
  res.setHeader('content-type', 'application/json; charset=utf-8')
  res.setHeader('cache-control', 'no-store')
  res.end(JSON.stringify(body))
}

/** @param {string} sessionId */
function publicState(sessionId) {
  const state = readState(sessionId)
  if (state === null) return null
  return {
    goal: state.goal,
    phase: state.phase,
    nodes: state.nodes,
    edges: state.edges,
    figures: state.figures.map(({ id, kind, caption }) => ({ id, kind, caption })),
    quizzes: state.quizzes.map(({ id, question, status, selected, correct, note, node }) => ({
      id, question, status, selected, correct, note, node,
    })),
  }
}

export function apply(ctx) {
  const mount = () => {
    ctx.effect(() => ctx.webServer.register({
      kind: 'exact',
      path: STATE_PATH,
      handler: async (req, res) => {
        if (req.method !== 'GET') {
          sendJson(res, 405, { error: 'method not allowed' })
          return
        }
        const session = new URL(String(req.url), 'http://localhost').searchParams.get('session')
        if (session === null || session === '') {
          sendJson(res, 400, { error: 'session is required' })
          return
        }
        sendJson(res, 200, { state: publicState(session) })
      },
    }), `dsh-learn: GET ${STATE_PATH}`)

    ctx.effect(() => ctx.webServer.register({
      kind: 'prefix',
      path: FIGURE_PREFIX,
      handler: async (req, res) => {
        if (req.method !== 'GET') {
          sendJson(res, 405, { error: 'method not allowed' })
          return
        }
        const path = new URL(String(req.url), 'http://localhost').pathname
        const [session, figureId] = path.slice(FIGURE_PREFIX.length).split('/')
        const figure = session === undefined || figureId === undefined
          ? null
          : figureOf(decodeURIComponent(session), decodeURIComponent(figureId))
        if (figure === null) {
          sendJson(res, 404, { error: 'no such figure' })
          return
        }
        try {
          const bytes = await readFile(figure.file)
          res.statusCode = 200
          res.setHeader('content-type', 'image/png')
          res.setHeader('cache-control', 'no-store')
          res.end(bytes)
        } catch {
          sendJson(res, 404, { error: 'figure file is gone' })
        }
      },
    }), `dsh-learn: GET ${FIGURE_PREFIX}<session>/<id>`)
  }

  if (typeof ctx.inject === 'function') ctx.inject(['webServer'], mount)
  else mount()
}

export default { name, inject, apply }
