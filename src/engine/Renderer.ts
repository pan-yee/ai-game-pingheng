import Matter from 'matter-js';
import {
  DropZoneDef,
  GamePhase,
  LevelDef,
  PlacedPropState,
  PropKind,
  SurfaceDef,
} from '../types';
import { PROP_SPECS } from '../data/props';
import { AssetManager } from './AssetManager';
import { ParticleSystem } from './ParticleSystem';
import { PhysicsWorld, SimBodyMeta } from './PhysicsWorld';

export const VIRTUAL_W = 540;
export const VIRTUAL_H = 960;
const DEG = Math.PI / 180;

interface AmbientDot {
  x: number;
  y: number;
  r: number;
  speed: number;
  phase: number;
}

export class GameRenderer {
  private ctx: CanvasRenderingContext2D;
  private assets: AssetManager;
  private particles: ParticleSystem;
  private ambientDots: AmbientDot[] = [];
  public shakeTime = 0;
  public shakeMag = 0;
  public clock = 0;

  constructor(
    ctx: CanvasRenderingContext2D,
    assets: AssetManager,
    particles: ParticleSystem
  ) {
    this.ctx = ctx;
    this.assets = assets;
    this.particles = particles;
    for (let i = 0; i < 28; i++) {
      this.ambientDots.push({
        x: Math.random() * VIRTUAL_W,
        y: Math.random() * 760,
        r: 2 + Math.random() * 3.5,
        speed: 14 + Math.random() * 24,
        phase: Math.random() * Math.PI * 2,
      });
    }
  }

  public triggerShake(mag: number, duration = 0.25): void {
    this.shakeMag = Math.max(this.shakeMag, mag);
    this.shakeTime = Math.max(this.shakeTime, duration);
  }

  public render(params: {
    world: PhysicsWorld;
    level: LevelDef;
    phase: GamePhase;
    placedProps: PlacedPropState[];
    activeSlotIndex: number;
    draggingZoneId: string | null;
    forceVisionActive: boolean;
    dtSec: number;
  }): void {
    const {
      world,
      level,
      phase,
      placedProps,
      activeSlotIndex,
      draggingZoneId,
      forceVisionActive,
      dtSec,
    } = params;

    this.clock += dtSec;
    if (this.shakeTime > 0) {
      this.shakeTime = Math.max(0, this.shakeTime - dtSec);
      if (this.shakeTime === 0) this.shakeMag = 0;
    }

    const ctx = this.ctx;
    ctx.save();

    // Screen shake transform
    if (this.shakeTime > 0) {
      const decay = this.shakeTime / 0.25;
      const sx = (Math.random() - 0.5) * 2 * this.shakeMag * Math.min(1, decay);
      const sy = (Math.random() - 0.5) * 2 * this.shakeMag * Math.min(1, decay);
      ctx.translate(sx, sy);
    }

    // 1. Background 9:16 Scene
    this.drawBackground(level);

    // 2. Ambient environment effects (snow / golden bokeh / canyon clouds)
    this.drawAmbient(level);

    // 3. Static Special Surfaces (ice chute, oily table, banquet shelf, canyon cliffs, stone fulcrum)
    this.drawSurfaces(level);

    // 4. Electromagnet device & magnetic waves (behind dynamic bodies)
    if (level.magnet) {
      this.drawElectromagnet(level, world, phase);
    }

    // 5. Protected ground hazard (sleeping cat, porcelain vase, snowman, fishbowl, anxious cat, tent)
    if (level.protectedHazard) {
      this.drawProtectedHazard(level, phase, world);
    }

    // 6. Crisis trajectory arrows & cyan dashed drop zones (in PREPARE)
    if (phase === 'PREPARE') {
      this.drawCrisisArrows(level);
      this.drawDropZones(level, placedProps, activeSlotIndex, draggingZoneId, forceVisionActive);
    }

    // 7. Constraints (pendulum ropes, wrecking ball chain, helium balloon strings)
    this.drawConstraints(world);

    // 8. Dynamic Physics Bodies (targets, attackers, spawned props)
    this.drawBodies(world, phase);

    // 9. Placed Prop Previews in PREPARE mode (crisp sprite inside drop zone + drag feedback!)
    if (phase === 'PREPARE') {
      this.drawPlacedPreviews(level, placedProps, draggingZoneId);
    }

    // 10. Force Vision overlay (CG markers, vectors, recommended prop spotlight!)
    if (forceVisionActive && (phase === 'PREPARE' || phase === 'SIMULATING')) {
      this.drawForceVision(level, world, phase);
    }

    // 11. Active Wind Gust Ribbons (Lv6, Lv16, Lv20)
    if (level.wind) {
      this.drawWindRibbons(level, phase === 'SIMULATING' ? world.windStrengthNorm : 0.65);
    }

    // 12. Crackling Electric Arcs to Ferromagnetic Props (Lv7, Lv18)
    if (world.activeMagnetZaps.length > 0) {
      this.drawMagnetZaps(world.activeMagnetZaps);
    }

    // 13. Equilibrium green arrows when holding steady!
    if (
      (phase === 'SIMULATING' || phase === 'WIN') &&
      world.holdElapsed > 1.1 &&
      world.outcome.status !== 'FAIL'
    ) {
      this.drawEquilibriumArrows(world);
    }

    // 14. Particles (shatter shards, dust, sparks, suction rings, confetti!)
    this.particles.draw(ctx);

    // 15. Glowing Circular Countdown Ring ("稳住中 2.1s") matching Turn 12 Boss Mockup!
    if (phase === 'SIMULATING' || phase === 'FREEZE_OFFER') {
      this.drawCountdownRing(world, phase === 'FREEZE_OFFER');
    }

    // 16. Environmental Hazard Badges (Wind / Magnet / Abyss tags at top-left under HUD)
    this.drawEnvironmentBadges(level);

    ctx.restore();
  }

