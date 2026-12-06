/**
 * Maker tools: the two visual subagents author diagram source, render it to a
 * PNG, and get the PNG back so they can look at what they drew before they
 * publish it. Mirrors the reference `visual-tools` extension.
 */

import { readFile } from 'node:fs/promises'
import { publish, pngBytes, renderMermaid, renderSvg, sessionDir, tail, writeSource } from './render.js'

const text = (value) => [{ type: 'text', text: value }]

const errors = {
  empty: '`source` is empty — write the diagram body first.',
  noBody: 'No diagram source yet — call `write_%KIND%` first.',
  missingOld: '`old_text` is required: pass the exact text to replace.',
  sameEdit: '`old_text` and `new_text` are identical — nothing to change.',
}

function editSource(current, oldText, newText) {
  if (!oldText) throw new Error(errors.missingOld)
  if (oldText === newText) throw new Error(errors.sameEdit)
  const matches = current.split(oldText).length - 1
  if (matches === 0) throw new Error('`old_text` not found in the current source — match it exactly.')
  if (matches > 1) throw new Error(`\`old_text\` appears ${matches} times — add surrounding context to make it unique.`)
  return current.replace(oldText, newText)
}

function snippetAround(content, needle, contextLines = 3) {
  const lines = content.split('\n')
  const index = lines.findIndex((line) => line.includes(needle.split('\n')[0].slice(0, 40)))
  if (index < 0) return lines.slice(0, 12).join('\n')
  const from = Math.max(0, index - contextLines)
  const to = Math.min(lines.length, index + contextLines + 1)
  return lines
    .slice(from, to)
    .map((line, offset) => `${String(from + offset + 1).padStart(4)} | ${line}`)
    .join('\n')
}

