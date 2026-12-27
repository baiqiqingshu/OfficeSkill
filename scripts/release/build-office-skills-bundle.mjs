#!/usr/bin/env node
import { createHash } from 'node:crypto';
import { execFileSync } from 'node:child_process';
import { mkdirSync, readFileSync, rmSync, statSync, writeFileSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const scriptDir = path.dirname(fileURLToPath(import.meta.url));
const repoRoot = path.resolve(scriptDir, '..', '..');
const configPath = path.join(repoRoot, 'release', 'office-skills-bundle.json');

function fail(message) {
  console.error(`error: ${message}`);
  process.exit(1);
}

function usage() {
  console.log(`Usage: node scripts/release/build-office-skills-bundle.mjs --version <x.y.z> [options]

Options:
  --version <x.y.z>   Bundle version, for example 1.0.0
  --out-dir <dir>     Output directory (default: temp/release)
  --commit <ref>      Git commit to package (default: HEAD)
  --help              Show this help
`);
}

function parseArgs(argv) {
  const options = {
    version: '',
    outDir: path.join(repoRoot, 'temp', 'release'),
    commit: 'HEAD',
  };

  for (let i = 0; i < argv.length; i += 1) {
    const arg = argv[i];
    if (arg === '--help' || arg === '-h') {
      usage();
      process.exit(0);
    }
    if (arg === '--version' || arg === '--out-dir' || arg === '--commit') {
      const value = argv[i + 1];
      if (!value) fail(`${arg} requires a value`);
      i += 1;
      if (arg === '--version') options.version = value;
      if (arg === '--out-dir') options.outDir = path.resolve(value);
      if (arg === '--commit') options.commit = value;
      continue;
    }
    fail(`unknown argument: ${arg}`);
  }

  if (!options.version) fail('--version is required');
  if (!/^\d+\.\d+\.\d+$/.test(options.version)) {
    fail(`version must use x.y.z format, got: ${options.version}`);
  }
  return options;
}

function git(args, options = {}) {
  return execFileSync('git', args, {
    cwd: repoRoot,
    encoding: options.encoding ?? 'utf8',
    stdio: ['ignore', 'pipe', 'pipe'],
  });
}

function sha256(filePath) {
  return createHash('sha256').update(readFileSync(filePath)).digest('hex');
}

function displayPath(filePath) {
  const relative = path.relative(repoRoot, filePath);
  return relative && !relative.startsWith('..') && !path.isAbsolute(relative)
    ? relative.split(path.sep).join('/')
    : filePath;
}

const options = parseArgs(process.argv.slice(2));

let config;
try {
  config = JSON.parse(readFileSync(configPath, 'utf8'));
} catch (error) {
  fail(`cannot read ${displayPath(configPath)}: ${error.message}`);
}

if (!config.name || !/^[a-z0-9][a-z0-9-]*$/.test(config.name)) {
  fail('bundle config name must use lowercase letters, digits and hyphens');
}
if (!Array.isArray(config.skills) || config.skills.length === 0) {
  fail('bundle config must list at least one skill');
}

const seenNames = new Set();
const seenPaths = new Set();
for (const skill of config.skills) {
  if (!skill || typeof skill.name !== 'string' || typeof skill.path !== 'string') {
    fail('each skill entry requires string name and path');
  }
  if (!/^[a-z0-9][a-z0-9-]*$/.test(skill.name)) {
    fail(`invalid skill name: ${skill.name}`);
  }
  if (skill.path !== `.agents/skills/${skill.name}`) {
    fail(`skill path must match .agents/skills/<name>: ${skill.path}`);
  }
  if (seenNames.has(skill.name) || seenPaths.has(skill.path)) {
    fail(`duplicate skill in bundle config: ${skill.name}`);
  }
  seenNames.add(skill.name);
  seenPaths.add(skill.path);
}

let commit;
let commitDate;
try {
  commit = git(['rev-parse', '--verify', `${options.commit}^{commit}`]).trim();
  commitDate = git(['show', '-s', '--format=%cI', commit]).trim();
} catch (error) {
  fail(`cannot resolve commit ${options.commit}: ${error.stderr?.toString().trim() || error.message}`);
}

for (const skill of config.skills) {
  try {
    git(['cat-file', '-e', `${commit}:${skill.path}/SKILL.md`]);
  } catch {
    fail(`missing tracked SKILL.md at ${commit}:${skill.path}/SKILL.md`);
  }
}

const skillPaths = config.skills.map((skill) => skill.path);
let treeOutput;
try {
  treeOutput = git(['ls-tree', '-r', '-l', '-z', commit, '--', ...skillPaths]);
} catch (error) {
  fail(`cannot inspect commit tree: ${error.stderr?.toString().trim() || error.message}`);
}

const skillStats = new Map(
  config.skills.map((skill) => [skill.name, { files: 0, bytes: 0 }]),
);

for (const entry of treeOutput.split('\0').filter(Boolean)) {
  const tabIndex = entry.indexOf('\t');
  if (tabIndex === -1) fail(`unexpected git ls-tree entry: ${entry}`);
  const meta = entry.slice(0, tabIndex).trim().split(/\s+/);
  const filePath = entry.slice(tabIndex + 1);
  if (meta[1] !== 'blob') continue;

  const skill = config.skills.find((item) => filePath.startsWith(`${item.path}/`));
  if (!skill) fail(`unexpected file outside configured skills: ${filePath}`);

  const bytes = Number(meta[3]);
  if (!Number.isFinite(bytes)) fail(`invalid file size for ${filePath}`);
  const stats = skillStats.get(skill.name);
  stats.files += 1;
  stats.bytes += bytes;
}

for (const skill of config.skills) {
  const { files } = skillStats.get(skill.name);
  if (files === 0) {
    fail(`no tracked files found for skill: ${skill.name}`);
  }
  if (skill.maxFiles === undefined) continue;
  if (!Number.isInteger(skill.maxFiles) || skill.maxFiles <= 0) {
    fail(`maxFiles for ${skill.name} must be a positive integer`);
  }
  if (files > skill.maxFiles) {
    fail(`${skill.name} has ${files} tracked files, exceeding maxFiles limit of ${skill.maxFiles}`);
  }
}

const tag = `${config.name}-v${options.version}`;
const zipName = `${tag}.zip`;
const manifestName = `${tag}-manifest.json`;
const checksumsName = `${tag}-SHA256SUMS.txt`;
const outDir = options.outDir;
const zipPath = path.join(outDir, zipName);
const manifestPath = path.join(outDir, manifestName);
const checksumsPath = path.join(outDir, checksumsName);

mkdirSync(outDir, { recursive: true });
rmSync(zipPath, { force: true });

try {
  execFileSync(
    'git',
    [
      '-c',
      'core.autocrlf=false',
      '-c',
      'core.eol=lf',
      'archive',
      '--format=zip',
      `--output=${zipPath}`,
      commit,
      '--',
      ...skillPaths,
    ],
    {
      cwd: repoRoot,
      stdio: ['ignore', 'inherit', 'inherit'],
    },
  );
} catch (error) {
  rmSync(zipPath, { force: true });
  fail(`git archive failed: ${error.message}`);
}

if (!statSync(zipPath).isFile() || statSync(zipPath).size === 0) {
  fail(`archive was not created: ${zipPath}`);
}

const zipSha256 = sha256(zipPath);
const zipBytes = statSync(zipPath).size;
const skills = config.skills.map((skill) => ({
  name: skill.name,
  path: skill.path,
  files: skillStats.get(skill.name).files,
  bytes: skillStats.get(skill.name).bytes,
}));
const totals = skills.reduce(
  (sum, skill) => ({
    skills: sum.skills + 1,
    files: sum.files + skill.files,
    bytes: sum.bytes + skill.bytes,
  }),
  { skills: 0, files: 0, bytes: 0 },
);

const manifest = {
  schemaVersion: 1,
  name: config.name,
  version: options.version,
  tag,
  sourceCommit: commit,
  sourceCommitDate: commitDate,
  archive: {
    file: zipName,
    format: 'zip',
    sha256: zipSha256,
    bytes: zipBytes,
    layout: '.agents/skills/<name>/',
  },
  totals,
  skills,
};
writeFileSync(manifestPath, `${JSON.stringify(manifest, null, 2)}\n`, 'utf8');

const manifestSha256 = sha256(manifestPath);
writeFileSync(
  checksumsPath,
  `${zipSha256}  ${zipName}\n${manifestSha256}  ${manifestName}\n`,
  'utf8',
);

console.log(`Built ${config.name} v${options.version} (${tag})`);
console.log(`Source commit: ${commit}`);
console.log(`Skills: ${totals.skills}, files: ${totals.files}, source bytes: ${totals.bytes}`);
console.log(`Archive: ${displayPath(zipPath)} (${zipBytes} bytes)`);
console.log(`SHA256: ${zipSha256}`);
console.log(`Manifest: ${displayPath(manifestPath)}`);
console.log(`Checksums: ${displayPath(checksumsPath)}`);
