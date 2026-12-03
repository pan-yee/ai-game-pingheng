'use strict';

/**
 * 《千万别倒！万物支撑物理思考题》小游戏标准入口 (xiaohongshu)
 * - 统一接入平台能力 (xhs): 激励视频广告、主动分享、轻震动、抖音高光录屏
 * - 打包产物包含完整 web-dist 资源（支持小游戏 WebView / 适配层或真机 Canvas 引导）
 */
const { VERSION, createAnalytics } = require('./analytics');
const api = typeof xhs !== 'undefined' ? xhs : (typeof wx !== 'undefined' ? wx : {});
const analytics = createAnalytics(api, 'xiaohongshu');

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
