/**
 * The modal answers the same call the tool is blocked on, so this checks the
 * registry contract directly: one pending question per call, a single answer
 * resolves it, a second answer is refused instead of corrupting the first.
 */

import assert from 'node:assert/strict'

import { addPending, answerPending, clearPending, pendingFor } from '../lib/pending.js'

const calls = []
const userQuestions = {
  answer: async (agent, callId, answer) => { calls.push({ agent, callId, answer }) },
}

clearPending()
addPending('call-1', {
  sessionId: 'lesson',
  agent: { id: 'agent-a' },
  ask: { id: 'quiz', kind: 'quiz', question: 'Which unit?', options: [{ label: 'packets' }, { label: 'cables' }], multiSelect: false },
})
addPending('call-2', {
  sessionId: 'other',
  agent: { id: 'agent-b' },
  ask: { id: 'ask', kind: 'ask', question: 'What next?', options: [], multiSelect: false },
})

assert.deepEqual(pendingFor('lesson').map((row) => [row.callId, row.kind, row.question]), [['call-1', 'quiz', 'Which unit?']])
assert.deepEqual(pendingFor('other').map((row) => row.callId), ['call-2'])
assert.deepEqual(pendingFor('nobody'), [])

const first = await answerPending(userQuestions, 'call-1', { selected: ['packets'], custom: 'because headers' })
assert.equal(first.ok, true)
assert.deepEqual(calls, [{
  agent: { id: 'agent-a' },
  callId: 'call-1',
  answer: { answers: [{ id: 'quiz', selected: ['packets'], custom: 'because headers' }] },
}])
assert.deepEqual(pendingFor('lesson'), [], 'the answered question is no longer offered')

const again = await answerPending(userQuestions, 'call-1', { selected: ['cables'] })
assert.equal(again.ok, false)
assert.match(again.error, /no longer waiting/)
assert.equal(calls.length, 1, 'a second answer must not reach the service')

const missing = await answerPending(undefined, 'call-2', { selected: [] })
assert.equal(missing.ok, false)
assert.match(missing.error, /cannot be answered/)

clearPending()
assert.deepEqual(pendingFor('other'), [])

console.log('ok   pending questions resolve once and never twice')
