/**
 * Reading the 学习 tab's state out of what the teacher actually wrote.
 *
 * The skills ask for a mermaid dependency graph, published figures embedded as
 * `![[viz-….png]]`, and quizzes that check each node — so the tab is derived
 * from the conversation instead of a registration API the teacher must call.
 */

const MERMAID_BLOCK = /```mermaid\s*\n([\s\S]*?)```/g
const FIGURE = /!\[\[([^\]|]+)(?:\|[^\]]*)?\]\]|!\[[^\]]*\]\(([^)]+)\)/g
const ARROW = /(-\.->|==>|-->|---)/g
const SKIP = /^(graph|flowchart|subgraph|end|classDef|class|style|linkStyle|click|direction)\b/

/** @param {string} value */
export function cleanLabel(value) {
  return String(value)
    .replace(/<br\s*\/?>/gi, ' ')
    .replace(/^["']|["']$/g, '')
    .replace(/\s+/g, ' ')
    .trim()
}

/**
 * `graph TD` → `{ nodes: [{id, title}], edges: [{from, to, label?}] }`. Any other
 * diagram kind (sequence, pie, …) → undefined, because it is not a plan.
 * @param {string} text
 */
export function parseGraph(text) {
  if (!/^\s*(graph|flowchart)\b/m.test(text)) return undefined
  const nodes = []
  const index = new Map()
  const edges = []
  const node = (id, label) => {
    if (!id) return undefined
    const known = index.get(id)
    if (known === undefined) {
      const created = { id, title: cleanLabel(label || id) }
      index.set(id, created)
      nodes.push(created)
    } else if (label && known.title === id) {
      known.title = cleanLabel(label)
    }
    return id
  }

  for (const rawLine of text.split('\n')) {
    const line = rawLine.trim()
    if (!line || line.startsWith('%%') || SKIP.test(line)) continue
    const segments = []
    const arrows = []
    let cursor = 0
    ARROW.lastIndex = 0
    let match
    while ((match = ARROW.exec(line)) !== null) {
      segments.push(line.slice(cursor, match.index))
      arrows.push(match[1])
      cursor = match.index + match[0].length
    }
    segments.push(line.slice(cursor))
    // `A -->|because it is denied| B`: the label hangs on the segment AFTER the
    // arrow, so read it before the label-shaped text is stripped.
    const labels = segments.map((segment) => {
      const found = segment.trim().match(/^\|([^|]*)\|/)
      return found === null ? undefined : cleanLabel(found[1])
    })
    const ids = segments.map((segment) => {
      const body = segment.trim().replace(/^\|[^|]*\|/, '').trim()
      const found = body.match(/([A-Za-z0-9_]+)\s*(?:\[([^\]]*)\]|\(([^)]*)\)|\{([^}]*)\})?/)
      if (found === null) return undefined
      return node(found[1], found[2] ?? found[3] ?? found[4])
    })
    for (let i = 0; i < arrows.length; i += 1) {
      const from = ids[i]
      const to = ids[i + 1]
      const label = labels[i + 1]
      if (from !== undefined && to !== undefined) edges.push({ from, to, ...(label ? { label } : {}) })
    }
  }
  return nodes.length > 0 ? { nodes, edges } : undefined
}

/** The largest mermaid graph in a message, if any. */
export function graphIn(text) {
  let best
  MERMAID_BLOCK.lastIndex = 0
  let match
  while ((match = MERMAID_BLOCK.exec(text)) !== null) {
    const graph = parseGraph(match[1])
    if (graph !== undefined && (best === undefined || graph.nodes.length > best.nodes.length)) best = graph
  }
  return best
}

/** Dependency order; a cycle falls back to declaration order rather than hanging. */
export function topoOrder(nodes, edges) {
  const indegree = new Map(nodes.map((node) => [node.id, 0]))
  const out = new Map(nodes.map((node) => [node.id, []]))
  for (const edge of edges) {
    if (!indegree.has(edge.from) || !indegree.has(edge.to)) continue
    indegree.set(edge.to, (indegree.get(edge.to) ?? 0) + 1)
    out.get(edge.from).push(edge.to)
  }
  const queue = nodes.filter((node) => indegree.get(node.id) === 0).map((node) => node.id)
  const order = []
  while (queue.length > 0) {
    const id = queue.shift()
    order.push(id)
    for (const next of out.get(id) ?? []) {
      const left = (indegree.get(next) ?? 1) - 1
      indegree.set(next, left)
      if (left === 0) queue.push(next)
    }
  }
  for (const node of nodes) if (!order.includes(node.id)) order.push(node.id)
  return order
}

/** `viz-tcp-window-1712345678901.png` → `tcp window`. */
export function captionOf(name) {
  return String(name)
    .replace(/^.*[\\/]/, '')
    .replace(/^viz-/, '')
    .replace(/-\d{10,}\./, '.')
    .replace(/\.(png|svg|jpe?g|webp)$/i, '')
    .replace(/[-_]+/g, ' ')
    .trim()
}

/**
 * Figures the teacher embedded: `![[viz-x.png|500]]` is the maker's name and
 * lives in `<cwd>/viz/`, `![](path)` is resolved as written.
 * @param {string} text
 * @param {string} cwd
 */
export function figuresIn(text, cwd) {
  const found = []
  const seen = new Set()
  FIGURE.lastIndex = 0
  let match
  while ((match = FIGURE.exec(text)) !== null) {
    const embedded = match[1]?.trim()
    const linked = match[2]?.trim().replace(/\s+"[^"]*"$/, '')
    const name = embedded ?? linked
    if (!name) continue
    const file = /^([A-Za-z]:[\\/]|[\\/])/.test(name)
      ? name
      : embedded !== undefined
        ? `${cwd.replace(/[\\/]+$/, '')}/viz/${name}`
        : `${cwd.replace(/[\\/]+$/, '')}/${name}`
    if (seen.has(file)) continue
    seen.add(file)
    found.push({ kind: /\.svg$/i.test(name) ? 'svg' : 'mermaid', caption: captionOf(name), file })
  }
  return found
}
