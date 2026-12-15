#!/usr/bin/env node
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { parseArgs } from 'node:util';
import { clientTargets, createInstallLayout, validateConfigRoots, renderRules, renderDiscoveryManifest } from './install-layout.mjs';
import { sourceCommit, commitPattern } from './install-source.mjs';
import { digest, stat, readFile, treeDigest, fingerprint, ruleChange, driftError } from './install-files.mjs';

const sourceRoot = fs.realpathSync(fileURLToPath(new URL('..', import.meta.url)));
const journalName = 'journal.json';
const committed = 'committed.json';
const skillPath = /^\.(?:agents|claude)\/skills\/spot-[a-z0-9-]+$/;
const bundlePath = /^\.(?:agents|claude)\/bundled-skills$/;
const preparedName = /^new-(?:[0-9]+|receipt)$/;

function managedPath(project, name, layout) {
  const files = [...layout.ruleFiles, ...layout.discoveryFiles, layout.receipt];
  if (typeof name !== 'string' || !(files.includes(name) || skillPath.test(name) || bundlePath.test(name))) {
    throw new Error(`Invalid managed path: ${name}`);
  }
  let file = project;
  for (const part of name.split('/')) {
    file = path.join(file, part);
    stat(file);
  }
  return file;
}

function rollback(project, staging, journal, layout) {
  const actions = [];
  const seen = new Set();
  if (!Array.isArray(journal)) throw new Error('Invalid installation journal.');
  for (const [index, entry] of journal.entries()) {
    if (!Array.isArray(entry) || entry.length !== 4) throw new Error('Invalid installation journal.');
    const [name, staged, before, after] = entry;
    if (seen.has(name) || typeof staged !== 'string' || !preparedName.test(staged)) {
      throw new Error('Invalid installation journal.');
    }
    seen.add(name);
    const file = managedPath(project, name, layout);
    const prepared = path.join(staging, staged);
    const backup = path.join(staging, `old-${index}`);
    const exists = Boolean(stat(file));
    const replaced = exists && after !== null && !stat(prepared);
    if (stat(backup) || (before === null && replaced)) {
      if (exists && (!replaced || fingerprint(file) !== after)) {
        throw new Error(`File changed after installation: ${file}`);
      }
      actions.push([file, prepared, backup, exists]);
    } else if (before !== null && !exists) {
      throw new Error(`Missing original file and backup: ${file}`);
    }
  }
  for (const [file, prepared, backup, exists] of actions.reverse()) {
    if (exists) fs.renameSync(file, prepared);
    if (stat(backup)) {
      if (stat(file)) throw new Error(`File appeared during recovery: ${file}`);
      fs.renameSync(backup, file);
    }
  }
}

function recover(project, staging, layout) {
  if (!stat(staging)?.isDirectory()) throw new Error('No interrupted Spotter installation.');
  const names = fs.readdirSync(staging);
  for (const name of names) {
    if (![journalName, committed, 'journal.tmp'].includes(name) && !preparedName.test(name) && !/^old-[0-9]+$/.test(name)) {
      throw new Error(`Unexpected file in recovery directory: ${path.join(staging, name)}`);
    }
  }
  const markerFile = path.join(staging, committed);
  const complete = stat(markerFile)?.isFile();
  const journal = path.join(staging, journalName);
  const content = readFile(journal);
  if (content !== null) {
    rollback(project, staging, JSON.parse(content), layout);
    fs.renameSync(journal, markerFile);
  } else if (!complete && names.some(name => name.startsWith('old-'))) {
    throw new Error(`Missing recovery journal. Keep the backups in ${staging} for manual recovery.`);
  }
}

function clearStaging(staging) {
  stat(staging);
  // Keep the completion marker until every backup has been cleaned up.
  for (const name of fs.readdirSync(staging)) {
    if (name !== committed) fs.rmSync(path.join(staging, name), { recursive: true, force: true });
  }
  fs.rmSync(path.join(staging, committed), { force: true });
  fs.rmdirSync(staging);
}

