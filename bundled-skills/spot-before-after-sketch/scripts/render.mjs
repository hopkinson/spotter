#!/usr/bin/env node
// 用法: node render.mjs <名称> < board.html；从标准输入读自包含 HTML，PNG 存到 ~/.spotter/visuals/，成功后只留最近 20 张。
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { execFileSync } from 'node:child_process';
import { createRequire } from 'node:module';

const KEEP = 20;
const WIDTH = 1200;
const html = fs.readFileSync(0, 'utf8');
if (!html.trim()) {
  console.error('用法: node render.mjs <名称> < board.html（标准输入传 HTML）');
  process.exit(1);
}

function loadPlaywright() {
  const roots = [process.cwd()];
  try {
    roots.push(execFileSync('npm', ['root', '-g'], { encoding: 'utf8', stdio: ['ignore', 'pipe', 'ignore'] }).trim());
  } catch {}
  for (const root of roots) {
    try {
      return createRequire(path.join(root, 'noop.cjs'))('playwright');
    } catch {}
  }
  return null;
}

async function launch(playwright) {
  try {
    return await playwright.chromium.launch({ headless: true });
  } catch (first) {
    try {
      return await playwright.chromium.launch({ headless: true, channel: 'chrome' });
    } catch {
      throw first;
    }
  }
}

function keepRecent(directory, keep) {
  const files = fs.readdirSync(directory, { withFileTypes: true })
    .filter(entry => entry.isFile() && entry.name.endsWith('.png'))
    .map(entry => {
      const file = path.join(directory, entry.name);
      return { file, mtime: fs.statSync(file).mtimeMs };
    })
    .sort((a, b) => b.mtime - a.mtime);
  for (const { file } of files.slice(keep)) fs.rmSync(file, { force: true });
}

const playwright = loadPlaywright();
if (!playwright) {
  console.error('没有找到 Playwright，无法渲染图片');
  process.exit(2);
}

const dir = path.join(os.homedir(), '.spotter', 'visuals');
fs.mkdirSync(dir, { recursive: true });
const label = process.argv[2] || 'trace';
const slug = label.normalize('NFKC').replace(/[^\p{Letter}\p{Number}]+/gu, '-').replace(/^-+|-+$/g, '').slice(0, 40) || 'trace';
const output = path.join(dir, `${slug}-${Date.now()}.png`);

let browser;
try {
  browser = await launch(playwright);
} catch (error) {
  console.error(`没有可用浏览器，无法渲染图片: ${String(error.message).split('\n')[0]}`);
  process.exit(2);
}

try {
  // 低视口交给 fullPage，只截内容高度，不在图底留整屏空白。
  const page = await browser.newPage({ viewport: { width: WIDTH, height: 100 }, deviceScaleFactor: 2 });
  await page.setContent(html, { waitUntil: 'load', timeout: 15_000 });
  await page.screenshot({ path: output, fullPage: true, timeout: 15_000 });
  keepRecent(dir, KEEP);
  console.log(output);
} catch (error) {
  fs.rmSync(output, { force: true });
  console.error(`渲染失败: ${String(error.message).split('\n')[0]}`);
  process.exitCode = 1;
} finally {
  await browser.close().catch(() => {});
}
