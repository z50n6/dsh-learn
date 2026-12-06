/**
 * md-log — mirror a lesson into a markdown file, in the shape the reference
 * implementation writes: Obsidian callouts, only what is worth re-reading
 * (your prompts, the teacher's prose, quiz/ask exchanges), appended serially
 * so two blocks can never interleave.
 *
 * Block shapes are copied from `extensions/md-log.ts`; where pi reads
 * `details.answers[].index`, this port reads `position` (same 1-based number).
 */

import { appendFile, readFile, writeFile } from 'node:fs/promises'

/** `> [!type] title` + one `> ` line per body line; an empty line is a bare `>`. */
export function callout(type, title, bodyLines = []) {
  const lines = [`> [!${type}] ${title}`]
  for (const line of bodyLines) lines.push(line.length === 0 ? '>' : `> ${line}`)
  return lines.join('\n')
}

/** pi writes the speaker callouts as a header plus plain text, not as a quote block. */
export function userBlock(text) {
  return `> [!quote] YOU\n\n${String(text).trim()}`
}

export function teacherBlock(text) {
  return `> [!abstract] PI\n\n${String(text).trim()}`
}

/** A loaded skill replaces its whole body with one line of signal. */
export function skillNote(name) {
  return `> [!note] SKILL loaded: ${name || '(unknown)'}`
}

const numbered = (options = []) => options.map((option, index) => `${index + 1}. ${option.label}`)

/** The shared question half: question, optional context, then the numbered options. */
function questionBlock(label, { question = '', context, options = [] }) {
  const body = String(question).split('\n')
  if (context) body.push('', ...String(context).split('\n'))
  if (options.length > 0) body.push('', ...numbered(options))
  return callout('question', label, body)
}

export function quizQuestionBlock({ question, details, options }) {
  return questionBlock('Quiz', { question, context: details, options })
}

export function askQuestionBlock({ question, detail, options }) {
  return questionBlock('Question', { question, context: detail, options })
}

/**
 * Four states, exactly as pi draws them: cancelled and unavailable are warnings,
 * "I don't know" is neither right nor wrong so it never reads as a failure.
 * @param {{status?: string, message?: string, answers?: {position: number, label: string}[], correctPositions?: number[], dontKnow?: boolean, correct?: boolean, note?: string, explanation?: string}} details
 */
export function quizAnswerBlock(details = {}) {
  // The tool reports a status; the tests and callers may pass the booleans.
  if (details.status === 'cancelled' || details.cancelled) return callout('warning', 'Quiz — cancelled', ['(user skipped)'])
  if (details.status === 'unavailable' || details.unavailable)
    return callout('warning', 'Quiz — unavailable', [details.message ?? ''])

  const dontKnow = details.dontKnow === true
  const correct = details.correct === true
  const type = dontKnow ? 'question' : correct ? 'success' : 'failure'
  const title = dontKnow ? "Quiz — I don't know" : correct ? 'Quiz — correct ✓' : 'Quiz — incorrect ✗'

  const answered = (details.answers ?? []).map((answer) => `${answer.position}. ${answer.label}`).join(', ')
  const body = [dontKnow ? "Your answer: I don't know" : `Your answer: ${answered || '(none)'}`]
  body.push(`Correct answer: ${(details.correctPositions ?? []).join(', ')}`)
  if (details.note) {
    const [first, ...rest] = String(details.note).split('\n')
    body.push('', `Note: ${first}`, ...rest)
  }
  if (details.explanation) body.push('', ...String(details.explanation).split('\n'))
  return callout(type, title, body)
}

/**
 * An ask never has a verdict: one `✓`-less line per answer, in pi's order.
 * @param {{status?: string, message?: string, answers?: {type: 'option'|'other'|'text', index?: number, label: string}[]}} details
 */
export function askAnswerBlock(details = {}) {
  // pi writes one block for every outcome here: an ask has nothing to grade, so
  // a skipped question is just an answer with no lines in it.
  const body = (details.answers ?? []).map((answer) => {
    if (answer.type === 'other') return `Other: ${answer.label}`
    if (answer.type === 'text') return answer.label
    return `${answer.index}. ${answer.label}`
  })
  if (body.length === 0) body.push('(no answer)')
  return callout('example', 'Answer', body)
}

/** Serialized appender: every write waits for the previous one. */
export class MarkdownLog {
  #file
  #queue = Promise.resolve()

  get file() {
    return this.#file
  }

  set file(path) {
    this.#file = path
  }

  append(text) {
    if (!this.#file || !text) return this.#queue
    const file = this.#file
    const chunk = `${text}\n`
    this.#queue = this.#queue
      .then(async () => {
        // pi prefixes a blank line when the note already holds something.
        const existing = await readFile(file, 'utf8').catch(() => '')
        await appendFile(file, existing.length === 0 ? chunk : `\n${chunk}`, 'utf8')
      })
      .catch(() => {})
    return this.#queue
  }

  async backfill(blocks) {
    if (!this.#file || blocks.length === 0) return
    const file = this.#file
    this.#queue = this.#queue.then(async () => {
      const existing = await readFile(file, 'utf8').catch(() => '')
      const prefix = existing.length > 0 ? '\n\n' : ''
      await writeFile(file, `${existing}${prefix}${blocks.join('\n\n')}\n`, 'utf8')
    })
    return this.#queue
  }
}
