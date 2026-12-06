import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { join } from 'node:path'
import { fileURLToPath } from 'node:url'

import { CANCELLED_QUIZ, DONT_KNOW_LABEL, answerCard, displayOrder, gradeSelection, normalizeOptions, resultText } from '../lib/quiz.js'
import { CANCELLED_ASK, askAnswers, askCard, askText } from '../lib/ask.js'
import { askAnswerBlock, askQuestionBlock, callout, quizAnswerBlock, quizQuestionBlock, skillNote, teacherBlock, userBlock } from '../lib/mdlog.js'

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
  assert.match(text, /Selected: \d\. cables/)
  assert.match(text, /Correct: \d\. packets/)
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
  // pi leaves the prose unquoted under the callout header
  assert.equal(userBlock('hi\nthere'), '> [!quote] YOU\n\nhi\nthere')
  assert.equal(teacherBlock('done'), '> [!abstract] PI\n\ndone')
  assert.equal(skillNote('teach'), '> [!note] SKILL loaded: teach')

  const asked = quizQuestionBlock({ question: 'Q?', details: 'd', options: [{ label: 'a' }, { label: 'b' }] })
  assert.equal(asked, '> [!question] Quiz\n> Q?\n>\n> d\n>\n> 1. a\n> 2. b')

  assert.match(quizAnswerBlock({ dontKnow: true }), /^> \[!question\] Quiz — I don't know$/m)
  assert.match(quizAnswerBlock({ correct: true }), /^> \[!success\] Quiz — correct ✓$/m)
  assert.match(
    quizAnswerBlock({ correct: false, answers: [{ position: 2, label: 'b' }], correctPositions: [1], note: 'n', explanation: 'e' }),
    /^> \[!failure\] Quiz — incorrect ✗$/m,
  )
  assert.match(quizAnswerBlock({ cancelled: true }), /^> \[!warning\] Quiz — cancelled$/m)
  assert.match(quizAnswerBlock({ unavailable: true, message: 'quiz requires interactive mode UI' }), /^> \[!warning\] Quiz — unavailable$/m)

  const answered = askAnswerBlock({ status: 'answered', answers: askAnswers({ options: [{ label: 'rewrite' }, { label: 'move on' }], selected: ['move on'] }) })
  assert.equal(answered, '> [!example] Answer\n> 2. move on')
  assert.equal(askAnswerBlock({ status: 'cancelled', answers: [] }), '> [!example] Answer\n> (no answer)')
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

 test('one preset only, and it carries the makers\' tools', () => {
  const patch = readFileSync(new URL('../cordis.patch.yml', import.meta.url), 'utf8')
  assert.equal((patch.match(/'@deepseek-ai\/dsh-agent-preset'/g) ?? []).length, 1)
  assert.match(patch, /id: learn\n/)
  assert.match(patch, /name: dsh-learn\/visual-tools/)
  for (const file of ['researcher.md', 'mermaid-maker.md', 'svg-maker.md']) {
    const role = readFileSync(new URL(`../agents/${file}`, import.meta.url), 'utf8')
    assert.match(role, /^---\n/, `${file} keeps pi's frontmatter, verbatim`)
  }
})

test('ask answers read the way pi prints them', () => {
  const options = [
    { label: 'rewrite it' },
    { label: 'move on' },
  ]
  assert.equal(askCard({ cancelled: true }), CANCELLED_ASK)
  assert.equal(askCard({ answers: askAnswers({ options, selected: ['move on'] }) }), '✓ 2. move on')
  assert.equal(
    askCard({ answers: askAnswers({ options, selected: ['move on'], custom: 'but slowly' }) }),
    '✓ 2. move on\n✓ Other: but slowly',
  )
  assert.equal(askCard({ answers: [] }), '✓ (empty response)')
  assert.equal(askCard({ answers: askAnswers({ options, selected: ['something else'] }) }), '✓ 0. something else')

  assert.equal(askText(askAnswers({ options, selected: ['move on'] })), 'User selected: 2. move on')
  assert.equal(
    askText(askAnswers({ options, selected: ['rewrite it', 'move on'] }), true),
    'User selected:\n- 1. rewrite it\n- 2. move on',
  )
  assert.equal(askText(askAnswers({ options, selected: ['move on'], custom: 'but slowly' }), true), 'User selected:\n- 2. move on\n- Other: but slowly')
  assert.equal(askText(askAnswers({ custom: 'just tell me' })), 'User answered: just tell me')
  assert.equal(askText(askAnswers({})), 'User submitted an empty response')

  const block = askAnswerBlock({
    status: 'answered',
    answers: askAnswers({ options, selected: ['move on'] }),
  })
  assert.match(block, /^> \[!example\] Answer$/m)
  assert.match(block, /^> 2\. move on$/m)
})

test('the Client draws a call row for both tools', () => {
  const client = readFileSync(new URL('../client.js', import.meta.url), 'utf8')
  // pi's call line lives in the Client: the web renderer picks it up by wire name.
  assert.match(client, /tool\.call\.toolview/)
  assert.match(client, /\[\['quiz', QuizCallView\], \['learn_ask', AskCallView\]\]/)
  assert.match(client, /head\.options\.map\(\(label, index\) =>/)
  // A host that predates the ✓/✗ renderer still must read as a card, not a wall.
  assert.match(client, /Selected:\s*\d+\./)
})

console.log(`\n${checks} checks passed`)
