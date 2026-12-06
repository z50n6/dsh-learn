/**
 * 学习 tab — a `conversation.view` entry that shows the lesson's dependency
 * graph, the figures the makers published, and every quiz answer so far.
 *
 * The Host half (lib/index.js) serves `/dsh-learn/state?session=<id>` and the
 * figure bytes; this half polls the state file and draws it. No build step and
 * no third-party code: React comes from the shell's module loader.
 */
window.__ModuleLoader__.load({
  id: 'dsh-learn',
  factory(require) {
    const React = require('react')
    const h = React.createElement

    const NODE_W = 250
    const NODE_H = 74
    const GAP_X = 94
    const GAP_Y = 88
    const PAD = 12

    const CSS = `
      .lv { height: 100%; padding: 20px 26px 22px; display: flex; flex-direction: column; gap: 16px;
        color: var(--dsw-alias-label-primary); background: var(--dsw-alias-bg-layer-1);
        font: 400 13px/1.55 var(--dsw-font-family, system-ui, -apple-system, "Segoe UI", "PingFang SC", "Microsoft YaHei", sans-serif); }
      .lv * { box-sizing: border-box; }
      .lv-dim { color: var(--dsw-alias-label-tertiary); }
      .lv-head { display: flex; align-items: flex-start; justify-content: space-between; gap: 28px; }
      .lv-kicker { display: flex; align-items: center; gap: 8px; margin: 0 0 6px; font-size: 12px;
        letter-spacing: .06em; color: var(--dsw-alias-label-tertiary); }
      .lv-phase { padding: 2px 8px; border-radius: 999px; font-size: 12px; font-weight: 550;
        background: color-mix(in oklab, var(--dsw-alias-state-business-primary) 13%, transparent);
        color: var(--dsw-alias-state-business-primary); }
      .lv-goal h1 { margin: 0 0 5px; font-size: 20px; font-weight: 650; line-height: 1.25; letter-spacing: -.01em; }
      .lv-sub { margin: 0; font-size: 13px; color: var(--dsw-alias-label-tertiary); }
      .lv-sub b { color: var(--dsw-alias-label-primary); font-weight: 550; }
      .lv-meter { flex: none; width: 170px; text-align: right; }
      .lv-meter-num { color: var(--dsw-alias-label-tertiary); font-variant-numeric: tabular-nums; }
      .lv-meter-num b { font-size: 24px; font-weight: 600; color: var(--dsw-alias-label-primary); letter-spacing: -.02em; }
      .lv-bar { margin: 7px 0 6px; height: 4px; border-radius: 999px; background: var(--dsw-alias-border-l2); overflow: hidden; }
      .lv-bar i { display: block; height: 100%; border-radius: 999px; background: var(--dsw-alias-state-success-primary); }
      .lv-hint { margin: 0; font-size: 12px; line-height: 1.45; color: var(--dsw-alias-label-tertiary); }
      .lv-body { display: flex; gap: 26px; flex: 1; min-height: 0; }
      .lv-scroll { flex: none; overflow: auto; }
      .lv-map { position: relative; }
      .lv-edges { position: absolute; inset: 0; overflow: visible; }
      .lv-edge { fill: none; stroke: var(--dsw-alias-border-l3, #d7d9de); stroke-width: 1.4; }
      .lv-edge.on { stroke: var(--dsw-alias-state-business-primary); stroke-width: 1.8; }
      .lv-node { position: absolute; width: ${NODE_W}px; min-height: ${NODE_H}px; padding: 9px 12px 10px 14px;
        border: 1px solid var(--dsw-alias-border-l2); border-radius: 12px; background: var(--dsw-alias-bg-base); }
      .lv-node::before { content: ""; position: absolute; left: 0; top: 11px; bottom: 11px; width: 2px; border-radius: 2px;
        background: var(--dsw-alias-border-l3, #d7d9de); }
      .lv-node h3 { margin: 0 0 3px; padding-right: 50px; font-size: 13px; font-weight: 550; line-height: 1.35; }
      .lv-node p { margin: 0; font-size: 12px; line-height: 1.45; color: var(--dsw-alias-label-tertiary); }
      .lv-flag { position: absolute; top: 8px; right: 10px; font-size: 12px; font-weight: 600; }
      .lv-node[data-st="passed"] { border-color: color-mix(in oklab, #17603c 32%, var(--dsw-alias-border-l2)); }
      .lv-node[data-st="passed"]::before { background: #17603c; }
      .lv-node[data-st="passed"] .lv-flag { color: #17603c; }
      .lv-node[data-st="now"] { border-color: color-mix(in oklab, var(--dsw-alias-state-business-primary) 50%, var(--dsw-alias-border-l2));
        background: color-mix(in oklab, var(--dsw-alias-state-business-primary) 6%, var(--dsw-alias-bg-base)); }
      .lv-node[data-st="now"]::before { background: var(--dsw-alias-state-business-primary); }
      .lv-node[data-st="now"] .lv-flag { color: var(--dsw-alias-state-business-primary); }
      .lv-node[data-st="weak"] { border-color: color-mix(in oklab, #a35f00 34%, var(--dsw-alias-border-l2)); }
      .lv-node[data-st="weak"]::before { background: #a35f00; }
      .lv-node[data-st="weak"] .lv-flag { color: #a35f00; }
      .lv-legend { display: flex; gap: 16px; padding: 10px 0 0 2px; font-size: 12px; color: var(--dsw-alias-label-tertiary); }
      .lv-legend span { display: inline-flex; align-items: center; gap: 5px; }
      .lv-legend i { width: 7px; height: 7px; border-radius: 999px; background: var(--dsw-alias-border-l3, #d7d9de); }
      .lv-legend i[data-k="ok"] { background: #17603c; }
      .lv-legend i[data-k="now"] { background: var(--dsw-alias-state-business-primary); }
      .lv-legend i[data-k="weak"] { background: #a35f00; }
      .lv-rail { flex: 1; min-width: 240px; display: flex; flex-direction: column; gap: 18px; overflow: auto; }
      .lv-block h2 { display: flex; align-items: baseline; gap: 7px; margin: 0 0 9px; font-size: 12px; font-weight: 600;
        letter-spacing: .04em; color: var(--dsw-alias-label-tertiary); }
      .lv-count { font-size: 12px; font-weight: 500; letter-spacing: 0; color: var(--dsw-alias-label-caption); }
      .lv-shots { display: grid; grid-template-columns: repeat(3, 1fr); gap: 8px; }
      .lv-shot { margin: 0; border: 1px solid var(--dsw-alias-border-l2); border-radius: 10px; overflow: hidden;
        background: var(--dsw-alias-bg-base); cursor: zoom-in; }
      .lv-shot img { display: block; width: 100%; height: 56px; object-fit: contain; background: #fff; }
      .lv-shot figcaption { padding: 6px 7px; font-size: 12px; color: var(--dsw-alias-label-tertiary);
        white-space: nowrap; overflow: hidden; text-overflow: ellipsis; }
      .lv-quiz { list-style: none; margin: 0; padding: 0; border: 1px solid var(--dsw-alias-border-l2);
        border-radius: 12px; background: var(--dsw-alias-bg-base); }
      .lv-quiz li { display: flex; align-items: flex-start; gap: 9px; padding: 9px 11px; border-top: 1px solid var(--dsw-alias-border-l2); }
      .lv-quiz li:first-child { border-top: 0; }
      .lv-q { flex: 1; min-width: 0; font-size: 13px; line-height: 1.45; }
      .lv-q em { display: block; font-style: normal; font-size: 12px; margin-top: 2px; color: var(--dsw-alias-label-tertiary); }
      .lv-mark { flex: none; width: 18px; height: 18px; margin-top: 1px; border-radius: 999px; display: grid;
        place-items: center; font-size: 12px; font-weight: 700; }
      .lv-mark[data-k="ok"] { background: color-mix(in oklab, #17603c 15%, transparent); color: #17603c; }
      .lv-mark[data-k="no"] { background: color-mix(in oklab, #b42318 14%, transparent); color: #b42318; }
      .lv-mark[data-k="dk"] { background: var(--dsw-alias-bg-layer-2); color: var(--dsw-alias-label-tertiary); }
      .lv-empty { flex: 1; display: flex; align-items: center; justify-content: center; flex-direction: column;
        gap: 10px; text-align: center; }
      .lv-empty h2 { margin: 0; font-size: 16px; font-weight: 600; }
      .lv-empty p { margin: 0; max-width: 34em; font-size: 13px; line-height: 1.65; color: var(--dsw-alias-label-tertiary); }
    `

    function useLearnState(sessionId) {
      const [state, setState] = React.useState(undefined)
      React.useEffect(() => {
        if (!sessionId) return undefined
        let stopped = false
        let timer
        const url = `/dsh-learn/state?session=${encodeURIComponent(sessionId)}`
        const tick = async () => {
          try {
            const response = await fetch(url, { cache: 'no-store' })
            const body = await response.json()
            if (!stopped) setState(body?.state ?? null)
          } catch {
            if (!stopped) setState((previous) => previous === undefined ? null : previous)
          }
          if (!stopped) timer = setTimeout(tick, 2000)
        }
        tick()
        return () => { stopped = true; clearTimeout(timer) }
      }, [sessionId])
      return state
    }

    /** Longest-path depth per node; cycles fall back to column 0. */
    function layout(nodes, edges) {
      const known = new Set(nodes.map((node) => node.id))
      const parents = new Map(nodes.map((node) => [node.id, []]))
      for (const edge of edges) {
        if (known.has(edge.from) && known.has(edge.to)) parents.get(edge.to).push(edge.from)
      }
      const depth = new Map()
      const visit = (id, seen) => {
        if (depth.has(id)) return depth.get(id)
        if (seen.has(id)) return 0
        seen.add(id)
        const above = parents.get(id) ?? []
        const value = above.length === 0 ? 0 : Math.max(...above.map((parent) => visit(parent, seen) + 1))
        depth.set(id, value)
        return value
      }
      for (const node of nodes) visit(node.id, new Set())
      const rows = new Map()
      for (const node of nodes) {
        const column = depth.get(node.id) ?? 0
        if (!rows.has(column)) rows.set(column, [])
        rows.get(column).push(node)
      }
      const placed = new Map()
      let columns = 0
      let deepest = 0
      for (const [column, members] of rows) {
        columns = Math.max(columns, column + 1)
        deepest = Math.max(deepest, members.length)
        members.forEach((node, index) => {
          placed.set(node.id, {
            x: PAD + column * (NODE_W + GAP_X),
            y: PAD + index * (NODE_H + GAP_Y),
            column,
          })
        })
      }
      return {
        placed,
        width: PAD * 2 + columns * NODE_W + Math.max(0, columns - 1) * GAP_X,
        height: PAD * 2 + deepest * NODE_H + Math.max(0, deepest - 1) * GAP_Y,
      }
    }

    function edgePath(from, to) {
      const x1 = from.x + NODE_W / 2
      const y1 = from.y + NODE_H
      const x2 = to.x + NODE_W / 2
      const y2 = to.y
      const mid = (y1 + y2) / 2
      return `M${x1} ${y1} C${x1} ${mid}, ${x2} ${mid}, ${x2} ${y2 - 6}`
    }

    const PHASES = { probe: '探边界', plan: '定计划', teach: '教学', done: '已收口' }

    function Roadmap({ state, sessionId }) {
      const { placed, width, height } = layout(state.nodes, state.edges)
      const now = state.nodes.find((node) => node.status === 'now')
      return h('div', { className: 'lv-scroll' },
        h('div', { className: 'lv-map', style: { width, height } },
          h('svg', { className: 'lv-edges', viewBox: `0 0 ${width} ${height}`, 'aria-hidden': true },
            h('defs', null,
              h('marker', {
                id: 'lv-arrow', viewBox: '0 0 8 8', refX: 7, refY: 4,
                markerWidth: 7, markerHeight: 7, orient: 'auto',
              }, h('path', { d: 'M0 0.6 L7 4 L0 7.4 z', fill: 'currentColor' }))),
            h('g', { color: 'var(--dsw-alias-border-l3, #d7d9de)' },
              state.edges.map((edge) => {
                const from = placed.get(edge.from)
                const to = placed.get(edge.to)
                if (!from || !to) return null
                const on = now !== undefined && (now.id === edge.from || now.id === edge.to)
                return h('path', {
                  key: `${edge.from}-${edge.to}`,
                  className: on ? 'lv-edge on' : 'lv-edge',
                  d: edgePath(from, to),
                  markerEnd: 'url(#lv-arrow)',
                })
              }))),
          state.nodes.map((node) => {
            const at = placed.get(node.id) ?? { x: 0, y: 0 }
            const flag = node.status === 'passed' ? '已通过' : node.status === 'now' ? '在讲' : node.status === 'weak' ? '要再讲' : null
            return h('article', {
              key: node.id,
              className: 'lv-node',
              'data-st': node.status,
              style: { left: at.x, top: at.y },
            },
            flag === null ? null : h('span', { className: 'lv-flag' }, flag),
            h('h3', null, node.title),
            node.note ? h('p', null, node.note) : null)
          })),
        h('div', { className: 'lv-legend' },
          h('span', null, h('i', { 'data-k': 'ok' }), '已通过'),
          h('span', null, h('i', { 'data-k': 'now' }), '在讲'),
          h('span', null, h('i', { 'data-k': 'weak' }), '要再讲'),
          h('span', null, h('i', null), '没讲')))
    }

    function Rail({ state, sessionId }) {
      const figureUrl = (id) => `/dsh-learn/figure/${encodeURIComponent(sessionId)}/${encodeURIComponent(id)}`
      const quizzes = state.quizzes.slice().reverse()
      return h('aside', { className: 'lv-rail' },
        h('section', { className: 'lv-block' },
          h('h2', null, '图 ', h('span', { className: 'lv-count' }, `${state.figures.length} 张`)),
          state.figures.length === 0
            ? h('p', { className: 'lv-hint' }, '讲解里还没有用到图。需要时教师会派作图子代理。')
            : h('div', { className: 'lv-shots' },
              state.figures.slice().reverse().map((figure) => h('figure', { key: figure.id, className: 'lv-shot' },
                h('img', { src: figureUrl(figure.id), alt: figure.caption, loading: 'lazy' }),
                h('figcaption', { title: figure.caption }, figure.caption))))),
        h('section', { className: 'lv-block' },
          h('h2', null, '问答记录 ', h('span', { className: 'lv-count' }, `${state.quizzes.length} 道`)),
          quizzes.length === 0
            ? h('p', { className: 'lv-hint' }, '还没考过。教师会用 quiz 确认你真的懂了，而不是觉得自己懂了。')
            : h('ul', { className: 'lv-quiz' },
              quizzes.map((quiz) => {
                const mark = quiz.status === 'correct'
                  ? { kind: 'ok', glyph: '✓' }
                  : quiz.status === 'incorrect' ? { kind: 'no', glyph: '✗' } : { kind: 'dk', glyph: '?' }
                const detail = quiz.status === 'correct'
                  ? `答对${quiz.note ? ` · ${quiz.note}` : ''}`
                  : quiz.status === 'incorrect'
                    ? `选了「${quiz.selected.join('、')}」· 正确是「${quiz.correct.join('、')}」${quiz.note ? ` · ${quiz.note}` : ''}`
                    : `不知道 · 记忆缺口${quiz.note ? ` · ${quiz.note}` : ''}`
                return h('li', { key: quiz.id },
                  h('span', { className: 'lv-mark', 'data-k': mark.kind }, mark.glyph),
                  h('div', { className: 'lv-q' }, quiz.question, h('em', null, detail)))
              }))))
    }

    function LearnTabView(props) {
      const sessionId = props.sessionId
      const state = useLearnState(sessionId)
      React.useEffect(() => {
        if (document.getElementById('dsh-learn-style') !== null) return undefined
        const style = document.createElement('style')
        style.id = 'dsh-learn-style'
        style.textContent = CSS
        document.head.appendChild(style)
        return undefined
      }, [])

      const nodes = state?.nodes ?? []
      const total = nodes.length
      const passed = nodes.filter((node) => node.status === 'passed').length
      const now = nodes.find((node) => node.status === 'now')
      const ratio = total === 0 ? 0 : Math.round((passed / total) * 100)

      return h('div', { className: 'lv' },
        h('header', { className: 'lv-head' },
          h('div', { className: 'lv-goal' },
            h('p', { className: 'lv-kicker' }, '学习模式 · 依赖图',
              state?.phase ? h('span', { className: 'lv-phase' }, PHASES[state.phase] ?? state.phase) : null),
            h('h1', null, state?.goal ?? '这个会话还没有学习计划'),
            total === 0
              ? null
              : h('p', { className: 'lv-sub' },
                `${total} 个无条件真理，${passed} 个已通过`,
                now ? ` · 正在讲「${now.title}」` : '')),
          total === 0 ? null : h('div', { className: 'lv-meter' },
            h('p', { className: 'lv-meter-num' }, h('b', null, String(passed)), ` / ${total} 节点`),
            h('div', { className: 'lv-bar' }, h('i', { style: { width: `${ratio}%` } })),
            h('p', { className: 'lv-hint' }, '每个节点过一道 quiz 才算懂'))),
        total === 0
          ? h('div', { className: 'lv-empty' },
            h('h2', null, '还没开始学'),
            h('p', null, '在「对话」里问一个问题，教师会先探你的理解边缘、给出计划，然后把依赖图登记到这里。图、问答都会随讲解自动长出来。'))
          : h('div', { className: 'lv-body' },
            h(Roadmap, { state, sessionId }),
            h(Rail, { state, sessionId })),
      )
    }

    return {
      inject: ['slots'],
      apply(ctx) {
        ctx.slots.inject('conversation.view', () => ctx.slots.register({
          name: 'conversation.view',
          id: 'learn',
          order: 20,
          label: () => '学习',
          inject: (sessionId) => ({ sessionId }),
        }, LearnTabView))
      },
    }
  },
})
