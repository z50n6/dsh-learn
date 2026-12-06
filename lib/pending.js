/**
 * Questions that are still waiting for an answer.
 *
 * The 学习 tab shows them in a modal instead of making the person scroll back to
 * the tool card. A question stays here while its tool is blocked on
 * `userQuestions.ask`; answering through `/dsh-learn/answer` resolves the same
 * call, so both paths end in one answer.
 *
 * @typedef {object} PendingQuestion
 * @property {string} sessionId
 * @property {unknown} agent      the asking Agent, handed back to userQuestions.answer
 * @property {{ id: string, kind: 'quiz' | 'ask', question: string, detail?: string, options: {label: string, description?: string}[], multiSelect: boolean }} ask
 */

/** @type {Map<string, PendingQuestion>} */
const pending = new Map()

export function addPending(callId, record) {
  pending.set(String(callId), record)
}

export function dropPending(callId) {
  pending.delete(String(callId))
}

export function pendingRecord(callId) {
  return pending.get(String(callId))
}

/** What the browser needs to draw the modal — never the correct answer. */
export function pendingFor(sessionId, limit = 3) {
  const rows = []
  for (const [callId, record] of pending) {
    if (record.sessionId !== sessionId) continue
    rows.push({ callId, kind: record.ask.kind, question: record.ask.question, detail: record.ask.detail, options: record.ask.options, multiSelect: record.ask.multiSelect })
    if (rows.length >= limit) break
  }
  return rows
}

export function clearPending() {
  pending.clear()
}

/**
 * Answer a waiting question by call id.
 * @param {{ answer?: (agent: unknown, callId: string, answer: unknown) => unknown } | undefined} userQuestions
 */
export async function answerPending(userQuestions, callId, { selected = [], custom } = {}) {
  const record = pending.get(String(callId))
  if (record === undefined) return { ok: false, error: 'this question is no longer waiting — it was answered or withdrawn' }
  if (typeof userQuestions?.answer !== 'function') return { ok: false, error: 'the question UI cannot be answered from here' }
  try {
    await userQuestions.answer(record.agent, callId, {
      answers: [{ id: record.ask.id, selected: Array.isArray(selected) ? selected : [], ...(custom ? { custom: String(custom) } : {}) }],
    })
  } catch (error) {
    return { ok: false, error: String(error?.message ?? error) }
  }
  pending.delete(String(callId))
  return { ok: true }
}