function install(project, tools, remove, staging, layout, replaceTools = false, revision = null) {
  const receiptName = layout.receipt;
  const previousBytes = readFile(managedPath(project, receiptName, layout));
  const previous = previousBytes === null ? { tools: [], hashes: {} } : JSON.parse(previousBytes);
  if (!previous || Object.keys(previous).some(key => !['tools', 'hashes', 'sourceCommit'].includes(key))
      || (previous.sourceCommit !== undefined && !commitPattern.test(previous.sourceCommit)) || !Array.isArray(previous.tools)
      || !previous.tools.every(tool => layout.targets.has(tool)) || !previous.hashes
      || typeof previous.hashes !== 'object' || Array.isArray(previous.hashes)) {
    throw new Error(`Invalid Spotter installation receipt: ${path.join(project, receiptName)}`);
  }
  if (remove && previousBytes === null) throw new Error('No Spotter installation receipt in this project.');
  const selected = [...new Set(replaceTools ? tools : [...previous.tools, ...tools])].sort();
  if (!selected.length) selected.push('codex');
  validateConfigRoots(layout, selected);
  const rules = fs.readFileSync(path.join(sourceRoot, 'rules/AGENTS.md'), 'latin1').replaceAll('\r\n', '\n');
  const skillRoot = path.join(sourceRoot, 'skills');
  const skills = fs.readdirSync(skillRoot, { withFileTypes: true })
    .filter(entry => entry.isDirectory() && stat(path.join(skillRoot, entry.name, 'SKILL.md'))?.isFile());
  if (!skills.length) throw new Error('Spotter entry skills are missing from the source checkout.');
  const payload = new Map();
  for (const tool of selected) {
    const target = layout.targets.get(tool);
    const { folder, ruleFile } = target;
    if (payload.has(ruleFile)) continue;
    payload.set(ruleFile, renderRules(rules, layout, target));
    payload.set(`${folder}/bundled-skills`, path.join(sourceRoot, 'bundled-skills'));
    for (const { name } of skills) payload.set(`${folder}/skills/${name}`, path.join(skillRoot, name));
    if (layout.global && target.discoveryFile) {
      payload.set(target.discoveryFile, renderDiscoveryManifest(layout, target, skills.map(skill => skill.name)));
    }
  }

  const hashes = {};
  const changes = [];
  const names = [...new Set([...payload.keys(), ...Object.keys(previous.hashes)])].sort();
  // Stage all changes before touching project files.
  for (const [index, name] of names.entries()) {
    if (!payload.has(name) && !skillPath.test(name) && !bundlePath.test(name)
        && !layout.ruleFiles.includes(name) && !layout.discoveryFiles.includes(name)) {
      throw new Error(`Invalid receipt entry: ${name}`);
    }
    const file = managedPath(project, name, layout);
    const expected = Object.hasOwn(previous.hashes, name) ? previous.hashes[name] : null;
    const source = remove ? null : payload.get(name) ?? null;
    const staged = `new-${index}`;
    const prepared = path.join(staging, staged);
    let before;
    let newHash;
    if (layout.ruleFiles.includes(name)) {
      const original = readFile(file);
      const [content, hash] = ruleChange(file, original ?? Buffer.alloc(0), expected, source);
      if (content !== null && !original?.equals(content)) fs.writeFileSync(prepared, content);
      before = original === null ? null : digest(original);
      newHash = hash;
    } else if (layout.discoveryFiles.includes(name)) {
      const original = readFile(file);
      before = original === null ? null : digest(original);
      if (expected !== before) throw driftError('discovery manifest', file);
      const content = source === null ? null : Buffer.from(source, 'utf8');
      newHash = content === null ? null : digest(content);
      if (content !== null && !original?.equals(content)) fs.writeFileSync(prepared, content);
    } else {
      const [current, raw] = stat(file) ? treeDigest(file) : [null, null];
      before = raw;
      if (expected !== current && expected !== before) throw driftError('skill files', file);
      newHash = source === null ? null : treeDigest(source)[0];
      if (current === newHash) {
        if (newHash !== null) hashes[name] = newHash;
        continue;
      }
      if (source !== null) {
        fs.cpSync(source, prepared, { recursive: true });
        newHash = treeDigest(prepared)[0];
      }
    }
    if (newHash !== null) hashes[name] = newHash;
    if (stat(prepared) || newHash === null) changes.push([name, staged, before, fingerprint(prepared)]);
  }

  const preparedReceipt = path.join(staging, 'new-receipt');
  if (!remove) fs.writeFileSync(preparedReceipt, JSON.stringify({
    tools: selected, hashes, ...(revision ? { sourceCommit: revision } : {}),
  }, null, 2) + '\n');
  changes.push([receiptName, 'new-receipt', previousBytes === null ? null : digest(previousBytes), fingerprint(preparedReceipt)]);
  const tempJournal = path.join(staging, 'journal.tmp');
  const journal = path.join(staging, journalName);
  const markerFile = path.join(staging, committed);
  fs.writeFileSync(tempJournal, JSON.stringify(changes), { flush: true });
  fs.renameSync(tempJournal, journal);
  try {
    for (const [index, [name, staged, before]] of changes.entries()) {
      const file = managedPath(project, name, layout);
      const prepared = path.join(staging, staged);
      const backup = path.join(staging, `old-${index}`);
      fs.mkdirSync(path.dirname(file), { recursive: true });
      if (stat(managedPath(project, name, layout))) fs.renameSync(file, backup);
      if (fingerprint(backup) !== before) throw new Error(`File changed during installation: ${file}`);
      if (stat(prepared)) {
        if (stat(file)) throw new Error(`File appeared during installation: ${file}`);
        fs.renameSync(prepared, file);
      }
    }
  } catch (error) {
    try {
      rollback(project, staging, changes, layout);
      fs.renameSync(journal, markerFile);
    } catch (rollbackError) {
      throw new Error(`Rollback stopped. Backups are in ${staging}: ${rollbackError.message}`);
    }
    throw error;
  }
  fs.renameSync(journal, markerFile);
}