  private drawBackground(level: LevelDef): void {
    const ctx = this.ctx;
    const img = this.assets.get(level.bg);
    if (img) {
      ctx.drawImage(img, 0, 0, VIRTUAL_W, VIRTUAL_H);
    } else {
      const grad = ctx.createLinearGradient(0, 0, 0, VIRTUAL_H);
      grad.addColorStop(0, '#7DD3FC');
      grad.addColorStop(1, '#FEF3C7');
      ctx.fillStyle = grad;
      ctx.fillRect(0, 0, VIRTUAL_W, VIRTUAL_H);
    }

    // Subtle soft bottom scrim so bottom wooden dock blends richly
    const scrim = ctx.createLinearGradient(0, 740, 0, VIRTUAL_H);
    scrim.addColorStop(0, 'rgba(30, 18, 10, 0)');
    scrim.addColorStop(1, 'rgba(30, 18, 10, 0.42)');
    ctx.fillStyle = scrim;
    ctx.fillRect(0, 740, VIRTUAL_W, VIRTUAL_H - 740);
  }

  private drawAmbient(level: LevelDef): void {
    const ctx = this.ctx;
    const isSnow = level.bg === 'bg_04_iceslope';
    const isBanquet = level.bg === 'bg_02_banquet';

    ctx.save();
    for (const d of this.ambientDots) {
      if (isSnow) {
        const x = (d.x + Math.sin(this.clock * 1.4 + d.phase) * 26 + VIRTUAL_W) % VIRTUAL_W;
        const y = (d.y + this.clock * d.speed) % 740;
        ctx.fillStyle = 'rgba(255,255,255,0.75)';
        ctx.beginPath();
        ctx.arc(x, y, d.r * 0.85, 0, Math.PI * 2);
        ctx.fill();
      } else if (isBanquet) {
        const alpha = 0.2 + 0.25 * Math.sin(this.clock * 2.2 + d.phase);
        ctx.fillStyle = `rgba(254, 240, 138, ${alpha.toFixed(2)})`;
        ctx.beginPath();
        ctx.arc(d.x, d.y * 0.72, d.r * 2.2, 0, Math.PI * 2);
        ctx.fill();
      }
    }
    ctx.restore();
  }

