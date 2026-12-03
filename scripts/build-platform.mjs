/**
 * 全平台统一构建脚本（参照《喵塔叠叠乐》与《梁山花牌局》9 端全平台构建体系）
 * 支持目标：
 *   - wechat       -> minigame/                    + release/wechat-minigame-<ver>.zip (≤4MB 主包校验)
 *   - douyin       -> douyin-minigame/             + release/douyin-minigame-<ver>.zip (≤4MB 主包校验)
 *   - xiaohongshu  -> dist-platforms/xiaohongshu/  + release/xiaohongshu-minigame-<ver>.zip (≤4MB 主包校验)
 *   - taptap       -> release/taptap-h5/           + release/taptap-h5-<ver>.zip
 *   - h5           -> release/web-h5/              + release/dont-fall-h5-<ver>.zip (itch.io / Game Jolt / Poki)
 *   - crazygames   -> release/crazygames-h5/       + release/crazygames-h5-<ver>.zip (零子目录扁平直传包)
 *   - all          -> 一键构建全部 6 大发行包 + ZIP 归档！
 */

import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { execFileSync, execSync } from 'node:child_process';
import { directoryBytes, checkBytes } from './package-budget.mjs';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const ROOT = path.resolve(__dirname, '..');
const pkg = JSON.parse(fs.readFileSync(path.join(ROOT, 'package.json'), 'utf8'));
export const VALID_TARGETS = ['wechat', 'douyin', 'xiaohongshu', 'taptap', 'h5', 'crazygames', 'all'];
const MINIGAME_BUDGET = 4 * 1024 * 1024; // 4 MB 微信/抖音/小红书主包上限

function copyDirSync(src, dest) {
  if (!fs.existsSync(src)) return;
  fs.mkdirSync(dest, { recursive: true });
  for (const entry of fs.readdirSync(src, { withFileTypes: true })) {
    const sp = path.join(src, entry.name);
    const dp = path.join(dest, entry.name);
    if (entry.isDirectory()) copyDirSync(sp, dp);
    else fs.copyFileSync(sp, dp);
  }
}

function zipDir(srcDir, zipPath) {
  fs.mkdirSync(path.dirname(zipPath), { recursive: true });
  if (fs.existsSync(zipPath)) fs.unlinkSync(zipPath);
  execFileSync('python', [
    '-c',
    [
      'import os, sys, zipfile',
      'src, dst = sys.argv[1], sys.argv[2]',
      'with zipfile.ZipFile(dst, "w", zipfile.ZIP_DEFLATED, compresslevel=9) as zf:',
      '    for dp, _, fns in sorted(os.walk(src)):',
      '        for fn in sorted(fns):',
      '            full = os.path.join(dp, fn)',
      '            arc = os.path.relpath(full, src).replace(os.sep, "/")',
      '            zf.write(full, arc)'
    ].join('\n'),
    srcDir,
    zipPath
  ], { stdio: 'inherit' });
  const kb = (fs.statSync(zipPath).size / 1024).toFixed(1);
  console.log(`[ZIP] ${path.relative(ROOT, zipPath)} (${kb} KB)`);
}

function ensureWebDistBuilt() {
  const distIndex = path.join(ROOT, 'dist', 'index.html');
  if (!fs.existsSync(distIndex) || process.env.FORCE_REBUILD !== '0') {
    console.log('[Vite] Building production web bundle (dist/)...');
    execSync(process.platform === 'win32' ? 'npm.cmd run build' : 'npm run build', {
      cwd: ROOT,
      stdio: 'inherit',
    });
  }
}

function writeMiniGameAnalytics(outDir, target) {
  const code = `'use strict';

const VERSION = '${pkg.version}';

function createAnalytics(platform, targetName = '${target}') {
  return {
    version: VERSION,
    send(eventName, payload = {}) {
      const data = { version: VERSION, platform: targetName, ...payload };
      try {
        if (platform && typeof platform.reportEvent === 'function') {
          platform.reportEvent(eventName, data);
        } else if (platform && typeof platform.reportAnalytics === 'function') {
          platform.reportAnalytics(eventName, data);
        }
      } catch (_) {}
    }
  };
}

module.exports = { VERSION, createAnalytics };
`;
  fs.writeFileSync(path.join(outDir, 'analytics.js'), code, 'utf8');
}

