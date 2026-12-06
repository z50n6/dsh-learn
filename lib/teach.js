/**
 * 学习模式 — teacher side.
 *
 * Registers, inside the preset's scope only:
 *   - the two skills (`teach`, `visualize`) that carry the teaching doctrine
 *   - `quiz`: a graded multiple-choice question built on the host's question UI
 *   - `subagent`: pi's dispatch call, wired to the researcher / maker presets
 *   - the 学习 tab: derived from the teacher's mermaid plan, figures and quiz verdicts
 *   - `/learn-log` + `/learn-unlog`: mirror the lesson into a markdown file
 */

import { readFileSync, statSync } from 'node:fs'
import { isAbsolute, join, resolve } from 'node:path'
import { fileURLToPath } from 'node:url'

import { MarkdownLog, askAnswerBlock, askQuestionBlock, quizAnswerBlock, quizQuestionBlock, teacherBlock, userBlock } from './mdlog.js'
import { DONT_KNOW_LABEL, displayOrder, gradeSelection, normalizeOptions, resultText } from './quiz.js'
import { addFigure, addQuiz, focusNode, readState, setRoadmap } from './state.js'
import { figuresIn, graphIn, topoOrder } from './graph.js'

const HERE = fileURLToPath(new URL('.', import.meta.url))
const SKILLS_DIR = join(HERE, '..', 'skills')

export const name = 'dsh-learn-teach'

/** The id the browser tab uses to ask for this session's learning state. */
function sessionIdOf(agent) {
  const session = agent?.session
  return String(session?.id ?? session ?? 'unknown')
}

function readSkill(id) {
  const raw = readFileSync(join(SKILLS_DIR, id, 'SKILL.md'), 'utf8')
  const frontmatter = /^---\r?\n([\s\S]*?)\r?\n---\r?\n?/.exec(raw)
  const meta = {}
  for (const line of (frontmatter?.[1] ?? '').split(/\r?\n/)) {
    const colon = line.indexOf(':')
    if (colon > 0) {
      meta[line.slice(0, colon).trim()] = line
        .slice(colon + 1)
        .trim()
        .replace(/^["']|["']$/g, '')
    }
  }
  return {
    name: meta.name ?? id,
    description: meta.description ?? '',
    content: raw.slice(frontmatter?.[0].length ?? 0).trim(),
    source: 'custom',
    invocation: { modelInvocable: true, userInvocable: true },
  }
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

export function apply(ctx) {
  // ---- skills (preset-scoped: only 学习模式 sees them) -------------------
  try {
    const skills = ctx.get('skills')
    if (skills?.register) {
      for (const id of ['teach', 'visualize']) skills.register(readSkill(id))
    } else {
      ctx.logger?.warn?.('[learn] skills service unavailable — teaching doctrine not mounted')
    }
  } catch (error) {
    ctx.logger?.warn?.(`[learn] skill registration failed: ${error?.message ?? error}`)
  }

  // ---- markdown mirror --------------------------------------------------
  const logs = new WeakMap()
  const seen = new Set()

  function sessionKey(agent) {
    return agent?.session
  }

  function logFor(agent) {
    const session = sessionKey(agent)
    if (!session) return new MarkdownLog()
    let log = logs.get(session)
    if (!log) {
      log = new MarkdownLog()
      logs.set(session, log)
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

  ctx.on('session/event', (session, event) => {
    try {
      const log = logs.get(session)
      if (!log?.file) return
      const message = messageOf(event)
      if (!message) return
      const body = messageText(message)
      if (!body) return
      const block = message.role === 'user' ? once('user', userBlock(body)) : message.role === 'assistant' ? once('assistant', teacherBlock(body)) : undefined
      if (block) log.append(block)
    } catch (error) {
      ctx.logger?.debug?.(`[learn] mirror skipped: ${error?.message ?? error}`)
    }
  })

  // quiz + ask_user_question exchanges are captured at the tool boundary,
  // where the question and the answer are both known verbatim.
  ctx.on('tools/post-execute', async (exec, result, next) => {
    try {
      const log = exec?.agent ? logs.get(exec.agent.session) : undefined
      if (log?.file) {
        if (exec.name === 'quiz') {
          const args = exec.arguments ?? {}
          const options = Array.isArray(args.options) ? args.options : []
          log.append(
            quizQuestionBlock({
              question: String(args.question ?? ''),
              details: args.details,
              options: options.map((option) => ({ label: typeof option === 'string' ? option : option?.label })),
            }),
          )
          const value = result?.value ?? result?.detail?.value ?? result?.result?.value
          if (value && typeof value === 'object') {
            log.append(
              quizAnswerBlock({
                selected: value.selectedLabels,
                correct: value.correct,
                dontKnow: value.dontKnow,
                correctLabels: value.correctLabels,
                note: value.note,
                explanation: value.explanation,
              }),
            )
          }
        }
        if (exec.name === 'ask_user_question') {
          const args = exec.arguments ?? {}
          const questions = Array.isArray(args.questions) ? args.questions : []
          log.append(askQuestionBlock(questions))
          const value = result?.value ?? result?.detail?.value ?? result?.result?.value
          if (value?.answers) log.append(askAnswerBlock({ questions, answers: value.answers }))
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
        render: (_args, value) => textBlock(value.text),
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
        if (!userQuestions?.ask) throw new Error('the question UI is not available in this session')

        const answer = await userQuestions.ask({
          questions: [question],
          agent: exec.agent,
          signal: exec.signal,
          wait: { callId: exec.callId },
        })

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
          selectedLabels: graded.numbered.map(({ position }) => display[position - 1].label),
          correctLabels,
          ...(note ? { note } : {}),
          explanation: String(args.explanation),
        }
      },
    })
  }

  // ---- subagent ---------------------------------------------------------
  // pi 的 `subagent(agent=..., task=...)`：按名字把活派给对应预设的子代理，拿回它的最终消息。
  // 两个技能与三个 agent 提示词都是 learn-main 原文，所以这里只补它们原本就在用的那一个入口。
  const AGENTS = {
    researcher: { preset: 'learn-research', label: 'researcher' },
    'mermaid-maker': { preset: 'learn-mermaid', label: 'mermaid-maker' },
    'svg-maker': { preset: 'learn-svg', label: 'svg-maker' },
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
        const activation = await subagents.startActivation({
          provider: 'spawn',
          label: agent.label,
          delivery: 'caller',
          parent: exec.agent,
          agentPreset: agent.preset,
          prompt: [{ type: 'text', text: String(args.task ?? '') }],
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

  ctx.commands?.register({
    name: 'learn-log',
    description: 'Mirror this lesson into an existing markdown file (Obsidian). Usage: /learn-log <path>',
    input: { hint: '<path to an existing .md>' },
    handler: async (invocation) => {
      const log = logFor(invocation.agent)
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

  ctx.commands?.register({
    name: 'learn-unlog',
    description: 'Stop mirroring this lesson into a markdown file.',
    handler: (invocation) => {
      const log = logFor(invocation.agent)
      if (!log.file) return { kind: 'success', text: 'Not linked.' }
      const previous = log.file
      log.file = undefined
      return { kind: 'success', text: `Unlinked: ${previous}` }
    },
  })
}

export default { name, apply }
