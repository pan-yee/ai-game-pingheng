import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { execSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import { directoryBytes } from '../scripts/package-budget.mjs';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const ROOT = path.resolve(__dirname, '..');
const pkg = JSON.parse(fs.readFileSync(path.join(ROOT, 'package.json'), 'utf8'));
const LIMIT_4MB = 4 * 1024 * 1024;

test('All 20 levels pass Matter.js headless physics verification', () => {
  const out = execSync(
    process.platform === 'win32' ? 'npm.cmd run verify:levels' : 'npm run verify:levels',
    { cwd: ROOT, encoding: 'utf8' }
  );
  assert.match(out, /SUMMARY: 20\/20 levels passed all checks\./);
});

test('Version number synchronized between package.json and Mini-Game analytics', () => {
  for (const rel of ['minigame/analytics.js', 'douyin-minigame/analytics.js', 'dist-platforms/xiaohongshu/analytics.js']) {
    const content = fs.readFileSync(path.join(ROOT, rel), 'utf8');
    assert.ok(content.includes(`const VERSION = '${pkg.version}';`), `${rel} version mismatch`);
  }
});

test('All Mini-Game packages stay strictly under 4 MB budget', () => {
  for (const dir of ['minigame', 'douyin-minigame', 'dist-platforms/xiaohongshu']) {
    const bytes = directoryBytes(path.join(ROOT, dir));
    assert.ok(bytes > 500_000, `${dir} unexpectedly empty`);
    assert.ok(bytes <= LIMIT_4MB, `${dir} exceeds 4MB (${bytes} bytes)`);
  }
});

test('CrazyGames H5 package is 100% flat root with zero subdirectories', () => {
  const cgDir = path.join(ROOT, 'release', 'crazygames-h5');
  assert.ok(fs.existsSync(path.join(cgDir, 'index.html')), 'missing index.html');
  const entries = fs.readdirSync(cgDir, { withFileTypes: true });
  const subdirs = entries.filter((e) => e.isDirectory()).map((e) => e.name);
  assert.deepEqual(subdirs, [], `CrazyGames flat dir should have no subdirectories, found: ${subdirs.join(', ')}`);
});

test('All 6 platform release ZIP archives and promo store assets exist', () => {
  const ver = pkg.version;
  const required = [
    `release/wechat-minigame-${ver}.zip`,
    `release/douyin-minigame-${ver}.zip`,
    `release/xiaohongshu-minigame-${ver}.zip`,
    `release/taptap-h5-${ver}.zip`,
    `release/dont-fall-h5-${ver}.zip`,
    `release/crazygames-h5-${ver}.zip`,
    'release/promo/og-cover.jpg',
    'release/promo/itch-cover.jpg',
    'release/promo/icon-512.png',
    'release/promo/xhs-cover.jpg',
    'release/promo/screenshots/01-title.png',
    'release/promo/screenshots/04-boss20-noodle-action.png',
  ];
  for (const rel of required) {
    const full = path.join(ROOT, rel);
    assert.ok(fs.existsSync(full), `Missing release artifact: ${rel}`);
    assert.ok(fs.statSync(full).size > 1024, `Release artifact too small: ${rel}`);
  }
});