  private drawSurfaces(level: LevelDef): void {
    const ctx = this.ctx;
    for (const s of level.surfaces) {
      if (s.style === 'invisible') continue;
      ctx.save();
      ctx.translate(s.x, s.y);
      ctx.rotate((s.angleDeg ?? 0) * DEG);

      if (s.style === 'fulcrum') {
        const img = this.assets.get('fulcrum_stone');
        if (img) {
          ctx.drawImage(img, -s.width / 2, -s.height / 2, s.width, s.height);
        } else {
          ctx.fillStyle = '#9CA3AF';
          ctx.strokeStyle = '#1F2937';
          ctx.lineWidth = 3.5;
          ctx.beginPath();
          ctx.moveTo(0, -s.height / 2);
          ctx.lineTo(s.width / 2, s.height / 2);
          ctx.lineTo(-s.width / 2, s.height / 2);
          ctx.closePath();
          ctx.fill();
          ctx.stroke();
        }
      } else if (s.style === 'ice') {
        // Glossy cel-shaded glacier chute overlay aligned cleanly with bg_04_iceslope
        const grad = ctx.createLinearGradient(0, -s.height / 2, 0, s.height / 2);
        grad.addColorStop(0, 'rgba(224, 242, 254, 0.94)');
        grad.addColorStop(0.5, 'rgba(125, 211, 252, 0.88)');
        grad.addColorStop(1, 'rgba(56, 189, 248, 0.92)');
        ctx.fillStyle = grad;
        this.roundRect(ctx, -s.width / 2, -s.height / 2, s.width, s.height, 10);
        ctx.fill();
        ctx.strokeStyle = '#0369A1';
        ctx.lineWidth = 3.5;
        ctx.stroke();
        // Specular ice gleam streaks
        ctx.strokeStyle = 'rgba(255,255,255,0.85)';
        ctx.lineWidth = 3;
        for (let gx = -s.width * 0.38; gx < s.width * 0.4; gx += 74) {
          ctx.beginPath();
          ctx.moveTo(gx, -s.height * 0.22);
          ctx.lineTo(gx + 34, -s.height * 0.22);
          ctx.stroke();
        }
      } else if (s.style === 'oil') {
        // Dark amber slick oily ramp (Lv10 & Lv19 steep slope)
        const grad = ctx.createLinearGradient(0, -s.height / 2, 0, s.height / 2);
        grad.addColorStop(0, '#78350F');
        grad.addColorStop(0.5, '#92400E');
        grad.addColorStop(1, '#451A03');
        ctx.fillStyle = grad;
        this.roundRect(ctx, -s.width / 2, -s.height / 2, s.width, s.height, 8);
        ctx.fill();
        ctx.strokeStyle = '#29150A';
        ctx.lineWidth = 3.5;
        ctx.stroke();
        // Glossy oil puddles along top surface
        ctx.fillStyle = 'rgba(245, 158, 11, 0.55)';
        for (let gx = -s.width * 0.36; gx < s.width * 0.38; gx += 68) {
          ctx.beginPath();
          ctx.ellipse(gx, -s.height * 0.32, 24, 5, 0, 0, Math.PI * 2);
          ctx.fill();
        }
      } else if (s.style === 'oily_table') {
        // Boss Lv20 tilted oily wooden courtyard table with sturdy legs!
        // Table legs
        ctx.fillStyle = '#5C3317';
        ctx.strokeStyle = '#2A1408';
        ctx.lineWidth = 3.5;
        ctx.fillRect(-s.width * 0.38, s.height * 0.4, 20, 110);
        ctx.strokeRect(-s.width * 0.38, s.height * 0.4, 20, 110);
        ctx.fillRect(s.width * 0.34, s.height * 0.4, 20, 110);
        ctx.strokeRect(s.width * 0.34, s.height * 0.4, 20, 110);
        // Tabletop plank
        const grad = ctx.createLinearGradient(0, -s.height / 2, 0, s.height / 2);
        grad.addColorStop(0, '#9A5B2C');
        grad.addColorStop(1, '#6C3B18');
        ctx.fillStyle = grad;
        this.roundRect(ctx, -s.width / 2, -s.height / 2, s.width, s.height, 8);
        ctx.fill();
        ctx.strokeStyle = '#2A1408';
        ctx.lineWidth = 3.5;
        ctx.stroke();
        // Glossy dark brown spilled noodle-soup oil slicks on top!
        ctx.fillStyle = 'rgba(69, 26, 3, 0.65)';
        ctx.beginPath();
        ctx.ellipse(-48, -s.height * 0.38, 48, 7, 0, 0, Math.PI * 2);
        ctx.ellipse(66, -s.height * 0.38, 56, 7, 0, 0, Math.PI * 2);
        ctx.fill();
        ctx.fillStyle = 'rgba(253, 224, 71, 0.5)';
        ctx.beginPath();
        ctx.ellipse(-60, -s.height * 0.42, 16, 2.5, 0, 0, Math.PI * 2);
        ctx.ellipse(54, -s.height * 0.42, 20, 2.5, 0, 0, Math.PI * 2);
        ctx.fill();
      } else if (s.style === 'wood_table') {
        const trayImg = this.assets.get('tray');
        if (trayImg) {
          ctx.drawImage(trayImg, -s.width / 2 - 8, -s.height / 2 - 14, s.width + 16, s.height + 28);
        } else {
          ctx.fillStyle = '#B45309';
          this.roundRect(ctx, -s.width / 2, -s.height / 2, s.width, s.height, 6);
          ctx.fill();
          ctx.strokeStyle = '#451A03';
          ctx.lineWidth = 3;
          ctx.stroke();
        }
      } else if (s.style === 'stone_ledge') {
        const grad = ctx.createLinearGradient(0, -s.height / 2, 0, s.height / 2);
        grad.addColorStop(0, '#D97706');
        grad.addColorStop(0.3, '#B45309');
        grad.addColorStop(1, '#78350F');
        ctx.fillStyle = grad;
        this.roundRect(ctx, -s.width / 2, -s.height / 2, s.width, s.height, 10);
        ctx.fill();
        ctx.strokeStyle = '#3B1806';
        ctx.lineWidth = 3.5;
        ctx.stroke();
      }

      ctx.restore();
    }
  }

  private drawElectromagnet(level: LevelDef, world: PhysicsWorld, phase: GamePhase): void {
    const mag = level.magnet!;
    const ctx = this.ctx;
    ctx.save();
    ctx.translate(mag.x, mag.y);

    // Pulsing magnetic field rings
    for (let i = 0; i < 3; i++) {
      const t = (this.clock * 1.1 + i * 0.33) % 1;
      const r = 46 + t * 145;
      ctx.strokeStyle = `rgba(56, 189, 248, ${(1 - t) * 0.45})`;
      ctx.lineWidth = 3;
      ctx.setLineDash([8, 8]);
      ctx.beginPath();
      ctx.arc(0, 0, r, 0, Math.PI * 2);
      ctx.stroke();
    }
    ctx.setLineDash([]);

    // Electromagnet sprite
    const img = this.assets.get('electromagnet');
    const pulse = phase === 'SIMULATING' && world.activeMagnetZaps.length > 0 ? 1 + Math.sin(this.clock * 32) * 0.05 : 1;
    ctx.scale((mag.flipX ? -1 : 1) * pulse, pulse);
    if (img) {
      ctx.drawImage(img, -46, -54, 92, 108);
    }
    ctx.restore();
  }

