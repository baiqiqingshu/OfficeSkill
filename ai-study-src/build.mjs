import { execFileSync } from 'node:child_process'
import { copyFileSync, mkdirSync, mkdtempSync, rmSync } from 'node:fs'
import { join } from 'node:path'
import { fileURLToPath } from 'node:url'

const src = fileURLToPath(new URL('.', import.meta.url))
const root = join(src, '..')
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
    const dir = join(root, '.agents', 'skills', 'ai-study', name)
    mkdirSync(dir, { recursive: true })
    copyFileSync(exe, join(dir, 'ai-study.exe'))
  }
} finally {
  rmSync(work, { recursive: true, force: true })
}
