import { AssetManager } from '../engine/AssetManager';
import { StorageManager } from './Storage';

/**
 * Generates a commercial-grade shareable "牛顿物理段位证书" (Newton Physics Rank Certificate)
 * as a crisp PNG data URL ready for social sharing or download!
 */
export function generateRankCertificate(
  assets: AssetManager,
  storage: StorageManager
): string {
  const w = 540;
  const h = 720;
  const canvas = document.createElement('canvas');
  canvas.width = w;
  canvas.height = h;
  const ctx = canvas.getContext('2d')!;

  // Warm parchment certificate backdrop
  const grad = ctx.createLinearGradient(0, 0, 0, h);
  grad.addColorStop(0, '#FFFBEB');
  grad.addColorStop(0.5, '#FEF3C7');
  grad.addColorStop(1, '#FDE68A');
  ctx.fillStyle = grad;
  ctx.fillRect(0, 0, w, h);

  // Decorative ornate double border
  ctx.strokeStyle = '#92400E';
  ctx.lineWidth = 10;
  ctx.strokeRect(18, 18, w - 36, h - 36);
  ctx.strokeStyle = '#D97706';
  ctx.lineWidth = 3;
  ctx.strokeRect(30, 30, w - 60, h - 60);

  // Top header ribbon
  ctx.fillStyle = '#B45309';
  roundRect(ctx, 74, 52, w - 148, 56, 28);
  ctx.fill();
  ctx.strokeStyle = '#451A03';
  ctx.lineWidth = 3.5;
  ctx.stroke();

  ctx.fillStyle = '#FEF9C3';
  ctx.font = '900 26px "PingFang SC", "Microsoft YaHei", sans-serif';
  ctx.textAlign = 'center';
  ctx.fillText('《千万别倒！》物理段位证书', w / 2, 89);

  // Newton portrait medallion
  ctx.save();
  ctx.beginPath();
  ctx.arc(w / 2, 224, 92, 0, Math.PI * 2);
  ctx.fillStyle = '#FFFFFF';
  ctx.fill();
  ctx.lineWidth = 6;
  ctx.strokeStyle = '#D97706';
  ctx.stroke();
  ctx.clip();
  const newtonImg = assets.get('newton_thumbsup');
  if (newtonImg) {
    ctx.drawImage(newtonImg, w / 2 - 84, 136, 168, 182);
  }
  ctx.restore();

  // Rank title
  const rank = storage.getRankInfo();
  ctx.fillStyle = '#78350F';
  ctx.font = '700 18px "PingFang SC", "Microsoft YaHei", sans-serif';
  ctx.fillText('经牛顿爵士亲自力学检定，授予称号：', w / 2, 356);

  ctx.fillStyle = rank.color;
  ctx.strokeStyle = '#451A03';
  ctx.lineWidth = 5;
  ctx.font = '900 34px "PingFang SC", "Microsoft YaHei", sans-serif';
  ctx.strokeText(`${rank.badge} ${rank.title}`, w / 2, 408);
  ctx.fillText(`${rank.badge} ${rank.title}`, w / 2, 408);

  // Stats card
  ctx.fillStyle = 'rgba(255,255,255,0.86)';
  roundRect(ctx, 56, 442, w - 112, 136, 18);
  ctx.fill();
  ctx.strokeStyle = '#D97706';
  ctx.lineWidth = 3;
  ctx.stroke();

  const totalStars = storage.getTotalStars();
  const cleared = storage.getClearedCount();
  const bossDone = Boolean(storage.data.starsByLevel[20]);

  const cols = [
    { label: '通关进度', val: `${cleared} / 20` },
    { label: '累计星级', val: `★ ${totalStars} / 60` },
    { label: '终极泡面塔', val: bossDone ? '已征服' : '挑战中' },
  ];
  cols.forEach((c, i) => {
    const cx = 128 + i * 142;
    ctx.fillStyle = '#78350F';
    ctx.font = '700 16px "PingFang SC", "Microsoft YaHei", sans-serif';
    ctx.fillText(c.label, cx, 488);
    ctx.fillStyle = '#B45309';
    ctx.font = '900 24px "PingFang SC", "Microsoft YaHei", sans-serif';
    ctx.fillText(c.val, cx, 534);
  });

  // Official Stamp
  ctx.save();
  ctx.translate(415, 622);
  ctx.rotate(-0.18);
  ctx.strokeStyle = '#DC2626';
  ctx.lineWidth = 4;
  ctx.beginPath();
  ctx.arc(0, 0, 48, 0, Math.PI * 2);
  ctx.stroke();
  ctx.fillStyle = '#DC2626';
  ctx.font = '900 16px "PingFang SC", "Microsoft YaHei", sans-serif';
  ctx.fillText('牛顿认证', 0, -4);
  ctx.font = '700 13px "PingFang SC", "Microsoft YaHei", sans-serif';
  ctx.fillText('稳如泰山', 0, 18);
  ctx.restore();

  // Footer slogan
  ctx.fillStyle = '#78350F';
  ctx.textAlign = 'left';
  ctx.font = '800 17px "PingFang SC", "Microsoft YaHei", sans-serif';
  ctx.fillText('千万别倒！万物支撑物理思考题', 58, 620);
  ctx.fillStyle = '#92400E';
  ctx.font = '600 14px "PingFang SC", "Microsoft YaHei", sans-serif';
  ctx.fillText('“给我一个支点，我能撑住整个宇宙的泡面塔！”', 58, 650);

  return canvas.toDataURL('image/png');
}

function roundRect(
  ctx: CanvasRenderingContext2D,
  x: number,
  y: number,
  w: number,
  h: number,
  r: number
): void {
  ctx.beginPath();
  ctx.moveTo(x + r, y);
  ctx.arcTo(x + w, y, x + w, y + h, r);
  ctx.arcTo(x + w, y + h, x, y + h, r);
  ctx.arcTo(x, y + h, x, y, r);
  ctx.arcTo(x, y, x + w, y, r);
  ctx.closePath();
}
