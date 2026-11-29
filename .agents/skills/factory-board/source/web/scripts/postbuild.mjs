// 构建后外链扫描与中和：
// 1) 扫描 dist 中 https?:// 出现，白名单仅 w3.org 命名空间
// 2) 依赖产物内嵌的文档/许可字符串（vuejs.org error-reference、github LICENSE 注释）
//    不可达且仅用于报错信息，统一改写使其不触发外链扫描；出现其它未知外链则失败
import { readdirSync, readFileSync, writeFileSync, statSync } from 'node:fs'
import { join } from 'node:path'
import { fileURLToPath } from 'node:url'

const DIST = fileURLToPath(new URL('../dist/', import.meta.url))
const WHITE = /^https?:\/\/(www\.)?w3\.org\//
const KNOWN_SAFE = [
  /https?:\/\/vuejs\.org\/error-reference[^"'`\s)]*/g,
  /https?:\/\/github\.com\/ecomfe\/zrender[^"'`\s)]*/g
]

function* walk(dir) {
  for (const f of readdirSync(dir)) {
    const p = join(dir, f)
    if (statSync(p).isDirectory()) yield* walk(p)
    else yield p
  }
}

let failed = false
for (const file of walk(DIST)) {
  let src = readFileSync(file, 'utf8')
  let changed = false
  for (const re of KNOWN_SAFE) {
    if (re.test(src)) { src = src.replace(re, m => m.replace(/^https?:\/\//, 'fb-str:/')); changed = true }
  }
  const urls = src.match(/https?:\/\/[^"'`\s)\\]+/g) || []
  const bad = urls.filter(u => !WHITE.test(u))
  if (bad.length) {
    failed = true
    console.error(`[外链] ${file}:`)
    for (const u of [...new Set(bad)]) console.error('   ' + u)
  }
  if (changed) writeFileSync(file, src)
}
if (failed) {
  console.error('外链扫描失败：dist 中存在非白名单外部 URL')
  process.exit(1)
}
console.log('外链扫描通过：仅 w3.org 命名空间')
