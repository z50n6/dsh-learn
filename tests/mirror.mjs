/**
 * The Obsidian mirror, end to end: link a file, let the host events through,
 * then assert the markdown a reader would actually see.
 */

import assert from 'node:assert/strict'
import { mkdtempSync, readFileSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'

import { apply } from '../lib/teach.js'
import { fire, makeCtx } from './stub.mjs'

const file = join(mkdtempSync(join(tmpdir(), 'learn-mirror-')), 'notes.md')
writeFileSync(file, '# Lesson\n', 'utf8')

const { ctx, commands, listeners } = makeCtx()
apply(ctx)

const agent = { session: { id: 'session-1' } }
const signal = new AbortController().signal

const link = await commands.find((command) => command.name === 'learn-log').handler({ agent, rawInput: file, signal })
assert.equal(link.kind, 'success', link.text)
assert.match(link.text, /^Linked:/)

const user = { type: 'message', message: { role: 'user', content: [{ type: 'text', text: 'teach me how packets work' }] } }
await fire(listeners, 'session/event', agent.session, user)
await fire(listeners, 'session/event', agent.session, user) // the host may replay; one block only
await fire(listeners, 'session/event', agent.session, {
  payload: { message: { role: 'assistant', content: 'A packet is the unit of transmission.' } },
})

const quizArgs = { question: 'What is reliability built from?', options: ['packets', 'cables'] }
await fire(
  listeners,
  'tools/post-execute',
  { name: 'quiz', agent, arguments: quizArgs },
  {
    value: {
      options: [{ position: 1, label: 'packets' }, { position: 2, label: 'cables' }],
      answers: [{ position: 1, label: 'packets' }],
      correctPositions: [1],
      correct: true,
      note: 'the model said so',
      explanation: 'Everything rides on packets.',
    },
  },
  async () => ({ action: 'accept' }),
)

// Writes are queued behind each other, so wait for the tail instead of guessing.
async function waitFor(predicate, label) {
  for (let attempt = 0; attempt < 200; attempt += 1) {
    if (predicate()) return
    await new Promise((resolve) => setTimeout(resolve, 10))
  }
  throw new Error(`timed out waiting for ${label}`)
}

await waitFor(() => readFileSync(file, 'utf8').includes('Quiz — correct ✓'), 'the quiz answer block')

const markdown = readFileSync(file, 'utf8')

assert.equal(markdown.match(/> \[!quote\] YOU/g)?.length, 1, 'the replayed user message must appear once')
assert.match(markdown, /> \[!quote\] YOU\n\nteach me how packets work/)
assert.match(markdown, /> \[!abstract\] PI\n\nA packet is the unit of transmission\./)
assert.match(markdown, /> \[!question\] Quiz\n> What is reliability built from\?\n>\n> 1\. packets\n> 2\. cables/)
assert.match(markdown, /> \[!success\] Quiz — correct ✓\n> Your answer: 1\. packets\n> Correct answer: 1/)

// The question block must not leak the answer: everything the reader learns
// about correctness comes after the answer heading.
const answerAt = markdown.indexOf('Quiz — correct ✓')
assert.ok(answerAt > 0)
const beforeAnswer = markdown.slice(0, markdown.lastIndexOf('> [!question]'))
assert.doesNotMatch(beforeAnswer, /Everything rides on packets/)
assert.match(markdown.slice(answerAt), /Everything rides on packets/)

const unlink = await commands.find((command) => command.name === 'learn-unlog').handler({ agent, rawInput: '', signal })
assert.equal(unlink.kind, 'success')
await fire(listeners, 'session/event', agent.session, {
  message: { role: 'user', content: 'this must not be written anywhere' },
})
assert.doesNotMatch(readFileSync(file, 'utf8'), /this must not be written/)

console.log('mirror checks passed')