function main() {
  const { positionals: tools, values } = parseArgs({
    args: process.argv.slice(2),
    allowPositionals: true,
    options: {
      help: { type: 'boolean', short: 'h' }, global: { type: 'boolean' },
      'replace-tools': { type: 'boolean' }, remove: { type: 'boolean' }, recover: { type: 'boolean' },
      'source-commit': { type: 'string' },
    },
  });
  if (values.help) {
    console.log('Install or update Spotter in the current project or globally.\nUsage: spotter [--global] [codex] [antigravity-cli] [claude-code] [pi] | [--global] --remove | [--global] --recover\nUse --replace-tools <clients> to replace the installed client set in either mode. Global mode supports default user directories only.');
    return;
  }
  if (tools.some(tool => !clientTargets.has(tool)) || (values.remove && values.recover) || ((values.remove || values.recover) && tools.length)) {
    throw new Error('Choose codex, claude-code, antigravity-cli, pi, --remove, or --recover.');
  }
  if (values['replace-tools'] && (values.remove || values.recover || !tools.length)) {
    throw new Error('Use --replace-tools with at least one client, without --remove or --recover.');
  }
  if (values['source-commit'] && (values.remove || values.recover)) {
    throw new Error('--source-commit cannot be combined with --remove or --recover.');
  }
  const revision = values.remove || values.recover ? null : sourceCommit(sourceRoot, values['source-commit']);
  if (!values.remove && !values.recover && revision === null) {
    console.warn('Spotter: source version unknown (dirty working tree or no Git metadata); this install records no sourceCommit.');
  }
  const project = fs.realpathSync(values.global ? os.homedir() : process.cwd());
  const layout = createInstallLayout({ root: project, global: values.global });
  const relative = path.relative(sourceRoot, project);
  if (!values.global && (!relative || (!path.isAbsolute(relative) && relative !== '..' && !relative.startsWith(`..${path.sep}`)))) {
    throw new Error('Run this command from the target project, outside the Spotter source checkout.');
  }
  if (path.dirname(layout.receipt) !== '.') {
    managedPath(project, layout.receipt, layout);
    fs.mkdirSync(path.join(project, path.dirname(layout.receipt)), { recursive: true });
  }
  const staging = path.join(project, layout.staging);
  if (values.recover) {
    recover(project, staging, layout);
    clearStaging(staging);
    console.log('Spotter installation recovered.');
    return;
  }
  try {
    fs.mkdirSync(staging);
  } catch (error) {
    if (error.code === 'EEXIST') throw new Error(`${error.message}. If no installer is running, use --recover.`);
    throw error;
  }
  try {
    install(project, tools, values.remove, staging, layout, values['replace-tools'], revision);
  } finally {
    if (fs.realpathSync(staging) === staging && !stat(path.join(staging, journalName))) clearStaging(staging);
  }
  console.log(values.remove ? 'Spotter removed.' : 'Spotter installed. Start a new session to check skill discovery.');
}

try {
  main();
} catch (error) {
  console.error(`Spotter stopped: ${error.message}`);
  process.exitCode = 1;
}
