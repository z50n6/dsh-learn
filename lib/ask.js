/**
 * The ungraded half of pi's question pair (`ask-user-question.ts`): a question
 * with no correct answer, answered either by picking options or by typing.
 *
 * pi models the answer as one of three kinds and words the result per mode:
 *   text   — no options offered; the person typed (or left it empty)
 *   option — picked option N, referred to by its display position
 *   other  — picked "Other" and typed their own wording
 * This module keeps that model so the model-facing text and the ✓ lines the
 * person sees are the ones pi produced.
 */

/** pi appends this option to every option list. */
export const CANCELLED_ASK = 'User cancelled the question'
export const OTHER_LABEL = 'Other'

/**
 * "Other" becomes "Other (custom)" when a real option already uses that label.
 * @param {{label: string}[]} options
 */
export function otherLabel(options = []) {
  return options.some((option) => String(option?.label ?? '').toLowerCase() === 'other') ? 'Other (custom)' : 'Other'
}

/**
 * Turn one host answer into pi's answer records.
 * The host reports picked labels plus optional free text; a picked "Other" takes
 * its wording from that text, and free text without a pick is an "Other" too.
 * @param {{options?: {label: string}[], selected?: string[], custom?: string}} input
 */
export function askAnswers({ options = [], selected = [], custom } = {}) {
  const labels = options.map((option) => String(option?.label ?? ''))
  const other = otherLabel(options)
  /** @type {{type: 'option'|'other'|'text', index?: number, label: string}[]} */
  const answers = []

  for (const label of selected) {
    if (label === other) {
      answers.push({ type: 'other', label: custom ?? '' })
      continue
    }
    const index = labels.indexOf(label)
    answers.push(index >= 0 ? { type: 'option', index: index + 1, label } : { type: 'option', index: 0, label })
  }

  // pi's Other opens the editor and the typed text rides alongside whatever was
  // ticked; with no options at all the typed text is the whole answer.
  if (custom && !answers.some((answer) => answer.type === 'other')) {
    answers.push(options.length > 0 ? { type: 'other', label: custom } : { type: 'text', label: custom })
  }
  if (answers.length === 0) answers.push({ type: 'text', label: '' })
  return answers
}

/** How one answer is named in pi's model-facing text. */
export function formatAnswer(answer) {
  if (answer.type === 'other') return `Other: ${answer.label}`
  if (answer.type === 'text') return answer.label
  return `${answer.index}. ${answer.label}`
}

/**
 * The model-facing half of the result, worded exactly as pi words it.
 * @param {{type: string, index?: number, label: string}[]} answers
 * @param {boolean} multiSelect
 */
export function askText(answers, multiSelect) {
  const first = answers[0] ?? { type: 'text', label: '' }
  if (first.type === 'text') {
    return first.label.trim().length > 0 ? `User answered: ${first.label}` : 'User submitted an empty response'
  }
  if (multiSelect) return `User selected:\n${answers.map((answer) => `- ${formatAnswer(answer)}`).join('\n')}`
  return `User selected: ${formatAnswer(first)}`
}

/** What the person sees: one `✓` line per answer, no verdict. */
export function askCard({ answers = [], cancelled } = {}) {
  if (cancelled) return 'User cancelled the question'
  const lines = answers.map((answer) => {
    if (answer.type === 'other') return `✓ Other: ${answer.label}`
    if (answer.type === 'text') return `✓ ${answer.label.trim().length > 0 ? answer.label : '(empty response)'}`
    return `✓ ${answer.index}. ${answer.label}`
  })
  return lines.length > 0 ? lines.join('\n') : '✓ (empty response)'
}
