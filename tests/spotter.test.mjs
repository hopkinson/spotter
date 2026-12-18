import assert from 'node:assert/strict';
import { execFileSync, spawn, spawnSync } from 'node:child_process';
import { once } from 'node:events';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { createInterface } from 'node:readline';
import test from 'node:test';
import { fileURLToPath, pathToFileURL } from 'node:url';

const root = fileURLToPath(new URL('..', import.meta.url));
const installer = path.join(root, 'scripts/install.mjs');
const learnScript = path.join(root, 'skills/spot-learn/scripts/learn.mjs');
const impeccable = path.join(root, 'bundled-skills/spot-impeccable/scripts');
const bundledSkills = [
  'spot-before-after-sketch', 'spot-ponytail', 'spot-ponytail-review', 'spot-diagnosing-bugs',
  'spot-communicating-concisely', 'spot-grilling', 'spot-verification-before-completion',
  'spot-impeccable', 'spot-design-taste-frontend',
];

function temp(t) {
  const directory = fs.mkdtempSync(path.join(fs.realpathSync(os.tmpdir()), 'spotter-test-'));
  t.after(() => fs.rmSync(directory, { recursive: true, force: true }));
  return directory;
}

function node(cwd, ...args) {
  return execFileSync(process.execPath, args, { cwd, encoding: 'utf8', stdio: 'pipe', timeout: 30_000 });
}

function probe(cwd, ...args) {
  const result = spawnSync(process.execPath, args, { cwd, encoding: 'utf8', timeout: 30_000 });
  if (result.error) throw result.error;
  return result;
}

function put(file, content) {
  fs.mkdirSync(path.dirname(file), { recursive: true });
  fs.writeFileSync(file, content);
}

function read(file) {
  return fs.readFileSync(file, 'utf8');
}

function entries(home) {
  return fs.readdirSync(home).filter(name => fs.existsSync(path.join(home, name, 'SKILL.md'))).sort();
}

