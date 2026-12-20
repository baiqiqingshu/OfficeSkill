import { execFileSync } from 'node:child_process'
import { copyFileSync, mkdirSync, mkdtempSync, rmSync } from 'node:fs'
import { homedir } from 'node:os'
import { dirname, join } from 'node:path'
import { fileURLToPath } from 'node:url'

const src = fileURLToPath(new URL('.', import.meta.url))
const root = join(src, '..')
const skill = join(root, '.agents', 'skills', 'ai-study')
const temp = join(root, 'temp')
const env = { ...process.env, CGO_ENABLED: '0', GOOS: 'windows', GOARCH: 'amd64' }
const go = (cwd, args) => execFileSync('go', args, { cwd, env, stdio: 'inherit' })

mkdirSync(temp, { recursive: true })
const work = mkdtempSync(join(temp, 'ai-study-'))
try {
  const raw = join(work, 'raw.exe')
  const exe = join(work, 'ai-study.exe')
  go(src, ['build', '-trimpath', '-buildvcs=false', '-ldflags=-H=windowsgui -s -w', '-o', raw, '.'])
  go(join(root, 'project-board-src', 'runtime'), [
    'run', '-mod=vendor', './cmd/iconpatch', '--exe', raw,
    '--icon', join(src, 'web', 'icon.png'), '--out', exe,
  ])
  for (const name of ['bin', 'demo']) {
    const dir = join(skill, name)
    mkdirSync(dir, { recursive: true })
    copyFileSync(exe, join(dir, 'ai-study.exe'))
  }
  if (process.argv.slice(2).includes('--install')) {
    const target = join(homedir(), '.agents', 'skills', 'ai-study')
    for (const file of ['bin/ai-study.exe', 'demo/ai-study.exe', 'SKILL.md', 'THIRD_PARTY_NOTICES.txt']) {
      const dest = join(target, file)
      mkdirSync(dirname(dest), { recursive: true })
      copyFileSync(join(skill, file), dest)
    }
  }
} finally {
  rmSync(work, { recursive: true, force: true })
}
