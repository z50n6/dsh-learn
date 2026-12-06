/**
 * 学习模式 — teacher side.
 *
 * Registers, inside the preset's scope only:
 *   - `quiz`: a graded multiple-choice question built on the host's question UI
 *   - `subagent`: pi's dispatch call, wired to the researcher / maker presets
 *   - the 学习 tab: derived from the teacher's mermaid plan, figures and quiz verdicts
 *   - `/learn-log` + `/learn-unlog`: mirror the lesson into a markdown file
 */

import { readFileSync, statSync } from 'node:fs'
import { isAbsolute, resolve } from 'node:path'
import { fileURLToPath } from 'node:url'

import { MarkdownLog, askAnswerBlock, askQuestionBlock, quizAnswerBlock, quizQuestionBlock, skillNote, teacherBlock, userBlock } from './mdlog.js'
import { CANCELLED_QUIZ, DONT_KNOW_LABEL, answerCard, displayOrder, gradeSelection, normalizeOptions, resultText } from './quiz.js'
import { CANCELLED_ASK, askAnswers, askCard, askText } from './ask.js'
import { addFigure, addQuiz, focusNode, readState, rememberPreset, setRoadmap } from './state.js'
import { addPending, dropPending } from './pending.js'
import { figuresIn, graphIn, topoOrder } from './graph.js'

const HERE = fileURLToPath(new URL('.', import.meta.url))
export const name = 'dsh-learn-teach'
/** `ctx.tools` is a service property: Cordis refuses the read without this. */
export const inject = ['tools']

/** The id the browser tab uses to ask for this session's learning state. */
function sessionIdOf(agent) {
  // An Agent's public face is its id, which IS the session id; `session` is only
  // there when the caller happens to hold the richer object.
  const session = agent?.session ?? agent
  return String(session?.id ?? session ?? 'unknown')
}

/** Withdrawing the question is not a tool failure — pi reports it as cancelled. */
function isCancellation(error) {
  const message = String(error?.message ?? error ?? '')
  return error?.name === 'AbortError' || /ASK_ABORTED|abort(ed)?\b/i.test(message)
}

const textBlock = (text) => [{ type: 'text', text }]

function blockText(block) {
  if (!block) return ''
  if (typeof block === 'string') return block
  if (block.type === 'text' && typeof block.text === 'string') return block.text
  return ''
}

function textOf(output) {
  if (Array.isArray(output)) return output.map(blockText).join('\n').trim()
  return blockText(output).trim()
}

function messageOf(event) {
  for (const candidate of [event?.message, event?.payload?.message, event?.entry?.message, event?.data?.message]) {
    if (candidate && typeof candidate === 'object' && candidate.role) return candidate
  }
  return undefined
}

function messageText(message) {
  const content = message?.content
  if (typeof content === 'string') return content.trim()
  if (Array.isArray(content)) {
    return content
      .filter((block) => block?.type === 'text')
      .map((block) => block.text ?? '')
      .join('\n')
      .trim()
  }
  return ''
}

/** `skills/<id>/SKILL.md`, byte-for-byte the upstream file. */
function readSkill(id) {
  const text = readFileSync(new URL(`../skills/${id}/SKILL.md`, import.meta.url), 'utf8')
  return text.replace(/^---\r?\n[\s\S]*?\r?\n---\r?\n/, '').trim()
}