test('manifest discovers public entries and bundled licenses', t => {
  const manifest = JSON.parse(read(path.join(root, '.agents/skills.json')));
  const discovered = manifest.entries.flatMap(entry => entries(path.join(root, entry.path))).sort();
  assert.deepEqual(discovered, ['spot-audit', 'spot-bug', 'spot-graph', 'spot-learn', 'spot-plan', 'spot-refactor', 'spot-release', 'spot-review', 'spot-trace', 'spot-update', 'spot-weekly']);
  for (const name of bundledSkills) {
    assert.ok(!discovered.includes(name), name);
    const directory = path.join(root, 'bundled-skills', name);
    assert.ok(fs.statSync(path.join(directory, 'LICENSE')).isFile());
    assert.ok(read(path.join(directory, 'SKILL.md')).replaceAll('\r\n', '\n').includes(`\nname: ${name}\n`));
  }
  for (const name of ['spot-impeccable', 'spot-design-taste-frontend']) {
    for (const directory of ['scripts', 'reference' + (name === 'spot-impeccable' ? '' : 's')]) {
      assert.ok(fs.statSync(path.join(root, 'bundled-skills', name, directory)).isDirectory());
    }
  }
  const impeccableSkill = read(path.join(impeccable, '../SKILL.md'));
  assert.ok(impeccableSkill.includes('.agents/bundled-skills/spot-impeccable/scripts/impeccable'));
  assert.doesNotMatch(impeccableSkill, /\.agents\/skills\/(?:spot-)?impeccable\//);
  const project = temp(t);
  fs.mkdirSync(path.join(project, '.agents/bundled-skills/spot-impeccable/scripts'), { recursive: true });
  node(project, path.join(impeccable, 'hook-admin.mjs'), 'on');
  assert.ok(read(path.join(project, '.codex/hooks.json')).includes('.agents/bundled-skills/spot-impeccable/scripts/hook.mjs'));
});

test('installed spot-graph isolates npm and refreshes the selected index after commits', t => {
  const directory = temp(t);
  const project = path.join(directory, 'git project');
  const bin = path.join(directory, 'bin');
  const log = path.join(directory, 'npm.log');
  const runtime = path.join(project, '.git/spotter-codegraph');
  const index = path.join(project, '.codegraph-test');
  const fixture = path.join(directory, 'fake-install.cjs');
  fs.mkdirSync(project);
  const pathKey = Object.keys(process.env).find(name => name.toLowerCase() === 'path') ?? 'PATH';
  const env = {
    ...process.env, [pathKey]: bin + path.delimiter + process.env[pathKey],
    SPOT_GRAPH_TEST_LOG: log, SPOT_GRAPH_TEST_INSTALLER: fixture, CODEGRAPH_DIR: '.codegraph-test',
  };
  const git = (...args) => spawnSync('git', args, { cwd: project, env, encoding: 'utf8', timeout: 30_000 });

  put(fixture, `
const fs = require('node:fs');
const path = require('node:path');
const packages = 'node_modules/@colbymchenry';
const codegraph = path.join(packages, 'codegraph');
const platform = path.join(packages, 'codegraph-' + process.platform + '-' + process.arch);
fs.appendFileSync(process.env.SPOT_GRAPH_TEST_LOG, process.cwd() + '\\n');
fs.mkdirSync(codegraph, { recursive: true });
fs.mkdirSync(platform, { recursive: true });
fs.copyFileSync(process.execPath, path.join(platform, process.platform === 'win32' ? 'node.exe' : 'node'));
fs.writeFileSync(path.join(codegraph, 'package.json'), '{"version":"1.6.2","main":"index.cjs"}');
fs.copyFileSync(path.join(__dirname, 'fake-shim.cjs'), path.join(codegraph, 'npm-shim.js'));
fs.copyFileSync(path.join(__dirname, 'fake-sdk.cjs'), path.join(codegraph, 'index.cjs'));
`);
  put(path.join(directory, 'fake-shim.cjs'), "require('node:fs').mkdirSync(process.env.CODEGRAPH_DIR, { recursive: true });");
  put(path.join(directory, 'fake-sdk.cjs'), `
const fs = require('node:fs');
const path = require('node:path');
exports.getCodeGraphDir = root => path.join(root, process.env.CODEGRAPH_DIR || '.codegraph');
exports.CodeGraph = { async open(root) {
  const index = exports.getCodeGraphDir(root);
  if (!fs.existsSync(index)) throw Error('Missing index: ' + index);
  return { async sync() {
    fs.appendFileSync(process.env.SPOT_GRAPH_TEST_LOG, 'sync ' + index + '\\n');
    console.log('fake CodeGraph output');
  }, destroy() {} };
} };
`);
  put(path.join(bin, 'npm'), '#!/bin/sh\nexec node "$SPOT_GRAPH_TEST_INSTALLER"\n');
  fs.chmodSync(path.join(bin, 'npm'), 0o755);
  put(path.join(bin, 'npm.cmd'), '@node "%SPOT_GRAPH_TEST_INSTALLER%"\r\n');
  put(path.join(project, 'npm.cmd'), '@echo SHADOW NPM>>"%SPOT_GRAPH_TEST_LOG%"\r\n@exit /b 1\r\n');
  assert.equal(git('init', '-q').status, 0);
  assert.equal(git('config', 'core.hooksPath', '.git/hooks').status, 0);
  assert.equal(git('config', 'user.name', 'Spotter test').status, 0);
  assert.equal(git('config', 'user.email', 'spotter@example.invalid').status, 0);
  assert.equal(git('config', 'commit.gpgSign', 'false').status, 0);
  node(project, installer, 'codex');
  const script = path.join(project, '.agents/skills/spot-graph/scripts/graph.mjs');
  const run = (...args) => spawnSync(process.execPath, [script, ...args], { cwd: project, env, encoding: 'utf8', timeout: 30_000 });
  const hook = path.join(project, '.git/hooks/post-commit');
  const existing = '#!/bin/sh\nexit 0\n';
  put(hook, existing);
  assert.match(run().stderr, /existing post-commit hook/);
  assert.equal(read(hook), existing);
  assert.ok(!fs.existsSync(log));
  fs.unlinkSync(hook);
  assert.equal(git('config', 'core.hooksPath', 'custom-hooks').status, 0);
  assert.match(run().stderr, /custom core\.hooksPath/);
  assert.ok(!fs.existsSync(log));
  assert.equal(git('config', 'core.hooksPath', '.git/hooks').status, 0);

  const enabled = run();
  assert.equal(enabled.status, 0, enabled.stderr);
  assert.deepEqual(read(log).trimEnd().split('\n'), [runtime, 'sync ' + index]);
  const managed = read(hook);
  const legacy = [
    '#!/bin/sh',
    '# Managed by Spotter. Disable with spot-graph --off.',
    '# Git shares hooks with linked worktrees, which have separate indexes.',
    'if [ "$(git rev-parse --absolute-git-dir)" != "$(git rev-parse --path-format=absolute --git-common-dir)" ]; then',
    '  exit 0',
    'fi',
    'if ! CODEGRAPH_TELEMETRY=0 npm exec --yes --ignore-scripts --loglevel=error --package=@colbymchenry/codegraph@1.6.2 --offline -- codegraph sync --quiet >/dev/null; then',
    "  printf '%s\\n' 'Spotter: CodeGraph refresh failed. Re-run spot-graph to refresh the index.' >&2",
    'fi',
    '',
  ].join('\n');
  const edited = legacy + '# Local change\n';
  put(hook, edited);
  assert.match(run('--off').stderr, /existing post-commit hook/);
  assert.match(run().stderr, /existing post-commit hook/);
  assert.equal(read(hook), edited);

  put(hook, legacy);
  assert.equal(run('--off').status, 0);
  assert.ok(!fs.existsSync(hook));
  put(hook, legacy);
  const upgraded = run();
  assert.equal(upgraded.status, 0, upgraded.stderr);
  assert.equal(read(hook), managed);
  if (process.platform !== 'win32') {
    fs.chmodSync(hook, 0o644);
    assert.equal(run().status, 0);
    assert.equal(fs.statSync(hook).mode & 0o777, 0o744);
  }

  delete env.CODEGRAPH_DIR;
  const before = read(log);
  assert.notEqual(git('commit', '-qm', 'Nothing to commit').status, 0);
  assert.equal(read(log), before);
  const first = git('commit', '--allow-empty', '-qm', 'First commit');
  assert.equal(first.status, 0, first.stderr);
  assert.equal(first.stdout + first.stderr, '');
  assert.equal(read(log).slice(before.length), 'sync ' + index + '\n');

  fs.rmdirSync(index);
  const second = git('commit', '--allow-empty', '-qm', 'Second commit');
  assert.equal(second.status, 0, second.stderr);
  assert.match(second.stderr, /Missing index: .*\.codegraph-test/);
  assert.match(second.stderr, /CodeGraph refresh failed/);
  assert.equal(git('log', '-1', '--format=%s').stdout.trim(), 'Second commit');
  assert.equal(run('--off').status, 0);
  assert.ok(!fs.existsSync(hook));
  const disabled = read(log);
  assert.equal(git('commit', '--allow-empty', '-qm', 'Third commit').status, 0);
  assert.equal(read(log), disabled);
});

test('installation updates one snapshot and preserves project files', t => {
  const directory = temp(t);
  const source = path.join(directory, 'source');
  const project = path.join(directory, 'project');
  fs.mkdirSync(project);
  for (const name of ['skills', 'bundled-skills', 'rules', 'scripts']) {
    fs.cpSync(path.join(root, name), path.join(source, name), { recursive: true });
  }
  const script = path.join(source, 'scripts/install.mjs');
  const agents = path.join(project, 'AGENTS.md');
  const claude = path.join(project, 'CLAUDE.md');
  const otherSkill = path.join(project, '.agents/skills/local-skill/SKILL.md');
  put(agents, '# Project rules\r\n');
  put(claude, '# Claude project rules\n');
  put(otherSkill, 'Project skill\n');
  node(project, script, 'codex', 'claude-code', 'antigravity-cli', 'pi');
  // Pi 项目安装复用项目根的 AGENTS.md，不建 agent 目录。
  assert.ok(!fs.existsSync(path.join(project, '.pi')));
  const receipt = path.join(project, '.spotter-install.json');
  const firstReceipt = read(receipt);
  node(project, script);
  assert.equal(read(receipt), firstReceipt);
  const oldRule = read(agents);
  assert.ok(oldRule.startsWith('# Project rules\r\n<!-- spotter:begin -->\r\n'));
  assert.equal(oldRule.split('<!-- spotter:begin -->').length - 1, 1);

  const entry = 'skills/spot-plan/SKILL.md';
  const helper = 'bundled-skills/spot-grilling/SKILL.md';
  const installedEntry = path.join(project, '.agents', entry);
  const originalEntry = read(installedEntry).replaceAll('\r\n', '\n').replaceAll('\n', '\r\n');
  put(installedEntry, originalEntry);
  node(project, script);
  const editedEntry = originalEntry + '\nLocal change.\n';
  put(installedEntry, editedEntry);
  for (const name of [entry, helper, 'rules/AGENTS.md']) {
    fs.appendFileSync(path.join(source, name), '\nUpdated checkout.\n');
  }
  const conflict = probe(project, script);
  assert.notEqual(conflict.status, 0);
  assert.match(conflict.stderr, /locally edited/);
  assert.equal(read(agents), oldRule);
  assert.equal(read(receipt), firstReceipt);
  assert.equal(read(installedEntry), editedEntry);
  put(installedEntry, originalEntry);
  fs.appendFileSync(agents, 'Project addition.\r\n');

  node(project, script);
  for (const [folder, rule] of [['.agents', agents], ['.claude', claude]]) {
    const home = path.join(project, folder);
    assert.deepEqual(entries(path.join(home, 'skills')).filter(name => name.startsWith('spot-')), entries(path.join(source, 'skills')));
    for (const name of [entry, helper]) {
      assert.deepEqual(fs.readFileSync(path.join(home, name)), fs.readFileSync(path.join(source, name)));
    }
    for (const name of ['spot-audit', 'spot-bug', 'spot-plan', 'spot-refactor', 'spot-review', 'spot-trace', 'spot-update']) {
      const skill = path.join(home, 'skills', name, 'SKILL.md');
      const refs = [...read(skill).matchAll(/`(\.\.\/\.\.\/bundled-skills\/[^`]+)`/g)];
      assert.ok(refs.length, name);
      for (const [, ref] of refs) assert.ok(fs.statSync(path.resolve(path.dirname(skill), ref)).isFile(), ref);
    }
    assert.match(read(rule), /Updated checkout\./);
  }

  node(project, script, '--remove');
  assert.ok(!fs.existsSync(receipt));
  assert.equal(read(agents), '# Project rules\r\nProject addition.\r\n');
  assert.equal(read(claude), '# Claude project rules\n');
  assert.equal(read(otherSkill), 'Project skill\n');
  for (const folder of ['.agents', '.claude']) {
    assert.ok(!fs.existsSync(path.join(project, folder, 'bundled-skills')));
    assert.ok(!entries(path.join(project, folder, 'skills')).some(name => name.startsWith('spot-')));
  }
});

test('installation rejects unmanaged rules before writing', t => {
  const project = temp(t);
  put(path.join(project, 'AGENTS.md'), '<!-- spotter:begin -->\n');
  const result = probe(project, installer);
  assert.notEqual(result.status, 0);
  assert.match(result.stderr, /Invalid Spotter markers/);
  assert.deepEqual(fs.readdirSync(project), ['AGENTS.md']);
});

test('project installation replaces the client set and keeps personal files', t => {
  const directory = temp(t);
  const source = path.join(directory, 'source');
  const project = path.join(directory, 'project');
  fs.mkdirSync(project);
  for (const name of ['skills', 'bundled-skills', 'rules', 'scripts']) {
    fs.cpSync(path.join(root, name), path.join(source, name), { recursive: true });
  }
  const script = path.join(source, 'scripts/install.mjs');
  const agents = path.join(project, 'AGENTS.md');
  const localSkill = path.join(project, '.agents/skills/local-skill/SKILL.md');
  const receipt = path.join(project, '.spotter-install.json');
  put(agents, '# Project rules\n');
  put(localSkill, 'Project skill\n');

  node(project, script, 'codex', 'pi');
  node(project, script, '--replace-tools', 'claude-code');

  assert.deepEqual(JSON.parse(read(receipt)).tools, ['claude-code']);
  assert.ok(!fs.existsSync(path.join(project, '.agents/bundled-skills')));
  assert.ok(!entries(path.join(project, '.agents/skills')).some(name => name.startsWith('spot-')));
  assert.ok(fs.existsSync(path.join(project, '.claude/skills/spot-plan/SKILL.md')));
  assert.ok(fs.existsSync(path.join(project, '.claude/bundled-skills/spot-impeccable/SKILL.md')));
  assert.match(read(path.join(project, 'CLAUDE.md')), /<!-- spotter:begin -->/);
  assert.match(read(path.join(project, 'CLAUDE.md')), /统一收尾/);
  assert.equal(read(agents), '# Project rules\n');
  assert.equal(read(localSkill), 'Project skill\n');

  node(project, script, '--remove');
  assert.ok(!fs.existsSync(receipt));
  assert.ok(!fs.existsSync(path.join(project, '.claude/bundled-skills')));
  assert.ok(!entries(path.join(project, '.claude/skills')).some(name => name.startsWith('spot-')));
  assert.equal(read(agents), '# Project rules\n');
  assert.equal(read(localSkill), 'Project skill\n');
});

test('updates files managed by the released Python installer', t => {
  const project = temp(t);
  const rules = path.join(project, 'AGENTS.md');
  const skill = path.join(project, '.agents/skills/spot-plan/SKILL.md');
  const helper = path.join(project, '.agents/bundled-skills/example.md');
  put(rules, '# Project rules\r\n<!-- spotter:begin -->\r\n# Spotter rules\r\n<!-- spotter:end -->\r\n');
  put(skill, 'Legacy skill\r\n');
  put(helper, 'Legacy helper\n');
  // Frozen output from commit 5ef8fba's installer using the files above.
  put(path.join(project, '.spotter-install.json'), JSON.stringify({
    tools: ['codex'],
    hashes: {
      '.agents/bundled-skills': 'ac2a3479e0ec837e4b31d963bd55c63ba371beb6ef2ceb24ff05522d505abbd5',
      '.agents/skills/spot-plan': 'b32ce8992602ba8ad561f46f323d85c3bd93e068e405c94ed222f40aac452920',
      'AGENTS.md': '2c8ba336b7a3849a0d2919e1523ebdcb9168521dba9ec382ec1cf439e1d5adc4',
    },
  }, null, 2).replaceAll('\n', '\r\n') + '\r\n');

  node(project, installer);
  assert.ok(read(rules).startsWith('# Project rules\r\n<!-- spotter:begin -->\r\n'));
  assert.deepEqual(fs.readFileSync(skill), fs.readFileSync(path.join(root, 'skills/spot-plan/SKILL.md')));
  assert.ok(!fs.existsSync(helper));
  assert.ok(fs.statSync(path.join(project, '.agents/bundled-skills/spot-grilling/SKILL.md')).isFile());
});

const npmCli = process.env.npm_execpath;
test('installs project rules and a runnable logger from the npm package', { skip: !npmCli && 'Run via npm test' }, t => {
  const directory = temp(t);
  const project = path.join(directory, 'project');
  fs.mkdirSync(project);
  node(root, npmCli, 'pack', '--offline', '--pack-destination', directory);
  const archives = fs.readdirSync(directory).filter(file => file.endsWith('.tgz'));
  assert.equal(archives.length, 1);
  const archive = path.join(directory, archives[0]);
  node(project, npmCli, 'exec', '--offline', '--yes', '--cache', path.join(directory, 'cache'), `--package=${archive}`, '--', 'spotter', 'codex');

  assert.match(read(path.join(project, 'AGENTS.md')), /<!-- spotter:begin -->/);
  const projectAlias = path.join(directory, 'project alias');
  fs.symlinkSync(project, projectAlias, process.platform === 'win32' ? 'junction' : 'dir');
  const installedLearn = path.join(projectAlias, '.agents/skills/spot-learn/scripts/learn.mjs');
  assert.match(node(project, installedLearn, '--help'), /spot-learn/);
});

test('installation rolls back when rules change during write', t => {
  const project = temp(t);
  const rules = path.join(project, 'AGENTS.md');
  put(rules, '# Project rules\n');
  const updated = '# Project rules\nEditor saved another line.\n';
  const concurrentEdit = `
    import fs from 'node:fs';
    import path from 'node:path';
    const rename = fs.renameSync;
    fs.renameSync = (file, destination) => {
      if (path.basename(file) === 'AGENTS.md') fs.writeFileSync(file, ${JSON.stringify(updated)});
      return rename(file, destination);
    };
    await import(process.argv[1]);
  `;
  const result = probe(project, '--input-type=module', '-e', concurrentEdit, pathToFileURL(installer).href);
  assert.notEqual(result.status, 0);
  assert.match(result.stderr, /File changed during installation/);
  assert.equal(read(rules), updated);
  assert.ok(!fs.existsSync(path.join(project, '.spotter-install.json')));
  assert.ok(!fs.existsSync(path.join(project, '.agents/bundled-skills')));
  assert.ok(!entries(path.join(project, '.agents/skills')).some(name => name.startsWith('spot-')));
});

test('frontend shortcut stays in the project and reads the bundled skill', t => {
  const parent = temp(t);
  fs.mkdirSync(path.join(parent, '.git'));
  const project = path.join(parent, 'project');
  const bundle = 'bundled-skills/spot-impeccable';
  for (const base of [path.join(parent, '.agents'), path.join(project, '.agents'), path.join(project, '.claude')]) {
    const helper = path.join(base, bundle);
    fs.mkdirSync(path.join(helper, 'scripts'), { recursive: true });
    put(path.join(helper, 'SKILL.md'), 'Bundled workflow');
  }
  const script = path.join(project, '.agents', bundle, 'scripts/spot-pin.mjs');
  fs.copyFileSync(path.join(impeccable, 'spot-pin.mjs'), script);
  assert.notEqual(probe(parent, script, 'pin', 'polish').status, 0);
  assert.ok(!fs.existsSync(path.join(parent, '.agents/skills/polish')));
  node(project, script, 'pin', 'polish');
  const shortcuts = ['.agents', '.claude'].map(folder => path.join(project, folder, 'skills/polish/SKILL.md'));
  for (const [index, folder] of ['.agents', '.claude'].entries()) {
    const shortcut = shortcuts[index];
    const [, ref] = /Read `([^`]+)`/.exec(read(shortcut));
    assert.equal(fs.realpathSync(path.resolve(path.dirname(shortcut), ref)), fs.realpathSync(path.join(project, folder, bundle, 'SKILL.md')));
  }
  const [shortcut, claudeShortcut] = shortcuts;
  const notes = path.join(path.dirname(shortcut), 'notes.txt');
  put(notes, 'Keep');
  const original = read(shortcut);
  const edited = original + '\nLocal instruction\n';
  put(shortcut, edited);
  for (const action of ['pin', 'unpin']) {
    assert.notEqual(probe(project, script, action, 'polish').status, 0);
    assert.equal(read(shortcut), edited);
    assert.ok(fs.existsSync(claudeShortcut));
  }
  put(shortcut, original);
  node(project, script, 'unpin', 'polish');
  assert.ok(fs.existsSync(notes));
  for (const file of shortcuts) assert.ok(!fs.existsSync(file));
});

test('recovers after the installer dies with rules in staging', t => {
  const project = temp(t);
  const rules = path.join(project, 'AGENTS.md');
  put(rules, '# Project rules\r\n');
  const interrupt = `
    import fs from 'node:fs';
    import path from 'node:path';
    const rename = fs.renameSync;
    fs.renameSync = (file, destination) => {
      rename(file, destination);
      if (path.basename(file) === 'AGENTS.md') process.exit(77);
    };
    await import(process.argv[1]);
  `;
  const crashed = probe(project, '--input-type=module', '-e', interrupt, pathToFileURL(installer).href);
  assert.equal(crashed.status, 77, crashed.stderr);
  assert.ok(!fs.existsSync(rules));
  put(rules, 'Concurrent edit\n');
  assert.notEqual(probe(project, installer, '--recover').status, 0);
  assert.equal(read(rules), 'Concurrent edit\n');
  const saved = path.join(project, 'saved-edit.md');
  fs.renameSync(rules, saved);
  node(project, installer, '--recover');
  assert.equal(read(rules), '# Project rules\r\n');
  assert.equal(read(saved), 'Concurrent edit\n');
  assert.ok(!fs.existsSync(path.join(project, '.spotter-install-staging')));
  assert.ok(!fs.existsSync(path.join(project, '.agents/bundled-skills')));
});

test('git ignore treats shell syntax as a literal filename', t => {
  const project = temp(t);
  execFileSync('git', ['init', '-q'], { cwd: project, stdio: 'pipe' });
  const fixture = '$(touch${IFS}audit-marker).html';
  put(path.join(project, fixture), '<p>Fixture</p>');
  put(path.join(project, '.gitignore'), 'ignored.html\n');
  const program = `
    import assert from 'node:assert/strict';
    const { isGeneratedFile } = await import(process.argv[1]);
    assert.equal(isGeneratedFile(process.argv[2]), false);
    assert.equal(isGeneratedFile('ignored.html'), true);
  `;
  node(project, '--input-type=module', '-e', program, pathToFileURL(path.join(impeccable, 'lib/is-generated.mjs')).href, fixture);
  assert.ok(!fs.existsSync(path.join(project, 'audit-marker')));
});

test('bundled taste skill gate reports off and stays within size budget', t => {
  const directory = temp(t);
  const skill = path.join(root, 'bundled-skills/spot-design-taste-frontend');
  const out = node(directory, path.join(skill, 'scripts/gate.mjs'));
  assert.match(out, /GATE: OFF/);
  let bytes = 0;
  for (const entry of fs.readdirSync(skill, { recursive: true })) {
    const file = path.join(skill, entry);
    if (fs.statSync(file).isFile()) bytes += fs.statSync(file).size;
  }
  assert.ok(bytes < 45 * 1024 * 1024, `${bytes} bytes`);
});

test('learn add writes formatted rule and deduplicates', t => {
  const project = temp(t);
  const target = path.join(project, 'rules.md');
  const common = [learnScript, '--target', target];

  // 写入第一条规则
  const output1 = node(project, ...common, 'add', '--rule', 'Windows 环境执行脚本统一规避通配符', '--category', '平台约定');
  assert.match(output1, /\[spot-learn 已沉淀\]/);
  assert.match(output1, /- 分类：平台约定/);
  assert.match(output1, /- 规则：Windows 环境执行脚本统一规避通配符/);

  // 再次写入相同规则，应当幂等跳过
  const output2 = node(project, ...common, 'add', '--rule', 'Windows 环境执行脚本统一规避通配符');
  assert.match(output2, /\[spot-learn 已存在\]/);

  const fileContent = read(target);
  const matches = fileContent.match(/Windows 环境执行脚本统一规避通配符/g);
  assert.equal(matches.length, 1);
});

test('learn add preserves dash-prefixed text values', t => {
  const project = temp(t);
  const target = path.join(project, 'rules.md');
  const command = [learnScript, '--target', target, 'add'];

  node(project, ...command, '--rule', '- 必须保留类型注解', '--category', '代码规范');
  const fileContent = read(target);
  assert.match(fileContent, /## 代码规范/);
  assert.match(fileContent, /- 必须保留类型注解/);
});

test('learn add outputs readable card and list renders recent records', t => {
  const project = temp(t);
  const target = path.join(project, 'rules.md');
  const emptyTarget = path.join(project, 'empty.md');

  assert.equal(node(project, learnScript, '--target', emptyTarget, 'list').trim(), '暂无已沉淀规则。');

  node(project, learnScript, '--target', target, 'add', '--rule', '规则一：只读排查优先');
  node(project, learnScript, '--target', target, 'add', '--rule', '规则二：每次修复留测试');

  const listOutput = node(project, learnScript, '--target', target, 'list');
  assert.match(listOutput, /# 已沉淀规则/);
  assert.match(listOutput, /- 规则一：只读排查优先/);
  assert.match(listOutput, /- 规则二：每次修复留测试/);
});

test('learn add preserves sections when headers share prefixes or repeat', t => {
  const project = temp(t);
  const target = path.join(project, 'rules.md');
  put(target, [
    '# 沉淀规则',
    '',
    '## 规则补充',
    '',
    '- 补充条目 A',
    '',
    '## 规则',
    '',
    '- 原有条目 1',
    '',
    '## 规则',
    '',
    '- 重复标题下的条目 2',
    '',
    '## 结尾分类',
    '',
    '- 结尾条目 3',
    '',
  ].join('\n'));

  node(project, learnScript, '--target', target, 'add', '--rule', '新增条目 X', '--category', '规则');
  const updated = read(target);
  assert.match(updated, /## 规则\n\n- 原有条目 1\n- 新增条目 X\n\n## 规则\n\n- 重复标题下的条目 2\n\n## 结尾分类\n\n- 结尾条目 3/);
  assert.match(updated, /## 规则补充\n\n- 补充条目 A/);
});

test('learn add does not treat substring of existing rule as duplicate', t => {
  const project = temp(t);
  const target = path.join(project, 'rules.md');
  node(project, learnScript, '--target', target, 'add', '--rule', '禁止使用 any 类型');
  const output = node(project, learnScript, '--target', target, 'add', '--rule', 'any');
  assert.match(output, /\[spot-learn 已沉淀\]/);
  assert.match(read(target), /- 禁止使用 any 类型\n- any\n/);
});

test('spot-hint detects file bloat and branch audit thresholds, and manages pre-commit hook', t => {
  const directory = temp(t);
  const project = path.join(directory, 'hint-project');
  fs.mkdirSync(project);
  const git = (...args) => spawnSync('git', args, { cwd: project, encoding: 'utf8', timeout: 30_000 });
  assert.equal(git('init', '-q').status, 0);
  assert.equal(git('config', 'user.name', 'Spotter test').status, 0);
  assert.equal(git('config', 'user.email', 'spotter@example.invalid').status, 0);
  assert.equal(git('config', 'commit.gpgSign', 'false').status, 0);

  const hintScript = path.join(root, 'scripts/spot-hint.mjs');

  // 1. Test hook install & uninstall
  const installResult = probe(project, hintScript, '--install');
  assert.equal(installResult.status, 0);
  const hookFile = path.join(project, '.git/hooks/pre-commit');
  assert.ok(fs.existsSync(hookFile));
  assert.match(read(hookFile), /Managed by Spotter \(spot-hint\)/);

  const uninstallResult = probe(project, hintScript, '--uninstall');
  assert.equal(uninstallResult.status, 0);
  assert.ok(!fs.existsSync(hookFile));

  // 2. Test file bloat check (>300 lines)
  const bigFile = path.join(project, 'src/heavy.js');
  put(bigFile, Array(350).fill('console.log("line");').join('\n'));
  git('add', 'src/heavy.js');

  const checkResult = probe(project, hintScript, '--check');
  assert.equal(checkResult.status, 0);
  assert.match(checkResult.stdout, /已膨胀至 350 行/);
  assert.match(checkResult.stdout, /spot-refactor/);
  // Non-TTY stdout carries no ANSI escapes.
  assert.doesNotMatch(checkResult.stdout, /\x1b\[/);

  // 3. Test commit threshold (>= 10 commits triggers audit hint)
  git('commit', '-m', 'commit 1');
  for (let i = 2; i <= 10; i++) {
    put(path.join(project, `src/file${i}.txt`), `content ${i}\n`);
    git('add', `src/file${i}.txt`);
    git('commit', '-m', `commit ${i}`);
  }
  const auditCheck = probe(project, hintScript, '--check');
  assert.equal(auditCheck.status, 0);
  assert.match(auditCheck.stdout, /10 次提交/);
  // No upstream in this fixture: report the branch total, never claim a baseline.
  assert.match(auditCheck.stdout, /当前分支全仓共 10 次提交，未找到可比基线/);
  assert.doesNotMatch(auditCheck.stdout, /自基线已累积/);
  assert.match(auditCheck.stdout, /spot-audit/);
  assert.match(auditCheck.stdout, /spot-audit --ux/);

  // 4. Test env override (SPOT_LINE_THRESHOLD=400 suppresses warning for 350 lines)
  const envCheck = spawnSync(process.execPath, [hintScript, '--check'], {
    cwd: project,
    env: { ...process.env, SPOT_LINE_THRESHOLD: '400' },
    encoding: 'utf8',
  });
  assert.equal(envCheck.status, 0);
  assert.doesNotMatch(envCheck.stdout, /已膨胀至 350 行/);

  // 5. Bundled upstream copies never trigger refactor advice.
  const bundled = path.join(project, 'bundled-skills/demo/scripts/live-browser.js');
  put(bundled, Array(350).fill('// upstream line').join('\n'));
  git('add', 'bundled-skills/demo/scripts/live-browser.js');
  const bundledCheck = probe(project, hintScript, '--check');
  assert.equal(bundledCheck.status, 0);
  assert.doesNotMatch(bundledCheck.stdout, /已膨胀/);
  assert.doesNotMatch(bundledCheck.stdout, /live-browser/);

  // 6. Bloat reminders stay aggregated: at most three entries plus a remainder count.
  for (const name of ['a', 'b', 'c', 'd']) {
    put(path.join(project, `src/${name}.js`), Array(350).fill('// line').join('\n'));
    git('add', `src/${name}.js`);
  }
  const cappedCheck = probe(project, hintScript, '--check');
  assert.equal(cappedCheck.status, 0);
  assert.equal(cappedCheck.stdout.match(/已膨胀至/g).length, 3);
  assert.match(cappedCheck.stdout, /另有 1 个文件超过 300 行/);

  // 7. With a reachable baseline the count is relative to it, not the whole repo.
  git('update-ref', 'refs/remotes/origin/main', git('rev-parse', 'HEAD~5').stdout.trim());
  git('branch', `--set-upstream-to=origin/main`, git('rev-parse', '--abbrev-ref', 'HEAD').stdout.trim());
  const baselineCheck = spawnSync(process.execPath, [hintScript, '--check'], {
    cwd: project,
    env: { ...process.env, SPOT_COMMIT_THRESHOLD: '5' },
    encoding: 'utf8',
  });
  assert.equal(baselineCheck.status, 0);
  assert.match(baselineCheck.stdout, /当前分支自基线已累积 5 次提交/);
  assert.doesNotMatch(baselineCheck.stdout, /全仓共/);
});

test('spot-hint preserves leading space in status porcelain fallback', t => {
  const directory = temp(t);
  const project = path.join(directory, 'hint-porcelain');
  fs.mkdirSync(project);
  const git = (...args) => spawnSync('git', args, { cwd: project, encoding: 'utf8', timeout: 30_000 });
  assert.equal(git('init', '-q').status, 0);
  assert.equal(git('config', 'user.name', 'Spotter test').status, 0);
  assert.equal(git('config', 'user.email', 'spotter@example.invalid').status, 0);
  assert.equal(git('config', 'commit.gpgSign', 'false').status, 0);

  const tracked = path.join(project, 'alpha.js');
  put(tracked, 'const a = 1;\n');
  assert.equal(git('add', 'alpha.js').status, 0);
  assert.equal(git('commit', '-m', 'add alpha').status, 0);
  assert.equal(git('commit', '--allow-empty', '-m', 'empty head').status, 0);

  put(tracked, Array(320).fill('const a = 1;').join('\n'));
  const checkResult = probe(project, path.join(root, 'scripts/spot-hint.mjs'), '--check');
  assert.equal(checkResult.status, 0);
  assert.match(checkResult.stdout, /文件 "alpha\.js" 已膨胀至 320 行/);
});

test('spot-hint triggers 7-day periodic and weekly reminders only when commits exist', t => {
  const directory = temp(t);
  const project = path.join(directory, 'ux-hint-project');
  fs.mkdirSync(project);
  const git = (args, env = process.env) => spawnSync('git', args, { cwd: project, env, encoding: 'utf8', timeout: 30_000 });
  assert.equal(git(['init', '-q']).status, 0);
  assert.equal(git(['config', 'user.name', 'Spotter test']).status, 0);
  assert.equal(git(['config', 'user.email', 'spotter@example.invalid']).status, 0);
  assert.equal(git(['config', 'commit.gpgSign', 'false']).status, 0);

  const hintScript = path.join(root, 'scripts/spot-hint.mjs');
  const runHint = (extraEnv = {}) => spawnSync(process.execPath, [hintScript, '--check'], {
    cwd: project,
    env: { ...process.env, ...extraEnv },
    encoding: 'utf8',
  });

  // Fixed local dates: Wednesday 2026-06-10 (non-weekly day) and Friday 2026-06-12 (weekly day)
  const wednesday = '2026-06-10T12:00:00';
  const friday = '2026-06-12T12:00:00';
  const eightDaysBeforeWed = '2026-06-02T12:00:00';
  const oneDayBeforeWed = '2026-06-09T12:00:00';

  put(path.join(project, 'src/app.js'), 'export const app = 1;\n');
  assert.equal(git(['add', 'src/app.js']).status, 0);
  assert.equal(git(['commit', '-m', 'release baseline'], {
    ...process.env,
    GIT_AUTHOR_DATE: eightDaysBeforeWed,
    GIT_COMMITTER_DATE: eightDaysBeforeWed,
  }).status, 0);
  assert.equal(git(['tag', 'v0.1.0']).status, 0);

  // No commits since old tag -> silent (no false alarm)
  const idleCheck = runHint({ SPOT_HINT_NOW: wednesday });
  assert.equal(idleCheck.status, 0);
  assert.doesNotMatch(idleCheck.stdout, /spot-audit/);
  assert.doesNotMatch(idleCheck.stdout, /spot-weekly/);

  // One new commit after 8-day-old tag -> triggers periodic reminder on Wednesday (no weekly)
  put(path.join(project, 'src/page.js'), 'export const page = 2;\n');
  assert.equal(git(['add', 'src/page.js']).status, 0);
  assert.equal(git(['commit', '-m', 'add page'], {
    ...process.env,
    GIT_AUTHOR_DATE: oneDayBeforeWed,
    GIT_COMMITTER_DATE: oneDayBeforeWed,
  }).status, 0);

  const periodicCheck = runHint({ SPOT_HINT_NOW: wednesday });
  assert.equal(periodicCheck.status, 0);
  assert.match(periodicCheck.stdout, /8 天/);
  assert.match(periodicCheck.stdout, /spot-audit/);
  assert.match(periodicCheck.stdout, /spot-audit --ux/);
  assert.match(periodicCheck.stdout, /spot-refactor/);
  assert.doesNotMatch(periodicCheck.stdout, /spot-weekly/);

  // Friday with author commit in last 7 days -> also triggers weekly reminder
  const weeklyCheck = runHint({ SPOT_HINT_NOW: friday });
  assert.equal(weeklyCheck.status, 0);
  assert.match(weeklyCheck.stdout, /spot-weekly/);

  // Env override suppresses periodic reminder when threshold is higher
  const suppressed = runHint({ SPOT_HINT_NOW: wednesday, SPOT_PERIODIC_DAYS: '30' });
  assert.equal(suppressed.status, 0);
  assert.doesNotMatch(suppressed.stdout, /spot-audit/);

  // Skill and rule definitions stay aligned
  const auditSkill = read(path.join(root, 'skills/spot-audit/SKILL.md'));
  assert.match(auditSkill, /spot-audit --ux/);
  assert.match(auditSkill, /实现过度设计/);
  assert.match(auditSkill, /交互繁琐/);
  assert.match(auditSkill, /文案啰嗦/);
  assert.match(auditSkill, /页面体验差/);
  assert.match(auditSkill, /Top 5/);
  assert.match(auditSkill, /默认审计工作区未提交改动/);
  assert.match(auditSkill, /工作区干净/);

  const rules = read(path.join(root, 'rules/AGENTS.md'));
  assert.match(rules, /spot-audit --ux/);
  assert.match(rules, /spot-refactor/);
  assert.match(rules, /spot-weekly/);
  assert.match(rules, /7 天/);
  assert.match(rules, /择一推荐/);
});

test('refactor and audit advertise their modes in the description users see', () => {
  const refactor = read(path.join(root, 'skills/spot-refactor/SKILL.md'));
  assert.match(refactor, /description: .*用法：spot-refactor \[路径\] \[--structure\|--clean\|--optimize\]/);
  // Every mode named in the description must have an oral trigger in the body.
  assert.match(refactor, /口语「清死代码/);
  assert.match(refactor, /口语「看结构/);
  assert.match(refactor, /无命中维度不出小节、只按下一条合并提示/);
  assert.match(refactor, /三个维度都无命中时不提示/);

  const audit = read(path.join(root, 'skills/spot-audit/SKILL.md'));
  assert.match(audit, /description: .*用法：spot-audit \[起点\] \[--full\] \[--ux\]/);
  assert.match(audit, /报告末尾用一行交代本次范围与没跑的部分/);
});

test('rules and review require test assertions to cover the change target', () => {
  const rules = read(path.join(root, 'rules/AGENTS.md'));
  assert.match(rules, /断言直接覆盖本次改动目标/);
  assert.match(rules, /断言未覆盖改动目标或环境缺失无法独立复跑时按「关键验证缺口」处理/);
  // The evidence ladder keeps one owner: the boundary check, not a second copy of the assertion rule.
  assert.match(rules, /检查用例实际执行、没有被跳过/);
  assert.doesNotMatch(rules, /绿灯代替验证/);
  const review = read(path.join(root, 'skills/spot-review/SKILL.md'));
  assert.match(review, /断言直接覆盖本次改动目标并能抓到失败/);
  // The gap definition lives in rules only; review points at it instead of restating.
  assert.match(review, /「测试与证据阶梯」的「关键验证缺口」定义/);
  assert.doesNotMatch(review, /环境缺失导致无法独立复跑/);
  assert.match(review, /只输出发现/);
  assert.match(review, /证据不足按「关键验证缺口」报告/);
  assert.match(review, /无法补齐证据时列为关键验证缺口/);
  assert.match(rules, /另用 1 行报告验证与关键验证缺口/);
  assert.doesNotMatch(review, /验证证据遵循/);
  assert.match(rules, /无阻断时交付审查结论与缺口/);
});

test('plan and bug enforce 6-dimension boundary self-check (hits only) and delegate sketch rules to one owner', () => {
  const dimensions = ['输入与数据', '状态与交互', '调用方与兼容', '权限与风控', '外部依赖与环境', '资源与规模'];
  const rules = read(path.join(root, 'rules/AGENTS.md'));
  assert.match(rules, /草图规范/);
  assert.match(rules, /不用右侧封闭竖线/);
  assert.match(rules, /同一张图最多 3 个场景/);
  assert.match(rules, /不用表格、标签行/);
  assert.match(rules, /图外最多 2 行/);
  assert.match(rules, /晦涩术语/);
  for (const file of ['skills/spot-plan/SKILL.md', 'skills/spot-bug/SKILL.md']) {
    const content = read(path.join(root, file));
    assert.match(content, /6 维边界门禁（内部全查、屏幕只列命中）/);
    assert.match(content, /其余边界不涉及/);
    assert.match(content, /怎么验/);
    assert.match(content, /验收草图/);
    assert.match(content, /「草图规范」/);
    for (const dim of dimensions) {
      assert.ok(content.includes(dim), `${file} missing boundary dimension: ${dim}`);
    }
  }
  const bug = read(path.join(root, 'skills/spot-bug/SKILL.md'));
  assert.match(bug, /边界反查/);
  assert.match(bug, /原 Bug 复现/);
});

test('closeout reports lead with per-point before/after sketches and a reproduce path', () => {
  const rules = read(path.join(root, 'rules/AGENTS.md'));
  assert.match(rules, /改动段逐点给实际对照/);
  assert.match(rules, /每点独立成块、块间空一行/);
  assert.match(rules, /每点补 1 行「你从哪能看到」，写成/);
  assert.match(rules, /\[文件名\]\(\/绝对路径#L24\)/);
  assert.match(rules, /不写裸 `path:line` 或行内代码/);
  // A point must show the real before/after, not one sentence of prose.
  assert.match(rules, /禁止用一句话概括改动/);
  assert.match(rules, /代码与行为改动直接贴 ```diff 围栏/);
  assert.match(rules, /纯文案直接两行 `改前 → 改后`/);
  // `你能看到` is a sketch now; single newlines collapse, so prose there reads as one line.
  assert.match(rules, /验证段固定三行：`你能看到` 用 1 张极简 `text` 草图/);
  assert.match(rules, /轻量路径给 1 行 `改前 → 改后`/);
  assert.match(rules, /改前\/改后 `text` 线框（缺改前时用现状截图或线框代替）/);
  for (const file of ['skills/spot-plan/SKILL.md', 'skills/spot-bug/SKILL.md']) {
    const content = read(path.join(root, file));
    assert.match(content, /按公共规则「证据展示」交付/);
    // The three-part format lives in rules only; skills must not restate it.
    assert.doesNotMatch(content, /逐点改前\/改后|不贴整份「文件:行」改动清单/);
  }
  // Findings and code inventories use the same clickable file link, never bare path:line.
  for (const file of ['skills/spot-trace/SKILL.md', 'skills/spot-review/SKILL.md', 'skills/spot-audit/SKILL.md']) {
    const content = read(path.join(root, file));
    assert.match(content, /绝对路径#L行号/);
    assert.doesNotMatch(content, /path:line|path\/to\//);
  }
  // The closeout stays one decision list; review delegates its shared branches to it.
  assert.match(rules, /标题独占一行/);
  // Pure-UI tasks keep both closeout shapes: remaining items vs none.
  assert.match(rules, /在客户端目视确认上述位置后即可收工/);
  assert.match(rules, /不写「即可收工」/);
  assert.match(read(path.join(root, 'skills/spot-review/SKILL.md')), /按公共规则「统一收尾」决定首选动作/);
  assert.match(read(path.join(root, 'skills/spot-review/SKILL.md')), /逐点交改前\/改后与复现入口/);
});

test('findings render as one block per item with a bulleted field per line', () => {
  const rules = read(path.join(root, 'rules/AGENTS.md'));
  // One owner for the layout: the client renders a single newline as a space,
  // so fields must be list items to actually break.
  assert.match(rules, /分块排版/);
  assert.match(rules, /下面每个字段单独一行并带 `- `/);
  assert.match(rules, /首行写定位信息（序号、级别、文件链接，按场景取舍）/);
  assert.match(rules, /多数聊天客户端会把单换行渲染成空格/);
  assert.match(rules, /单块合计 ≤4 行/);
  for (const file of ['skills/spot-review/SKILL.md', 'skills/spot-audit/SKILL.md', 'skills/spot-trace/SKILL.md']) {
    const content = read(path.join(root, file));
    assert.match(content, /按公共规则「分块排版」成块/);
    // Restating the line-per-field wording here is what drifted last time.
    assert.doesNotMatch(content, /下面逐行写|下面逐行 `|每条独立成块/);
  }
  const trace = read(path.join(root, 'skills/spot-trace/SKILL.md'));
  assert.match(trace, /次行 `- 成本：/);
  // The closeout skill mirrors the sketch form instead of describing it again.
  assert.match(read(path.join(root, 'bundled-skills/spot-verification-before-completion/SKILL.md')), /one minimal `text` sketch/);
  assert.match(read(path.join(root, 'bundled-skills/SOURCES.md')), /你能看到画成极简草图/);
});

test('numbered routes keep their numbering and progress across steps', () => {
  const rules = read(path.join(root, 'rules/AGENTS.md'));
  assert.match(rules, /清单推进/);
  assert.match(rules, /第 X\/N 项：名称/);
  assert.match(rules, /不改号/);
  assert.match(rules, /单位与编号沿用报告原文/);
  // Continuing the list leads the closeout and only yields to a blocker or missing evidence.
  assert.match(rules, /继续清单下一项（清单未清空时优先于审查与交付）→ 调用审查（改动完成且测试通过）/);
  assert.match(rules, /首选固定为「继续第 X 项：名称」/);
  assert.match(rules, /清单未清空时首选「继续第 X 项：名称」/);
  // The closeout sequence has one owner; the spec must not drift back ahead of the list.
  const spec = read(path.join(root, 'docs/WORKFLOW_SPEC.md'));
  assert.match(spec, /继续清单下一项（清单未清空时优先于审查与交付） → 调用审查/);
  // Review may ride alongside an unfinished list; commit and release may not.
  assert.match(rules, /`\/spot-review`（或「修复建议」）可并列列出，不因当轮审查而消失/);
  assert.match(rules, /`\/spot-review` 可并列列出，提交与发布不在此列/);
  assert.doesNotMatch(rules, /提交、发布并列/);
  assert.match(rules, /提交与发布只在清单清空后给/);
  // A remaining step may not vanish silently, and hazards may not borrow step numbers.
  assert.match(rules, /逐项标「完成 \/ 未完成 \/ 建议放弃」/);
  assert.match(rules, /静默消失按漏项处理/);
  assert.match(rules, /不并入实施清单的编号/);
  // Continuing the list points at the first unfinished step, even when steps finish out of order.
  assert.match(rules, /第一个未完成项/);
  // The list lives in the reply text, so a host todo tool cannot be its only copy.
  assert.match(rules, /先在正文列出全部编号与名称并画进度草图/);
  assert.match(rules, /之后每轮沿用上一轮正文的清单与编号画草图，工具里只剩当前项算没记/);
  // Checklist progress uses a status sketch instead of prose restatement.
  assert.match(rules, /\*\*进度草图\*\*/);
  assert.match(rules, /`✓` 已完成 \/ `⟳` 进行中 \/ `·` 待办/);
  assert.match(rules, /一行最多 6 项/);
  assert.match(spec, /进度草图/);
  assert.doesNotMatch(spec, /简列剩余编号/);
  assert.match(rules, /\*\*首选动作\*\*先按「清单推进」核对剩余项/);
  // The queue rule has one owner; the entry skills must only reference it.
  const trace = read(path.join(root, 'skills/spot-trace/SKILL.md'));
  assert.match(trace, /按公共规则「清单推进」/);
  assert.match(trace, /固定编号/);
  assert.match(trace, /不单独占步骤编号/);
  assert.doesNotMatch(trace, /全部通过后，若路线中仍有未实施的后续步骤/);
  for (const file of ['skills/spot-audit/SKILL.md', 'skills/spot-refactor/SKILL.md', 'skills/spot-review/SKILL.md']) {
    const content = read(path.join(root, file));
    assert.match(content, /按公共规则「清单推进」/);
    // Restating the remainder logic here would drift from rules again.
    assert.doesNotMatch(content, /简列剩余编号|列出剩余编号/);
  }
});

test('batch progression runs items serially without skipping confirmations or mixing review scopes', () => {
  const rules = read(path.join(root, 'rules/AGENTS.md'));
  assert.match(rules, /\*\*批量推进\*\*/);
  assert.match(rules, /用户回复「批量推进」后/);
  assert.match(rules, /按原编号顺序处理整张未完成清单/);
  assert.match(rules, /每项仍走原有风险确认/);
  assert.match(rules, /先备好方案或 diff 再原地停住/);
  assert.match(rules, /确认后从本项继续/);
  assert.match(rules, /审查只传 `git diff <基线>` 的增量/);
  assert.match(rules, /三轮复审仍有阻断时才停/);
  assert.match(rules, /审查新发现不计入本批清单/);
  assert.match(rules, /提交与发布不自动做/);
  assert.match(rules, /尚未进入批量推进、清单至少 2 项且未清空时.*提示 `回复「批量推进」`/);
  assert.match(rules, /批量推进授权内，每项（含轻量项）完成实施与验证后都要审查/);
  assert.match(rules, /不适用轻量项不强制审查的例外/);
  assert.match(rules, /每项开工前必须留下可复查的本项基线/);
  assert.match(rules, /运行 `git stash create`/);
  assert.match(rules, /审查只传 `git diff <基线>` 的增量/);
  assert.match(rules, /暂停确认或补证据时只给当前项的确认\/继续入口，不重复列「批量推进」/);
  // The review exception must not turn the normal one-item flow into an automatic batch.
  const review = read(path.join(root, 'skills/spot-review/SKILL.md'));
  assert.match(review, /批量推进授权内直接修复、复测并自动复审，无需重复审批方案或等这句确认/);
  assert.match(review, /批量推进授权内直接修复、复测并复审，不等「修复建议」确认，也不单列该入口/);
  assert.match(review, /批量推进授权内直接进入下一项/);
  const spec = read(path.join(root, 'docs/WORKFLOW_SPEC.md'));
  assert.match(spec, /尚未进入批量推进、编号清单有至少 2 项且未清空时，【下一步操作】在「继续第 X 项」旁附 `回复「批量推进」`/);
  assert.match(spec, /每项仍走原有风险确认/);
  assert.match(spec, /每项（含轻量项）完成实施与验证后都要审查/);
  assert.match(spec, /每项开工前必须留下可复查的本项基线/);
  assert.match(spec, /审查只传 `git diff <基线>` 的增量/);
  // Entry skills keep their single-item wording, but must defer when a batch is authorized.
  assert.match(read(path.join(root, 'skills/spot-audit/SKILL.md')), /非批量推进时推荐继续下一批.*批量推进授权内直接进入下一项/);
  assert.match(read(path.join(root, 'skills/spot-refactor/SKILL.md')), /非批量推进时仍有未处理项才推荐下一项.*批量推进授权内直接进入下一项/);
  assert.match(read(path.join(root, 'skills/spot-trace/SKILL.md')), /非批量推进时推荐继续下一步.*批量推进授权内直接进入下一步/);
  // Prompt behavior needs a real conversation replay, not just text assertions.
  const replay = read(path.join(root, 'tests/workflow-replay.md'));
  assert.match(replay, /## 案例 19：批量推进与审查闭环/);
  assert.match(replay, /过审后自动进入第 2 项，不等「下一项」指令/);
  assert.match(replay, /第 2 项确认前不改代码/);
  assert.match(replay, /全部完成后回到提交入口，不自动提交或发布/);
  assert.match(replay, /停住时只提示当前项确认入口、不重复列「批量推进」/);
});

test('frontend routing keeps one criterion in the rules', () => {
  const rules = read(path.join(root, 'rules/AGENTS.md'));
  const plan = read(path.join(root, 'skills/spot-plan/SKILL.md'));
  assert.match(rules, /^- 前端分流口径：.*对外营销/m);
  // spot-plan defers to that line; restating the category list is how the two drifted apart.
  assert.match(plan, /公共规则「前端」段的「前端分流口径」/);
  assert.doesNotMatch(plan, /Landing Page/);
});

test('spot-plan settles competing options itself instead of showing both sides', () => {
  const plan = read(path.join(root, 'skills/spot-plan/SKILL.md'));
  // The agent checks the deciding fact and recommends one option; both sides on screen
  // push the judgement back to the user, which is what this rule removed.
  assert.match(plan, /两个候选都站得住时，先自己查能定胜负的事实，再只给一个推荐/);
  assert.match(plan, /不罗列双方论证，也不把选择退回用户/);
  // Preference choices have no fact to check, so they stay in step 2's question.
  assert.match(plan, /能用事实判优劣的技术选型/);
  assert.match(plan, /用户偏好类取舍仍按第 2 步问/);
  assert.doesNotMatch(plan, /反向最强|翻盘变量|改判证据|双向钢人论证/);
});

test('spot-trace answers one hop unless a full walkthrough is asked for', () => {
  const trace = read(path.join(root, 'skills/spot-trace/SKILL.md'));
  // A specific question pays for one hop, not six sections.
  assert.match(trace, /\*\*追问模式\*\*/);
  assert.match(trace, /只答被问到的那段 \+ 第 4 节代码清单/);
  assert.match(trace, /不画界面草图、不出实施路线/);
  // The old wording still means the full walkthrough, so existing callers keep their shape.
  assert.match(trace, /\*\*全景模式\*\*/);
  assert.match(trace, /「整理 \/ 走查 \/ 全景」/);
  // Every hop carries its source, or the route is a guess.
  assert.match(trace, /每个跳转标 `\[文件#L行\]`/);
  assert.match(trace, /标不出出处的那一跳不写/);
  // No sixth-section route means no step numbers to promise.
  assert.match(trace, /追问模式没有路线就没有步号/);
  // A pitfall note must state who owns it: a step's acceptance, a numbered step, or explicitly not done.
  assert.match(trace, /最容易踩坑的边界最多 2 条，每条必须写明归属/);
  assert.match(trace, /第 N 步验收/);
  assert.match(trace, /升为带编号的一步/);
  assert.match(trace, /\[不做\]` 和原因/);
});

test('spot-trace draws a feature map instead of an execution flow', () => {
  const trace = read(path.join(root, 'skills/spot-trace/SKILL.md'));
  assert.match(trace, /出图画「功能地图」，不按执行先后串成流程图/);
  for (const part of ['入口', '页面或模块', '功能点', '数据与状态']) assert.ok(trace.includes(part), part);
  assert.match(trace, /分组框、层级和连线表达归属与交互/);
  assert.match(trace, /纯后台功能把页面或模块画成服务\/任务模块/);
  assert.match(trace, /不把函数调用流水和文件名堆进去/);
  assert.doesNotMatch(trace, /主干流程与关键分支；纯后台功能画数据场景卡片 \+ 流程/);
  const sketch = read(path.join(root, 'bundled-skills/spot-before-after-sketch/SKILL.md'));
  assert.match(sketch, /改前\/改后与验收草图最多 3 个场景\/分区/);
  assert.match(sketch, /入口技能有专用版式（如 `spot-trace` 的功能地图）时从其规定/);
});

test('sketch skills offer PNG on request and keep only the latest 20 visuals', t => {
  const sketch = read(path.join(root, 'bundled-skills/spot-before-after-sketch/SKILL.md'));
  const rules = read(path.join(root, 'rules/AGENTS.md'));
  const trace = read(path.join(root, 'skills/spot-trace/SKILL.md'));
  // One shared guide owns the on-request PNG flow, so every sketch caller follows the same trigger and retention.
  assert.match(sketch, /## 按需出图（PNG）/);
  assert.match(sketch, /默认不出图/);
  assert.match(sketch, /只在【下一步操作】里作为最后一项写一次 `- 需要看示意图：回复「出图」`/);
  assert.match(sketch, /没有其他后续时它是唯一一项/);
  assert.match(sketch, /同轮多张草图也只提示一次/);
  assert.match(sketch, /node scripts\/render\.mjs/);
  assert.match(sketch, /~\/\.spotter\/visuals\//);
  assert.match(sketch, /只留最近 20 张/);
  // The shared rule covers plan, bug, repair delivery and UI-walkthrough replies that show wireframes or flows.
  assert.match(rules, /\*\*按需出图\*\*：回复里给了界面线框、流程或改前\/改后草图后，只在【下一步操作】里作为最后一项写 `- 需要看示意图：回复「出图」`/);
  assert.match(rules, /同轮多张草图只提一次，已经出过图就不再提示/);
  assert.match(rules, /没有其他后续时它是唯一一项/);
  assert.match(read(path.join(root, 'docs/WORKFLOW_SPEC.md')), /在【下一步操作】末尾加一项 `- 需要看示意图：回复「出图」`/);
  const helper = /草图与按需出图读取 `\.\.\/\.\.\/bundled-skills\/spot-before-after-sketch\/SKILL\.md`/;
  assert.match(read(path.join(root, 'skills/spot-plan/SKILL.md')), helper);
  assert.match(read(path.join(root, 'skills/spot-bug/SKILL.md')), helper);
  assert.match(trace, /全景模式默认不出图/);
  assert.match(trace, /按公共规则「按需出图」提示一次「出图」/);
  assert.match(trace, /随包草图技能的「按需出图」规范/);
  const script = path.join(root, 'bundled-skills/spot-before-after-sketch/scripts/render.mjs');
  assert.ok(fs.existsSync(script));
  assert.ok(!fs.existsSync(path.join(root, 'skills/spot-trace/scripts/render.mjs')));

  const home = temp(t);
  const dir = path.join(home, '.spotter', 'visuals');
  fs.mkdirSync(dir, { recursive: true });
  fs.writeFileSync(path.join(dir, 'keep.txt'), 'not a visual');
  const base = Date.now() - 100_000;
  for (let i = 0; i < 25; i++) {
    const file = path.join(dir, `old-${String(i).padStart(2, '0')}.png`);
    fs.writeFileSync(file, Buffer.from([0x89, 0x50, 0x4e, 0x47]));
    fs.utimesSync(file, new Date(base + i * 1000), new Date(base + i * 1000));
  }

  const result = spawnSync(process.execPath, [script, '客户列表 流程'], {
    input: '<!doctype html><html lang="zh-CN"><body style="margin:0;padding:32px;font-family:sans-serif;background:#f4f6fa"><h1>客户列表 · 示意图</h1><p>[查询] [新增客户]</p></body></html>',
    encoding: 'utf8',
    timeout: 30_000,
    env: { ...process.env, HOME: home },
  });
  if (result.status === 2) {
    t.skip(`no local browser: ${result.stderr.trim()}`);
    return;
  }
  assert.equal(result.status, 0, result.stderr);
  const output = result.stdout.trim();
  assert.equal(path.dirname(output), dir);
  const png = fs.readFileSync(output);
  assert.deepEqual([...png.subarray(0, 8)], [0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]);
  assert.equal(png.readUInt32BE(16), 2400, '应按 1200px 视口的 2 倍清晰度出图');
  const height = png.readUInt32BE(20);
  assert.ok(height >= 200 && height < 900, `应只截内容高度，不应留整屏空白（实际 ${height}px）`);

  const names = fs.readdirSync(dir).sort();
  assert.equal(names.filter(name => name.endsWith('.png')).length, 20);
  assert.ok(names.includes(path.basename(output)));
  assert.ok(names.includes('keep.txt'));
  for (let i = 0; i < 6; i++) assert.ok(!names.includes(`old-${String(i).padStart(2, '0')}.png`));
  for (let i = 6; i < 25; i++) assert.ok(names.includes(`old-${String(i).padStart(2, '0')}.png`));
});

test('host choice tool offers clickable options without dropping the closeout text', () => {
  const rules = read(path.join(root, 'rules/AGENTS.md'));
  assert.match(rules, /\*\*现成选项直接点\*\*/);
  assert.match(rules, /宿主选择题工具出可点选项/);
  assert.match(rules, /【下一步操作】照写/);
  assert.match(rules, /没有该工具就退回纯文字/);
  const spec = read(path.join(root, 'docs/WORKFLOW_SPEC.md'));
  assert.match(spec, /宿主选择题工具出可点选项/);
  assert.match(spec, /最容易踩坑的边界不是悬空提醒/);
});

test('review closeout adds a trace walkthrough reminder without gating delivery', () => {
  const rules = read(path.join(root, 'rules/AGENTS.md'));
  // The reminder joins the single maintenance slot, names the feature, and never blocks commit.
  assert.match(rules, /链路梳理（`spot-trace`）、审计（含体验评审）、重构、周报共用该名额/);
  assert.match(rules, /审查通过且本次有改动时默认优先推荐 `\/spot-trace <功能名>` 走查本次链路，并提示走查后回复「出图」看功能图（不阻断提交）/);
  const review = read(path.join(root, 'skills/spot-review/SKILL.md'));
  assert.match(review, /本次有改动时一并给出链路梳理提醒（`\/spot-trace <功能名>`，带具体功能名，走查后回复「出图」看功能图，不阻断提交）/);
  // Pure read-only reviews keep their natural end: the replay case still says so.
  const replay = read(path.join(root, 'tests/workflow-replay.md'));
  assert.match(replay, /纯只读审查无后续待办时直接结束/);
  assert.match(replay, /实际改动后的审查通过时附带一次链路梳理提醒（带具体功能名，并提示走查后回复「出图」看功能图，不阻断提交）/);
  const spec = read(path.join(root, 'docs/WORKFLOW_SPEC.md'));
  assert.match(spec, /过审且有未提交改动：\n【下一步操作】\n- 回复「提交」或 \/spot-release\n- \/spot-trace <功能名>（走查后回复「出图」看功能图，不阻断提交）/);
});

test('rules require the automatic update check at the top of a closeout', () => {
  const rules = read(path.join(root, 'rules/AGENTS.md'));
  assert.match(rules, /自动更新检查.*spot-update\/scripts\/check\.mjs/);
  assert.match(rules, /正文最顶部独占一块「⬆️ 有新版本可用」/);
  // Update notices stop competing for the single maintenance-reminder slot.
  assert.match(rules, /审计（含体验评审）、重构、周报共用该名额/);
  assert.ok(fs.statSync(path.join(root, 'skills/spot-update/scripts/check.mjs')).isFile());
});

test('update check stays silent unless upstream moved, and throttles to once a day', async t => {
  const { checkUpdates } = await import(pathToFileURL(path.join(root, 'skills/spot-update/scripts/check.mjs')).href);
  const home = temp(t);
  const installed = 'a'.repeat(40);
  const upstream = 'b'.repeat(40);
  let calls = 0;
  const head = () => { calls += 1; return upstream; };
  const project = temp(t);
  put(path.join(project, '.spotter-install.json'), JSON.stringify({ tools: ['codex'], hashes: {}, sourceCommit: installed }));

  const found = checkUpdates({ root: project, home, head });
  assert.equal(found.upstream, upstream);
  assert.match(found.command, new RegExp(`spotter#${upstream} --source-commit ${upstream}$`));
  assert.doesNotMatch(found.command, /--global/);

  // Same install, same day: cached, so no second upstream lookup.
  assert.equal(checkUpdates({ root: project, home, head }), null);
  assert.equal(calls, 1);
  // Next day the same candidate is reported again.
  assert.equal(checkUpdates({ root: project, home, head, now: Date.now() + 25 * 3600_000 }).upstream, upstream);

  // No installation and a local dev copy never go online.
  assert.equal(checkUpdates({ root: temp(t), home, head }), null);
  const dev = temp(t);
  put(path.join(dev, '.spotter-install.json'), JSON.stringify({ tools: ['codex'], hashes: {} }));
  assert.equal(checkUpdates({ root: dev, home, head }), null);
  assert.equal(calls, 2);

  // Offline failures are throttled too, so every closeout does not retry.
  const offlineProject = temp(t);
  put(path.join(offlineProject, '.spotter-install.json'), JSON.stringify({ tools: ['codex'], hashes: {}, sourceCommit: installed }));
  let offline = 0;
  const quiet = () => { offline += 1; return null; };
  assert.equal(checkUpdates({ root: offlineProject, home, head: quiet }), null);
  assert.equal(checkUpdates({ root: offlineProject, home, head: quiet }), null);
  assert.equal(offline, 1);

  // Up to date: reported as nothing, including when the state file is corrupt.
  const current = temp(t);
  put(path.join(current, '.spotter-install.json'), JSON.stringify({ tools: ['codex'], hashes: {}, sourceCommit: installed }));
  put(path.join(current, '.spotter/update-check.json'), '{not json');
  assert.equal(checkUpdates({ root: current, home, head: () => installed }), null);

  // Both scopes installed: the project copy is the effective one, with no --global.
  const bothHome = temp(t);
  put(path.join(bothHome, '.spotter/global-install.json'), JSON.stringify({ tools: ['codex'], hashes: {}, sourceCommit: 'c'.repeat(40) }));
  const bothProject = temp(t);
  put(path.join(bothProject, '.spotter-install.json'), JSON.stringify({ tools: ['codex'], hashes: {}, sourceCommit: installed }));
  const both = checkUpdates({ root: bothProject, home: bothHome, head: () => upstream });
  assert.equal(both.installed, installed);
  assert.doesNotMatch(both.command, /--global/);

  // No project install: fall back to the global receipt and its --global command.
  const globalHome = temp(t);
  put(path.join(globalHome, '.spotter/global-install.json'), JSON.stringify({ tools: ['codex'], hashes: {}, sourceCommit: installed }));
  assert.match(checkUpdates({ root: temp(t), home: globalHome, head }).command, /--global --source-commit/);
});

test('global rules render absolute helper and update-check paths or fail loudly', async () => {
  const { renderRules, createInstallLayout } = await import(pathToFileURL(path.join(root, 'scripts/install-layout.mjs')).href);
  const layout = createInstallLayout({ root: '/tmp/spotter-home', global: true });
  const target = layout.targets.get('antigravity-cli');
  const latin = text => Buffer.from(text, 'utf8').toString('latin1');
  const rules = read(path.join(root, 'rules/AGENTS.md'));
  const rendered = renderRules(latin(rules), layout, target);
  assert.match(rendered, /\/tmp\/spotter-home\/\.agents\/bundled-skills\/<name>\/SKILL\.md/);
  // The update check must be runnable from any business project, so it needs an absolute path.
  assert.match(rendered, /`\/tmp\/spotter-home\/\.agents\/skills\/spot-update\/scripts\/check\.mjs`/);
  const reworded = rules.replace(/^- 内部辅助.*$/m, '- 内部辅助技能默认从随包的 `bundled-skills/<name>/SKILL.md`。');
  assert.match(renderRules(latin(reworded), layout, target), /\/tmp\/spotter-home\/\.agents\/bundled-skills\/<name>\/SKILL\.md/);
  const stripped = rules.replace(/^- 内部辅助.*$/m, '');
  assert.throws(() => renderRules(latin(stripped), layout, target), /Cannot render helper path/);
  const withoutCheck = rules.replace(/`skills\/spot-update\/scripts\/check\.mjs`/, '随包脚本');
  assert.throws(() => renderRules(latin(withoutCheck), layout, target), /Cannot render update check path/);
});

test('before-after sketch defaults to vertical text flows and borderless wireframes for UI', () => {
  const sketch = read(path.join(root, 'bundled-skills/spot-before-after-sketch/SKILL.md'));
  assert.match(sketch, /禁止用平铺文字清单充当草图/);
  assert.match(sketch, /默认用 `text` 纵向步骤流/);
  assert.match(sketch, /不主动输出 `mermaid`/);
  assert.match(sketch, /禁用右侧封闭竖线/);
  assert.match(sketch, /\[\+\]/);
  assert.match(sketch, /\[-\]/);
  assert.match(sketch, /\[~\]/);
  assert.match(sketch, /关键异常\/拦截分支/);
  assert.match(sketch, /关键状态/);
  assert.doesNotMatch(sketch, /```mermaid/);
  assert.doesNotMatch(sketch, /[┐┘]/);
});

test('no legacy name references', () => {
  const legacy = new RegExp('(?<![a-z0-9])(' + 'ds' + 'h(?![a-z0-9])|' + 'clean' + 'rep(?![a-z0-9])|' + 're' + 'p-)', 'i');
  const matched = [];
  const decoder = new TextDecoder('utf-8', { fatal: true });
  function scan(directory) {
    for (const item of fs.readdirSync(directory, { withFileTypes: true })) {
      if (['.git', 'node_modules', '__pycache__'].includes(item.name)) continue;
      const file = path.join(directory, item.name);
      if (item.isDirectory()) {
        scan(file);
      } else if (item.isFile() && !file.endsWith('.png')) {
        const name = path.relative(root, file);
        if (legacy.test(item.name)) matched.push(`filename: ${name}`);
        const bytes = fs.readFileSync(file);
        let content;
        try {
          content = decoder.decode(bytes);
        } catch {
          continue;
        }
        for (const [index, line] of content.split(/\r?\n/).entries()) {
          if (legacy.test(line)) matched.push(`${name}:${index + 1}: ${line.trim()}`);
        }
      }
    }
  }
  scan(root);
  assert.deepEqual(matched, []);
});
