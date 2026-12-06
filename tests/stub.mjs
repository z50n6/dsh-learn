/**
 * Recording stub context: enough of the host's shape to run `apply()` and to
 * fire the events the plugin subscribes to.
 */

export function makeCtx({ answers, childOutput = 'RESULT:\nfilename: viz-x-1.png\npath: /v/viz-x-1.png' } = {}) {
  const state = { asked: [], spawned: [], warnings: [] }
  const tools = []
  const commands = []
  const skills = []
  const listeners = {}

  const ctx = {
    logger: { warn: (message) => state.warnings.push(`warn:${message}`), debug: () => {} },
    tools: {
      register(definition) {
        const index = tools.findIndex((candidate) => candidate.name === definition.name)
        if (index >= 0) tools.splice(index, 1)
        tools.push(definition)
      },
    },
    commands: { register: (definition) => commands.push(definition) },
    on: (name, handler) => {
      listeners[name] = listeners[name] ?? []
      listeners[name].push(handler)
    },
    get(name) {
      if (name === 'commands') return { register: (definition) => commands.push(definition) }
      if (name === 'userQuestions') {
        return {
          ask: async (request) => {
            state.asked.push(request)
            return { answers: [{ id: request.questions[0].id, selected: answers ?? [], custom: 'because' }] }
          },
        }
      }
      if (name === 'subagents') {
        return {
          startActivation: async (options) => {
            state.spawned.push(options)
            return {
              childId: `child-${state.spawned.length}`,
              name: options.label,
              result: Promise.resolve({ output: [{ type: 'text', text: childOutput }], stopReason: 'completed' }),
            }
          },
        }
      }
      if (name === 'workingDirectory') return { get: () => 'D:/tmp/lesson' }
      if (name === 'skills') return { register: (definition) => skills.push(definition) }
      if (name === 'attachments') return { saveImage: async () => 'img-ref-1' }
      return undefined
    },
  }

  return { ctx, state, tools, commands, skills, listeners }
}

/** Fire one host event and await every listener registered for it. */
export async function fire(listeners, name, ...args) {
  const handlers = listeners[name] ?? []
  const results = []
  for (const handler of handlers) results.push(await handler(...args))
  return results
}