  private drawProtectedHazard(level: LevelDef, phase: GamePhase, world: PhysicsWorld): void {
    const hz = level.protectedHazard!;
    const ctx = this.ctx;
    const isHit = phase === 'FAIL' && world.outcome.reason === 'hazard';
    const isWin = phase === 'WIN';

    ctx.save();
    // Subtle ground shadow
    ctx.fillStyle = 'rgba(0,0,0,0.22)';
    ctx.beginPath();
    ctx.ellipse(hz.x, hz.y + hz.height * 0.44, hz.width * 0.44, 9, 0, 0, Math.PI * 2);
    ctx.fill();

    // Cute idle breathing / panic shake
    let dx = 0;
    let dy = 0;
    let scaleY = 1;
    if (isHit) {
      dx = Math.sin(this.clock * 45) * 6;
      dy = -8;
    } else if (isWin) {
      dy = -Math.abs(Math.sin(this.clock * 8)) * 10;
    } else {
      scaleY = 1 + Math.sin(this.clock * 3.2) * 0.03;
    }

    ctx.translate(hz.x + dx, hz.y + dy);
    ctx.scale(1, scaleY);

    const img = this.assets.get(hz.sprite);
    if (img) {
      ctx.drawImage(img, -hz.width / 2, -hz.height / 2, hz.width, hz.height);
    }

    // Expressive cartoon callout above protected hazard
    if (isHit) {
      ctx.fillStyle = '#EF4444';
      ctx.strokeStyle = '#FFFFFF';
      ctx.lineWidth = 4;
      ctx.font = '900 28px "PingFang SC", "Microsoft YaHei", sans-serif';
      ctx.textAlign = 'center';
      ctx.strokeText('!!', 0, -hz.height * 0.56);
      ctx.fillText('!!', 0, -hz.height * 0.56);
    } else if (isWin) {
      ctx.fillStyle = '#10B981';
      ctx.strokeStyle = '#FFFFFF';
      ctx.lineWidth = 4;
      ctx.font = '900 22px "PingFang SC", "Microsoft YaHei", sans-serif';
      ctx.textAlign = 'center';
      ctx.strokeText('安全♪', 0, -hz.height * 0.56);
      ctx.fillText('安全♪', 0, -hz.height * 0.56);
    } else if (phase === 'PREPARE' && (hz.sprite === 'cat' || hz.sprite === 'cat_anxious')) {
      const zY = -hz.height * 0.52 - ((this.clock * 16) % 16);
      ctx.fillStyle = hz.sprite === 'cat_anxious' ? '#F97316' : '#60A5FA';
      ctx.strokeStyle = '#1E293B';
      ctx.lineWidth = 3;
      ctx.font = '900 18px "PingFang SC", "Microsoft YaHei", sans-serif';
      ctx.textAlign = 'center';
      const txt = hz.sprite === 'cat_anxious' ? '慌!' : 'Zzz';
      ctx.strokeText(txt, 14, zY);
      ctx.fillText(txt, 14, zY);
    }

    ctx.restore();
  }

  private drawCrisisArrows(level: LevelDef): void {
    const ctx = this.ctx;
    ctx.save();
    for (const a of level.arrows) {
      // Bold white halo + red dashed curved trajectory arrow (matching Turn 9 Mockup 1!)
      ctx.lineCap = 'round';
      ctx.setLineDash([14, 11]);
      ctx.lineDashOffset = -this.clock * 42;

      ctx.strokeStyle = 'rgba(255,255,255,0.92)';
      ctx.lineWidth = 11;
      ctx.beginPath();
      ctx.moveTo(a.fromX, a.fromY);
      ctx.quadraticCurveTo(a.ctrlX, a.ctrlY, a.toX, a.toY);
      ctx.stroke();

      ctx.strokeStyle = '#EF4444';
      ctx.lineWidth = 6.5;
      ctx.beginPath();
      ctx.moveTo(a.fromX, a.fromY);
      ctx.quadraticCurveTo(a.ctrlX, a.ctrlY, a.toX, a.toY);
      ctx.stroke();

      // Solid arrowhead at end tangent
      ctx.setLineDash([]);
      const ang = Math.atan2(a.toY - a.ctrlY, a.toX - a.ctrlX);
      ctx.translate(a.toX, a.toY);
      ctx.rotate(ang);
      ctx.fillStyle = '#EF4444';
      ctx.strokeStyle = '#FFFFFF';
      ctx.lineWidth = 3;
      ctx.beginPath();
      ctx.moveTo(14, 0);
      ctx.lineTo(-10, -11);
      ctx.lineTo(-6, 0);
      ctx.lineTo(-10, 11);
      ctx.closePath();
      ctx.fill();
      ctx.stroke();
    }
    ctx.restore();
  }

