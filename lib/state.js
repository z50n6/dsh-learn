/**
 * Per-session learning state: the dependency graph, the figures the teacher
 * produced, and every quiz answer. Kept in memory for the lifetime of the Host
 * process — the durable record stays in the conversation itself.
 */

/** @type {Map<string, LearnState>} */
const sessions = new Map()

/**
 * @typedef {{ status: 'passed' | 'weak' | 'now' | 'todo' }} NodeState
 * @typedef {{ id: string, title: string, note?: string, status: NodeState['status'] }} LearnNode
 * @typedef {{ from: string, to: string }} LearnEdge
 * @typedef {{ id: string, kind: 'mermaid' | 'svg', caption: string, file: string }} LearnFigure
 * @typedef {{ id: string, question: string, status: 'correct' | 'incorrect' | 'dontKnow',
 *   selected: string[], correct: string[], note?: string, node?: string, at: number }} LearnQuiz
 * @typedef {{ goal: string | null, phase: 'probe' | 'plan' | 'teach' | 'done',
 *   nodes: LearnNode[], edges: LearnEdge[], figures: LearnFigure[], quizzes: LearnQuiz[] }} LearnState
 */

/** @returns {LearnState} */
function emptyState() {
  return { goal: null, phase: 'probe', nodes: [], edges: [], figures: [], quizzes: [] }
}

/** @param {unknown} sessionId @returns {LearnState} */
export function ensureState(sessionId) {
  const key = String(sessionId)
  const found = sessions.get(key)
  if (found !== undefined) return found
  const fresh = emptyState()
  sessions.set(key, fresh)
  return fresh
}

/** @param {unknown} sessionId */
export function readState(sessionId) {
  return sessions.get(String(sessionId)) ?? null
}

/**
 * Register (or re-register) the teaching plan: one goal, its unconditional
 * truths, and the discovery edges between them.
 * @param {unknown} sessionId
 * @param {{ goal?: string | null, phase?: LearnState['phase'], nodes?: LearnNode[], edges?: LearnEdge[] }} plan
 */
export function setRoadmap(sessionId, plan) {
  const state = ensureState(sessionId)
  if (plan.goal !== undefined && plan.goal !== null) state.goal = plan.goal
  if (plan.phase !== undefined) state.phase = plan.phase
  if (plan.nodes !== undefined) {
    state.nodes = plan.nodes.map(node => ({ ...node, status: node.status ?? 'todo' }))
    // Only keep edges whose ends still exist, so a rewritten plan cannot dangle.
    const ids = new Set(state.nodes.map(node => node.id))
    const edges = plan.edges ?? state.edges
    state.edges = edges.filter(edge => ids.has(edge.from) && ids.has(edge.to))
  } else if (plan.edges !== undefined) {
    const ids = new Set(state.nodes.map(node => node.id))
    state.edges = plan.edges.filter(edge => ids.has(edge.from) && ids.has(edge.to))
  }
  return state
}

/** Mark the node currently being taught. @param {unknown} sessionId @param {string | undefined} node */
export function focusNode(sessionId, node) {
  const state = ensureState(sessionId)
  if (node === undefined) return state
  for (const item of state.nodes) {
    if (item.id === node) item.status = 'now'
    else if (item.status === 'now') item.status = 'todo'
  }
  return state
}

/** @param {unknown} sessionId @param {{ kind: 'mermaid' | 'svg', caption: string, file: string }} figure */
export function addFigure(sessionId, figure) {
  const state = ensureState(sessionId)
  // The same picture is often quoted again later in the lesson.
  const known = state.figures.find(item => item.file === figure.file)
  if (known !== undefined) return known
  const id = `f${state.figures.length + 1}`
  state.figures.push({ id, ...figure })
  return state.figures.at(-1)
}

/**
 * Record one answered quiz and fold its verdict into the node it tested.
 * @param {unknown} sessionId
 * @param {Omit<LearnQuiz, 'id' | 'at'>} record
 */
export function addQuiz(sessionId, record) {
  const state = ensureState(sessionId)
  const quiz = { id: `q${state.quizzes.length + 1}`, at: Date.now(), ...record }
  state.quizzes.push(quiz)
  const node = state.nodes.find(item => item.id === quiz.node)
  if (node !== undefined && node.status !== 'now') {
    node.status = quiz.status === 'correct' ? 'passed' : 'weak'
  }
  return quiz
}

/** @param {unknown} sessionId @param {string} figureId */
export function figureOf(sessionId, figureId) {
  const state = readState(sessionId)
  return state?.figures.find(item => item.id === figureId) ?? null
}

// Which preset each session runs, learned from its Session header as events
// arrive. The browser tab is only offered to sessions that run `learn`.
const presets = new Map()

/** @param {unknown} sessionId @param {unknown} preset */
export function rememberPreset(sessionId, preset) {
  if (typeof preset === 'string' && preset !== '') presets.set(String(sessionId), preset)
}

/** @param {unknown} sessionId @returns {string | null} */
export function knownPreset(sessionId) {
  return presets.get(String(sessionId)) ?? null
}
