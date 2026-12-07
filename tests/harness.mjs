/**
 * Drives the real plugin `apply()` against a recording stub context, so the
 * wiring the host would do (tools, commands, skills, question UI, subagents)
 * is exercised without a live session.
 */

import assert from 'node:assert/strict'
import { readFileSync, statSync } from 'node:fs'
import { mkdtemp, rm } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'

import { apply as applyMaker } from '../lib/visual-tools.js'
import { apply as applyTeach } from '../lib/teach.js'
import { fire, makeCtx } from './stub.mjs'

const exec = { agent: { session: { id: 's1' } }, callId: 'call-1', signal: new AbortController().signal }

// ---- teach row ---------------------------------------------------------
{
  const { ctx, state, tools, commands, skills } = makeCtx({ answers: ['packets'] })
  applyTeach(ctx)

  // Both skills are registered from the upstream files, byte for byte.
  assert.deepEqual(skills.map((skill) => skill.name).sort(), ['teach', 'visualize'])
  const read = (id) => readFileSync(new URL(`../skills/${id}/SKILL.md`, import.meta.url), 'utf8')
  const teach = read('teach')
  const visualize = read('visualize')
  assert.ok(teach.length > 5000)
  assert.match(teach, /Teach the user anything/)
  assert.equal(skills.find((skill) => skill.name === 'teach').content, teach.replace(/^---\r?\n[\s\S]*?\r?\n---\r?\n/, '').trim())
  // Both skills are learn-main's own words, untouched.
  assert.match(teach, /unconditional truth/i)
  assert.match(visualize, /mermaid-maker/)
  assert.match(visualize, /svg-maker/)

  // pi exposes exactly these two: the graded question and the dispatch call.
  assert.deepEqual(tools.map((tool) => tool.name).sort(), ['learn_ask', 'quiz', 'subagent'])
  assert.deepEqual(commands.map((command) => command.name).sort(), ['learn-log', 'learn-unlog'])

  const quiz = tools.find((tool) => tool.name === 'quiz')
  const value = await quiz.execute(
    {
      question: 'What is reliability built from?',
      options: ['packets', 'cables'],
      correctAnswer: 'packets',
      explanation: 'Everything rides on packets.',
      shuffle: false,
    },
    exec,
  )
  assert.equal(value.correct, true)
  assert.match(value.text, /^User answered correctly\./)
  assert.match(value.text, /User's note: because/)
  assert.equal(value.note, 'because')
  assert.deepEqual(value.selectedLabels, ['packets'])

  // What the person sees: every option marked, the verdict, the explanation.
  const card = quiz.output.render({}, value)[0].text
  assert.match(card, /^✓ 1\. packets$/m)
  assert.match(card, /^  2\. cables$/m)  // two spaces: pi pads unmarked rows
  assert.match(card, /^Correct!$/m)
  assert.match(card, /^Everything rides on packets\.$/m)
  assert.match(card, /^Note: because$/m)

  // A wrong pick marks both: ✗ on what they chose, ✓ on the key.
  const wrongCard = quiz.output
    .render({}, { ...value, correct: false, selectedPositions: [2], selectedLabels: ['cables'] })[0].text
  assert.match(wrongCard, /^✗ 2\. cables$/m)
  assert.match(wrongCard, /^✓ 1\. packets$/m)
  assert.match(wrongCard, /^Incorrect$/m)

  // "I don't know" is offered without being graded.
  const offered = state.asked[0].questions[0].options.map((option) => option.label)
  assert.deepEqual(offered, ['packets', 'cables', "I don't know"])
  assert.equal(state.asked[0].wait.callId, 'call-1')
  assert.equal(state.asked[0].agent, exec.agent)

  // The answer never travels with the question.
  const askedText = JSON.stringify(state.asked[0])
  assert.doesNotMatch(askedText, /Everything rides on packets/)

  // pi's `subagent(agent=..., task=...)`. The child inherits this preset (the
  // picker holds one entry only), so the role file travels as the task's head.
  const subagent = tools.find((tool) => tool.name === 'subagent')
  const visual = await subagent.execute({ agent: 'svg-maker', task: 'a number line' }, exec)
  assert.match(visual.text, /^RESULT:\nfilename:/)
  assert.equal(state.spawned[0].agentPreset, undefined, 'no preset of its own — the picker stays clean')
  assert.equal(state.spawned[0].provider, 'spawn')
  assert.equal(state.spawned[0].parent, exec.agent)
  const brief = state.spawned[0].prompt[0].text
  assert.match(brief, /^# SVG Maker\n/, 'the role file opens the brief, verbatim')
  assert.doesNotMatch(brief, /^---/, 'pi frontmatter is not part of the persona')
  assert.match(brief, /\n\n---\n\na number line$/, 'the task follows the role, unchanged')

  await subagent.execute({ agent: 'researcher', task: 'Is X true?' }, exec)
  assert.equal(state.spawned[1].agentPreset, undefined)
  assert.match(state.spawned[1].prompt[0].text, /^You are a research specialist/, 'researcher body, frontmatter stripped')
  assert.doesNotMatch(state.spawned[1].prompt[0].text, /^name: researcher/m)
  await assert.rejects(() => subagent.execute({ agent: 'nope', task: 'x' }, exec), /unknown subagent "nope"/)

  assert.deepEqual(quiz.parameters.required, ['question', 'options', 'correctAnswer', 'explanation'])
  assert.deepEqual(subagent.parameters.properties.agent.enum, ['researcher', 'mermaid-maker', 'svg-maker'])
  // Every tool publishes a schema and a renderer the host can call.
  for (const tool of tools) {
    assert.equal(tool.parameters.type, 'object', tool.name)
    assert.equal(typeof tool.output?.schema?.type, 'string', tool.name)
    assert.equal(typeof tool.output?.render, 'function', tool.name)
    assert.equal(typeof tool.execute, 'function', tool.name)
  }
}

// ---- the 学习 tab is derived from what the teacher wrote ---------------
{
  const { ctx, tools, listeners } = makeCtx({ answers: ['ack'] })
  applyTeach(ctx)
  const { readState } = await import('../lib/state.js')
  const session = { id: 's3', agentPreset: 'learn' }
  const say = (content) => fire(listeners, 'session/event', session, { message: { role: 'assistant', content } })
  const ask = (content) => fire(listeners, 'session/event', session, { message: { role: 'user', content } })

  // The Session header says which preset runs here; the route needs it to hide
  // the tab from sessions that are not 学习模式.
  const { knownPreset } = await import('../lib/state.js')
  await ask('Why does TCP retransmit?')
  assert.equal(knownPreset('s3'), 'learn', 'the tab router learns the preset from the Session header')

  // The learner's own words are the goal on the tab header.
  await ask('Why does TCP retransmit?\n\nI keep seeing resets.')
  assert.equal(readState('s3').goal, 'Why does TCP retransmit?')

  const plan = [
    '```mermaid',
    'graph TD',
    '  ack[ACKs mean packets arrived] --> rwnd[The receive window]',
    '  rwnd --> cwnd[Congestion window]',
    '```',
  ].join('\n')
  await say(plan)

  let snapshot = readState('s3')
  assert.deepEqual(
    snapshot.nodes.map((node) => node.title),
    ['ACKs mean packets arrived', 'The receive window', 'Congestion window'],
  )
  assert.deepEqual(snapshot.edges, [
    { from: 'ack', to: 'rwnd' },
    { from: 'rwnd', to: 'cwnd' },
  ])
  assert.equal(snapshot.phase, 'teach')
  // Drawing the plan keeps the goal the learner stated.
  assert.equal(snapshot.goal, 'Why does TCP retransmit?')
  assert.equal(snapshot.nodes[0].status, 'now')

  // The teacher embeds the maker's PNG the way the skill tells it to.
  await say('Here it is: ![[viz-tcp-window-1712345678901.png|500]]')
  snapshot = readState('s3')
  assert.equal(snapshot.figures.length, 1)
  assert.equal(snapshot.figures[0].file, 'D:/tmp/lesson/viz/viz-tcp-window-1712345678901.png')
  assert.equal(snapshot.figures[0].caption, 'tcp window')

  // One correct quiz passes the node being taught and moves to the next.
  await tools
    .find((tool) => tool.name === 'quiz')
    .execute(
      { question: 'What carries reliability?', options: ['ack', 'cable'], correctAnswer: 'ack', explanation: 'acks', shuffle: false },
      { ...exec, agent: { session } },
    )
  snapshot = readState('s3')
  assert.equal(snapshot.nodes.find((node) => node.id === 'ack').status, 'passed')
  assert.equal(snapshot.nodes.find((node) => node.id === 'rwnd').status, 'now')
  assert.equal(snapshot.quizzes.at(-1).status, 'correct')

  // Re-emitting the same plan must not reset progress.
  await say(plan)
  assert.equal(readState('s3').nodes.find((node) => node.id === 'ack').status, 'passed')

  // A probe quiz before any plan exists records the answer but touches no node.
  const probeCtx = makeCtx({ answers: ['ack'] })
  applyTeach(probeCtx.ctx)
  await probeCtx.tools
    .find((tool) => tool.name === 'quiz')
    .execute({ question: 'Warm-up?', options: ['ack', 'cable'], correctAnswer: 'ack', explanation: 'e', shuffle: false }, exec)
  const early = probeCtx.ctx.get('skills') && readState('s1')
  assert.equal(early === null || early.nodes.length === 0, true)
}

// ---- quiz refuses malformed options ------------------------------------
{  const { ctx, state, tools } = makeCtx()
  applyTeach(ctx)
  const quiz = tools.find((tool) => tool.name === 'quiz')
  await assert.rejects(() => quiz.execute({ question: 'q', options: ['only one'], correctAnswer: 'only one', explanation: 'e' }, exec), /at least 2 options/)
  await assert.rejects(() => quiz.execute({ question: 'q', options: ['a', 'b'], correctAnswer: 'nope', explanation: 'e' }, exec), /matches no option value/)
  // A bad correctAnswer must not reach the user at all.
  assert.equal(state.asked.length, 0)
}

// ---- /learn-log creates the note, parents and all ----------------------
{
  const { ctx, commands } = makeCtx()
  applyTeach(ctx)
  const directory = await mkdtemp(join(tmpdir(), 'dsh-learn-log-'))
  const target = join(directory, 'lessons', 'tcp.md')
  try {
    const log = commands.find((command) => command.name === 'learn-log')
    const linked = await log.handler({ agent: { session: { id: 's2' } }, rawInput: target, signal: exec.signal })
    assert.equal(linked.kind, 'success')
    assert.match(linked.text, /\(created\)/)
    assert.equal(statSync(target).isFile(), true)

    // Second call: the note exists now, so it links without recreating it.
    const again = await log.handler({ agent: { session: { id: 's2' } }, rawInput: target, signal: exec.signal })
    assert.equal(again.kind, 'success')
    assert.doesNotMatch(again.text, /created/)
  } finally {
    await rm(directory, { recursive: true, force: true })
  }
}

// ---- maker row ---------------------------------------------------------
{
  const { ctx, tools } = makeCtx()
  applyMaker(ctx)
  assert.deepEqual(tools.map((tool) => tool.name).sort(), [
    'edit_mermaid',
    'edit_svg',
    'render_mermaid',
    'render_svg',
    'write_mermaid',
    'write_svg',
  ])

  const write = tools.find((tool) => tool.name === 'write_svg')
  const edit = tools.find((tool) => tool.name === 'edit_svg')

  await assert.rejects(() => edit.execute({ old_text: 'x', new_text: 'y' }, exec), /No diagram source yet/)
  await assert.rejects(() => write.execute({ source: 'not a diagram' }, exec), /SVG source expected/)
  await write.execute({ source: '<svg viewBox="0 0 10 10"><rect class="a"/><rect class="a"/></svg>' }, exec)
  await assert.rejects(() => edit.execute({ old_text: 'class="a"', new_text: 'class="b"' }, exec), /appears 2 times/)
  const edited = await edit.execute({ old_text: '<rect class="a"/><rect class="a"/>', new_text: '<circle r="2"/>' }, exec)
  assert.match(edited.text, /Edited\./)

  const mermaid = tools.find((tool) => tool.name === 'write_mermaid')
  await assert.rejects(() => mermaid.execute({ source: '<svg/>' }, exec), /Mermaid source expected/)
}

console.log('teach + maker wiring checks passed')
