import { execFileSync } from 'node:child_process';
import {
  accessSync, copyFileSync, cpSync, mkdirSync, mkdtempSync, readdirSync,
  readFileSync, renameSync, rmSync,
} from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

const src = dirname(fileURLToPath(import.meta.url));
const root = dirname(src);
const skill = join(root, '.agents', 'skills', 'case-map');
const example = join(skill, 'examples', '订单验核.md');
const output = join(skill, 'bin', 'case-map.exe');
const temp = join(root, 'temp');

// go:embed 不能引用模块之外的文件。只在临时模块中汇合前端和技能示例。
mkdirSync(temp, { recursive: true });
const stage = mkdtempSync(join(temp, 'case-map-'));
try {
  for (const name of readdirSync(src)) {
    if (name === 'go.mod' || name === 'go.sum' || name.endsWith('.go')) {
      copyFileSync(join(src, name), join(stage, name));
    }
  }
  cpSync(join(src, 'web'), join(stage, 'web'), { recursive: true });
  for (const name of ['index.html', 'app.js', 'window.js', 'model.js']) {
    accessSync(join(stage, 'web', name));
  }
  copyFileSync(example, join(stage, 'example.md'));
  const data = readFileSync(join(stage, 'example.md'));
  if (!new TextDecoder('utf-8', { fatal: true }).decode(data).trim()) {
    throw new Error(`示例不能为空：${example}`);
  }

  execFileSync('go', [
    'run', '-mod=readonly', './cmd/icon', join(stage, 'icon_windows_amd64.syso'),
  ], { cwd: src, env: { ...process.env, GOWORK: 'off' }, stdio: 'inherit' });

  const exe = join(stage, 'case-map.exe');
  execFileSync('go', [
    'build', '-mod=readonly', '-tags=desktop,production', '-trimpath', '-buildvcs=false',
    '-ldflags=-s -w -H=windowsgui', '-o', exe, '.',
  ], {
    cwd: stage,
    env: { ...process.env, GOOS: 'windows', GOARCH: 'amd64', CGO_ENABLED: '0', GOWORK: 'off' },
    stdio: 'inherit',
  });
  mkdirSync(dirname(output), { recursive: true });
  renameSync(exe, output);
  console.log(`已生成 ${output}`);
} finally {
  rmSync(stage, { recursive: true, force: true, maxRetries: 3 });
}