  private drawDropZones(
    level: LevelDef,
    placedProps: PlacedPropState[],
    activeSlotIndex: number,
    draggingZoneId: string | null,
    forceVision: boolean
  ): void {
    const ctx = this.ctx;
    const pulse = 0.72 + Math.sin(this.clock * 4.5) * 0.25;

    level.dropZones.forEach((z, idx) => {
      const placed = placedProps.find((p) => p.zoneId === z.id);
      const isSelected = idx === activeSlotIndex;
      const isDragging = draggingZoneId === z.id;

      ctx.save();
      ctx.translate(z.x, z.y);
      ctx.rotate((z.angleDeg ?? 0) * DEG);

      // Glowing cyan/gold translucent placement zone
      const fillCol = forceVision
        ? 'rgba(250, 204, 21, 0.24)'
        : placed
          ? 'rgba(34, 197, 94, 0.16)'
          : isSelected
            ? 'rgba(56, 189, 248, 0.24)'
            : 'rgba(56, 189, 248, 0.14)';
      const strokeCol = forceVision
        ? '#FACC15'
        : isDragging
          ? '#FDE047'
          : placed
            ? '#4ADE80'
            : '#38BDF8';

      ctx.fillStyle = fillCol;
      this.roundRect(ctx, -z.width / 2, -z.height / 2, z.width, z.height, 14);
      ctx.fill();

      ctx.shadowColor = strokeCol;
      ctx.shadowBlur = isSelected || forceVision ? 14 : 6;
      ctx.strokeStyle = strokeCol;
      ctx.globalAlpha = placed ? 0.92 : pulse;
      ctx.lineWidth = isSelected || isDragging ? 4 : 3;
      ctx.setLineDash([12, 8]);
      ctx.lineDashOffset = -this.clock * 24;
      this.roundRect(ctx, -z.width / 2, -z.height / 2, z.width, z.height, 14);
      ctx.stroke();
      ctx.setLineDash([]);
      ctx.shadowBlur = 0;

      // Zone label pill (placed cleanly above even tall suction rods!)
      ctx.globalAlpha = 1;
      ctx.font = '800 13px "PingFang SC", "Microsoft YaHei", sans-serif';
      const labelTxt = level.dropZones.length > 1 ? z.label : placed ? '可左右微调' : z.label;
      const tw = ctx.measureText(labelTxt).width + 18;
      const pillY = -z.height / 2 - (placed?.kind === 'suction' ? 38 : 26);
      ctx.fillStyle = placed ? 'rgba(21, 128, 61, 0.92)' : 'rgba(12, 74, 110, 0.88)';
      this.roundRect(ctx, -tw / 2, pillY, tw, 22, 11);
      ctx.fill();
      ctx.strokeStyle = '#FFFFFF';
      ctx.lineWidth = 1.8;
      ctx.stroke();
      ctx.fillStyle = '#FFFFFF';
      ctx.textAlign = 'center';
      ctx.fillText(labelTxt, 0, pillY + 15);

      ctx.restore();
    });
  }

  private drawPlacedPreviews(
    level: LevelDef,
    placedProps: PlacedPropState[],
    draggingZoneId: string | null
  ): void {
    const ctx = this.ctx;
    for (const p of placedProps) {
      const spec = PROP_SPECS[p.kind];
      const zone = level.dropZones.find((z) => z.id === p.zoneId);
      const isDrag = draggingZoneId === p.zoneId;
      let angleDeg = p.angleDeg;
      if ((p.kind === 'suction' || p.kind === 'golden_jack') && zone?.braceAngleDeg) {
        angleDeg = zone.braceAngleDeg;
      }

      ctx.save();
      ctx.translate(p.x, p.y);
      ctx.rotate(angleDeg * DEG);

      const scale = isDrag ? 1.08 : 1 + Math.sin(this.clock * 5) * 0.02;
      ctx.scale((p.flipX ? -1 : 1) * scale, scale);

      const img = this.assets.get(spec.spriteKey);
      const drawW = spec.width * 1.1;
      const drawH = (p.kind === 'golden_jack' ? 116 : spec.height) * 1.1;
      if (img) {
        ctx.shadowColor = p.kind === 'golden_jack' ? '#FACC15' : 'rgba(0,0,0,0.28)';
        ctx.shadowBlur = p.kind === 'golden_jack' ? 18 : 8;
        ctx.drawImage(img, -drawW / 2, -drawH / 2, drawW, drawH);
      }
      ctx.restore();

      // Subtle left/right drag arrows beneath placed prop
      ctx.save();
      ctx.fillStyle = 'rgba(255,255,255,0.9)';
      ctx.strokeStyle = '#0F172A';
      ctx.lineWidth = 2.5;
      ctx.font = '900 14px sans-serif';
      ctx.textAlign = 'center';
      ctx.strokeText('◀  ▶', p.x, p.y + spec.height * 0.56 + 10);
      ctx.fillText('◀  ▶', p.x, p.y + spec.height * 0.56 + 10);
      ctx.restore();
    }
  }

