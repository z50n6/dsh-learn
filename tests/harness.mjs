/**
 * Drives the real plugin `apply()` against a recording stub context, so the
 * wiring the host would do (tools, commands, skills, question UI, subagents)
 * is exercised without a live session.
 */

import assert from 'node:assert/strict'

import { apply as applyMaker } from '../lib/visual-tools.js'
import { apply as applyTeach } from '../lib/teach.js'
import { fire, makeCtx } from './stub.mjs'

const exec = { agent: { session: { id: 's1' } }, callId: 'call-1', signal: new AbortController().signal }

// ---- teach row ---------------------------------------------------------
{
  const { ctx, state, tools, commands, skills } = makeCtx({ answers: ['packets'] })
  applyTeach(ctx)

  assert.deepEqual(skills.map((skill) => skill.name).sort(), ['teach', 'visualize'])
  const teach = skills.find((skill) => skill.name === 'teach')
  assert.ok(teach.content.length > 5000)
  assert.equal(teach.source, 'custom')
  assert.match(teach.description, /Teach the user anything/)
  // Both skills are learn-main's own words, untouched.
  assert.match(teach.content, /unconditional truth/i)
  const visualize = skills.find((skill) => skill.name === 'visualize')
  assert.match(visualize.content, /mermaid-maker/)
  assert.match(visualize.content, /svg-maker/)

  // pi exposes exactly these two: the graded question and the dispatch call.
  assert.deepEqual(tools.map((tool) => tool.name).sort(), ['quiz', 'subagent'])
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

  // "I don't know" is offered without being graded.
  const offered = state.asked[0].questions[0].options.map((option) => option.label)
  assert.deepEqual(offered, ['packets', 'cables', "I don't know"])
  assert.equal(state.asked[0].wait.callId, 'call-1')
  assert.equal(state.asked[0].agent, exec.agent)

  // The answer never travels with the question.
  const askedText = JSON.stringify(state.asked[0])
  assert.doesNotMatch(askedText, /Everything rides on packets/)

  // pi's `subagent(agent=..., task=...)`, one preset per name.
  const subagent = tools.find((tool) => tool.name === 'subagent')
  const visual = await subagent.execute({ agent: 'svg-maker', task: 'a number line' }, exec)
  assert.match(visual.text, /^RESULT:\nfilename:/)
  assert.equal(state.spawned[0].agentPreset, 'learn-svg')
  assert.equal(state.spawned[0].provider, 'spawn')
  assert.equal(state.spawned[0].parent, exec.agent)
  assert.deepEqual(state.spawned[0].prompt, [{ type: 'text', text: 'a number line' }])

  await subagent.execute({ agent: 'researcher', task: 'Is X true?' }, exec)
  assert.equal(state.spawned[1].agentPreset, 'learn-research')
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
  const session = { id: 's3' }
  const say = (content) => fire(listeners, 'session/event', session, { message: { role: 'assistant', content } })
  const ask = (content) => fire(listeners, 'session/event', session, { message: { role: 'user', content } })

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

// ---- /learn-log refuses a missing file ---------------------------------
{
  const { ctx, commands } = makeCtx()
  applyTeach(ctx)
  const log = commands.find((command) => command.name === 'learn-log')
  const missing = await log.handler({ agent: { session: { id: 's2' } }, rawInput: 'nope-not-here.md', signal: exec.signal })
  assert.equal(missing.kind, 'error')
  assert.match(missing.text, /No such file/)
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
