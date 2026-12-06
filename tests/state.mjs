import assert from 'node:assert/strict'

import { knownPreset, rememberPreset, addFigure, addQuiz, ensureState, figureOf, focusNode, setRoadmap } from '../lib/state.js'

const id = 'test-session'

assert.deepEqual(ensureState(id), {
  goal: null, phase: 'probe', nodes: [], edges: [], figures: [], quizzes: [],
}, 'a fresh session starts empty')

setRoadmap(id, {
  goal: '为什么 TCP 会重传？',
  phase: 'teach',
  nodes: [
    { id: 'n1', title: 'TCP 是可靠的双向字节流' },
    { id: 'n2', title: '丢包只能靠超时察觉' },
    { id: 'n3', title: '在途字节有上限' },
  ],
  edges: [
    { from: 'n1', to: 'n3' },
    { from: 'n2', to: 'n9' },
  ],
})
let state = ensureState(id)
assert.equal(state.goal, '为什么 TCP 会重传？', 'goal is kept')
assert.equal(state.nodes.length, 3)
assert.equal(state.nodes[0].status, 'todo', 'nodes default to todo')
assert.deepEqual(state.edges, [{ from: 'n1', to: 'n3' }],
  'edges that point at a missing node are dropped')

focusNode(id, 'n3')
state = ensureState(id)
assert.equal(state.nodes.find((node) => node.id === 'n3').status, 'now')
focusNode(id, 'n1')
state = ensureState(id)
assert.equal(state.nodes.find((node) => node.id === 'n1').status, 'now')
assert.equal(state.nodes.find((node) => node.id === 'n3').status, 'todo',
  'only one node is "now" at a time')

addQuiz(id, { question: 'q1', status: 'correct', selected: ['a'], correct: ['a'], node: 'n1' })
state = ensureState(id)
assert.equal(state.nodes.find((node) => node.id === 'n1').status, 'now',
  'a node being taught keeps "now" even after the learner answers right')
addQuiz(id, { question: 'q2', status: 'incorrect', selected: ['b'], correct: ['a'], node: 'n3' })
state = ensureState(id)
assert.equal(state.nodes.find((node) => node.id === 'n3').status, 'weak', 'a wrong answer marks the node weak')
addQuiz(id, { question: 'q3', status: 'dontKnow', selected: [], correct: ['a'], node: 'n2' })
state = ensureState(id)
assert.equal(state.nodes.find((node) => node.id === 'n2').status, 'weak', '"I don\'t know" is a gap, not a pass')
assert.equal(state.quizzes.length, 3)
assert.deepEqual(state.quizzes.map((quiz) => quiz.id), ['q1', 'q2', 'q3'], 'quizzes keep their order')

// A rewritten plan keeps edges only between surviving nodes.
setRoadmap(id, { nodes: [{ id: 'n1', title: 'TCP 是可靠的双向字节流' }] })
state = ensureState(id)
assert.equal(state.nodes.length, 1)
assert.deepEqual(state.edges, [], 'rewriting the nodes prunes edges whose ends are gone')

const figure = addFigure(id, { kind: 'svg', caption: '窗口 vs 在途', file: 'C:/tmp/x.png' })
assert.equal(figure.id, 'f1')
assert.equal(figureOf(id, 'f1').caption, '窗口 vs 在途')
assert.equal(figureOf(id, 'nope'), null, 'unknown figure ids resolve to null')
assert.equal(figureOf('other-session', 'f1'), null, 'figures do not leak across sessions')

assert.equal(knownPreset(id), null, 'an unseen session has no preset')
rememberPreset(id, 'learn')
assert.equal(knownPreset(id), 'learn', 'the preset recorded from the Session header reads back')
rememberPreset(id, '')
assert.equal(knownPreset(id), 'learn', 'an empty header does not erase what was known')

console.log('state checks passed')
