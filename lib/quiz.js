/**
 * quiz grading — pure logic, mirrors the reference `quiz` extension:
 * options carry a hidden value, the displayed order is shuffled, "I don't know"
 * is always available, and the model never sees the answer until the user has
 * committed to one.
 */

export const DONT_KNOW_VALUE = '__dont_know__'
export const DONT_KNOW_LABEL = "I don't know"
export const CANCELLED_QUIZ = 'User cancelled the quiz'

export function normalizeOptions(raw) {
  if (!Array.isArray(raw) || raw.length < 2) throw new Error('A quiz needs at least 2 options.')
  const seen = new Set()
  return raw.map((option, index) => {
    const label = typeof option === 'string' ? option : String(option?.label ?? '').trim()
    if (!label) throw new Error(`Option ${index + 1} has no label.`)
    if (label === DONT_KNOW_LABEL) throw new Error(`"${DONT_KNOW_LABEL}" is added automatically — don't pass it as an option.`)
    const value = typeof option === 'object' && option?.value != null ? String(option.value) : label
    if (seen.has(value)) throw new Error(`Duplicate option value "${value}" — values must identify one option unambiguously.`)
    seen.add(value)
    const description = typeof option === 'object' && option?.description ? String(option.description) : undefined
    return { label, value, description }
  })
}

export function displayOrder(options, shuffle = true, random = Math.random) {
  const ordered = options.slice()
  if (shuffle) {
    for (let i = ordered.length - 1; i > 0; i -= 1) {
      const j = Math.floor(random() * (i + 1))
      ;[ordered[i], ordered[j]] = [ordered[j], ordered[i]]
    }
  }
  return ordered
}

export function correctValues(correctAnswer) {
  const list = Array.isArray(correctAnswer) ? correctAnswer : [correctAnswer]
  const values = list.map((value) => String(value))
  if (values.length === 0) throw new Error('correctAnswer must name at least one option value.')
  return values
}

export function gradeSelection({ display, selected, correctAnswer, multiSelect }) {
  const chosenLabels = Array.isArray(selected) ? selected : []
  const dontKnow = chosenLabels.includes(DONT_KNOW_LABEL)
  const wanted = correctValues(correctAnswer)
  const known = new Set(display.map((option) => option.value))
  for (const value of wanted) {
    if (!known.has(value)) throw new Error(`correctAnswer "${value}" matches no option value.`)
  }

  const numbered = []
  for (const label of chosenLabels) {
    if (label === DONT_KNOW_LABEL) continue
    const index = display.findIndex((option) => option.label === label)
    if (index >= 0) numbered.push({ position: index + 1, option: display[index] })
  }

  const correctPositions = display
    .map((option, index) => ({ option, index }))
    .filter(({ option }) => wanted.includes(option.value))
    .map(({ index }) => index + 1)

  let correct = false
  if (!dontKnow && numbered.length > 0) {
    const picked = numbered.map(({ option }) => option.value)
    correct = multiSelect
      ? picked.length === wanted.length && wanted.every((value) => picked.includes(value))
      : picked.length === 1 && wanted.length === 1 && picked[0] === wanted[0]
  }

  return { correct, dontKnow, numbered, correctPositions }
}

export function resultText({ correct, dontKnow, numbered, correctPositions, display, note, explanation }) {
  const labelAt = (position) => display[position - 1].label
  const lines = []

  if (dontKnow) {
    lines.push(`User selected "I don't know" — they did not attempt an answer (a genuine knowledge gap, not a wrong guess).`)
  } else {
    lines.push(correct ? 'User answered correctly.' : 'User answered incorrectly.')
  }
  if (numbered.length > 0) {
    lines.push(`Selected: ${numbered.map(({ position }) => `${position}. ${labelAt(position)}`).join(', ')}`)
  }
  lines.push(`Correct: ${correctPositions.map((position) => `${position}. ${labelAt(position)}`).join(', ')}`)
  if (note) lines.push(`User's note: ${note}`)
  lines.push(`Explanation: ${explanation}`)
  return lines.join('\n')
}

/**
 * The card the user sees after answering — pi's renderResult, verbatim in shape:
 * every option in true display order, ✓ on the key(s), ✗ on a wrong pick, then
 * the verdict line, the note and the explanation.
 */
export function answerCard({ display, selectedPositions, correctPositions, correct, dontKnow, note, explanation, cancelled }) {
  if (cancelled) return CANCELLED_QUIZ
  const selected = new Set(selectedPositions)
  const key = new Set(correctPositions)
  const lines = display.map((option, index) => {
    const position = index + 1
    const isSelected = selected.has(position)
    const isKey = key.has(position)
    const mark = isSelected && !isKey && !dontKnow ? '✗ ' : isKey ? '✓ ' : '  '
    return `${mark}${position}. ${option.label}`
  })

  lines.push('')
  lines.push(dontKnow ? 'I don\'t know' : correct ? 'Correct!' : 'Incorrect')
  if (note) lines.push(`Note: ${note}`)
  if (explanation) lines.push(explanation)
  return lines.join('\n')
}