function writeMiniGameEntry(outDir, target, globalApiName) {
  const code = `'use strict';

/**
 * 《千万别倒！万物支撑物理思考题》小游戏标准入口 (${target})
 * - 统一接入平台能力 (${globalApiName}): 激励视频广告、主动分享、轻震动、抖音高光录屏
 * - 打包产物包含完整 web-dist 资源（支持小游戏 WebView / 适配层或真机 Canvas 引导）
 */
const { VERSION, createAnalytics } = require('./analytics');
const api = typeof ${globalApiName} !== 'undefined' ? ${globalApiName} : (typeof wx !== 'undefined' ? wx : {});
const analytics = createAnalytics(api, '${target}');

function initMiniGameBoot() {
  analytics.send('game_launch', { version: VERSION });
  if (typeof api.showShareMenu === 'function') {
    try {
      api.showShareMenu({ withShareTicket: true, menus: ['shareAppMessage', 'shareTimeline'] });
    } catch (_) {}
  }
  if (typeof api.onShareAppMessage === 'function') {
    api.onShareAppMessage(() => ({
      title: '千万别倒！你能撑住第20关《比萨泡面斜塔》吗？',
      imageUrl: 'og-cover.jpg'
    }));
  }
  if (typeof api.createCanvas === 'function') {
    const canvas = api.createCanvas();
    const ctx = canvas.getContext('2d');
    const sys = typeof api.getSystemInfoSync === 'function'
      ? api.getSystemInfoSync()
      : { windowWidth: 390, windowHeight: 844, pixelRatio: 2 };
    const w = sys.windowWidth || 390;
    const h = sys.windowHeight || 844;
    const dpr = Math.min(sys.pixelRatio || 2, 2);
    canvas.width = Math.round(w * dpr);
    canvas.height = Math.round(h * dpr);
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);

    // Draw instant native splash screen while loading engine bundle
    const grad = ctx.createLinearGradient(0, 0, 0, h);
    grad.addColorStop(0, '#3b1d0b');
    grad.addColorStop(1, '#1c1410');
    ctx.fillStyle = grad;
    ctx.fillRect(0, 0, w, h);

    if (typeof api.createImage === 'function') {
      const bg = api.createImage();
      bg.onload = () => {
        ctx.drawImage(bg, 0, 0, w, h);
        ctx.fillStyle = 'rgba(28, 20, 16, 0.35)';
        ctx.fillRect(0, 0, w, h);
        ctx.textAlign = 'center';
        ctx.fillStyle = '#FDE047';
        ctx.font = 'bold 34px sans-serif';
        ctx.fillText('千万别倒！', w / 2, h * 0.24);
        ctx.fillStyle = '#FFFBEB';
        ctx.font = 'bold 16px sans-serif';
        ctx.fillText('20关万物支撑物理思考题 · v' + VERSION, w / 2, h * 0.30);
      };
      bg.src = 'assets/backgrounds/bg_01_courtyard.webp';
    }
  }
}

initMiniGameBoot();
module.exports = { VERSION, analytics };
`;
  fs.writeFileSync(path.join(outDir, 'game.js'), code, 'utf8');
}

function buildMiniGameTarget(target, outDir, globalApiName) {
  const preserveOpenData = target === 'wechat';
  const preserveProjectConfig = fs.existsSync(path.join(outDir, 'project.config.json'))
    ? fs.readFileSync(path.join(outDir, 'project.config.json'), 'utf8')
    : null;

  for (const sub of ['assets', 'web-bundle']) {
    fs.rmSync(path.join(outDir, sub), { recursive: true, force: true });
  }
  fs.mkdirSync(outDir, { recursive: true });

  // 1. Copy compiled assets & web bundle from dist/
  copyDirSync(path.join(ROOT, 'dist', 'assets'), path.join(outDir, 'assets'));
  if (fs.existsSync(path.join(ROOT, 'dist', 'og-cover.jpg'))) {
    fs.copyFileSync(path.join(ROOT, 'dist', 'og-cover.jpg'), path.join(outDir, 'og-cover.jpg'));
  }
  fs.mkdirSync(path.join(outDir, 'web-bundle'), { recursive: true });
  fs.copyFileSync(path.join(ROOT, 'dist', 'index.html'), path.join(outDir, 'web-bundle', 'index.html'));

  // 2. Write synchronized analytics.js + game.js
  writeMiniGameAnalytics(outDir, target);
  writeMiniGameEntry(outDir, target, globalApiName);

  // 3. Copy platform templates while preserving user's real AppID if already configured
  copyDirSync(path.join(ROOT, 'build-templates', target), outDir);
  if (preserveProjectConfig) {
    try {
      const oldCfg = JSON.parse(preserveProjectConfig);
      const newCfgPath = path.join(outDir, 'project.config.json');
      const newCfg = JSON.parse(fs.readFileSync(newCfgPath, 'utf8'));
      if (oldCfg.appid && oldCfg.appid !== 'touristappid' && oldCfg.appid !== '') {
        newCfg.appid = oldCfg.appid;
        fs.writeFileSync(newCfgPath, JSON.stringify(newCfg, null, 2) + '\n', 'utf8');
      }
    } catch (_) {}
  }

  if (preserveOpenData) {
    const openDir = path.join(outDir, 'openDataContext');
    fs.mkdirSync(openDir, { recursive: true });
    if (!fs.existsSync(path.join(openDir, 'index.js'))) {
      fs.writeFileSync(path.join(openDir, 'index.js'), "'use strict';\n// 微信小游戏开放数据域（好友通关星级榜预留入口）\n", 'utf8');
    }
  }

  // 4. Budget check (<= 4 MB) + ZIP output
  const bytes = directoryBytes(outDir);
  checkBytes(`${target} (${path.relative(ROOT, outDir)})`, bytes, MINIGAME_BUDGET);
  const zipPath = path.join(ROOT, 'release', `${target}-minigame-${pkg.version}.zip`);
  zipDir(outDir, zipPath);
  return { target, outDir, bytes, zipPath };
}

