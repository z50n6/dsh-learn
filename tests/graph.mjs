/**
 * The 学习 tab reads the teacher's own output, so these parsers decide what the
 * tab shows. Mermaid in, graph out; embeds in, figure paths out.
 */

import assert from 'node:assert/strict'

import { captionOf, figuresIn, graphIn, parseGraph, topoOrder } from '../lib/graph.js'

// ---- mermaid → nodes and edges ----------------------------------------
{
  const graph = parseGraph(
    ['graph TD', '  a[ACKs] --> b[Window]', '  b -->|why| c[Congestion]', '  c -.-> d[Pacing]'].join('\n'),
  )
  assert.deepEqual(graph.nodes.map((node) => node.title), ['ACKs', 'Window', 'Congestion', 'Pacing'])
  assert.deepEqual(graph.edges, [
    { from: 'a', to: 'b' },
    { from: 'b', to: 'c', label: 'why' },
    { from: 'c', to: 'd' },
  ])
}

// ---- shapes, <br/>, unlabelled ids, chains ----------------------------
{
  const graph = parseGraph(['flowchart LR', '  A(round) --> B{decision<br/>with break}', '  B ==> C'].join('\n'))
  assert.equal(graph.nodes.find((node) => node.id === 'B').title, 'decision with break')
  assert.deepEqual(graph.edges.map((edge) => `${edge.from}>${edge.to}`), ['A>B', 'B>C'])
}

// ---- only a plan counts ------------------------------------------------
assert.equal(parseGraph('sequenceDiagram\n  A->>B: hi'), undefined)
assert.equal(parseGraph('graph TD'), undefined)
assert.equal(graphIn('no diagram here'), undefined)
assert.equal(graphIn('```js\nconst a = 1\n```'), undefined)

// The biggest graph in a message wins (teachers sometimes recap in a small one).
{
  const message = ['```mermaid', 'graph TD', '  a --> b', '```', '', '```mermaid', 'graph TD', '  x --> y --> z', '```'].join('\n')
  assert.equal(graphIn(message).nodes.length, 3)
}

// ---- dependency order --------------------------------------------------
{
  const nodes = [{ id: 'c' }, { id: 'b' }, { id: 'a' }]
  const edges = [
    { from: 'a', to: 'b' },
    { from: 'b', to: 'c' },
  ]
  assert.deepEqual(topoOrder(nodes, edges), ['a', 'b', 'c'])
  // A cycle falls back to declaration order instead of hanging.
  assert.deepEqual(topoOrder([{ id: 'x' }, { id: 'y' }], [{ from: 'x', to: 'y' }, { from: 'y', to: 'x' }]), ['x', 'y'])
}

// ---- embedded figures --------------------------------------------------
{
  const figures = figuresIn('Picture: ![[viz-tcp-window-1712345678901.png|500]]', 'D:/lesson')
  assert.equal(figures.length, 1)
  assert.equal(figures[0].file, 'D:/lesson/viz/viz-tcp-window-1712345678901.png')
  assert.equal(figures[0].caption, 'tcp window')

  const linked = figuresIn('![window](viz/window.png)', 'D:/lesson')
  assert.equal(linked[0].file, 'D:/lesson/viz/window.png')
  assert.equal(linked[0].kind, 'mermaid')
  assert.equal(figuresIn('![](abs.svg)', 'D:/lesson')[0].kind, 'svg')

  // The same picture quoted twice is one figure.
  assert.equal(figuresIn('![[viz-a-1.png]] and ![[viz-a-1.png]]', 'D:/l').length, 1)
  assert.equal(captionOf('viz-window-vs-inflight-1712345678.png'), 'window vs inflight')
}

console.log('graph checks passed')
