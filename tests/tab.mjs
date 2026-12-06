/**
 * The tab's whole data path, end to end inside one process: a session fires the
 * events a real 学习模式 conversation produces, and the route the browser polls
 * must answer with exactly the shape the client renders.
 */
import assert from 'node:assert/strict'

import { apply as applyHost } from '../lib/index.js'
import { apply as applyTeach } from '../lib/teach.js'

const SESSION = 'lesson'
const OTHER = 'chat'

const routes = []
const tools = new Map()

const ctx = {
  logger: { warn() {}, debug() {} },
  effect: (callback) => {
    const disposer = callback()
    return () => disposer?.()
  },
  on: (name, handler) => {
    (ctx._listeners[name] ??= []).push(handler)
  },
  _listeners: {},
  inject: (_deps, callback) => callback(),
  webServer: {
    register: (route) => {
      routes.push(route)
      return () => {}
    },
  },
  tools: { register: (definition) => tools.set(definition.name, definition) },
  get(name) {
    if (name === 'sessions') {
      return {
        get: (id) =>
          id === SESSION
            ? { header: { agentPreset: 'learn' } }
            // Switched after creation: the header still says what the session
            // started as, which is exactly the case that hid the tab.
            : id === 'switched'
              ? { header: { agentPreset: 'standard' } }
              : id === OTHER
                ? { header: { agentPreset: 'standard' } }
                : undefined,
      }
    }
    if (name === 'workingDirectory') return { get: () => 'D:/tmp/lesson' }
    if (name === 'commands') return { register: () => {} }
    if (name === 'skills') return { register: () => {} }
    if (name === 'userQuestions') {
      return {
        ask: async (request) => ({
          answers: [{ id: request.questions[0].id, selected: ['packets'], custom: '' }],
        }),
      }
    }
    return undefined
  },
}

applyTeach(ctx)
applyHost(ctx)

const fire = async (session, message) => {
  for (const handler of ctx._listeners['session/event'] ?? []) await handler(session, { type: 'x', data: { message } })
}

const fireEvent = async (session, event) => {
  for (const handler of ctx._listeners['session/event'] ?? []) await handler(session, event)
}

const session = { id: SESSION, agentPreset: 'learn' }

// 1. The learner's question becomes the goal — read off, never invented.
await fire(session, { role: 'user', content: 'Why does TCP retransmit?' })

// 2. The teacher's plan carries the dependency graph, and a figure gets embedded.
await fire(session, {
  role: 'assistant',
  content: [
    'Here is the shape of it.',
    '```mermaid',
    'graph TD',
    '  A[Window] --> B[Retransmit]',
    '  B -->|because| C[Ack]',
    '```',
    '![](viz-tcp-window-1712345678901.png)',
  ].join('\n'),
})

// 3. A quiz is answered; the record reaches the rail.
const quiz = tools.get('quiz')
assert.ok(quiz, 'quiz tool is registered')
await quiz.execute(
  {
    question: 'What does the sender wait for?',
    options: [{ label: 'packets' }, { label: 'cables' }],
    correctAnswer: 'packets',
    explanation: 'Everything rides on packets.',
  },
  { agent: session, callId: 'call-1', signal: new AbortController().signal },
)

const call = async (path) => {
  const route = routes.find((candidate) => (candidate.kind === 'exact' ? candidate.path === path.split('?')[0] : path.startsWith(candidate.path)))
  assert.ok(route, `route for ${path}`)
  const res = { statusCode: 0, body: null, setHeader() {}, end(body) { this.body = body } }
  await route.handler({ method: 'GET', url: path }, res)
  return { status: res.statusCode, json: res.body === null ? null : JSON.parse(res.body) }
}

const learning = await call(`/dsh-learn/state?session=${SESSION}`)
assert.equal(learning.status, 200)
assert.equal(learning.json.preset, 'learn')
const state = learning.json.state
assert.equal(state.goal, 'Why does TCP retransmit?')
assert.deepEqual(state.nodes.map((node) => node.title), ['Window', 'Retransmit', 'Ack'])
const ids = new Set(state.nodes.map((node) => node.id))
assert.deepEqual(state.edges.map((edge) => `${edge.from}>${edge.to}`), ['A>B', 'B>C'])
for (const edge of state.edges) {
  // The client resolves both ends by node id; a dangling end would draw nothing.
  assert.ok(ids.has(edge.from) && ids.has(edge.to), `edge ${edge.from}>${edge.to} is anchored`)
}
assert.equal(state.figures.length, 1)
assert.equal(state.figures[0].caption, 'tcp window')
assert.ok(state.figures[0].id.startsWith('f'), 'figure has an id the client can build a URL from')
assert.equal(state.quizzes.length, 1)
assert.equal(state.quizzes[0].status, 'correct')
assert.equal(state.quizzes[0].question, 'What does the sender wait for?')

// 4. A session that does not run 学习模式 gets nothing to render.
const other = await call(`/dsh-learn/state?session=${OTHER}`)
assert.equal(other.status, 404)

// 5. A session that switched to 学习模式 after it was created: the header is
//    stale by design, so the selection event has to win.
await fireEvent({ id: 'switched' }, { type: 'agent-preset/selected', data: { agentPreset: 'learn' } })
const switched = await call('/dsh-learn/state?session=switched')
assert.equal(switched.status, 200, 'a switched session is a learning session')
assert.equal(switched.json.preset, 'learn')

// 6. A session nobody knows about is refused the same way.
const unknown = await call('/dsh-learn/state?session=nobody')
assert.equal(unknown.status, 404)

console.log('ok   tab data reaches the browser in the shape the client renders')