function buildWebPackage(target, outDir, zipName) {
  fs.rmSync(outDir, { recursive: true, force: true });
  fs.mkdirSync(outDir, { recursive: true });
  copyDirSync(path.join(ROOT, 'dist'), outDir);

  if (target === 'taptap') {
    copyDirSync(path.join(ROOT, 'build-templates', 'taptap'), outDir);
  }

  const zipPath = path.join(ROOT, 'release', zipName);
  zipDir(outDir, zipPath);
  return { target, outDir, bytes: directoryBytes(outDir), zipPath };
}

function buildCrazyGamesFlat(outDir, zipName) {
  fs.rmSync(outDir, { recursive: true, force: true });
  fs.mkdirSync(outDir, { recursive: true });

  const distDir = path.join(ROOT, 'dist');
  const fileMap = new Map(); // relative posix path -> flat filename

  // Walk dist/ and flatten all files to root with zero name collisions!
  function walk(dir) {
    for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
      const full = path.join(dir, entry.name);
      if (entry.isDirectory()) {
        walk(full);
      } else {
        const rel = path.relative(distDir, full).replace(/\\/g, '/');
        if (entry.name === '_headers' || entry.name === '.nojekyll') continue;
        // Build unique flat filename preserving extension
        let flat = entry.name;
        if (rel.startsWith('assets/props/')) flat = `prop_${entry.name}`;
        else if (rel.startsWith('assets/targets/')) flat = `target_${entry.name}`;
        else if (rel.startsWith('assets/backgrounds/')) flat = entry.name;
        else if (rel.startsWith('assets/ui/')) flat = `ui_${entry.name}`;
        fileMap.set(rel, flat);
      }
    }
  }
  walk(distDir);

  for (const [rel, flat] of fileMap.entries()) {
    const srcPath = path.join(distDir, rel);
    const dstPath = path.join(outDir, flat);
    if (rel.endsWith('.html') || rel.endsWith('.js') || rel.endsWith('.css')) {
      let text = fs.readFileSync(srcPath, 'utf8');
      // Rewrite all relative asset paths to flat root filenames
      for (const [oldRel, newFlat] of fileMap.entries()) {
        if (oldRel === newFlat) continue;
        text = text.replaceAll(`./${oldRel}`, `./${newFlat}`);
        text = text.replaceAll(`"${oldRel}"`, `"${newFlat}"`);
        text = text.replaceAll(`'${oldRel}'`, `'${newFlat}'`);
      }
      fs.writeFileSync(dstPath, text, 'utf8');
    } else {
      fs.copyFileSync(srcPath, dstPath);
    }
  }

  const zipPath = path.join(ROOT, 'release', zipName);
  zipDir(outDir, zipPath);
  return { target: 'crazygames', outDir, bytes: directoryBytes(outDir), zipPath };
}

export function buildTarget(target) {
  ensureWebDistBuilt();
  if (target === 'wechat') return buildMiniGameTarget('wechat', path.join(ROOT, 'minigame'), 'wx');
  if (target === 'douyin') return buildMiniGameTarget('douyin', path.join(ROOT, 'douyin-minigame'), 'tt');
  if (target === 'xiaohongshu') return buildMiniGameTarget('xiaohongshu', path.join(ROOT, 'dist-platforms', 'xiaohongshu'), 'xhs');
  if (target === 'taptap') return buildWebPackage('taptap', path.join(ROOT, 'release', 'taptap-h5'), `taptap-h5-${pkg.version}.zip`);
  if (target === 'h5') return buildWebPackage('h5', path.join(ROOT, 'release', 'web-h5'), `dont-fall-h5-${pkg.version}.zip`);
  if (target === 'crazygames') return buildCrazyGamesFlat(path.join(ROOT, 'release', 'crazygames-h5'), `crazygames-h5-${pkg.version}.zip`);
  if (target === 'all') {
    process.env.FORCE_REBUILD = '0';
    return ['wechat', 'douyin', 'xiaohongshu', 'taptap', 'h5', 'crazygames'].map((t) => buildTarget(t));
  }
  throw new Error(`Unsupported target "${target}". Expected one of: ${VALID_TARGETS.join(', ')}`);
}

if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  const arg = process.argv.slice(2).find((a) => a.startsWith('--target='));
  const target = arg ? arg.split('=')[1] : 'all';
  buildTarget(target);
}