  private drawConstraints(world: PhysicsWorld): void {
    const ctx = this.ctx;
    ctx.save();
    for (const c of world.constraints) {
      const label = c.label ?? '';
      if (label.startsWith('pivot_') || label.startsWith('vacuum_')) continue;

      const ptA = c.bodyA
        ? Matter.Vector.add(
            c.bodyA.position,
            Matter.Vector.rotate(c.pointA, c.bodyA.angle)
          )
        : c.pointA;
      const ptB = c.bodyB
        ? Matter.Vector.add(
            c.bodyB.position,
            Matter.Vector.rotate(c.pointB, c.bodyB.angle)
          )
        : c.pointB;

      if (label.startsWith('balloon_tether_')) {
        ctx.strokeStyle = '#F8FAFC';
        ctx.lineWidth = 3.5;
        ctx.beginPath();
        ctx.moveTo(ptA.x, ptA.y);
        ctx.lineTo(ptB.x, ptB.y);
        ctx.stroke();
        ctx.strokeStyle = '#334155';
        ctx.lineWidth = 1.6;
        ctx.stroke();
      } else {
        // Thick cartoon rope / chain for pendulums & hot-air balloon basket!
        ctx.strokeStyle = '#29150A';
        ctx.lineWidth = 6;
        ctx.beginPath();
        ctx.moveTo(ptA.x, ptA.y);
        ctx.lineTo(ptB.x, ptB.y);
        ctx.stroke();
        ctx.strokeStyle = '#D97706';
        ctx.lineWidth = 3;
        ctx.stroke();

        // Anchor nail
        ctx.fillStyle = '#FDE047';
        ctx.strokeStyle = '#451A03';
        ctx.lineWidth = 2.5;
        ctx.beginPath();
        ctx.arc(ptA.x, ptA.y, 7, 0, Math.PI * 2);
        ctx.fill();
        ctx.stroke();
      }
    }
    ctx.restore();
  }

  private drawBodies(world: PhysicsWorld, phase: GamePhase): void {
    const ctx = this.ctx;
    const bodies = Matter.Composite.allBodies(world.engine.world);

    for (const b of bodies) {
      const m = world.bodiesMeta.get(b.id);
      if (!m || m.role === 'surface' || m.shattered) continue;

      ctx.save();
      // Subtle prepare-mode nervous shudder on leaning primary targets!
      let jitterX = 0;
      let jitterAng = 0;
      if (phase === 'PREPARE' && m.role === 'target' && m.targetDef?.isPrimary) {
        jitterX = Math.sin(this.clock * 11 + b.id) * 1.1;
        jitterAng = Math.sin(this.clock * 9 + b.id) * 0.008;
      }

      ctx.translate(b.position.x + jitterX, b.position.y);
      ctx.rotate(b.angle + jitterAng);

      // Squash & stretch deformation on impact!
      const sx = 1 + m.squash * 0.14;
      const sy = 1 - m.squash * 0.14;
      ctx.scale((m.flipX ? -1 : 1) * sx, sy);

      const img = m.sprite ? this.assets.get(m.sprite) : undefined;
      if (img) {
        // Slight visual padding so cel-shaded ink outlines hug physics hulls cleanly
        const padW = (m.shape === 'circle' ? 1.08 : m.role === 'prop' ? 1.12 : 1.08) * (m.targetDef?.visualScaleX ?? 1);
        const padH = (m.shape === 'circle' ? 1.08 : m.role === 'prop' ? 1.12 : 1.08) * (m.targetDef?.visualScaleY ?? 1);
        const dw = m.width * padW;
        const dh = m.height * padH;

        if (m.propKind === 'golden_jack') {
          ctx.shadowColor = '#FACC15';
          ctx.shadowBlur = 16;
        }
        ctx.drawImage(img, -dw / 2, -dh / 2, dw, dh);
        ctx.shadowBlur = 0;
      } else {
        ctx.fillStyle = '#F59E0B';
        ctx.strokeStyle = '#29150A';
        ctx.lineWidth = 3;
        ctx.fillRect(-m.width / 2, -m.height / 2, m.width, m.height);
        ctx.strokeRect(-m.width / 2, -m.height / 2, m.width, m.height);
      }

      // Glowing vacuum seal ring under anchored suction prop!
      if (m.role === 'prop' && m.vacuumAnchored) {
        ctx.strokeStyle = '#38BDF8';
        ctx.lineWidth = 3;
        ctx.beginPath();
        ctx.ellipse(0, m.height * 0.46, 26, 7, 0, 0, Math.PI * 2);
        ctx.stroke();
      }

      ctx.restore();

      // Cute anxious blue sweat drops on leaning primary target in PREPARE
      if (
        phase === 'PREPARE' &&
        m.role === 'target' &&
        m.targetDef?.isPrimary &&
        (Math.abs(m.targetDef.angleDeg ?? 0) > 8 || m.targetDef.fragileLimit)
      ) {
        this.drawSweatDrop(
          b.position.x + m.width * 0.48,
          b.position.y - m.height * 0.36 + Math.sin(this.clock * 6) * 4
        );
      }
    }
  }

  private drawSweatDrop(x: number, y: number): void {
    const ctx = this.ctx;
    ctx.save();
    ctx.translate(x, y);
    ctx.fillStyle = '#38BDF8';
    ctx.strokeStyle = '#0C4A6E';
    ctx.lineWidth = 2;
    ctx.beginPath();
    ctx.moveTo(0, -10);
    ctx.quadraticCurveTo(8, 2, 0, 10);
    ctx.quadraticCurveTo(-8, 2, 0, -10);
    ctx.closePath();
    ctx.fill();
    ctx.stroke();
    ctx.restore();
  }

