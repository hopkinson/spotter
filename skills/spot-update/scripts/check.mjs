#!/usr/bin/env node
import { execFileSync } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const DAY = 24 * 60 * 60 * 1000;
const SHA = /^[a-f0-9]{40}$/;
const REMOTE = 'https://github.com/hopkinson/spotter';

function readJSON(file) {
  try { return JSON.parse(fs.readFileSync(file, 'utf8')); } catch { return null; }
}

function upstreamHead() {
  try {
    const out = execFileSync('git', ['ls-remote', REMOTE, 'HEAD'], {
      encoding: 'utf8', timeout: 5000, stdio: ['ignore', 'pipe', 'ignore'],
    });
    const sha = out.trim().split(/\s+/)[0];
    return SHA.test(sha ?? '') ? sha : null;
  } catch {
    return null;
  }
}

function locate(root, home) {
  const project = path.join(root, '.spotter-install.json');
  if (readJSON(project)) return { receipt: project, state: path.join(root, '.spotter', 'update-check.json'), global: false };
  const global = path.join(home, '.spotter', 'global-install.json');
  if (readJSON(global)) return { receipt: global, state: path.join(home, '.spotter', 'update-check.json'), global: true };
  return null;
}

// Silent by design: this runs before a closeout and must never block or nag.
export function checkUpdates({ root = process.cwd(), home = os.homedir(), now = Date.now(), head = upstreamHead } = {}) {
  try {
    const found = locate(root, home);
    if (!found) return null;
    const installed = readJSON(found.receipt)?.sourceCommit;
    if (!SHA.test(installed ?? '')) return null; // Local dev copy: no comparable baseline.
    const state = readJSON(found.state) ?? {};
    const elapsed = now - state.lastCheckedAt;
    if (state.installedCommit === installed && elapsed >= 0 && elapsed < DAY) return null;
    const upstream = head();
    // Throttle failures too, so an offline machine does not retry on every closeout.
    fs.mkdirSync(path.dirname(found.state), { recursive: true });
    fs.writeFileSync(found.state, JSON.stringify({ installedCommit: installed, lastCheckedAt: now }) + '\n');
    if (!upstream || upstream === installed) return null;
    const scope = found.global ? ' --global' : '';
    return {
      installed, upstream,
      command: `npx --yes --allow-git=root github:hopkinson/spotter#${upstream}${scope} --source-commit ${upstream}`,
    };
  } catch {
    return null;
  }
}

if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  const result = checkUpdates();
  if (result) console.log(JSON.stringify(result));
}
