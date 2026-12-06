/**
 * 学习 tab + the question modal.
 *
 * Two surfaces, both fed by the host half (lib/index.js):
 *   学习   (`conversation.view`)          — the dependency path, the figures, the quiz history
 *   modal  (`conversation.composer.dock`) — a waiting question, so answering never
 *                                          means scrolling back to the tool card
 *
 * Everything polls `/dsh-learn/*`; no build step, no third-party code — React
 * comes from the shell's module loader.
 */
window.__ModuleLoader__.load({
  id: 'dsh-learn',
  factory(require) {
    const React = require('react')
    const h = React.createElement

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
      .lv h1 { margin: 0 0 5px; font-size: 20px; font-weight: 650; line-height: 1.3; letter-spacing: -.01em; }
      .lv-sub { margin: 0; font-size: 13px; color: var(--dsw-alias-label-tertiary); }
      .lv-sub b { color: var(--dsw-alias-label-primary); font-weight: 550; }
      .lv-meter { flex: none; width: 188px; text-align: right; }
      .lv-meter-num { font-size: 12px; color: var(--dsw-alias-label-tertiary); font-variant-numeric: tabular-nums; }
      .lv-meter-num b { font-size: 22px; font-weight: 600; color: var(--dsw-alias-label-primary); }
      .lv-bar { margin: 6px 0 5px; height: 4px; border-radius: 999px; background: var(--dsw-alias-border-l2); overflow: hidden; }
      .lv-bar i { display: block; height: 100%; background: var(--dsw-alias-state-success-primary); border-radius: 999px; }
      .lv-hint { margin: 0; font-size: 12px; line-height: 1.4; color: var(--dsw-alias-label-tertiary); }

      /* pi draws a tool call as one line — the name, then what the call is about.
         These two rows keep that shape inside the DSH transcript. */
      .lv-tool { display: flex; flex-direction: column; gap: 8px; margin: 6px 0; padding: 10px 12px;
        border-radius: 10px; font-size: 13px; background: var(--dsw-alias-bg-layer-2, #f7f8fa);
        border: 1px solid var(--dsw-alias-border-l1, #e6e8ec); }
      .lv-tool.failed { border-color: #c4392f; }
      .lv-tool.yes { border-left: 3px solid #1f7a4d; }
      .lv-tool.no { border-left: 3px solid #c4392f; }
      .lv-tool.idle { border-left: 3px solid #b9bdc4; }
      .lv-tool-head { display: flex; align-items: center; flex-wrap: wrap; gap: 8px; }
      .lv-tool-name { padding: 1px 6px; border-radius: 5px; font: 500 11px/1.6 var(--dsw-font-mono, ui-monospace, monospace);
        letter-spacing: .02em; color: var(--dsw-alias-label-secondary, #5f636b);
        background: var(--dsw-alias-bg-layer-1, #fff); border: 1px solid var(--dsw-alias-border-l1, #e6e8ec); }
      .lv-tool-q { flex: 1 1 240px; min-width: 0; color: var(--dsw-alias-label-primary, #1f2328); font-weight: 550; line-height: 1.5; }
      .lv-tool-tag { font-size: 12px; color: var(--dsw-alias-label-tertiary, #6b7078); }
      .lv-tool-verdict { margin-left: auto; padding: 1px 8px; border-radius: 999px; font-size: 12px; font-weight: 600; }
      .lv-tool-verdict.yes { color: #fff; background: #1f7a4d; }
      .lv-tool-verdict.no { color: #fff; background: #c4392f; }
      .lv-tool-verdict.idle { color: #fff; background: #8a8f98; }
      .lv-tool-opts { display: flex; flex-direction: column; gap: 3px; }
      .lv-tool-opt { display: flex; gap: 8px; padding: 3px 8px; border-radius: 7px; line-height: 1.55;
        color: var(--dsw-alias-label-tertiary, #6b7078); }
      .lv-tool-opt .no { width: 14px; flex: none; text-align: right; font-variant-numeric: tabular-nums; opacity: .7; }
      .lv-tool-opt.yes { color: #14532d; background: #e3f3ea; font-weight: 550; }
      .lv-tool-opt.no-pick { color: #8f2018; background: #fdeceb; }
      .lv-tool-note { font-size: 12.5px; line-height: 1.6; color: var(--dsw-alias-label-secondary, #5f636b); }
      .lv-tool-more { align-self: flex-start; padding: 0; border: 0; background: none; cursor: pointer;
        font-size: 12px; color: var(--dsw-alias-label-tertiary, #6b7078); text-decoration: underline dotted; }
      .lv-tool-more:hover { color: var(--dsw-alias-label-primary, #1f2328); }

      .lv-body { flex: 1; min-height: 0; display: grid; grid-template-columns: minmax(0, 1fr) 336px; gap: 22px; }
      .lv-path { min-height: 0; overflow: auto; padding: 2px 4px 4px 2px; }
      .lv-up { display: flex; align-items: center; gap: 10px; margin-bottom: 4px; font-size: 12px;
        color: var(--dsw-alias-label-tertiary); }
      .lv-up i { width: 9px; height: 9px; border-radius: 50%; background: var(--dsw-alias-border-l2); }
      .lv-step { display: grid; grid-template-columns: 22px minmax(0, 1fr); column-gap: 12px; }
      .lv-gut { position: relative; }
      .lv-gut::before { content: ""; position: absolute; left: 10px; top: 0; bottom: 0; width: 1px;
        background: var(--dsw-alias-border-l2); }
      .lv-step:first-of-type .lv-gut::before { top: 14px; }
      .lv-step:last-of-type .lv-gut::before { bottom: calc(100% - 16px); }
      .lv-gut i { position: absolute; left: 5px; top: 10px; width: 11px; height: 11px; border-radius: 50%;
        background: var(--dsw-alias-bg-layer-1); border: 2px solid var(--dsw-alias-border-l2); }
      .lv-step[data-st="passed"] .lv-gut i { background: #17603c; border-color: #17603c; }
      .lv-step[data-st="now"] .lv-gut i { background: var(--dsw-alias-state-business-primary);
        border-color: var(--dsw-alias-state-business-primary);
        box-shadow: 0 0 0 3px color-mix(in oklab, var(--dsw-alias-state-business-primary) 22%, transparent); }
      .lv-step[data-st="weak"] .lv-gut i { background: #8a4b00; border-color: #8a4b00; }
      .lv-pill { display: flex; align-items: flex-start; gap: 10px; padding: 10px 12px;
        border: 1px solid var(--dsw-alias-border-l2); border-radius: 11px; background: var(--dsw-alias-bg-base); }
      .lv-step[data-st="now"] .lv-pill { border-color: color-mix(in oklab, var(--dsw-alias-state-business-primary) 55%, transparent);
        background: color-mix(in oklab, var(--dsw-alias-state-business-primary) 7%, var(--dsw-alias-bg-base)); }
      .lv-step[data-st="passed"] .lv-pill { background: color-mix(in oklab, #17603c 8%, var(--dsw-alias-bg-base));
        border-color: color-mix(in oklab, #17603c 28%, var(--dsw-alias-border-l2)); }
      .lv-step[data-st="weak"] .lv-pill { background: color-mix(in oklab, #8a4b00 9%, var(--dsw-alias-bg-base));
        border-color: color-mix(in oklab, #8a4b00 30%, var(--dsw-alias-border-l2)); }
      .lv-pill h3 { margin: 0 0 2px; font-size: 13px; font-weight: 550; line-height: 1.4; }
      .lv-pill p { margin: 0; font-size: 12px; line-height: 1.45; color: var(--dsw-alias-label-tertiary); }
      .lv-tag { flex: none; margin-left: auto; font-size: 12px; color: var(--dsw-alias-label-tertiary); white-space: nowrap; }
      .lv-step[data-st="now"] .lv-tag { color: var(--dsw-alias-state-business-primary); font-weight: 550; }
      .lv-step[data-st="weak"] .lv-tag { color: #8a4b00; }
      .lv-why { display: flex; align-items: center; gap: 8px; margin: 6px 0 6px 34px; font-size: 12px;
        color: var(--dsw-alias-label-tertiary); }
      .lv-why::before { content: "↳"; color: var(--dsw-alias-label-caption); }
      .lv-ghost { display: flex; align-items: center; gap: 10px; margin: 0 0 2px; padding: 8px 12px;
        border: 1px dashed var(--dsw-alias-border-l2); border-radius: 11px; font-size: 13px;
        color: var(--dsw-alias-label-secondary); }
      .lv-ghost span { font-size: 12px; color: var(--dsw-alias-label-tertiary); margin-left: auto; }
      .lv-legend { display: flex; gap: 18px; margin-top: 14px; padding-top: 12px;
        border-top: 1px solid var(--dsw-alias-border-l2); font-size: 12px; color: var(--dsw-alias-label-tertiary); }
      .lv-legend span { display: flex; align-items: center; gap: 6px; }
      .lv-legend i { width: 8px; height: 8px; border-radius: 50%; background: var(--dsw-alias-border-l2); }
      .lv-legend i[data-k="ok"] { background: #17603c; }
      .lv-legend i[data-k="now"] { background: var(--dsw-alias-state-business-primary); }
      .lv-legend i[data-k="weak"] { background: #8a4b00; }

      .lv-rail { min-height: 0; display: flex; flex-direction: column; gap: 16px; overflow: auto; }
      .lv-block h2 { display: flex; align-items: baseline; gap: 8px; margin: 0 0 9px; font-size: 13px; font-weight: 600; }
      .lv-count { font-size: 12px; font-weight: 400; color: var(--dsw-alias-label-tertiary); }
      .lv-figs { display: flex; flex-direction: column; gap: 8px; }
      .lv-fig { margin: 0; }
      .lv-thumb { width: 100%; height: 104px; border: 1px solid var(--dsw-alias-border-l2); border-radius: 10px;
        overflow: hidden; background: #fff; }
      .lv-thumb img { display: block; width: 100%; height: 100%; object-fit: contain; }
      .lv-fig figcaption { display: flex; justify-content: space-between; gap: 8px; margin-top: 5px; font-size: 12px;
        color: var(--dsw-alias-label-secondary); }
      .lv-kind { flex: none; color: var(--dsw-alias-label-tertiary); }
      .lv-quiz { list-style: none; margin: 0; padding: 0; display: flex; flex-direction: column; gap: 9px; }
      .lv-quiz li { display: flex; gap: 9px; min-width: 0; }
      .lv-q { min-width: 0; font-size: 13px; line-height: 1.4; overflow: hidden; }
      .lv-q em { display: block; margin-top: 2px; font-size: 12px; font-style: normal;
        color: var(--dsw-alias-label-tertiary); overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
      .lv-mark { flex: none; width: 19px; height: 19px; margin-top: 1px; display: grid; place-items: center;
        border-radius: 50%; font-size: 12px; font-weight: 700; background: var(--dsw-alias-bg-layer-2);
        color: var(--dsw-alias-label-tertiary); }
      .lv-mark[data-k="ok"] { background: color-mix(in oklab, #17603c 14%, transparent); color: #17603c; }
      .lv-mark[data-k="no"] { background: color-mix(in oklab, #b42318 13%, transparent); color: #a32a1e; }
      .lv-pad { padding: 12px; border: 1px dashed var(--dsw-alias-border-l2); border-radius: 10px;
        font-size: 12px; color: var(--dsw-alias-label-tertiary); margin: 0; }

      .lv-empty { flex: 1; min-height: 0; display: grid; grid-template-columns: minmax(0, 1fr) 336px; gap: 22px; }
      .lv-empty-card { border: 1px dashed var(--dsw-alias-border-l2); border-radius: 14px; padding: 30px 30px 26px;
        display: flex; flex-direction: column; justify-content: center; gap: 10px; }
      .lv-empty-card h2 { margin: 0; font-size: 16px; font-weight: 600; }
      .lv-empty-card p { margin: 0; max-width: 42em; font-size: 13px; color: var(--dsw-alias-label-tertiary); }
      .lv-empty-card ol { margin: 8px 0 0; padding-left: 20px; font-size: 13px;
        color: var(--dsw-alias-label-secondary); display: flex; flex-direction: column; gap: 4px; }

      .lv-layer { position: fixed; inset: 0; display: grid; place-items: center; z-index: 60;
        background: rgba(12,14,18,.44); }
      .lv-modal { width: 560px; max-width: calc(100vw - 48px); padding: 22px 24px 18px; border-radius: 16px;
        background: var(--dsw-alias-bg-layer-1); border: 1px solid var(--dsw-alias-border-l2);
        box-shadow: 0 24px 60px rgba(0,0,0,.28); }
      .lv-modal-top { display: flex; align-items: center; justify-content: space-between; margin-bottom: 10px;
        font-size: 12px; color: var(--dsw-alias-label-tertiary); }
      .lv-dots { display: flex; gap: 4px; }
      .lv-dots i { width: 6px; height: 6px; border-radius: 50%; background: var(--dsw-alias-border-l2); }
      .lv-dots i[data-on="1"] { background: var(--dsw-alias-state-business-primary); }
      .lv-modal h2 { margin: 0 0 4px; font-size: 17px; font-weight: 600; line-height: 1.35; }
      .lv-detail { margin: 0 0 14px; font-size: 13px; color: var(--dsw-alias-label-tertiary); }
      .lv-opts { display: flex; flex-direction: column; gap: 9px; margin: 0 0 14px; }
      .lv-opt { display: flex; align-items: flex-start; gap: 11px; padding: 11px 13px; text-align: left;
        border: 1px solid var(--dsw-alias-border-l2); border-radius: 11px; background: var(--dsw-alias-bg-base);
        font: inherit; font-size: 13px; color: inherit; cursor: pointer; }
      .lv-opt b { flex: none; width: 21px; height: 21px; border-radius: 6px; display: grid; place-items: center;
        background: var(--dsw-alias-bg-layer-2); font-size: 12px; font-weight: 600;
        color: var(--dsw-alias-label-secondary); }
      .lv-opt em { display: block; margin-top: 2px; font-size: 12px; font-style: normal;
        color: var(--dsw-alias-label-tertiary); }
      .lv-opt[data-on="1"] { border-color: var(--dsw-alias-state-business-primary);
        background: color-mix(in oklab, var(--dsw-alias-state-business-primary) 7%, var(--dsw-alias-bg-base)); }
      .lv-opt[data-on="1"] b { background: var(--dsw-alias-state-business-primary); color: #fff; }
      .lv-note { width: 100%; margin: 0 0 14px; padding: 9px 11px; border-radius: 10px; font: inherit; font-size: 13px;
        border: 1px solid var(--dsw-alias-border-l2); background: var(--dsw-alias-bg-base); color: inherit; }
      .lv-modal-foot { display: flex; align-items: center; justify-content: space-between; gap: 12px;
        padding-top: 12px; border-top: 1px solid var(--dsw-alias-border-l2); }
      .lv-modal-foot p { margin: 0; font-size: 12px; color: var(--dsw-alias-label-tertiary); }
      .lv-acts { display: flex; gap: 8px; }
      .lv-btn { padding: 7px 16px; border-radius: 9px; border: 1px solid var(--dsw-alias-border-l2);
        background: var(--dsw-alias-bg-base); font: inherit; font-size: 13px; color: inherit; cursor: pointer; }
      .lv-btn.primary { border-color: var(--dsw-alias-btn); background: var(--dsw-alias-btn);
        color: var(--dsw-alias-btn-fg); font-weight: 550; }
      .lv-btn[disabled] { opacity: .55; cursor: default; }
      .lv-err { margin: 0 0 10px; font-size: 12px; color: #a32a1e; }
    `

    const PHASES = { probe: '探边界', plan: '定计划', teach: '教学', done: '已收口' }
    const DONT_KNOW = "I don't know"

    /** Poll one JSON endpoint until the component goes away. */
    function usePoll(url, interval) {
      const [body, setBody] = React.useState(undefined)
      React.useEffect(() => {
        if (!url) return undefined
        let stopped = false
        let timer
        const tick = async () => {
          try {
            const response = await fetch(url, { cache: 'no-store' })
            const parsed = response.ok ? await response.json() : null
            if (!stopped) setBody(parsed)
          } catch {
            // Host unreachable: keep the last good body.
          }
          if (!stopped) timer = setTimeout(tick, interval)
        }
        tick()
        return () => { stopped = true; clearTimeout(timer) }
      }, [url, interval])
      return body
    }

    /** Install once at load: tool rows render outside the tab, so they cannot rely
     *  on a component's effect to bring the stylesheet in. */
    function installStyles() {
      if (document.getElementById('dsh-learn-style') !== null) return
      const style = document.createElement('style')
      style.id = 'dsh-learn-style'
      style.textContent = CSS
      document.head.appendChild(style)
    }

    function useStyles() {
      React.useEffect(() => {
        installStyles()
      }, [])
    }

    const STATUS_TAG = { passed: '已通过', now: '在讲', weak: '要再讲' }

    /** Why the next node follows from this one — the teacher's own edge label. */
    function labelInto(edges, fromId) {
      const edge = edges.find((candidate) => candidate.from === fromId && candidate.label)
      return edge?.label
    }

    function Path({ state }) {
      const nodes = state.nodes ?? []
      const edges = state.edges ?? []
      return h('section', { className: 'lv-path' },
        h('div', { className: 'lv-up' }, h('i', null), '从这里开始'),
        nodes.map((node, index) => {
          const next = nodes[index + 1]
          const why = next === undefined ? undefined : labelInto(edges, node.id) && edges.some((edge) => edge.from === node.id && edge.to === next.id)
            ? labelInto(edges, node.id)
            : undefined
          const status = node.status ?? 'todo'
          return h(React.Fragment, { key: node.id },
            h('div', { className: 'lv-step', 'data-st': status },
              h('div', { className: 'lv-gut' }, h('i', null)),
              status === 'todo'
                ? h('p', { className: 'lv-ghost' }, node.title, h('span', null, '待讲'))
                : h('div', { className: 'lv-pill' },
                  h('div', null,
                    h('h3', null, node.title),
                    node.note ? h('p', null, node.note) : null),
                  h('span', { className: 'lv-tag' }, STATUS_TAG[status] ?? ''))),
            why === undefined ? null : h('p', { className: 'lv-why' }, why))
        }),
        h('div', { className: 'lv-legend' },
          h('span', null, h('i', { 'data-k': 'ok' }), '已通过'),
          h('span', null, h('i', { 'data-k': 'now' }), '在讲'),
          h('span', null, h('i', { 'data-k': 'weak' }), '要再讲'),
          h('span', null, h('i', null), '未讲')))
    }

    function Rail({ state, sessionId }) {
      const figureUrl = (id) => `/dsh-learn/figure/${encodeURIComponent(sessionId)}/${encodeURIComponent(id)}`
      const quizzes = (state.quizzes ?? []).slice().reverse()
      const figures = (state.figures ?? []).slice().reverse()
      return h('aside', { className: 'lv-rail' },
        h('section', { className: 'lv-block' },
          h('h2', null, '图 ', h('span', { className: 'lv-count' }, `${figures.length} 张`)),
          figures.length === 0
            ? h('p', { className: 'lv-pad' }, '讲到说不清的地方，会自动画一张图放在这里。')
            : h('div', { className: 'lv-figs' },
              figures.map((figure) => h('figure', { key: figure.id, className: 'lv-fig' },
                h('div', { className: 'lv-thumb' },
                  h('img', { src: figureUrl(figure.id), alt: figure.caption, loading: 'lazy' })),
                h('figcaption', null, h('span', null, figure.caption), h('span', { className: 'lv-kind' }, figure.kind === 'svg' ? 'SVG' : 'Mermaid')))))),
        h('section', { className: 'lv-block' },
          h('h2', null, '问答记录 ', h('span', { className: 'lv-count' }, `${quizzes.length} 道`)),
          quizzes.length === 0
            ? h('p', { className: 'lv-pad' }, '每次答题都会记在这里：✓ 答对、✗ 答错、? 不知道。')
            : h('ul', { className: 'lv-quiz' },
              quizzes.map((quiz) => {
                const mark = quiz.status === 'correct'
                  ? { kind: 'ok', glyph: '✓' }
                  : quiz.status === 'incorrect' ? { kind: 'no', glyph: '✗' } : { kind: 'dk', glyph: '?' }
                const detail = quiz.status === 'correct'
                  ? `答对${quiz.note ? ` · ${quiz.note}` : ''}`
                  : quiz.status === 'incorrect'
                    ? `选了「${(quiz.selected ?? []).join('、')}」${quiz.note ? ` · ${quiz.note}` : ''}`
                    : `不知道${quiz.note ? ` · ${quiz.note}` : ''}`
                return h('li', { key: quiz.id },
                  h('span', { className: 'lv-mark', 'data-k': mark.kind }, mark.glyph),
                  h('div', { className: 'lv-q' }, quiz.question, h('em', null, detail)))
              }))))
    }

    function Empty() {
      return h('div', { className: 'lv-empty' },
        h('div', { className: 'lv-empty-card' },
          h('h2', null, '这里会长出一张依赖图'),
          h('p', null, '还没开始学。在对话里问一个问题，教师会先探你的理解边缘、给出计划，然后把依赖图送到这里——每个节点是一条无条件真理，每条箭头是「我本可以怎么自己发现它」。'),
          h('ol', null,
            h('li', null, '先答两三道探底题（不知道也可以）'),
            h('li', null, '教师给计划：一张 mermaid 依赖图'),
            h('li', null, '逐节点讲解，每个节点都测一次'))),
        h('aside', { className: 'lv-rail' },
          h('section', { className: 'lv-block' },
            h('h2', null, '图 ', h('span', { className: 'lv-count' }, '0 张')),
            h('p', { className: 'lv-pad' }, '讲到说不清的地方，会自动画一张图放在这里。')),
          h('section', { className: 'lv-block' },
            h('h2', null, '问答记录 ', h('span', { className: 'lv-count' }, '0 道')),
            h('p', { className: 'lv-pad' }, '每次答题都会记在这里：✓ 答对、✗ 答错、? 不知道。'))))
    }

    function LearnTabView(props) {
      const sessionId = props.sessionId
      useStyles()
      const body = usePoll(sessionId ? `/dsh-learn/state?session=${encodeURIComponent(String(sessionId))}` : null, 2000)
      const state = body?.state ?? null

      if (state === null || (state.nodes ?? []).length === 0) {
        return h('div', { className: 'lv' },
          h('header', { className: 'lv-head' },
            h('div', null,
              h('p', { className: 'lv-kicker' }, '学习模式 · 依赖图',
                state?.phase ? h('span', { className: 'lv-phase' }, PHASES[state.phase] ?? state.phase) : null),
              h('h1', null, state?.goal ?? '这个会话还没有学习计划'))),
          h(Empty))
      }

      const nodes = state.nodes ?? []
      const total = nodes.length
      const passed = nodes.filter((node) => node.status === 'passed').length
      const now = nodes.find((node) => node.status === 'now')
      const ratio = total === 0 ? 0 : Math.round((passed / total) * 100)

      return h('div', { className: 'lv' },
        h('header', { className: 'lv-head' },
          h('div', null,
            h('p', { className: 'lv-kicker' }, '学习模式 · 依赖图',
              state.phase ? h('span', { className: 'lv-phase' }, PHASES[state.phase] ?? state.phase) : null),
            h('h1', null, state.goal ?? '这一节'),
            h('p', { className: 'lv-sub' },
              h('b', null, String(total)), ' 个无条件真理，', h('b', null, String(passed)), ' 个已通过',
              now ? ` · 正在讲「${now.title}」` : '')),
          h('div', { className: 'lv-meter' },
            h('p', { className: 'lv-meter-num' }, h('b', null, String(passed)), ` / ${total} 节点`),
            h('div', { className: 'lv-bar' }, h('i', { style: { width: `${ratio}%` } })),
            h('p', { className: 'lv-hint' }, '每个节点过一道 quiz 才算懂'))),
        h('div', { className: 'lv-body' },
          h(Path, { state }),
          h(Rail, { state, sessionId })))
    }

    /** A question waiting for an answer — drawn over whatever the person is reading. */
    function QuestionModal({ sessionId }) {
      useStyles()
      const body = usePoll(sessionId ? `/dsh-learn/pending?session=${encodeURIComponent(String(sessionId))}` : null, 2000)
      const question = body?.questions?.[0] ?? null
      const [selected, setSelected] = React.useState([])
      const [note, setNote] = React.useState('')
      const [busy, setBusy] = React.useState(false)
      const [error, setError] = React.useState(null)

      const callId = question?.callId ?? null
      React.useEffect(() => {
        setSelected([])
        setNote('')
        setError(null)
      }, [callId])

      if (question === null) return null

      const options = [...(question.options ?? [])]
      if (question.kind === 'quiz') options.push({ label: DONT_KNOW })

      const toggle = (label) => {
        if (question.multiSelect) {
          setSelected((previous) => previous.includes(label) ? previous.filter((item) => item !== label) : [...previous, label])
        } else {
          setSelected([label])
        }
      }

      const submit = async () => {
        setBusy(true)
        setError(null)
        try {
          const response = await fetch('/dsh-learn/answer', {
            method: 'POST',
            headers: { 'content-type': 'application/json' },
            body: JSON.stringify({ session: String(sessionId), callId, selected, ...(note.trim() ? { custom: note.trim() } : {}) }),
          })
          const result = await response.json().catch(() => null)
          if (!response.ok) setError(result?.error ?? '答案没有送到，稍后再试一次')
        } catch (caught) {
          setError(String(caught?.message ?? caught))
        } finally {
          setBusy(false)
        }
      }

      return h('div', { className: 'lv-layer', role: 'dialog', 'aria-modal': 'true' },
        h('div', { className: 'lv-modal' },
          h('div', { className: 'lv-modal-top' },
            h('span', null, question.kind === 'quiz' ? '选择题 · 作答' : '需要你决定'),
            h('span', { className: 'lv-dots' }, [0, 1, 2].map((index) => h('i', { key: index, 'data-on': '1' })))),
          h('h2', null, question.question),
          question.detail ? h('p', { className: 'lv-detail' }, question.detail) : null,
          options.length > 0
            ? h('div', { className: 'lv-opts' },
              options.map((option, index) => h('button', {
                key: option.label,
                type: 'button',
                className: 'lv-opt',
                'data-on': selected.includes(option.label) ? '1' : '0',
                onClick: () => toggle(option.label),
              },
              h('b', null, String.fromCharCode(65 + index)),
              h('span', null, option.label, option.description ? h('em', null, option.description) : null))))
            : null,
          note.trim() === '' && selected.length === 0 && options.length > 0
            ? null
            : h('input', {
              className: 'lv-note',
              placeholder: '也可以写一句自己的说法（可选）',
              value: note,
              onChange: (event) => setNote(event.target.value),
            }),
          error === null ? null : h('p', { className: 'lv-err' }, error),
          h('div', { className: 'lv-modal-foot' },
            h('p', null, '也可以直接在对话里回复'),
            h('div', { className: 'lv-acts' },
              h('button', { type: 'button', className: 'lv-btn', disabled: busy || selected.length === 0, onClick: submit }, '不知道'),
              h('button', {
                type: 'button',
                className: 'lv-btn primary',
                disabled: busy || selected.length === 0,
                onClick: submit,
              }, busy ? '提交中…' : '提交答案')))))
    }

    /**
     * pi renders a call as its own line — `quiz <question> [multi-select] (N options)`,
     * `ask_user_question <question>` then `Options: …` — and the answer under it.
     * The web Client renders whatever `tool.call.toolview` gives it, so the port
     * supplies that row itself, keyed by wire tool name.
     */
    const quizCall = (args) => {
      const count = Array.isArray(args?.options) ? args.options.length : 0
      return {
        name: 'quiz',
        question: typeof args?.question === 'string' ? args.question : '',
        tags: [args?.multiSelect === true ? '[multi-select]' : '', count > 0 ? `(${count} options)` : ''].filter(Boolean),
      }
    }

    const askCall = (args) => {
      const options = Array.isArray(args?.options) ? args.options : []
      const labels = options.map((option) => String(option?.label ?? ''))
      return {
        name: 'ask_user_question',
        question: typeof args?.question === 'string' ? args.question : '',
        tags: [args?.multiSelect === true ? '[multi-select]' : ''],
        options: labels.length > 0 ? [...labels, labels.includes('Other') ? 'Other (custom)' : 'Other'] : [],
      }
    }

    const callArgs = (block) => {
      const raw = block?.argsRaw ?? block?.call?.argsRaw
      if (typeof raw !== 'string') return {}
      try { return JSON.parse(raw) } catch { return {} }
    }

    const resultLines = (block) => {
      const content = Array.isArray(block?.content) ? block.content : []
      const text = content.filter((part) => part?.type === 'text').map((part) => String(part.text ?? '')).join('\n')
      return text.length > 0 ? text.split('\n') : []
    }

    /**
     * A result line looks like `✓ 4. label` (ours, pi's shape) or — on a host
     * that predates that renderer — the model-facing `Selected: 3. label` /
     * `Correct: 4. label` / `Explanation: …`. Both are parsed into the same card
     * so a stale host never shows a wall of text.
     */
    const readResult = (lines) => {
      const card = { verdict: '', options: [], explanation: [] }
      // Legacy hosts print `Selected: 3. x` then `Correct: 3. x`; the verdict
      // decides whether that pick was right, and the pair must not show twice.
      const legacy = lines.some((line) => /^Selected:/.test(String(line)))
      if (legacy) card.verdict = lines.some((line) => /^(Correct!|User answered correctly)/.test(String(line))) ? 'yes' : lines.some((line) => /^(I don't know|User selected)/.test(String(line))) ? 'idle' : 'no'
      let intoExplanation = false
      for (const raw of lines) {
        const line = String(raw)
        const option = /^([✓✗]|  )\s*(\d+)\.\s*(.+)$/.exec(line)
        if (option !== null) {
          card.options.push({ position: Number(option[2]), label: option[3], mark: option[1].trim() })
          continue
        }
        const picked = /^Selected:\s*(\d+)\.\s*(.+)$/.exec(line)
        if (picked !== null) {
          const position = Number(picked[1])
          if (card.options.every((option) => option.position !== position)) {
            card.options.push({ position, label: picked[2], mark: card.verdict === 'yes' ? '✓' : card.verdict === 'idle' ? '' : '✗' })
          }
          continue
        }
        const answer = /^Correct:\s*(\d+)\.\s*(.+)$/.exec(line)
        if (answer !== null) {
          const position = Number(answer[1])
          if (card.options.every((option) => option.position !== position)) {
            card.options.push({ position, label: answer[2], mark: '✓' })
          } else {
            const existing = card.options.find((option) => option.position === position)
            existing.mark = '✓'
          }
          continue
        }
        if (/^(Correct!|Incorrect|I don't know|User answered (correctly|incorrectly)\.?$)/.test(line)) {
          card.verdict = /^(Correct!|User answered correctly)/.test(line) ? 'yes' : /^I don't know/.test(line) ? 'idle' : 'no'
          continue
        }
        if (/^(Note:|Explanation:|User selected)/.test(line)) {
          intoExplanation = true
          card.explanation.push(line.replace(/^(Note:|Explanation:)\s*/, ''))
          continue
        }
        if (line.trim().length === 0) { intoExplanation = card.explanation.length > 0; continue }
        if (intoExplanation) card.explanation.push(line)
      }
      return card
    }

    const VERDICT_TEXT = { yes: '答对', no: '答错', idle: '没作答' }

    const ToolRow = ({ head, lines, failed }) => {
      const card = readResult(lines)
      const [open, setOpen] = React.useState(false)
      const explanation = card.explanation.join(' ').trim()
      return h('div', { className: `lv-tool${failed ? ' failed' : ''}${card.verdict.length > 0 ? ` ${card.verdict}` : ''}` },
        h('div', { className: 'lv-tool-head' },
          h('span', { className: 'lv-tool-name' }, head.name),
          head.question.length > 0 ? h('span', { className: 'lv-tool-q' }, head.question) : null,
          head.tags.map((tag) => h('span', { key: tag, className: 'lv-tool-tag' }, tag)),
          card.verdict.length > 0
            ? h('span', { className: `lv-tool-verdict ${card.verdict}` }, VERDICT_TEXT[card.verdict])
            : null),
        head.options !== undefined && head.options.length > 0
          ? h('div', { className: 'lv-tool-opts' },
              head.options.map((label, index) => h('div', { key: index, className: 'lv-tool-opt' },
                h('span', { className: 'no' }, `${index + 1}`), h('span', null, label))))
          : null,
        card.options.length > 0
          ? h('div', { className: 'lv-tool-opts' },
              card.options.map((option) => h('div', {
                key: `${option.position}-${option.label}`,
                className: `lv-tool-opt${option.mark === '✓' ? ' yes' : option.mark === '✗' ? ' no-pick' : ''}`,
              },
                h('span', { className: 'no' }, `${option.position}`),
                h('span', null, `${option.mark === '✓' ? '✓ ' : option.mark === '✗' ? '✗ ' : ''}${option.label}`))))
          : null,
        explanation.length > 0
          ? open
            ? h('div', { className: 'lv-tool-note' }, explanation)
            : h('button', { className: 'lv-tool-more', type: 'button', onClick: () => setOpen(true) }, '解析')
          : null,
        lines.length === 0 && !failed ? h('div', { className: 'lv-tool-tag' }, '…') : null)
    }

    const QuizCallView = (props) => h(ToolRow, {
      head: quizCall(props.phase === 'preparing' ? {} : callArgs(props.block)),
      lines: props.phase === 'result' ? resultLines(props.block) : [],
      failed: props.phase === 'result' && props.block?.isError === true,
    })

    const AskCallView = (props) => h(ToolRow, {
      head: askCall(props.phase === 'preparing' ? {} : callArgs(props.block)),
      lines: props.phase === 'result' ? resultLines(props.block) : [],
      failed: props.phase === 'result' && props.block?.isError === true,
    })

    return {
      inject: ['slots'],
      apply(ctx) {
        installStyles()
        const view = {
          name: 'conversation.view',
          id: 'learn',
          order: 20,
          label: () => '学习',
          inject: (sessionId) => ({ sessionId }),
        }
        let tab = null
        const showTab = (show) => {
          try {
            if (show) {
              if (tab === null) tab = ctx.slots.register(view, LearnTabView)
            } else if (tab !== null) {
              tab()
              tab = null
            }
          } catch {
            // The probe can land after the plugin was disposed; nothing to do then.
          }
        }

        // The transcript belongs to the Client, so the two tools this port adds
        // get their own row here, keyed by wire tool name.
        for (const [key, component] of [['quiz', QuizCallView], ['learn_ask', AskCallView]]) {
          ctx.slots.inject('tool.call.toolview', () => ctx.slots.register({ name: 'tool.call.toolview', key }, component))
        }

        // The View strip is app-global: a registration here shows on every Session.
        // So the tab starts absent, and only the probe brings it in once the host
        // confirms this Session runs 学习模式.
        ctx.slots.inject('conversation.view', () => () => { tab = null })

        // The modal lives in a Session-scoped dock so it can open while the person
        // is in the 对话 view — which is where they actually are when a question lands.
        ctx.slots.inject('conversation.composer.dock', () => ctx.slots.register({
          name: 'conversation.composer.dock',
          id: 'learn-question-modal',
          order: 60,
          inject: (sessionId) => ({ sessionId }),
        }, QuestionModal))

        const Probe = ({ sessionId }) => {
          React.useEffect(() => {
            let stopped = false
            let timer = 0
            const check = async () => {
              try {
                const response = await fetch(`/dsh-learn/state?session=${encodeURIComponent(String(sessionId))}`, { cache: 'no-store' })
                // 404 for any Session that does not run 学习模式.
                const body = response.ok ? await response.json() : null
                if (!stopped) showTab(body?.preset === 'learn' || body?.state != null)
              } catch {
                // Host unreachable: leave the tab as it is.
              }
              if (!stopped) timer = setTimeout(check, 3000)
            }
            check()
            return () => { stopped = true; clearTimeout(timer) }
          }, [sessionId])
          return null
        }

        ctx.slots.inject('conversation.session.header.utilities', () => ctx.slots.register({
          name: 'conversation.session.header.utilities',
          id: 'learn-preset-probe',
          order: 999,
          inject: (sessionId) => ({ sessionId }),
        }, Probe))
      },
    }
  },
})