  private drawForceVision(level: LevelDef, world: PhysicsWorld, phase: GamePhase): void {
    const ctx = this.ctx;
    ctx.save();

    // 1. Center of gravity + gravity vector on primary targets
    for (const b of Matter.Composite.allBodies(world.engine.world)) {
      const m = world.bodiesMeta.get(b.id);
      if (!m || m.role !== 'target' || !m.targetDef?.isPrimary) continue;
      // CG crosshair
      ctx.strokeStyle = '#FACC15';
      ctx.lineWidth = 2.5;
      ctx.beginPath();
      ctx.arc(b.position.x, b.position.y, 10, 0, Math.PI * 2);
      ctx.stroke();
      ctx.fillStyle = '#EF4444';
      ctx.beginPath();
      ctx.arc(b.position.x, b.position.y, 4, 0, Math.PI * 2);
      ctx.fill();
      // Downward gravity vector G
      this.drawVectorArrow(b.position.x, b.position.y, b.position.x, b.position.y + 52, '#FACC15', 'G');
    }

    // 2. Recommended solution callout badges inside each drop zone (PREPARE mode)
    if (phase === 'PREPARE') {
      level.dropZones.forEach((z, idx) => {
        const recKind = level.solution[idx];
        if (!recKind) return;
        const spec = PROP_SPECS[recKind];
        const tag = `推荐: ${spec.shortName}`;
        ctx.font = '900 14px "PingFang SC", "Microsoft YaHei", sans-serif';
        const tw = ctx.measureText(tag).width + 22;
        ctx.fillStyle = '#FACC15';
        ctx.strokeStyle = '#78350F';
        ctx.lineWidth = 2.5;
        this.roundRect(ctx, z.x - tw / 2, z.y + z.height / 2 + 8, tw, 26, 13);
        ctx.fill();
        ctx.stroke();
        ctx.fillStyle = '#451A03';
        ctx.textAlign = 'center';
        ctx.fillText(tag, z.x, z.y + z.height / 2 + 26);
      });
    }

    ctx.restore();
  }

  private drawVectorArrow(
    x1: number,
    y1: number,
    x2: number,
    y2: number,
    color: string,
    label?: string
  ): void {
    const ctx = this.ctx;
    const ang = Math.atan2(y2 - y1, x2 - x1);
    ctx.save();
    ctx.strokeStyle = '#0F172A';
    ctx.lineWidth = 6;
    ctx.lineCap = 'round';
    ctx.beginPath();
    ctx.moveTo(x1, y1);
    ctx.lineTo(x2, y2);
    ctx.stroke();

    ctx.strokeStyle = color;
    ctx.lineWidth = 3.2;
    ctx.beginPath();
    ctx.moveTo(x1, y1);
    ctx.lineTo(x2, y2);
    ctx.stroke();

    ctx.translate(x2, y2);
    ctx.rotate(ang);
    ctx.fillStyle = color;
    ctx.strokeStyle = '#0F172A';
    ctx.lineWidth = 2;
    ctx.beginPath();
    ctx.moveTo(8, 0);
    ctx.lineTo(-6, -6);
    ctx.lineTo(-6, 6);
    ctx.closePath();
    ctx.fill();
    ctx.stroke();
    ctx.restore();

    if (label) {
      ctx.fillStyle = color;
      ctx.strokeStyle = '#0F172A';
      ctx.lineWidth = 3;
      ctx.font = '900 13px sans-serif';
      ctx.strokeText(label, x2 + 12, y2 + 4);
      ctx.fillText(label, x2 + 12, y2 + 4);
    }
  }

  private drawWindRibbons(level: LevelDef, strength: number): void {
    const ctx = this.ctx;
    const dir = level.wind?.direction ?? 1;
    ctx.save();
    ctx.lineCap = 'round';
    for (let i = 0; i < 4; i++) {
      const speed = (180 + i * 45) * (0.65 + strength * 0.6);
      const baseX = ((this.clock * speed * dir + i * 165) % (VIRTUAL_W + 220)) - 110;
      const baseY = 230 + i * 102 + Math.sin(this.clock * 3 + i) * 14;
      const alpha = (0.3 + strength * 0.45) * (i % 2 === 0 ? 1 : 0.7);
      ctx.strokeStyle = `rgba(255, 255, 255, ${alpha.toFixed(2)})`;
      ctx.lineWidth = 4.5 - i * 0.5;
      ctx.beginPath();
      ctx.moveTo(baseX, baseY);
      ctx.bezierCurveTo(baseX + 45, baseY - 14, baseX + 85, baseY + 14, baseX + 135, baseY - 4);
      // Iconic swirling curl at end matching Turn 12 Boss Mockup!
      ctx.arc(baseX + 135, baseY - 14, 10, Math.PI * 0.5, Math.PI * 2.1, true);
      ctx.stroke();
    }
    ctx.restore();
  }

  private drawMagnetZaps(zaps: Array<{ x1: number; y1: number; x2: number; y2: number }>): void {
    const ctx = this.ctx;
    ctx.save();
    for (const z of zaps) {
      const segs = 7;
      ctx.strokeStyle = '#38BDF8';
      ctx.lineWidth = 6;
      ctx.shadowColor = '#38BDF8';
      ctx.shadowBlur = 12;
      ctx.beginPath();
      ctx.moveTo(z.x1, z.y1);
      for (let i = 1; i < segs; i++) {
        const t = i / segs;
        const px = z.x1 + (z.x2 - z.x1) * t + (Math.random() - 0.5) * 24;
        const py = z.y1 + (z.y2 - z.y1) * t + (Math.random() - 0.5) * 24;
        ctx.lineTo(px, py);
      }
      ctx.lineTo(z.x2, z.y2);
      ctx.stroke();

      ctx.strokeStyle = '#FEF08A';
      ctx.lineWidth = 2.4;
      ctx.stroke();
    }
    ctx.restore();
  }

