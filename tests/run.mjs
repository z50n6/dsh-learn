import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { join } from 'node:path'
import { fileURLToPath } from 'node:url'

import { DONT_KNOW_LABEL, displayOrder, gradeSelection, normalizeOptions, resultText } from '../lib/quiz.js'
import { askAnswerBlock, callout, quizAnswerBlock, quizQuestionBlock, teacherBlock, userBlock } from '../lib/mdlog.js'

const ROOT = join(fileURLToPath(new URL('.', import.meta.url)), '..')
let checks = 0

function test(name, fn) {
  fn()
  checks += 1
  console.log(`ok - ${name}`)
}

test('normalizeOptions keeps label/value and rejects bad sets', () => {
  const options = normalizeOptions([{ label: 'A' }, { label: 'B', value: 'b', description: 'hint' }])
  assert.equal(options[0].value, 'A')
  assert.equal(options[1].value, 'b')
  assert.equal(options[1].description, 'hint')
  assert.throws(() => normalizeOptions([{ label: 'only' }]), /at least 2/)
  assert.throws(() => normalizeOptions([{ label: 'A' }, { label: 'A' }]), /Duplicate option value/)
  assert.throws(() => normalizeOptions([{ label: 'A' }, { label: DONT_KNOW_LABEL }]), /added automatically/)
})

test('displayOrder shuffles without losing options', () => {
  const options = normalizeOptions(['a', 'b', 'c', 'd'])
  const seeded = () => 0.42
  const shuffled = displayOrder(options, true, seeded)
  assert.equal(shuffled.length, 4)
  assert.deepEqual(new Set(shuffled.map((o) => o.value)), new Set(['a', 'b', 'c', 'd']))
  assert.deepEqual(displayOrder(options, false), options)
})

test('grading: correct, incorrect, multi-select exact set, dont-know never correct', () => {
  const display = normalizeOptions([{ label: 'yes', value: 'y' }, { label: 'no', value: 'n' }, { label: 'maybe', value: 'm' }])

  const right = gradeSelection({ display, selected: ['yes'], correctAnswer: 'y' })
  assert.equal(right.correct, true)
  assert.equal(right.numbered[0].position, 1)
  assert.deepEqual(right.correctPositions, [1])

  const wrong = gradeSelection({ display, selected: ['no'], correctAnswer: 'y' })
  assert.equal(wrong.correct, false)

  const gap = gradeSelection({ display, selected: [DONT_KNOW_LABEL], correctAnswer: 'y' })
  assert.equal(gap.correct, false)
  assert.equal(gap.dontKnow, true)

  const multiOk = gradeSelection({ display, selected: ['no', 'maybe'], correctAnswer: ['n', 'm'], multiSelect: true })
  assert.equal(multiOk.correct, true)
  const multiPartial = gradeSelection({ display, selected: ['no'], correctAnswer: ['n', 'm'], multiSelect: true })
  assert.equal(multiPartial.correct, false)

  assert.throws(() => gradeSelection({ display, selected: ['yes'], correctAnswer: 'zzz' }), /matches no option value/)
})

test('result text keeps the reference wording', () => {
  const display = normalizeOptions([{ label: 'packets', value: 'p' }, { label: 'cables', value: 'c' }])
  const graded = gradeSelection({ display, selected: ['cables'], correctAnswer: 'p' })
  const text = resultText({
    correct: graded.correct,
    dontKnow: graded.dontKnow,
    numbered: graded.numbered,
    correctPositions: graded.correctPositions,
    display,
    note: 'guessed',
    explanation: 'It is packets.',
  })
  assert.match(text, /^User answered incorrectly\./)
  assert.match(text, /Selected: 2\. cables/)
  assert.match(text, /Correct: 1\. packets/)
  assert.match(text, /User's note: guessed/)
  assert.match(text, /Explanation: It is packets\.$/)

  const gapText = resultText({
    correct: false,
    dontKnow: true,
    numbered: [],
    correctPositions: [1],
    display,
    explanation: 'x',
  })
  assert.match(gapText, /^User selected "I don't know"/)
})

test('markdown callouts are shaped for Obsidian', () => {
  assert.equal(callout('quote', 'YOU', ['a', '', 'b']), '> [!quote] YOU\n> a\n>\n> b')
  assert.equal(userBlock('hi\nthere'), '> [!quote] YOU\n> hi\n> there')
  assert.match(teacherBlock('done'), /^> \[!abstract\] PI/)
  assert.match(quizQuestionBlock({ question: 'Q?', options: [{ label: 'a' }, { label: 'b' }] }), /- \*\*1\.\*\* a/)
  assert.match(quizAnswerBlock({ dontKnow: true }), /^> \[!success\] Quiz — I don't know/)
  assert.match(quizAnswerBlock({ correct: true }), /correct ✓/)
  assert.match(quizAnswerBlock({ correct: false }), /incorrect ✗/)
  assert.match(askAnswerBlock({ questions: [{ id: 'q', question: 'Which?' }], answers: [{ id: 'q', selected: ['this'] }] }), /Which\?:\*\* this/)
})

test('shipped skills are learn-main verbatim and name pi\'s own calls', () => {
  const teach = readFileSync(join(ROOT, 'skills', 'teach', 'SKILL.md'), 'utf8')
  assert.match(teach, /^---\r?\nname: teach\r?\n/)
  assert.match(teach, /Unconditional truths first/)
  // The skill asks for pi's subagent call by name — the plugin provides exactly that.
  assert.match(teach, /`researcher` subagent/)

  const visualize = readFileSync(join(ROOT, 'skills', 'visualize', 'SKILL.md'), 'utf8')
  assert.match(visualize, /^---\r?\nname: visualize\r?\n/)
  assert.match(visualize, /subagent\(agent="mermaid-maker"/)
  assert.match(visualize, /subagent\(agent="svg-maker"/)
  // learn-main's own Obsidian embed, kept as written.
  assert.match(visualize, /!\[\[viz-/)
})

console.log(`\n${checks} checks passed`)