export function apply(ctx) {
  // One draft per kind: the two makers run in the same session and one must not
  // wipe the other's work by writing its own source.
  const drafts = {
    mermaid: { body: null, sourcePath: null, renderedPath: null },
    svg: { body: null, sourcePath: null, renderedPath: null },
  }

  const attachments = () => {
    try {
      return ctx.get('attachments')
    } catch {
      return undefined
    }
  }

  async function attachImage(path, name) {
    const service = attachments()
    if (!service?.saveImage) return undefined
    try {
      return await service.saveImage({ data: pngBytes(path), mediaType: 'image/png', name })
    } catch (error) {
      ctx.logger?.warn?.(`[learn] image attachment failed: ${error?.message ?? error}`)
      return undefined
    }
  }

  function cwdFor(exec) {
    try {
      const session = exec?.agent?.session
      const directory = ctx.get('workingDirectory')?.get?.(session)
      if (directory) return directory
    } catch {}
    return process.cwd()
  }

  function register(kind, group, fileName) {
    const kindLabel = kind === 'mermaid' ? 'Mermaid' : 'SVG'
    const draft = drafts[kind]

    const ensure = () => {
      if (!draft.body) throw new Error(errors.noBody.replace('%KIND%', kind))
      return { body: draft.body, path: draft.sourcePath }
    }

    ctx.tools.register({
      name: `write_${kind}`,
      description: `Start a new ${kindLabel} picture. Replaces any previous ${kindLabel} source in this session. Returns the source you wrote, verified on disk.`,
      parameters: {
        type: 'object',
        properties: {
          source: { type: 'string', description: `The complete ${kindLabel} source body (no code fence).` },
        },
        required: ['source'],
      },
      output: { schema: { type: 'object', additionalProperties: true }, render: (_args, value) => text(value.text) },
      execute: async (args) => {
        const source = String(args?.source ?? '')
        if (!source.trim()) throw new Error(errors.empty)
        // Catch the wrong language here, where the message can name the right tool.
        if (kind === 'svg' && !/<svg[\s/>]/i.test(source)) throw new Error('SVG source expected: it must contain an <svg> element.')
        if (kind === 'mermaid' && /<svg[\s/>]/i.test(source)) throw new Error('Mermaid source expected, got SVG markup — use write_svg for hand-drawn geometry.')
        draft.body = source
        draft.sourcePath = writeSource(group, fileName, source)
        draft.renderedPath = null
        return { text: `${kindLabel} source written (${source.length} chars).\n\n${snippetAround(source, source.split('\n')[0] ?? '')}` }
      },
    })

    ctx.tools.register({
      name: `edit_${kind}`,
      description: `Replace one exact occurrence of \`old_text\` inside the current ${kindLabel} source. Fails when the text is missing or ambiguous — pass more surrounding context instead of guessing.`,
      parameters: {
        type: 'object',
        properties: {
          old_text: { type: 'string', description: 'Exact text to replace (must appear exactly once).' },
          new_text: { type: 'string', description: 'Replacement text.' },
        },
        required: ['old_text', 'new_text'],
      },
      output: { schema: { type: 'object', additionalProperties: true }, render: (_args, value) => text(value.text) },
      execute: async (args) => {
        const current = ensure()
        const next = editSource(current.body, String(args?.old_text ?? ''), String(args?.new_text ?? ''))
        draft.body = next
        draft.sourcePath = writeSource(group, fileName, next)
        draft.renderedPath = null
        return { text: `Edited. Around the change:\n\n${snippetAround(next, String(args?.new_text ?? ''))}` }
      },
    })

    ctx.tools.register({
      name: `render_${kind}`,
      description: `Render the current ${kindLabel} source to a PNG and return the image so you can check it. Pass \`save_as\` (a short slug) only when the picture is correct and clean — that publishes it into <cwd>/viz/ and returns the filename and path.`,
      parameters: {
        type: 'object',
        properties: {
          save_as: { type: 'string', description: 'Slug for the published file, e.g. "tcp-reliability". Omit to preview only.' },
        },
        required: [],
      },
      output: {
        schema: { type: 'object', additionalProperties: true },
        // The maker has to look at what it drew: the PNG rides along as an image
        // block, the way pi returns it from its render_* tools.
        render: (_args, value) => [
          ...text(value.text),
          ...(value.image ? [{ type: 'image', attachment: value.image }] : []),
        ],
      },
      execute: async (args, exec) => {
        const current = ensure()
        const result = kind === 'mermaid'
          ? await renderMermaid(group, current.path)
          : await renderSvg(group, current.path)

        if (!result.ok) {
          throw new Error(`${kindLabel} render FAILED — no image produced. Fix the source and render again.\n\nError:\n${tail(result.error, 30)}`)
        }
        draft.renderedPath = result.path
        const attachment = await attachImage(result.path, fileName)

        const slug = args?.save_as ? String(args.save_as) : undefined
        if (!slug) {
          return {
            text: `Rendered a preview. Look at the image: are the arrows, labels and layout right, nothing clipped or overlapping? Fix with \`edit_${kind}\` and render again. When it is correct, call \`render_${kind}\` again with \`save_as\` to publish.`,
            ...(attachment ? { image: attachment } : {}),
          }
        }

        const published = publish(result.path, slug, cwdFor(exec))
        const warning = attachment ? '' : '\n\n(preview image could not be attached — inspect the file directly)'
        return {
          text: `Published.\n\nRESULT:\nfilename: ${published.filename}\npath: ${published.path}${warning}`,
          ...(attachment ? { image: attachment } : {}),
          published,
        }
      },
    })
  }

  register('mermaid', 'mermaid', 'diagram.mmd')
  register('svg', 'svg', 'picture.svg')

  // Keeps the temp dir reachable for debugging without another import in callers.
  ctx.logger?.debug?.(`[learn] maker tools ready (${sessionDir('mermaid')})`)
}

export const name = 'dsh-learn-visual-tools'
/** `ctx.tools` is a service property: Cordis refuses the read without this. */
export const inject = ['tools']

export default { name, inject, apply }
