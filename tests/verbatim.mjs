// The prompt-and-skill text is learn-main's, byte for byte. This is the only guard
// that keeps it that way: edit any of these files and the check fails here.
import { readFileSync } from 'node:fs'
import { createHash } from 'node:crypto'

const manifest = JSON.parse(readFileSync(new URL('../verbatim.json', import.meta.url), 'utf8'))
let failed = 0

for (const [file, want] of Object.entries(manifest.files)) {
  const got = createHash('sha256').update(readFileSync(new URL(`../${file}`, import.meta.url))).digest('hex')
  if (got === want) console.log(`ok   ${file}`)
  else {
    failed += 1
    console.error(`FAIL ${file}\n     want ${want}\n     got  ${got}`)
  }
}

if (failed > 0) process.exit(1)
console.log(`\n${Object.keys(manifest.files).length} files verbatim, ${manifest._upstream}`)