  private drawEquilibriumArrows(world: PhysicsWorld): void {
    const ctx = this.ctx;
    const pulse = 0.65 + Math.sin(this.clock * 8) * 0.3;
    ctx.save();
    ctx.globalAlpha = pulse;
    for (const b of Matter.Composite.allBodies(world.engine.world)) {
      const m = world.bodiesMeta.get(b.id);
      if (!m || m.role !== 'prop') continue;
      this.drawVectorArrow(
        b.position.x,
        b.position.y - m.height * 0.25,
        b.position.x,
        b.position.y - m.height * 0.25 - 42,
        '#4ADE80'
      );
    }
    ctx.restore();
  }

  private drawCountdownRing(world: PhysicsWorld, isFrozen: boolean): void {
    const ctx = this.ctx;
    const cx = 442;
    const cy = 228;
    const r = 52;
    const remain = Math.max(0, world.level.holdDuration - world.holdElapsed);
    const progress = Math.min(1, world.holdElapsed / world.level.holdDuration);

    ctx.save();
    // Soft glowing backdrop disc
    ctx.shadowColor = isFrozen ? '#38BDF8' : '#FACC15';
    ctx.shadowBlur = 18;
    ctx.fillStyle = 'rgba(20, 14, 10, 0.58)';
    ctx.beginPath();
    ctx.arc(cx, cy, r + 4, 0, Math.PI * 2);
    ctx.fill();
    ctx.shadowBlur = 0;

    // Track ring
    ctx.strokeStyle = 'rgba(255,255,255,0.28)';
    ctx.lineWidth = 8;
    ctx.beginPath();
    ctx.arc(cx, cy, r - 4, 0, Math.PI * 2);
    ctx.stroke();

    // Active progress arc
    ctx.strokeStyle = isFrozen ? '#38BDF8' : progress > 0.65 ? '#4ADE80' : '#FACC15';
    ctx.lineWidth = 8.5;
    ctx.lineCap = 'round';
    ctx.beginPath();
    ctx.arc(cx, cy, r - 4, -Math.PI / 2, -Math.PI / 2 + progress * Math.PI * 2);
    ctx.stroke();

    // Text inside ring ("稳住中" + "1.2s") matching Turn 12 Boss Mockup!
    ctx.textAlign = 'center';
    ctx.fillStyle = '#FFFFFF';
    ctx.strokeStyle = '#1E1B4B';
    ctx.lineWidth = 3.5;
    ctx.font = '800 15px "PingFang SC", "Microsoft YaHei", sans-serif';
    const label = isFrozen ? '时空定格' : '稳住中';
    ctx.strokeText(label, cx, cy - 8);
    ctx.fillText(label, cx, cy - 8);

    ctx.font = '900 24px "PingFang SC", "Microsoft YaHei", sans-serif';
    ctx.fillStyle = '#FEF08A';
    const secStr = `${remain.toFixed(1)}s`;
    ctx.strokeText(secStr, cx, cy + 22);
    ctx.fillText(secStr, cx, cy + 22);
    ctx.restore();
  }

  private drawEnvironmentBadges(level: LevelDef): void {
    const ctx = this.ctx;
    const badges: Array<{ icon: string; text: string; bg: string }> = [];
    if (level.wind) {
      badges.push({ icon: '💨', text: level.wind.label ?? '强风', bg: 'rgba(14, 116, 144, 0.88)' });
    }
    if (level.magnet) {
      badges.push({ icon: '🧲', text: '强磁场 · 慎用金属', bg: 'rgba(185, 28, 28, 0.9)' });
    }
    if (level.surfaces.length === 0) {
      badges.push({ icon: '☁️', text: '高空悬崖 · 无地面', bg: 'rgba(124, 58, 237, 0.88)' });
    }
    if (level.surfaces.some((s) => s.style === 'ice')) {
      badges.push({ icon: '❄️', text: '镜面冰坡 μ=0.01', bg: 'rgba(2, 132, 199, 0.88)' });
    }
    if (level.surfaces.some((s) => s.style === 'oil' || s.style === 'oily_table')) {
      badges.push({ icon: '🛢️', text: '油污滑面', bg: 'rgba(180, 83, 9, 0.9)' });
    }

    let y = 132;
    ctx.save();
    for (const b of badges) {
      const txt = `${b.icon} ${b.text}`;
      ctx.font = '800 13px "PingFang SC", "Microsoft YaHei", sans-serif';
      const w = ctx.measureText(txt).width + 22;
      ctx.fillStyle = b.bg;
      this.roundRect(ctx, 16, y, w, 26, 13);
      ctx.fill();
      ctx.strokeStyle = 'rgba(255,255,255,0.85)';
      ctx.lineWidth = 2;
      ctx.stroke();
      ctx.fillStyle = '#FFFFFF';
      ctx.textAlign = 'left';
      ctx.fillText(txt, 26, y + 18);
      y += 32;
    }
    ctx.restore();
  }

  private roundRect(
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
}
