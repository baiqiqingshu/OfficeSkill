import { spawnSync } from 'node:child_process'
import { existsSync, readdirSync, readFileSync, writeFileSync, mkdirSync, rmSync, cpSync, statSync } from 'node:fs'
import { basename, dirname, resolve, join, relative } from 'node:path'
import { fileURLToPath } from 'node:url'
import { createHash } from 'node:crypto'

// 维护者构建脚本（Windows 主机）。
// 流水线：npm 前端构建 → webdist → go build（无资源裸二进制）→ UPX 压缩
// → 仅 Windows 写入默认图标 → 双平台校验 → Windows 冒烟及示例打包。
//
// 为什么是这个顺序：skill 分发约束单文件 ≤10MB，运行时 exe 必须 UPX 压缩；
// 而 UPX 会保留既有资源并被 winres 类重写破坏（产物段错误），因此必须
// 「裸编译 → 压缩 → 最后用系统 API 新增 .rsrc」。pack --icon 同理，
// 由运行时内嵌的 Windows 资源 API 在压缩产物上安全写入。

const here = dirname(fileURLToPath(import.meta.url))
const source = resolve(here, '..')
const repository = resolve(source, '..')
const skill = join(repository, '.agents', 'skills', 'project-board')
const runtime = join(source, 'runtime')
const web = join(source, 'web')
const bin = join(skill, 'bin')
const version = process.env.FB_VERSION || '0.5.0'
if (!/^[0-9A-Za-z._+-]+$/.test(version)) throw new Error('版本号只能包含字母、数字和 ._+-')
if (process.platform !== 'win32') throw new Error('构建必须在 Windows 主机执行（UPX 产物图标依赖 Windows 资源 API）')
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
// 文件读取桥脚本同时复制一份到 skill 的 bin 目录，便于排查与通过
// FB_FILE_BRIDGE_SCRIPT 覆盖（exe 内已内嵌同一份脚本）。
const bridgeScript = join(runtime, 'internal', 'filebridge', 'fb_file_bridge.py')
if (!existsSync(bridgeScript)) throw new Error(`缺少文件读取桥脚本：${bridgeScript}`)
cpSync(bridgeScript, join(bin, 'fb_file_bridge.py'))
const cliExe = join(bin, 'project_board.exe')
const linuxCli = join(bin, 'project_board_linux_amd64')
const temporary = join(repository, 'temp', 'project-board-build')
mkdirSync(temporary, { recursive: true })
const compressedExe = join(temporary, 'project_board.upx.exe')
const defaultIcon = join(source, 'assets', 'default-icon.png')
const upxExe = join(source, 'tools', 'upx', 'upx.exe')
if (!existsSync(upxExe)) throw new Error(`缺少 UPX：${upxExe}（见 tools/upx/README 说明）`)
function buildCompressed(goos, output) {
  const raw = join(temporary, goos === 'windows' ? 'project_board.raw.exe' : 'project_board_linux_amd64.raw')
  try {
    run('go', ['build', '-mod=vendor', '-trimpath', '-ldflags', `-s -w -X main.version=${version}`, '-o', raw, './cmd/fb'], runtime, { CGO_ENABLED: '0', GOOS: goos, GOARCH: 'amd64' })
    run(upxExe, ['--lzma', '--best', '-q', '-f', '-o', output, raw], runtime)
  } finally {
    rmSync(raw, { force: true })
  }
}
buildCompressed('windows', compressedExe)
// Windows 资源 API 仅在压缩后写入默认图标。
run('go', ['run', '-mod=vendor', './cmd/iconpatch', '--exe', compressedExe, '--icon', defaultIcon, '--out', cliExe], runtime, { CGO_ENABLED: '0', GOOS: 'windows', GOARCH: 'amd64' })
rmSync(compressedExe, { force: true })
const compressedLinux = join(temporary, 'project_board_linux_amd64.upx')
buildCompressed('linux', compressedLinux)
cpSync(compressedLinux, linuxCli)
rmSync(compressedLinux, { force: true })
const sums = [cliExe, linuxCli].map(file => {
  const sizeMB = statSync(file).size / 1048576
  if (sizeMB <= 0 || sizeMB > 10) throw new Error(`产物 ${file} 大小异常：${sizeMB.toFixed(2)}MB，必须非空且不超过 10MB`)
  const hash = createHash('sha256').update(readFileSync(file)).digest('hex')
  console.log(`产物：${file}；${sizeMB.toFixed(2)}MB；SHA256 ${hash}`)
  return `${hash}  ${basename(file)}\n`
})
writeFileSync(join(bin, 'VERSION'), version + '\n')
writeFileSync(join(bin, 'SHA256SUMS'), sums.join(''))
const example = join(skill, 'examples', 'rd-delivery')
const treeExample = join(skill, 'examples', 'tree-board')
const demoDir = resolve(process.env.FB_DEMO_DIR || join(skill, 'demo'))
const demo = join(demoDir, '研发交付看板示例.exe')
const treeDemo = join(demoDir, '多维表格联动示例.exe')
const smokeExe = join(temporary, 'smoke_board.exe')
run(cliExe, ['validate', '--dir', example, '--json'], runtime)
run(cliExe, ['validate', '--dir', treeExample, '--json'], runtime)
run(cliExe, ['pack', '--dir', example, '--out', smokeExe, '--json'], runtime)
run(cliExe, ['pack', '--dir', example, '--out', join(temporary, 'smoke_board_icon.exe'), '--json', '--icon', defaultIcon], runtime)
// 两种打包方式都成功后，再用普通打包产物更新分发示例。
mkdirSync(demoDir, { recursive: true })
cpSync(smokeExe, demo)
run(cliExe, ['pack', '--dir', treeExample, '--out', treeDemo, '--json'], runtime)
console.log(`构建完成：${version}；示例：${demo}、${treeDemo}`)