export function apply(ctx) {
  // Read the command registry through `get`: a realm without it keeps mounting.
  const commands = ctx.get('commands')

  // ---- skills: the upstream files, unchanged ----------------------------
  // `skills` is optional on purpose: a realm that does not expose the registry
  // must still mount this row (a throw here fails the whole preset mount).
  const skills = ctx.get('skills')
  for (const id of ['teach', 'visualize']) {
    if (!skills?.register) continue
    skills.register({
      name: id,
      description: id === 'teach'
        ? 'Teach a topic by probe → plan → teach: find the comprehension frontier, build the dependency graph, walk it one node at a time with a quiz per node.'
        : 'Draw one diagram when a relation is clearer seen than said — a mermaid-maker for structure, an svg-maker for geometry.',
      content: readSkill(id),
      source: 'custom',
      invocation: { modelInvocable: true, userInvocable: true },
    })
  }

  // ---- markdown mirror --------------------------------------------------
  // Keyed by session id: the Agent's public face is its id — `agent.session` only
  // exists when the caller holds the richer object, so a WeakMap keyed by it
  // would throw on the first write.
  const logs = new Map()
  const seen = new Set()

  function logFor(sessionId) {
    let log = logs.get(sessionId)
    if (!log) {
      log = new MarkdownLog()
      logs.set(sessionId, log)
    }
    return log
  }

  function once(signature, block) {
    if (!block) return undefined
    const key = `${signature}:${block.slice(0, 240)}`
    if (seen.has(key)) return undefined
    seen.add(key)
    if (seen.size > 400) seen.clear()
    return block
  }

  // The header is written once at creation; a later switch arrives as its own
  // event, and that is the truth the browser tab has to follow — so this runs
  // whether or not a file is being mirrored.
  ctx.on('session/event', (session, event) => {
    if (event?.type !== 'agent-preset/selected') return
    try {
      rememberPreset(String(session?.id ?? session), event.data?.agentPreset)
    } catch (error) {
      ctx.logger?.debug?.(`[learn] preset not recorded: ${error?.message ?? error}`)
    }
  })

  ctx.on('session/event', (session, event) => {
    try {
      const log = logs.get(String(session?.id ?? session))
      if (!log?.file) return
      const message = messageOf(event)
      if (!message) return
      const body = messageText(message)
      if (!body) return
      const block =
        message.role === 'user'
          ? once('user', userBlock(body))
          : message.role === 'assistant'
            ? once('assistant', teacherBlock(body))
            : undefined
      if (block) log.append(block)
    } catch (error) {
      ctx.logger?.debug?.(`[learn] mirror skipped: ${error?.message ?? error}`)
    }
  })

  // Question exchanges are captured at the tool boundary, where both the
  // question (in its display order) and the answer are known verbatim.
  ctx.on('tools/post-execute', async (exec, result, next) => {
    try {
      const log = logs.get(sessionIdOf(exec?.agent))
      if (log?.file) {
        const value = result?.value ?? result?.detail?.value ?? result?.result?.value
        if (exec.name === 'quiz' && value && typeof value === 'object') {
          log.append(
            quizQuestionBlock({
              question: String(exec.arguments?.question ?? ''),
              details: exec.arguments?.details,
              options: Array.isArray(value.options) ? value.options : [],
            }),
          )
          log.append(
            quizAnswerBlock({
              status: value.cancelled ? 'cancelled' : value.unavailable ? 'unavailable' : 'answered',
              message: value.unavailable ? String(value.text ?? '') : undefined,
              answers: Array.isArray(value.answers) ? value.answers : [],
              correctPositions: value.correctPositions ?? [],
              dontKnow: value.dontKnow,
              correct: value.correct,
              note: value.note,
              explanation: value.explanation,
            }),
          )
        }
        if (exec.name === 'learn_ask' && value && typeof value === 'object') {
          log.append(
            askQuestionBlock({
              question: String(exec.arguments?.question ?? ''),
              detail: exec.arguments?.details,
              options: Array.isArray(exec.arguments?.options) ? exec.arguments.options : [],
            }),
          )
          log.append(
            askAnswerBlock({
              status: value.cancelled ? 'cancelled' : 'answered',
              answers: Array.isArray(value.answers) ? value.answers : [],
            }),
          )
        }
        // A loaded skill is context, not prose: one line of signal, the way pi
        // replaces the whole SKILL.md body in the log.
        if (exec.name === 'skill' && exec.arguments?.name) {
          log.append(skillNote(String(exec.arguments.name)))
        }
      }
    } catch (error) {
      ctx.logger?.debug?.(`[learn] tool mirror skipped: ${error?.message ?? error}`)
    }
    return next()
  })

  // ---- quiz -------------------------------------------------------------
  if (ctx.tools?.register) {
    ctx.tools.register({
      name: 'quiz',
      description:
        'Ask exactly one graded multiple-choice question and learn whether the user got it right. Options are shuffled before display and the answer is never revealed until the user has committed. The user can always answer "I don\'t know", which is reported as a genuine gap rather than a wrong guess, and may attach a free-text note. Use this for anything with a right answer — probing their level, checking a just-taught node. Use ask_user_question instead for genuine no-right-answer forks.',
      parameters: {
        type: 'object',
        properties: {
          question: { type: 'string', description: 'The question. One idea, phrased so the options can be bare claims.' },
          details: { type: 'string', description: 'Optional context shown above the options (a code snippet, the setup).' },
          options: {
            type: 'array',
            description: '2+ answer options. Each is a bare claim: no justification, parallel grain and register, no bolding that singles one out.',
            items: {
              type: 'object',
              properties: {
                label: { type: 'string', description: 'The claim as the user sees it.' },
                value: { type: 'string', description: 'Stable id used by correctAnswer. Defaults to label.' },
                description: { type: 'string', description: 'Optional hint under the label.' },
              },
              required: ['label'],
              additionalProperties: false,
            },
          },
          multiSelect: { type: 'boolean', description: 'Allow selecting several options (graded as an exact set).' },
          correctAnswer: {
            anyOf: [{ type: 'string' }, { type: 'array', items: { type: 'string' } }],
            description: 'Value(s) of the correct option(s) — by value, never by position.',
          },
          explanation: { type: 'string', description: 'Shown to the user after answering. All reasoning belongs here, never in the options.' },
          shuffle: { type: 'boolean', description: 'Shuffle option order before display. Default true.' },
        },
        required: ['question', 'options', 'correctAnswer', 'explanation'],
        additionalProperties: false,
      },
      output: {
        schema: { type: 'object', additionalProperties: true },
        // The verdict has to be visible to the person, not only to the model.
        render: (_args, value) =>
          textBlock(value?.cancelled || value?.unavailable ? String(value.text ?? '') : answerCard({ ...value, display: value.options ?? [] })),
      },
      execute: async (args, exec) => {
        const options = normalizeOptions(args.options)
        // Fail before the user is pulled into a question that cannot be graded.
        const values = new Set(options.map((option) => String(option.value)))
        for (const wanted of Array.isArray(args.correctAnswer) ? args.correctAnswer : [args.correctAnswer]) {
          if (!values.has(String(wanted))) {
            throw new Error(`correctAnswer "${wanted}" matches no option value — use an option's value (or its label).`)
          }
        }
        const display = displayOrder(options, args.shuffle !== false)
        const multiSelect = Boolean(args.multiSelect)

        const question = {
          id: 'quiz',
          question: String(args.question),
          ...(args.details ? { detail: String(args.details) } : {}),
          ...(multiSelect ? { multiSelect: true } : {}),
          options: [...display.map((option) => ({ label: option.label, ...(option.description ? { description: option.description } : {}) })), { label: DONT_KNOW_LABEL }],
        }

        const userQuestions = ctx.get('userQuestions')
        if (!userQuestions?.ask) {
          // pi reports a missing question surface as a status, not as a failed call.
          return { text: 'quiz requires interactive mode UI', unavailable: true, question: String(args.question) }
        }

        // Also offer it in the 学习 tab's modal: the person answers either here
        // (the tool card) or there, and both resolve this same call.
        addPending(exec.callId, {
          sessionId: sessionIdOf(exec.agent),
          agent: exec.agent,
          ask: {
            id: 'quiz',
            kind: 'quiz',
            question: question.question,
            ...(question.detail ? { detail: question.detail } : {}),
            options: display.map((option) => ({ label: option.label, ...(option.description ? { description: option.description } : {}) })),
            multiSelect,
          },
        })

        let answer
        try {
          answer = await userQuestions.ask({
            questions: [question],
            agent: exec.agent,
            signal: exec.signal,
            wait: { callId: exec.callId },
          })
        } catch (error) {
          if (!isCancellation(error)) throw error
          return { text: CANCELLED_QUIZ, cancelled: true, question: String(args.question) }
        } finally {
          dropPending(exec.callId)
        }

        const entry = answer?.answers?.find((candidate) => candidate.id === 'quiz') ?? { id: 'quiz', selected: [] }
        const selected = Array.isArray(entry.selected) ? entry.selected : []
        const note = typeof entry.custom === 'string' && entry.custom.trim() ? entry.custom.trim() : undefined

        const graded = gradeSelection({ display, selected, correctAnswer: args.correctAnswer, multiSelect })
        const correctLabels = graded.correctPositions.map((position) => display[position - 1].label)
        const text = resultText({
          correct: graded.correct,
          dontKnow: graded.dontKnow,
          numbered: graded.numbered,
          correctPositions: graded.correctPositions,
          display,
          note,
          explanation: String(args.explanation),
        })

        try {
          advance(sessionIdOf(exec.agent), {
            question: String(args.question),
            status: graded.dontKnow ? 'dontKnow' : graded.correct ? 'correct' : 'incorrect',
            selected: graded.numbered.map(({ position }) => display[position - 1].label),
            correct: correctLabels,
            ...(note ? { note } : {}),
          })
        } catch (error) {
          ctx.logger?.debug?.(`[learn] quiz not recorded: ${error?.message ?? error}`)
        }

        return {
          text,
          correct: graded.correct,
          dontKnow: graded.dontKnow,
          answers: graded.numbered.map(({ position }) => ({ position, label: display[position - 1].label })),
          selectedLabels: graded.numbered.map(({ position }) => display[position - 1].label),
          correctLabels,
          ...(note ? { note } : {}),
          options: display.map((option, index) => ({ position: index + 1, label: option.label })),
          selectedPositions: graded.numbered.map(({ position }) => position),
          correctPositions: graded.correctPositions,
          explanation: String(args.explanation),
        }
      },
    })
  }

  // ---- learn_ask ---------------------------------------------------------
  // The ungraded half of pi's question pair: a fork in the plan, a preference,
  // "what next". It reaches the person twice — the tool card, and the 学习 tab's
  // modal — and either answer resolves this call.
  ctx.tools.register({
    name: 'learn_ask',
    description:
      'Ask the person something with no right answer: their goal, a fork in the plan, what to go deeper on. ' +
      'Options are optional — leave them out to ask for free text. The question also opens as a modal in the 学习 tab, ' +
      'so the person can answer without scrolling back.',
    parameters: {
      type: 'object',
      properties: {
        question: { type: 'string', description: 'One question, in the person\'s language.' },
        details: { type: 'string', description: 'Optional second line — context for the choice.' },
        options: {
          type: 'array',
          minItems: 2,
          items: {
            type: 'object',
            properties: { label: { type: 'string' }, description: { type: 'string' } },
            required: ['label'],
            additionalProperties: false,
          },
        },
        multiSelect: { type: 'boolean', description: 'Allow several options.' },
      },
      required: ['question'],
      additionalProperties: false,
    },
    output: {
      schema: { type: 'object', additionalProperties: true },
      // pi draws an ask as a tick per answer — no verdict, there is nothing to grade.
      render: (_args, value) =>
        textBlock(value?.cancelled || value?.unavailable ? String(value.text ?? '') : askCard({ answers: value?.answers ?? [] })),
    },
    execute: async (args, exec) => {
      const userQuestions = ctx.get('userQuestions')
      if (!userQuestions?.ask) {
        // pi reports a missing question surface as a status, not as a failed call.
        return { text: 'ask requires interactive mode UI', unavailable: true }
      }

      const options = Array.isArray(args.options)
        ? args.options.map((option) => ({ label: String(option.label), ...(option.description ? { description: String(option.description) } : {}) }))
        : []
      const multiSelect = Boolean(args.multiSelect)
      const question = {
        id: 'ask',
        question: String(args.question),
        ...(args.details ? { detail: String(args.details) } : {}),
        ...(multiSelect ? { multiSelect: true } : {}),
        ...(options.length > 0 ? { options } : {}),
      }

      addPending(exec.callId, {
        sessionId: sessionIdOf(exec.agent),
        agent: exec.agent,
        ask: { id: 'ask', kind: 'ask', question: question.question, ...(question.detail ? { detail: question.detail } : {}), options, multiSelect },
      })

      let answer
      try {
        answer = await userQuestions.ask({ questions: [question], agent: exec.agent, signal: exec.signal, wait: { callId: exec.callId } })
      } catch (error) {
        if (!isCancellation(error)) throw error
        return { text: CANCELLED_ASK, cancelled: true }
      } finally {
        dropPending(exec.callId)
      }

      const entry = answer?.answers?.find((candidate) => candidate.id === 'ask') ?? { id: 'ask', selected: [] }
      const selected = Array.isArray(entry.selected) ? entry.selected : []
      const custom = typeof entry.custom === 'string' && entry.custom.trim() ? entry.custom.trim() : undefined
      const answers = askAnswers({ options, selected, custom })
      return {
        // pi words the model-facing line per mode: numbered for a pick, plain
        // for a typed answer, and a sentence when nothing was said.
        text: askText(answers, multiSelect),
        answers,
        selected,
        ...(custom !== undefined ? { custom } : {}),
      }
    },
  })

  // ---- subagent ---------------------------------------------------------
  // pi 的 `subagent(agent=..., task=...)`：按名字把活派给对应的子代理，拿回它的最终消息。
  // pi 里每个子代理的 system prompt 是 agents/<name>.md；DSH 的预设名单没有隐藏位，
  // 三个子代理各占一个预设就会在选择器里露出来，所以子代理继承本预设，人设文件原文
  // 作为任务的第一段送进去——字节与上游相同，只是位置不同。
  const AGENTS = {
    researcher: { file: 'researcher.md', label: 'researcher' },
    'mermaid-maker': { file: 'mermaid-maker.md', label: 'mermaid-maker' },
    'svg-maker': { file: 'svg-maker.md', label: 'svg-maker' },
  }

  /** @param {string} file */
  const roleOf = (file) => {
    const raw = readFileSync(new URL(`../agents/${file}`, import.meta.url), 'utf8')
    // pi 的 frontmatter 只描述 pi 自己的装配（model/tools/thinking），不是人设正文。
    return raw.replace(/^---\r?\n[\s\S]*?\r?\n---\r?\n/, '').trim()
  }

  if (ctx.tools?.register) {
    ctx.tools.register({
      name: 'subagent',
      description:
        'Delegate one self-contained task to a named subagent and return its final message. "researcher" searches the web and answers in four sections; "mermaid-maker" draws a structural diagram and "svg-maker" draws a spatial picture — both render it, look at the render, and publish a PNG, returning its filename and path.',
      parameters: {
        type: 'object',
        properties: {
          agent: { type: 'string', enum: Object.keys(AGENTS), description: 'Which subagent to run.' },
          task: { type: 'string', description: 'The full brief: what to explain, which elements matter, any constraint worth knowing.' },
        },
        required: ['agent', 'task'],
        additionalProperties: false,
      },
      output: {
        schema: { type: 'object', additionalProperties: true },
        render: (_args, value) => textBlock(String(value?.text ?? '')),
      },
      execute: async (args, exec) => {
        const key = String(args.agent ?? '')
        const agent = AGENTS[key]
        if (agent === undefined) throw new Error(`unknown subagent "${key}" — use one of: ${Object.keys(AGENTS).join(', ')}`)
        const subagents = ctx.get('subagents')
        if (!subagents?.startActivation) throw new Error('the subagent runtime is not available in this session')
        const brief = `${roleOf(agent.file)}\n\n---\n\n${String(args.task ?? '')}`
        const activation = await subagents.startActivation({
          provider: 'spawn',
          label: agent.label,
          delivery: 'caller',
          parent: exec.agent,
          prompt: [{ type: 'text', text: brief }],
          ...(exec.signal ? { signal: exec.signal } : {}),
        })
        const result = await activation.result
        const text = textOf(result?.output)
        if (!text) throw new Error(`the ${key} subagent stopped (${result?.stopReason ?? 'unknown'}) without producing output`)
        return { agent: key, text }
      },
    })
  }

  // ---- 学习 tab: read off the conversation, never asked for separately ---
  // 技能原文要求教师给出 mermaid 依赖图、用 ![[viz-…]] 嵌入图、用 quiz 检查节点。
  // 所以这里不新增任何"登记"接口：图从教师的 mermaid 块推导，画廊从嵌入的图推导，
  // 进度从 quiz 的判定推导 —— 教师完全不必知道这个 tab 存在。
  const plans = new Map()

  function planFor(sessionId) {
    let plan = plans.get(sessionId)
    if (plan === undefined) {
      plan = { order: [], pointer: 0 }
      plans.set(sessionId, plan)
    }
    return plan
  }

  function signatureOf(state) {
    const nodes = state.nodes.map((node) => `${node.id}=${node.title}`).join('|')
    const edges = state.edges.map((edge) => `${edge.from}>${edge.to}`).join(',')
    return `${nodes}//${edges}`
  }

  function cwdOf(session) {
    try {
      const directory = ctx.get('workingDirectory')?.get?.(session)
      if (typeof directory === 'string' && directory) return directory
    } catch {}
    return process.cwd()
  }

  function syncGraph(sessionId, graph) {
    const before = readState(sessionId)
    const next = { nodes: graph.nodes, edges: graph.edges }
    // Same plan said again → keep the progress already made on it.
    if (before !== null && signatureOf(before) === signatureOf(next)) return
    setRoadmap(sessionId, { ...next, phase: 'teach' })
    const after = readState(sessionId)
    if (after === null) return
    const plan = planFor(sessionId)
    plan.order = topoOrder(after.nodes, after.edges)
    plan.pointer = 0
    if (after.nodes.length > 0) focusNode(sessionId, after.nodes[0].id)
  }

  /** Fold one quiz verdict into the plan: pass the node being taught, move on. */
  function advance(sessionId, record) {
    const quiz = addQuiz(sessionId, record)
    const state = readState(sessionId)
    if (state === null || state.nodes.length === 0) return quiz
    const plan = planFor(sessionId)
    if (plan.order.length === 0) plan.order = topoOrder(state.nodes, state.edges)
    const target = plan.order[Math.min(plan.pointer, plan.order.length - 1)]
    const node = state.nodes.find((item) => item.id === target)
    if (node === undefined) return quiz
    if (record.status === 'correct') {
      node.status = 'passed'
      plan.pointer = Math.min(plan.order.indexOf(node.id) + 1, plan.order.length - 1)
      const next = state.nodes.find((item) => item.id === plan.order[plan.pointer])
      if (next !== undefined && next.status === 'todo') focusNode(sessionId, next.id)
    } else if (node.status !== 'now') {
      node.status = 'weak'
    }
    return quiz
  }

  ctx.on('session/event', (session, event) => {
    try {
      const message = messageOf(event)
      const body = message === undefined ? '' : messageText(message)
      if (!body) return
      const sessionId = String(session?.id ?? session)
      // The preset sits on the Session record itself (`agentPreset`), not in its header.
      rememberPreset(sessionId, session?.agentPreset ?? session?.header?.agentPreset)
      // What the learner asked for is the plan's goal — read off, never invented.
      if (message.role === 'user') {
        const state = readState(sessionId)
        if (state === null || state.goal === null) {
          const line = body.split('\n').find((text) => text.trim()) ?? body
          setRoadmap(sessionId, { goal: line.trim().slice(0, 120) })
        }
        return
      }
      if (message.role !== 'assistant') return
      const graph = graphIn(body)
      if (graph !== undefined) syncGraph(sessionId, graph)
      for (const figure of figuresIn(body, cwdOf(session))) addFigure(sessionId, figure)
    } catch (error) {
    }
  })


  // ---- /learn-log -------------------------------------------------------
  function resolvePath(agent, rawPath) {
    const trimmed = String(rawPath ?? '').trim()
    if (!trimmed) return undefined
    if (isAbsolute(trimmed)) return trimmed
    let base = process.cwd()
    try {
      const directory = ctx.get('workingDirectory')?.get?.(agent?.session)
      if (directory) base = directory
    } catch {}
    return resolve(base, trimmed)
  }

  function historyBlocks(agent) {
    const sessions = ctx.get('sessions')
    const session = agent?.session
    const read = sessions?.entries?.bind(sessions) ?? sessions?.history?.bind(sessions) ?? session?.entries?.bind(session)
    if (!read) return []
    let entries
    try {
      entries = read(session)
    } catch {
      return []
    }
    if (!Array.isArray(entries)) return []
    const blocks = []
    for (const entry of entries) {
      const message = messageOf(entry)
      const body = messageText(message)
      if (!body) continue
      if (message.role === 'user') blocks.push(userBlock(body))
      else if (message.role === 'assistant') blocks.push(teacherBlock(body))
    }
    return blocks
  }

  commands?.register({
    name: 'learn-log',
    description: 'Mirror this lesson into an existing markdown file (Obsidian). Usage: /learn-log <path>',
    input: { hint: '<path to an existing .md>' },
    handler: async (invocation) => {
      const log = logFor(sessionIdOf(invocation.agent))
      const target = resolvePath(invocation.agent, invocation.rawInput)
      if (!target) {
        return log.file ? { kind: 'success', text: `Recording to ${log.file}` } : { kind: 'error', text: 'Usage: /learn-log <path to an existing .md file>' }
      }
      let exists = false
      try {
        exists = statSync(target).isFile()
      } catch {}
      if (!exists) return { kind: 'error', text: `No such file: ${target} — create the note first, then link it.` }

      const blocks = historyBlocks(invocation.agent)
      log.file = target
      if (blocks.length > 0) await log.backfill(blocks)
      return {
        kind: 'success',
        text: `Linked: ${target}${blocks.length > 0 ? ` (${blocks.length} entries backfilled)` : ''}`,
      }
    },
  })

  commands?.register({
    name: 'learn-unlog',
    description: 'Stop mirroring this lesson into a markdown file.',
    handler: (invocation) => {
      const log = logFor(sessionIdOf(invocation.agent))
      if (!log.file) return { kind: 'success', text: 'Not linked.' }
      const previous = log.file
      log.file = undefined
      return { kind: 'success', text: `Unlinked: ${previous}` }
    },
  })
}

export default { name, inject, apply }
