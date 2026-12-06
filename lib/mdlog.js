/**
 * md-log — mirror a lesson into a markdown file the way the reference
 * implementation does: only what is worth re-reading (your prompts, the
 * teacher's prose, quiz/ask exchanges), as Obsidian callouts, appended
 * serially so two blocks can never interleave.
 */

import { appendFile, readFile, writeFile } from 'node:fs/promises'

export function callout(kind, title, lines = []) {
  const body = lines.length > 0 ? lines : ['']
  const quoted = body.map((line) => (line === '' ? '>' : `> ${line}`))
  return [`> [!${kind}] ${title}`, ...quoted].join('\n')
}

export function userBlock(text) {
  return callout('quote', 'YOU', String(text).trim().split(/\r?\n/))
}

export function teacherBlock(text) {
  return callout('abstract', 'PI', String(text).trim().split(/\r?\n/))
}

export function quizQuestionBlock({ question, details, options }) {
  const lines = []
  if (details) lines.push(String(details), '')
  for (const [index, option] of (options ?? []).entries()) {
    lines.push(`- **${index + 1}.** ${option.label}`)
  }
  return callout('question', `Quiz — ${question}`, lines)
}

export function quizAnswerBlock({ selected, correct, dontKnow, correctLabels, note, explanation }) {
  const title = dontKnow ? "Quiz — I don't know" : correct ? 'Quiz — correct ✓' : 'Quiz — incorrect ✗'
  const lines = []
  if (selected?.length) lines.push(`**Your answer:** ${selected.join(' · ')}`)
  if (correctLabels?.length) lines.push(`**Correct answer:** ${correctLabels.join(' · ')}`)
  if (note) lines.push(`**Your note:** ${note}`)
  if (explanation) lines.push('', String(explanation))
  return callout('success', title, lines)
}

export function askQuestionBlock(questions = []) {
  return questions
    .map((item) => {
      const lines = []
      if (item.detail) lines.push(String(item.detail), '')
      for (const option of item.options ?? []) lines.push(`- ${option.label}`)
      return callout('question', item.header ?? 'Question', [String(item.question), '', ...lines])
    })
    .join('\n\n')
}

export function askAnswerBlock({ questions = [], answers = [] }) {
  const lines = []
  for (const answer of answers) {
    const item = questions.find((candidate) => candidate.id === answer.id)
    const parts = [...(answer.selected ?? [])]
    if (answer.custom) parts.push(answer.custom)
    if (parts.length === 0) continue
    lines.push(`- **${item?.question ?? answer.id}:** ${parts.join(' · ')}`)
  }
  if (lines.length === 0) return ''
  return callout('example', 'Answer', lines)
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
    const chunk = `${text}\n\n`
    this.#queue = this.#queue.then(() => appendFile(this.#file, chunk, 'utf8')).catch(() => {})
    return this.#queue
  }

  async backfill(blocks) {
    if (!this.#file || blocks.length === 0) return
    this.#queue = this.#queue.then(async () => {
      const existing = await readFile(this.#file, 'utf8').catch(() => '')
      const prefix = existing.length > 0 && !existing.endsWith('\n') ? '\n\n' : existing.length > 0 ? '\n' : ''
      await writeFile(this.#file, `${existing}${prefix}${blocks.join('\n\n')}\n\n`, 'utf8')
    })
    return this.#queue
  }
}
