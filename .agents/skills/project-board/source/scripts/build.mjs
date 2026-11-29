import { spawnSync } from 'node:child_process'
import { existsSync, readdirSync, readFileSync, writeFileSync, mkdirSync, rmSync, cpSync, statSync } from 'node:fs'
import { dirname, resolve, join, relative } from 'node:path'
import { fileURLToPath } from 'node:url'
import { createHash } from 'node:crypto'

const here = dirname(fileURLToPath(import.meta.url))
const source = resolve(here, '..')
const skill = resolve(source, '..')
const runtime = join(source, 'runtime')
const web = join(source, 'web')
const bin = join(skill, 'bin')
const version = process.env.FB_VERSION || '0.1.0'
if (!/^[0-9A-Za-z._+-]+$/.test(version)) throw new Error('版本号只能包含字母、数字和 ._+-')
function run(command, args, cwd, env = {}) {
  console.log(`执行：${command} ${args.join(' ')}`)
  const result = spawnSync(command, args, { cwd, stdio: 'inherit', env: { ...process.env, ...env }, shell: process.platform === 'win32' && command === 'npm' })
  if (result.error) throw result.error
  if (result.status !== 0) throw new Error(`命令执行失败，退出码 ${result.status}`)
}
function scan(dir) {
  const allowed = new Set(['http://www.w3.org/2000/svg', 'http://www.w3.org/1999/xlink', 'http://www.w3.org/XML/1998/namespace', 'http://www.w3.org/1998/Math/MathML', 'http://www.w3.org/1999/xhtml'])
  for (const item of readdirSync(dir, { withFileTypes: true })) {
    const file = join(dir, item.name)
    if (item.isSymbolicLink()) throw new Error(`产物不能包含符号链接：${file}`)
    if (item.isDirectory()) { scan(file); continue }
    if (!/\.(?:html|js|css|json|svg|txt|map)$/i.test(file)) continue
    const text = readFileSync(file, 'utf8')
    for (const match of text.matchAll(/https?:\/\/[^\s"'<>`)\\]+/g)) {
      if (!allowed.has(match[0]) && !match[0].startsWith('http://www.w3.org/')) throw new Error(`发现外链，请改为离线资源：${relative(dir, file)} ${match[0]}`)
    }
  }
}
if (existsSync(web)) {
  run('npm', ['ci'], web)
  run('npm', ['run', 'build'], web)
  const dist = join(web, 'dist')
  scan(dist)
  const target = join(runtime, 'webdist')
  // embed.go 属于 Go 源码，不得被前端产物覆盖。
  for (const entry of readdirSync(target)) if (entry !== 'embed.go') rmSync(join(target, entry), { recursive: true, force: true })
  cpSync(dist, target, { recursive: true })
} else console.warn('警告：web 目录不存在，跳过前端构建，使用 webdist 占位页面。')
scan(join(runtime, 'webdist'))
mkdirSync(bin, { recursive: true })
const cliExe = join(bin, 'project_board.exe')
const rawExe = join(bin, 'project_board.raw.exe')
const defaultIcon = join(source, 'assets', 'default-icon.png')
run('go', ['build', '-mod=vendor', '-trimpath', '-ldflags', `-s -w -X main.version=${version}`, '-o', rawExe, './cmd/fb'], runtime, { CGO_ENABLED: '0', GOOS: 'windows', GOARCH: 'amd64' })
// 默认图标在维护者构建时写入 PE 资源；最终用户 pack --icon 时由运行时离线替换，无需 Go。
run('go', ['run', '-mod=vendor', './cmd/iconpatch', '--exe', rawExe, '--icon', defaultIcon, '--out', cliExe], runtime, { CGO_ENABLED: '0', GOOS: 'windows', GOARCH: 'amd64' })
rmSync(rawExe, { force: true })
writeFileSync(join(bin, 'VERSION'), version + '\n')
const hash = createHash('sha256').update(readFileSync(join(bin, 'project_board.exe'))).digest('hex')
writeFileSync(join(bin, 'SHA256SUMS'), `${hash}  project_board.exe\n`)
const examples = join(skill, 'examples')
const first = existsSync(examples) ? readdirSync(examples).sort().map(x => join(examples, x)).find(x => statSync(x).isDirectory() && existsSync(join(x, 'board.json'))) : undefined
if (first && process.platform === 'win32') {
  const exe = cliExe
  run(exe, ['validate', '--dir', first, '--json'], runtime)
  // 验证产物只放仓库 temp，不进入 skill。
  const repository = resolve(skill, '../../..')
  const temporary = join(repository, 'temp', 'project-board-build')
  mkdirSync(temporary, { recursive: true })
  run(exe, ['pack', '--dir', first, '--out', join(temporary, 'smoke_board.exe'), '--json'], runtime)
} else console.warn('警告：没有示例工程或当前不是 Windows，跳过运行 exe 冒烟，请在 Windows 上执行 validate + pack。')
console.log(`构建完成：${join(bin, 'project_board.exe')}；SHA256 ${hash}`)
