/**
 * dsh-learn host entry (global row): serves the learning state and the rendered
 * figures to the browser, and only for sessions that run 学习模式.
 *
 * Everything else this package offers — the `quiz` and `subagent` tools, the two
 * skills, `/learn-log` — is registered by ./teach.js inside the preset's mount,
 * so it exists only while that preset is active. These routes are the one piece
 * that cannot live in a preset (the browser needs a URL before it knows which
 * session it is looking at), so they re-check the session's preset on every call
 * and answer 404 otherwise.
 */
import { readFile } from 'node:fs/promises'

import { figureOf, knownPreset, readState } from './state.js'
import { answerPending, pendingFor } from './pending.js'

export const name = 'dsh-learn'

/** The browser reads these routes; without a web server there is nothing to serve. */
export const inject = ['webServer']

const STATE_PATH = '/dsh-learn/state'
const FIGURE_PREFIX = '/dsh-learn/figure/'
const PENDING_PATH = '/dsh-learn/pending'
const ANSWER_PATH = '/dsh-learn/answer'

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

/** The preset a Session runs, read live when possible and remembered otherwise. */
function presetOf(ctx, sessionId) {
  const presets = ctx.get('agentPresets')
  try {
    // Order matters. The session header records the preset the session was
    // created with and is never rewritten when the person switches presets, so
    // it is the weakest signal of the three; the live Agent knows what it is
    // actually running, and our own event log knows what was last selected.
    const agent = ctx.get('agents')?.get?.(sessionId) ?? ctx.get('sessionController')?.resolveAgent?.(sessionId)
    if (agent !== undefined && agent !== null) {
      const recorded = presets?.presetForSession?.(agent.session ?? agent)
      if (typeof recorded === 'string' && recorded !== '') return recorded
      const composed = presets?.composedPreset?.(agent.ctx ?? agent)
      if (typeof composed === 'string' && composed !== '') return composed
    }

    const selected = knownPreset(sessionId)
    if (typeof selected === 'string' && selected !== '') return selected

    const header = ctx.get('sessions')?.get?.(sessionId)?.header
    const declared = header?.agentPreset
    if (typeof declared === 'string' && declared !== '') return declared
  } catch {
    // A Session that has not started has no live Agent yet; fall back to what we logged.
  }
  return knownPreset(sessionId)
}

/**
 * A session counts as a learning session when its preset says 学习模式. When no
 * preset can be resolved (a Session that has not started has no live Agent, and
 * the browser may ask before the first turn) the presence of learning state is
 * the fallback — that state is only ever written by the preset's own `teach`
 * row, so it is proof the preset was active.
 * @param {any} ctx
 * @param {string} sessionId
 */
export function isLearnSession(ctx, sessionId) {
  const preset = presetOf(ctx, sessionId)
  if (typeof preset === 'string' && preset !== '') return preset === 'learn'
  return readState(sessionId) !== null
}

/** @param {import('node:http').IncomingMessage} req */
async function readBody(req) {
  const chunks = []
  for await (const chunk of req) chunks.push(chunk)
  const text = Buffer.concat(chunks).toString('utf8')
  if (text === '') return {}
  try {
    const parsed = JSON.parse(text)
    return parsed !== null && typeof parsed === 'object' ? parsed : {}
  } catch {
    return {}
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
        if (!isLearnSession(ctx, session)) {
          sendJson(res, 404, { error: 'this session does not run 学习模式' })
          return
        }
        sendJson(res, 200, { state: publicState(session), preset: presetOf(ctx, session) })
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
          : isLearnSession(ctx, decodeURIComponent(session))
            ? figureOf(decodeURIComponent(session), decodeURIComponent(figureId))
            : null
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

    // The modal in the 学习 tab answers the same question the tool is blocked on.
    ctx.effect(() => ctx.webServer.register({
      kind: 'exact',
      path: PENDING_PATH,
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
        if (!isLearnSession(ctx, session)) {
          sendJson(res, 404, { error: 'this session does not run 学习模式' })
          return
        }
        sendJson(res, 200, { questions: pendingFor(session) })
      },
    }), `dsh-learn: GET ${PENDING_PATH}`)

    ctx.effect(() => ctx.webServer.register({
      kind: 'exact',
      path: ANSWER_PATH,
      handler: async (req, res) => {
        if (req.method !== 'POST') {
          sendJson(res, 405, { error: 'method not allowed' })
          return
        }
        const body = await readBody(req)
        const session = typeof body.session === 'string' ? body.session : ''
        if (!isLearnSession(ctx, session)) {
          sendJson(res, 404, { error: 'this session does not run 学习模式' })
          return
        }
        if (typeof body.callId !== 'string' || body.callId === '') {
          sendJson(res, 400, { error: 'callId is required' })
          return
        }
        const result = await answerPending(ctx.get('userQuestions'), body.callId, {
          selected: Array.isArray(body.selected) ? body.selected : [],
          custom: typeof body.custom === 'string' ? body.custom : undefined,
        })
        sendJson(res, result.ok ? 200 : 409, result)
      },
    }), `dsh-learn: POST ${ANSWER_PATH}`)
  }

  if (typeof ctx.inject === 'function') ctx.inject(['webServer'], mount)
  else mount()
}

export default { name, inject, apply }
