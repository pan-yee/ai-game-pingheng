import { CHAPTERS, getLevelById, LEVELS } from '../data/levels';
import { ENCYCLOPEDIA_PROPS, PROP_SPECS } from '../data/props';
import { AssetManager } from '../engine/AssetManager';
import { AudioManager } from '../engine/AudioManager';
import { ParticleSystem } from '../engine/ParticleSystem';
import { PhysicsEvent, PhysicsWorld } from '../engine/PhysicsWorld';
import { GameRenderer, VIRTUAL_H, VIRTUAL_W } from '../engine/Renderer';
import { AdPlacement, PlatformSDK } from '../systems/PlatformSDK';
import { generateRankCertificate } from '../systems/RankCardGenerator';
import { StorageManager } from '../systems/Storage';
import { GamePhase, LevelDef, PlacedPropState, PropKind } from '../types';

export class GameApp {
  private stageEl: HTMLElement;
  private canvas: HTMLCanvasElement;
  private uiRoot: HTMLElement;
  private assets = new AssetManager();
  private audio = new AudioManager();
  private particles = new ParticleSystem();
  private renderer: GameRenderer;
  private storage = new StorageManager();
  private sdk = new PlatformSDK();

  private phase: GamePhase = 'TITLE';
  private currentLevel: LevelDef = LEVELS[0];
  private world: PhysicsWorld;
  private placedProps: PlacedPropState[] = [];
  private activeSlotIndex = 0;
  private draggingZoneId: string | null = null;
  private dragOffsetX = 0;

  private forceVisionActive = false;
  private goldenJackGranted = false;
  private usedGoldenJack = false;
  private usedFreezeRescue = false;
  private sessionAttempts = 0;
  private slowMoTimer = 0;
  private lastTickWholeSec = -1;

  private subOverlay: 'none' | 'encyclopedia' | 'settings' | 'certificate' = 'none';
  private lastStarsEarned = 3;
  private lastFrameMs = 0;
  private physicsAccum = 0;
  private toastTimer: number | null = null;

  constructor(stageEl: HTMLElement) {
    this.stageEl = stageEl;
    this.canvas = document.createElement('canvas');
    this.canvas.id = 'game-canvas';
    this.stageEl.appendChild(this.canvas);

    this.uiRoot = document.createElement('div');
    this.uiRoot.id = 'ui-root';
    this.stageEl.appendChild(this.uiRoot);

    const ctx = this.canvas.getContext('2d')!;
    this.renderer = new GameRenderer(ctx, this.assets, this.particles);
    this.world = new PhysicsWorld(this.currentLevel);

    this.audio.setSettings(this.storage.data.soundEnabled, this.storage.data.musicEnabled);
    this.sdk.setWebAdSimulator((placement) => this.runWebAdSimulator(placement));

    this.resizeCanvas();
    window.addEventListener('resize', () => this.resizeCanvas());
    this.bindCanvasInput();
    this.bindKeyboard();
    this.exposePlaytestBridge();

    this.boot();
  }

  private async boot(): Promise<void> {
    this.renderLoading(0);
    await this.assets.loadAll((ratio) => this.renderLoading(ratio));
    this.phase = 'TITLE';
    this.renderUI();
    this.lastFrameMs = performance.now();
    requestAnimationFrame((t) => this.loop(t));
  }

  private resizeCanvas(): void {
    const dpr = Math.min(window.devicePixelRatio || 1, 2);
    this.canvas.width = Math.round(VIRTUAL_W * dpr);
    this.canvas.height = Math.round(VIRTUAL_H * dpr);
    const ctx = this.canvas.getContext('2d')!;
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
  }

  private exposePlaytestBridge(): void {
    (window as unknown as Record<string, unknown>).__OHMYGAME_PLAYTEST__ = {
      snapshot: () => ({
        phase: this.phase,
        levelId: this.currentLevel.id,
        levelTitle: this.currentLevel.title,
        placedProps: this.placedProps.map((p) => ({ zoneId: p.zoneId, kind: p.kind, x: p.x })),
        holdElapsed: Number(this.world.holdElapsed.toFixed(2)),
        holdDuration: this.currentLevel.holdDuration,
        outcome: this.world.outcome.status,
        reason: this.world.outcome.reason ?? null,
        totalStars: this.storage.getTotalStars(),
      }),
      selectLevel: (id: number) => {
        this.loadLevel(id);
      },
      placeProp: (kind: PropKind, slotIdx = 0) => {
        this.activeSlotIndex = slotIdx;
        this.togglePropChoice(kind);
      },
      start: () => {
        if (this.phase === 'PREPARE') this.startSimulation();
      },
      reset: () => {
        this.loadLevel(this.currentLevel.id);
      },
    };
  }

  private renderLoading(ratio: number): void {
    const pct = Math.round(ratio * 100);
    this.uiRoot.innerHTML = `
      <div class="overlay-screen loading-screen">
        <div style="font-size:32px;font-weight:900;color:#fde047;">千万别倒！</div>
        <div style="font-size:13px;opacity:0.85;">正在加载 20 关高清物理素材 (${pct}%)</div>
        <div class="loading-bar"><div class="loading-fill" style="width:${pct}%"></div></div>
      </div>
    `;
  }

  private bindKeyboard(): void {
    window.addEventListener('keydown', (e) => {
      if (e.code === 'Space' && this.phase === 'PREPARE') {
        e.preventDefault();
        this.startSimulation();
      } else if (e.code === 'KeyR' && (this.phase === 'SIMULATING' || this.phase === 'FAIL' || this.phase === 'PREPARE')) {
        this.loadLevel(this.currentLevel.id);
      }
    });
  }

  private toVirtualCoords(clientX: number, clientY: number): { x: number; y: number } {
    const rect = this.canvas.getBoundingClientRect();
    return {
      x: ((clientX - rect.left) / rect.width) * VIRTUAL_W,
      y: ((clientY - rect.top) / rect.height) * VIRTUAL_H,
    };
  }

  private bindCanvasInput(): void {
    const onDown = (clientX: number, clientY: number) => {
      this.audio.unlock();
      if (this.phase !== 'PREPARE') return;
      const pt = this.toVirtualCoords(clientX, clientY);

      // Check if user grabbed an already-placed prop to micro-adjust inside its zone
      for (const p of this.placedProps) {
        const spec = PROP_SPECS[p.kind];
        if (
          Math.abs(pt.x - p.x) <= spec.width * 0.65 &&
          Math.abs(pt.y - p.y) <= spec.height * 0.65
        ) {
          this.draggingZoneId = p.zoneId;
          this.dragOffsetX = p.x - pt.x;
          const idx = this.currentLevel.dropZones.findIndex((z) => z.id === p.zoneId);
          if (idx >= 0) this.activeSlotIndex = idx;
          this.audio.playClick();
          return;
        }
      }

      // Check if user tapped a specific drop zone to select it
      this.currentLevel.dropZones.forEach((z, idx) => {
        if (
          Math.abs(pt.x - z.x) <= z.width * 0.55 &&
          Math.abs(pt.y - z.y) <= z.height * 0.55
        ) {
          this.activeSlotIndex = idx;
          this.audio.playClick();
          this.renderUI();
        }
      });
    };

    const onMove = (clientX: number, clientY: number) => {
      if (!this.draggingZoneId || this.phase !== 'PREPARE') return;
      const pt = this.toVirtualCoords(clientX, clientY);
      const p = this.placedProps.find((item) => item.zoneId === this.draggingZoneId);
      const zone = this.currentLevel.dropZones.find((z) => z.id === this.draggingZoneId);
      if (!p || !zone) return;

      // Clamp drag cleanly inside generous forgiving margin around drop zone center
      const halfSpan = Math.max(14, zone.width * 0.36);
      const targetX = Math.max(zone.x - halfSpan, Math.min(zone.x + halfSpan, pt.x + this.dragOffsetX));
      p.x = targetX;
      if (zone.angleDeg) {
        const dx = p.x - zone.defaultX;
        p.y = zone.defaultY + dx * Math.tan((zone.angleDeg * Math.PI) / 180);
      }
    };

    const onUp = () => {
      this.draggingZoneId = null;
    };

    this.canvas.addEventListener('pointerdown', (e) => {
      this.canvas.setPointerCapture(e.pointerId);
      onDown(e.clientX, e.clientY);
    });
    this.canvas.addEventListener('pointermove', (e) => onMove(e.clientX, e.clientY));
    this.canvas.addEventListener('pointerup', onUp);
    this.canvas.addEventListener('pointercancel', onUp);
  }

  public loadLevel(levelId: number, resetAttempts = false): void {
    this.currentLevel = getLevelById(levelId);
    this.storage.unlockProps(this.currentLevel.choices);
    this.placedProps = [];
    this.activeSlotIndex = 0;
    this.draggingZoneId = null;
    this.forceVisionActive = false;
    this.goldenJackGranted = false;
    this.usedGoldenJack = false;
    this.usedFreezeRescue = false;
    this.slowMoTimer = 0;
    this.lastTickWholeSec = -1;
    if (resetAttempts) this.sessionAttempts = 0;

    this.particles.clear();
    this.world = new PhysicsWorld(this.currentLevel, (ev) => this.handlePhysicsEvent(ev));
    this.phase = 'PREPARE';
    this.subOverlay = 'none';
    this.audio.setBgmMode(
      this.currentLevel.isBoss || this.currentLevel.isChokepoint ? 'boss' : 'main'
    );
    this.renderUI();
  }

  private togglePropChoice(kind: PropKind): void {
    if (this.phase !== 'PREPARE') return;
    this.audio.unlock();
    const zones = this.currentLevel.dropZones;

    // If this exact prop is already placed, remove it (unless Golden Jack can fill all slots)
    const existingIdx = this.placedProps.findIndex((p) => p.kind === kind);
    if (existingIdx >= 0 && kind !== 'golden_jack') {
      const removedZoneId = this.placedProps[existingIdx].zoneId;
      this.placedProps.splice(existingIdx, 1);
      const zIdx = zones.findIndex((z) => z.id === removedZoneId);
      if (zIdx >= 0) this.activeSlotIndex = zIdx;
      this.audio.playClick();
      this.renderUI();
      return;
    }

    // Golden Jack fills ALL slots with commercial super-rescue power!
    if (kind === 'golden_jack') {
      this.usedGoldenJack = true;
      this.placedProps = zones.map((z) => ({
        zoneId: z.id,
        kind: 'golden_jack',
        x: z.defaultX,
        y: z.defaultY,
        flipX: Boolean(z.flipX),
        angleDeg: z.angleDeg ?? 0,
      }));
      this.audio.playPlace();
      this.sdk.vibrate(false);
      this.showToast('✨ 黄金千斤顶已凌空就位！点击【松手稳住】！');
      this.renderUI();
      return;
    }

    // Pick target zone: prefer activeSlotIndex if empty, else first empty zone, else activeSlotIndex
    let targetZone = zones[this.activeSlotIndex] ?? zones[0];
    if (this.placedProps.some((p) => p.zoneId === targetZone.id)) {
      const emptyZ = zones.find((z) => !this.placedProps.some((p) => p.zoneId === z.id));
      if (emptyZ) {
        targetZone = emptyZ;
        this.activeSlotIndex = zones.indexOf(emptyZ);
      }
    }

    // Replace any prop in targetZone
    this.placedProps = this.placedProps.filter((p) => p.zoneId !== targetZone.id);
    this.placedProps.push({
      zoneId: targetZone.id,
      kind,
      x: targetZone.defaultX,
      y: targetZone.defaultY,
      flipX: Boolean(targetZone.flipX),
      angleDeg: targetZone.angleDeg ?? 0,
    });

    // Advance activeSlotIndex to next empty slot for seamless 2-tap multi-slot combo!
    const nextEmpty = zones.findIndex((z) => !this.placedProps.some((p) => p.zoneId === z.id));
    if (nextEmpty >= 0) {
      this.activeSlotIndex = nextEmpty;
    }

    this.audio.playPlace();
    this.sdk.vibrate(false);
    this.particles.emitImpact(targetZone.defaultX, targetZone.defaultY, 0.45, 'dust');
    this.renderUI();
  }

  private startSimulation(): void {
    if (this.phase !== 'PREPARE') return;
    this.audio.unlock();
    this.audio.playClick();
    this.sessionAttempts++;
    this.lastTickWholeSec = -1;
    this.slowMoTimer = 0;

    this.phase = 'SIMULATING';
    this.sdk.startHighlightRecording();
    this.world.startSimulation(this.placedProps);
    this.renderUI();
  }

  private handlePhysicsEvent(ev: PhysicsEvent): void {
    switch (ev.type) {
      case 'impact':
        this.particles.emitImpact(ev.x, ev.y, ev.intensity, ev.theme);
        this.audio.playImpact(ev.intensity, ev.theme);
        if (ev.intensity > 0.55) {
          this.renderer.triggerShake(ev.intensity * 7, 0.16);
        }
        break;
      case 'suction_lock':
        this.particles.emitSuctionLock(ev.x, ev.y);
        this.audio.playSuction();
        break;
      case 'spring_boing':
        this.particles.emitSpringBoing(ev.x, ev.y);
        this.audio.playBoing();
        this.renderer.triggerShake(7, 0.2);
        this.sdk.vibrate(true);
        break;
      case 'magnet_zap':
        this.audio.playZap();
        break;
      case 'shatter':
        this.particles.emitShatter(ev.x, ev.y, ev.theme);
        this.audio.playShatter(ev.theme);
        this.renderer.triggerShake(13, 0.34);
        this.slowMoTimer = 0.45;
        this.sdk.vibrate(true);
        break;
      case 'hazard_hit':
        this.renderer.triggerShake(11, 0.3);
        this.audio.playImpact(1.0, 'dust');
        this.sdk.vibrate(true);
        break;
      case 'balloon_tether':
        this.particles.emitImpact(ev.x, ev.y, 0.5, 'puff');
        this.audio.playClick();
        break;
      case 'win':
        this.onStageWin();
        break;
      case 'fail':
        this.onStageFail();
        break;
    }
  }

  private onStageWin(): void {
    this.sdk.stopHighlightRecording();
    this.audio.playWin();
    this.particles.emitVictoryConfetti();
    this.sdk.vibrate(false);

    // Commercial 3-star scoring
    let stars = 3;
    if (this.usedGoldenJack || this.usedFreezeRescue) {
      stars = 1;
    } else if (this.sessionAttempts >= 4) {
      stars = 2;
    }
    this.lastStarsEarned = stars;
    this.storage.recordWin(this.currentLevel.id, stars);
    this.phase = 'WIN';
    this.renderUI();
  }

  private onStageFail(): void {
    this.sdk.stopHighlightRecording();
    this.audio.playFail();
    this.storage.recordFail(this.currentLevel.id);

    // Commercial Freeze Rescue IAA Offer when player failed within the final 1.5s!
    if (this.world.outcome.nearWinRescueEligible && !this.usedFreezeRescue) {
      this.phase = 'FREEZE_OFFER';
      this.renderUI();
      return;
    }

    this.phase = 'FAIL';
    this.renderUI();
  }

  private async triggerForceVision(): Promise<void> {
    if (this.forceVisionActive) return;
    this.audio.playClick();

    // Spend free hint ticket if available, otherwise Rewarded Video!
    if (this.storage.data.hintTickets > 0) {
      this.storage.data.hintTickets--;
      this.storage.save();
      this.forceVisionActive = true;
      this.showToast(`🔍 已使用免费透视券（剩 ${this.storage.data.hintTickets} 张）`);
      this.renderUI();
      return;
    }

    const ok = await this.sdk.showRewardedVideo('FORCE_VISION_HINT');
    if (ok) {
      this.forceVisionActive = true;
      this.showToast('🔍 力学透视已开启！查看金色推荐槽位');
      this.renderUI();
    }
  }

  private async triggerGoldenJack(): Promise<void> {
    if (this.phase !== 'PREPARE') return;
    this.audio.playClick();
    if (this.goldenJackGranted) {
      this.togglePropChoice('golden_jack');
      return;
    }
    const ok = await this.sdk.showRewardedVideo('GOLDEN_JACK_PROP');
    if (ok) {
      this.goldenJackGranted = true;
      this.togglePropChoice('golden_jack');
    }
  }

  private async triggerFreezeRescue(): Promise<void> {
    this.audio.playClick();
    const ok = await this.sdk.showRewardedVideo('FREEZE_RESCUE_PASS');
    if (ok) {
      this.usedFreezeRescue = true;
      this.phase = 'SIMULATING';
      this.world.activateFreezeRescue();
      this.showToast('❄️ 时空已定格！稳稳倒计时通关！');
      this.renderUI();
    }
  }

  private runWebAdSimulator(placement: AdPlacement): Promise<boolean> {
    return new Promise((resolve) => {
      const titles: Record<AdPlacement, string> = {
        FORCE_VISION_HINT: '解锁【力学透视仪】',
        GOLDEN_JACK_PROP: '领取【黄金千斤顶】',
        FREEZE_RESCUE_PASS: '激活【时空定格救援】',
      };
      const modal = document.createElement('div');
      modal.className = 'modal-backdrop';
      modal.style.zIndex = '80';
      modal.innerHTML = `
        <div class="modal-card">
          <div style="font-size:13px;font-weight:800;color:#b45309;background:#fef08a;padding:3px 10px;border-radius:999px;border:2px solid #3b1d0b;">
            IAA 激励视频预览（正式上架接入微信/抖音广告位）
          </div>
          <div style="font-size:21px;font-weight:900;color:#3b1d0b;">🎬 ${titles[placement]}</div>
          <div style="font-size:13px;color:#57361d;text-align:center;">
            模拟观看激励视频中，完成后立即发放奖励...
          </div>
          <div class="ad-progress-bar"><div class="ad-progress-fill" id="ad-sim-fill" style="width:0%"></div></div>
          <div id="ad-sim-sec" style="font-size:14px;font-weight:900;color:#15803d;">2.0s</div>
          <button class="btn-secondary" id="ad-sim-cancel" style="width:100%;height:40px;">放弃奖励</button>
        </div>
      `;
      this.stageEl.appendChild(modal);

      let cancelled = false;
      const start = performance.now();
      const dur = 2000;
      const fillEl = modal.querySelector('#ad-sim-fill') as HTMLElement;
      const secEl = modal.querySelector('#ad-sim-sec') as HTMLElement;
      modal.querySelector('#ad-sim-cancel')?.addEventListener('click', () => {
        cancelled = true;
        modal.remove();
        resolve(false);
      });

      const tick = (now: number) => {
        if (cancelled) return;
        const pct = Math.min(1, (now - start) / dur);
        fillEl.style.width = `${Math.round(pct * 100)}%`;
        secEl.textContent = pct >= 1 ? '奖励已发放！' : `${((1 - pct) * 2).toFixed(1)}s`;
        if (pct >= 1) {
          setTimeout(() => {
            modal.remove();
            resolve(true);
          }, 180);
        } else {
          requestAnimationFrame(tick);
        }
      };
      requestAnimationFrame(tick);
    });
  }

  private showToast(msg: string): void {
    const existing = this.stageEl.querySelector('.toast');
    if (existing) existing.remove();
    const el = document.createElement('div');
    el.className = 'toast';
    el.textContent = msg;
    this.stageEl.appendChild(el);
    if (this.toastTimer) clearTimeout(this.toastTimer);
    this.toastTimer = window.setTimeout(() => el.remove(), 2400);
  }

  private loop(nowMs: number): void {
    const rawDt = Math.min(0.05, (nowMs - this.lastFrameMs) / 1000);
    this.lastFrameMs = nowMs;

    let simScale = 1;
    if (this.slowMoTimer > 0) {
      this.slowMoTimer = Math.max(0, this.slowMoTimer - rawDt);
      simScale = 0.32;
    }

    if (this.phase === 'SIMULATING') {
      this.physicsAccum += rawDt * simScale;
      const fixedStep = 1 / 60;
      let guard = 0;
      while (this.physicsAccum >= fixedStep && guard < 4) {
        this.physicsAccum -= fixedStep;
        guard++;
        if (this.phase === 'SIMULATING') {
          this.world.step(fixedStep);
          // Crisp countdown tick every whole remaining second
          const remainWhole = Math.ceil(
            Math.max(0, this.currentLevel.holdDuration - this.world.holdElapsed)
          );
          if (
            this.world.outcome.status === 'RUNNING' &&
            remainWhole !== this.lastTickWholeSec &&
            remainWhole <= 3 &&
            remainWhole >= 1
          ) {
            this.lastTickWholeSec = remainWhole;
            this.audio.playTick(remainWhole === 1);
          }
        }
      }
    }

    this.particles.update(rawDt * (this.slowMoTimer > 0 ? 0.55 : 1));

    if (this.phase !== 'TITLE' && this.phase !== 'LEVEL_SELECT') {
      this.renderer.render({
        world: this.world,
        level: this.currentLevel,
        phase: this.phase,
        placedProps: this.placedProps,
        activeSlotIndex: this.activeSlotIndex,
        draggingZoneId: this.draggingZoneId,
        forceVisionActive: this.forceVisionActive,
        dtSec: rawDt,
      });
    }

    requestAnimationFrame((t) => this.loop(t));
  }

  // ==================== UI RENDERERS ====================
  private renderUI(): void {
    if (this.phase === 'TITLE') {
      this.renderTitleScreen();
    } else if (this.phase === 'LEVEL_SELECT') {
      this.renderLevelSelect();
    } else {
      this.renderGameplayOverlay();
    }

    if (this.subOverlay === 'encyclopedia') {
      this.appendEncyclopediaOverlay();
    } else if (this.subOverlay === 'settings') {
      this.appendSettingsModal();
    } else if (this.subOverlay === 'certificate') {
      this.appendCertificateModal();
    }
  }

  private renderTitleScreen(): void {
    const rank = this.storage.getRankInfo();
    const totalStars = this.storage.getTotalStars();
    const nextLv = Math.min(20, this.storage.data.unlockedLevel);

    this.uiRoot.innerHTML = `
      <div class="overlay-screen title-screen" style="background-image:url('${this.assets.getUrl('bg_01_courtyard')}')">
        <div class="title-scrim"></div>
        <div class="title-header">
          <div class="title-top-row">
            <div class="rank-chip">${rank.badge} ${rank.title}</div>
            <div class="rank-chip">⭐ ${totalStars} / 60</div>
          </div>
          <div class="hero-emblem">
            <div class="hero-title">千万别倒！</div>
            <div class="hero-subtitle">万物支撑 · 20关脑洞物理思考题</div>
          </div>
        </div>

        <div class="title-showcase">
          <img class="showcase-sprite showcase-newton" src="${this.assets.getUrl('newton_thumbsup')}" alt="Newton" />
          <img class="showcase-sprite showcase-noodle" src="${this.assets.getUrl('noodle_tower')}" alt="Noodle Tower" />
          <img class="showcase-sprite showcase-cat" src="${this.assets.getUrl('cat_anxious')}" alt="Cat" />
        </div>

        <div class="title-footer">
          <button class="btn-primary" id="btn-play-main" style="height:56px;font-size:22px;">
            ▶ ${totalStars > 0 ? `继续挑战（第 ${nextLv} 关）` : '开始闯关 · 第 1 关'}
          </button>
          <div class="title-sub-grid">
            <button class="menu-tile" id="btn-levels">🗺️ 20 关地图</button>
            <button class="menu-tile" id="btn-encyclopedia">📘 道具图鉴</button>
            <button class="menu-tile" id="btn-cert">🏅 段位证书</button>
          </div>
          <div style="display:flex;justify-content:space-between;align-items:center;color:#fef3c7;font-size:11px;font-weight:700;padding:0 4px;">
            <span>运行平台：${this.sdk.info.label}</span>
            <button id="btn-settings" style="background:none;border:none;color:#fde047;font-weight:900;font-size:12px;cursor:pointer;">⚙️ 设置 / 演示模式</button>
          </div>
        </div>
      </div>
    `;

    this.uiRoot.querySelector('#btn-play-main')?.addEventListener('click', () => {
      this.audio.unlock();
      this.audio.playClick();
      this.loadLevel(nextLv, true);
    });
    this.uiRoot.querySelector('#btn-levels')?.addEventListener('click', () => {
      this.audio.unlock();
      this.audio.playClick();
      this.phase = 'LEVEL_SELECT';
      this.renderUI();
    });
    this.uiRoot.querySelector('#btn-encyclopedia')?.addEventListener('click', () => {
      this.audio.unlock();
      this.audio.playClick();
      this.subOverlay = 'encyclopedia';
      this.renderUI();
    });
    this.uiRoot.querySelector('#btn-cert')?.addEventListener('click', () => {
      this.audio.unlock();
      this.audio.playClick();
      this.subOverlay = 'certificate';
      this.renderUI();
    });
    this.uiRoot.querySelector('#btn-settings')?.addEventListener('click', () => {
      this.audio.unlock();
      this.audio.playClick();
      this.subOverlay = 'settings';
      this.renderUI();
    });
  }

  private renderLevelSelect(): void {
    const chaptersHtml = CHAPTERS.map((ch) => {
      const lvs = LEVELS.filter((l) => l.chapter === ch.id);
      const btns = lvs
        .map((lv) => {
          const unlocked = this.storage.isLevelUnlocked(lv.id);
          const stars = this.storage.data.starsByLevel[lv.id] ?? 0;
          const cls = !unlocked
            ? 'lv-btn locked'
            : lv.isBoss
              ? 'lv-btn boss'
              : stars > 0
                ? 'lv-btn cleared'
                : 'lv-btn';
          const starStr = stars > 0 ? '★'.repeat(stars) + '☆'.repeat(3 - stars) : unlocked ? '挑战' : '🔒';
          const tag = lv.isBoss
            ? '<span class="lv-tag">BOSS</span>'
            : lv.dropZones.length > 1
              ? '<span class="lv-tag" style="background:#7c3aed;">双槽</span>'
              : '';
          return `
            <button class="${cls}" data-lv="${lv.id}" ${unlocked ? '' : 'disabled'}>
              ${tag}
              <div class="lv-num">${lv.id}</div>
              <div class="lv-stars">${starStr}</div>
            </button>
          `;
        })
        .join('');
      return `
        <div class="chapter-card">
          <div class="chapter-head">
            <h3>${ch.title}</h3>
            <span>${ch.subtitle}</span>
          </div>
          <div class="level-grid">${btns}</div>
        </div>
      `;
    }).join('');

    this.uiRoot.innerHTML = `
      <div class="overlay-screen panel-screen">
        <div class="panel-header">
          <button class="icon-btn" id="btn-back-title">🏠</button>
          <div class="panel-title">🗺️ 20 关闯关地图</div>
          <button class="icon-btn" id="btn-open-settings">⚙️</button>
        </div>
        <div class="scroll-area">
          ${chaptersHtml}
        </div>
      </div>
    `;

    this.uiRoot.querySelector('#btn-back-title')?.addEventListener('click', () => {
      this.audio.playClick();
      this.phase = 'TITLE';
      this.renderUI();
    });
    this.uiRoot.querySelector('#btn-open-settings')?.addEventListener('click', () => {
      this.audio.playClick();
      this.subOverlay = 'settings';
      this.renderUI();
    });
    this.uiRoot.querySelectorAll('.lv-btn[data-lv]').forEach((el) => {
      el.addEventListener('click', () => {
        const id = Number((el as HTMLElement).dataset.lv);
        this.audio.playClick();
        this.loadLevel(id, true);
      });
    });
  }

  private renderGameplayOverlay(): void {
    const lv = this.currentLevel;
    const isPrepare = this.phase === 'PREPARE';
    const allSlotsFilled = this.placedProps.length >= lv.dropZones.length;

    const propCardsHtml = lv.choices
      .map((kind) => {
        const spec = PROP_SPECS[kind];
        const placed = this.placedProps.find((p) => p.kind === kind);
        const slotIdx = placed ? lv.dropZones.findIndex((z) => z.id === placed.zoneId) : -1;
        const isRec = this.forceVisionActive && lv.solution.includes(kind) && !placed;
        return `
          <button class="prop-card ${placed ? 'placed' : ''} ${isRec ? 'recommended' : ''}"
                  data-prop="${kind}"
                  style="background:${spec.cardBg};border-color:${spec.cardBorder};">
            ${placed ? `<span class="placed-badge">${lv.dropZones.length > 1 ? `槽${slotIdx + 1}` : '已放置'}</span>` : ''}
            <img src="${this.assets.getUrl(spec.spriteKey)}" alt="${spec.shortName}" />
            <div class="prop-card-name">${spec.shortName}</div>
          </button>
        `;
      })
      .join('');

    const showJackBtn = isPrepare && (this.sessionAttempts >= 1 || lv.isChokepoint || lv.isBoss || this.goldenJackGranted);

    const dockHtml = isPrepare
      ? `
      <div class="bottom-dock">
        <div class="dock-cards" style="--cols:${lv.choices.length};">
          ${propCardsHtml}
        </div>
        <div class="dock-actions">
          <button class="btn-secondary" id="btn-clear-props" title="清空已放道具">重置</button>
          <button class="btn-primary" id="btn-launch">
            ${allSlotsFilled ? '松手稳住！' : lv.dropZones.length > 1 ? `选 ${lv.dropZones.length} 个道具 (${this.placedProps.length}/${lv.dropZones.length})` : '先选道具再松手'}
          </button>
        </div>
      </div>`
      : `
      <div class="bottom-dock" style="padding:10px 14px;">
        <div style="display:flex;align-items:center;justify-content:space-between;gap:10px;">
          <div style="font-size:14px;font-weight:900;color:#3b1d0b;">
            ${this.phase === 'SIMULATING' ? '⚖️ 物理模拟中... 屏住呼吸稳住！' : '物理检定完成'}
          </div>
          <button class="btn-secondary" id="btn-retry-now" style="height:40px;">↺ 重来</button>
        </div>
      </div>`;

    let modalHtml = '';
    if (this.phase === 'WIN') {
      modalHtml = this.buildWinModalHtml();
    } else if (this.phase === 'FAIL') {
      modalHtml = this.buildFailModalHtml();
    } else if (this.phase === 'FREEZE_OFFER') {
      modalHtml = this.buildFreezeOfferModalHtml();
    }

    this.uiRoot.innerHTML = `
      <div class="hud-top">
        <div class="hud-bar">
          <button class="icon-btn" id="btn-hud-map" title="关卡地图">🗺️</button>
          <div class="wood-plaque">
            <div class="level-title-wrap">
              <div class="level-title">第${lv.id}关：${lv.title}</div>
              <div class="level-sub">${lv.subtitle}</div>
            </div>
            <div class="timer-pill">⏱ ${lv.holdDuration.toFixed(1)}秒</div>
          </div>
          <button class="icon-btn" id="btn-hud-settings" title="设置">⚙️</button>
        </div>
        <div class="hud-helpers">
          <button class="ad-pill-btn ${this.forceVisionActive ? 'active' : ''}" id="btn-force-vision">
            ${this.forceVisionActive ? '✅ 透视已开' : this.storage.data.hintTickets > 0 ? `🔍 力学透视 (${this.storage.data.hintTickets}券)` : '🎬 力学透视'}
          </button>
          ${
            showJackBtn
              ? `<button class="ad-pill-btn jack" id="btn-golden-jack">
                  ${this.goldenJackGranted ? '✨ 使用黄金千斤顶' : '🎬 黄金千斤顶'}
                </button>`
              : ''
          }
        </div>
      </div>
      ${dockHtml}
      ${modalHtml}
    `;

    // Bind HUD & Dock listeners
    this.uiRoot.querySelector('#btn-hud-map')?.addEventListener('click', () => {
      this.audio.playClick();
      this.phase = 'LEVEL_SELECT';
      this.renderUI();
    });
    this.uiRoot.querySelector('#btn-hud-settings')?.addEventListener('click', () => {
      this.audio.playClick();
      this.subOverlay = 'settings';
      this.renderUI();
    });
    this.uiRoot.querySelector('#btn-force-vision')?.addEventListener('click', () => {
      this.triggerForceVision();
    });
    this.uiRoot.querySelector('#btn-golden-jack')?.addEventListener('click', () => {
      this.triggerGoldenJack();
    });
    this.uiRoot.querySelectorAll('.prop-card[data-prop]').forEach((el) => {
      el.addEventListener('click', () => {
        const kind = (el as HTMLElement).dataset.prop as PropKind;
        this.togglePropChoice(kind);
      });
    });
    this.uiRoot.querySelector('#btn-clear-props')?.addEventListener('click', () => {
      this.audio.playClick();
      this.placedProps = [];
      this.activeSlotIndex = 0;
      this.renderUI();
    });
    this.uiRoot.querySelector('#btn-launch')?.addEventListener('click', () => {
      this.startSimulation();
    });
    this.uiRoot.querySelector('#btn-retry-now')?.addEventListener('click', () => {
      this.audio.playClick();
      this.loadLevel(this.currentLevel.id);
    });

    this.bindModalActions();
  }

  private buildWinModalHtml(): string {
    const lv = this.currentLevel;
    const isFinalBoss = lv.id === 20;
    const starsHtml = [1, 2, 3]
      .map((i) => `<span class="${i <= this.lastStarsEarned ? '' : 'star-off'}">⭐</span>`)
      .join('');

    return `
      <div class="modal-backdrop">
        <div class="modal-card">
          <div class="modal-stars">${starsHtml}</div>
          <div class="modal-banner">🎉 ${lv.winTitle}</div>
          <div class="newton-box">
            <img src="${this.assets.getUrl('newton_thumbsup')}" alt="Newton" />
            <div class="newton-text">${lv.winTip}</div>
          </div>
          <div class="modal-col-actions">
            ${
              isFinalBoss
                ? `<button class="btn-primary amber" id="btn-open-cert">🏅 领取牛顿物理宗师证书</button>`
                : `<button class="btn-primary blue" id="btn-next-level">下一关（第 ${lv.id + 1} 关） ▶</button>`
            }
            <div class="modal-actions">
              <button class="btn-secondary" id="btn-modal-retry" style="flex:1;">↺ 再玩一次</button>
              <button class="btn-secondary" id="btn-modal-share" style="flex:1;">📤 炫耀战绩</button>
            </div>
          </div>
        </div>
      </div>
    `;
  }

  private buildFailModalHtml(): string {
    const msg = this.world.outcome.message ?? '重心失衡翻倒了，再换个思路试试！';
    const suggestHint = this.sessionAttempts >= 2;
    return `
      <div class="modal-backdrop">
        <div class="modal-card">
          <div class="modal-banner fail">💥 翻车现场！</div>
          <div class="newton-box" style="border-color:#ef4444;background:#fff5f5;">
            <img src="${this.assets.getUrl('cat_anxious')}" alt="Shocked Cat" />
            <div class="newton-text">${msg}</div>
          </div>
          <div class="modal-col-actions">
            <button class="btn-primary" id="btn-modal-retry">↺ 瞬间重来（再试一次）</button>
            ${
              suggestHint
                ? `<div class="modal-actions">
                    <button class="btn-primary amber" id="btn-fail-hint" style="font-size:15px;height:44px;">🔍 力学透视</button>
                    <button class="btn-primary danger" id="btn-fail-jack" style="font-size:15px;height:44px;">✨ 黄金千斤顶</button>
                  </div>`
                : `<button class="btn-secondary" id="btn-fail-hint" style="width:100%;height:42px;">💡 查看牛顿力学提示</button>`
            }
          </div>
        </div>
      </div>
    `;
  }

  private buildFreezeOfferModalHtml(): string {
    const remain = Math.max(0.1, this.currentLevel.holdDuration - this.world.holdElapsed).toFixed(1);
    return `
      <div class="modal-backdrop">
        <div class="modal-card">
          <div class="modal-banner" style="color:#0284c7;">❄️ 就差 ${remain} 秒稳住了！</div>
          <div class="newton-box" style="border-color:#0284c7;background:#f0f9ff;">
            <img src="${this.assets.getUrl('newton_thumbsup')}" alt="Newton" />
            <div class="newton-text">刚才差一点就创下奇迹！激活【时空定格】立即锁住画面走完最后 ${remain} 秒直接通关！</div>
          </div>
          <div class="modal-col-actions">
            <button class="btn-primary blue" id="btn-freeze-accept">🎬 看视频时空定格通关</button>
            <button class="btn-secondary" id="btn-freeze-decline" style="width:100%;height:42px;">不了，我自己再试一次</button>
          </div>
        </div>
      </div>
    `;
  }

  private bindModalActions(): void {
    this.uiRoot.querySelector('#btn-next-level')?.addEventListener('click', () => {
      this.audio.playClick();
      this.loadLevel(Math.min(20, this.currentLevel.id + 1), true);
    });
    this.uiRoot.querySelector('#btn-open-cert')?.addEventListener('click', () => {
      this.audio.playClick();
      this.subOverlay = 'certificate';
      this.renderUI();
    });
    this.uiRoot.querySelector('#btn-modal-retry')?.addEventListener('click', () => {
      this.audio.playClick();
      this.loadLevel(this.currentLevel.id, false);
    });
    this.uiRoot.querySelector('#btn-modal-share')?.addEventListener('click', () => {
      this.audio.playClick();
      const shared = this.sdk.shareResult(
        `第${this.currentLevel.id}关《${this.currentLevel.title}》${this.lastStarsEarned}星稳稳通关！`,
        true
      );
      if (!shared) {
        this.subOverlay = 'certificate';
        this.renderUI();
      } else {
        this.storage.data.hintTickets++;
        this.storage.save();
        this.showToast('🎁 分享成功！赠送 1 张免费【力学透视券】');
      }
    });
    this.uiRoot.querySelector('#btn-fail-hint')?.addEventListener('click', async () => {
      this.audio.playClick();
      this.loadLevel(this.currentLevel.id, false);
      await this.triggerForceVision();
    });
    this.uiRoot.querySelector('#btn-fail-jack')?.addEventListener('click', async () => {
      this.audio.playClick();
      this.loadLevel(this.currentLevel.id, false);
      await this.triggerGoldenJack();
    });
    this.uiRoot.querySelector('#btn-freeze-accept')?.addEventListener('click', () => {
      this.triggerFreezeRescue();
    });
    this.uiRoot.querySelector('#btn-freeze-decline')?.addEventListener('click', () => {
      this.audio.playClick();
      this.phase = 'FAIL';
      this.renderUI();
    });
  }

  private appendEncyclopediaOverlay(): void {
    const cards = ENCYCLOPEDIA_PROPS.map((kind) => {
      const s = PROP_SPECS[kind];
      const bar = (label: string, val: number) => `
        <div>
          <div>${label}</div>
          <div class="bar-track"><div class="bar-fill" style="width:${val * 20}%"></div></div>
        </div>
      `;
      return `
        <div class="enc-card">
          <img src="${this.assets.getUrl(s.spriteKey)}" alt="${s.name}" />
          <div class="enc-info">
            <h4>${s.name} <span class="enc-tag">${s.tagline}</span></h4>
            <div class="enc-desc">${s.physicsDesc}</div>
            <div class="stat-bars">
              ${bar('质量', s.stats.mass)}
              ${bar('抓地', s.stats.friction)}
              ${bar('缓冲', s.stats.cushion)}
              ${bar('弹性', s.stats.bounce)}
            </div>
          </div>
        </div>
      `;
    }).join('');

    const wrap = document.createElement('div');
    wrap.className = 'overlay-screen panel-screen';
    wrap.style.zIndex = '45';
    wrap.innerHTML = `
      <div class="panel-header">
        <button class="icon-btn" id="btn-close-enc">←</button>
        <div class="panel-title">📘 道具物理图鉴（9大核心道具）</div>
        <div style="width:40px;"></div>
      </div>
      <div class="scroll-area">
        <div class="enc-list">${cards}</div>
      </div>
    `;
    wrap.querySelector('#btn-close-enc')?.addEventListener('click', () => {
      this.audio.playClick();
      this.subOverlay = 'none';
      this.renderUI();
    });
    this.uiRoot.appendChild(wrap);
  }

  private appendSettingsModal(): void {
    const d = this.storage.data;
    const modal = document.createElement('div');
    modal.className = 'modal-backdrop';
    modal.style.zIndex = '50';
    modal.innerHTML = `
      <div class="modal-card">
        <div class="panel-title">⚙️ 游戏设置与商业演示</div>
        <label class="toggle-row">
          <span>🔊 物理音效 (SFX)</span>
          <input type="checkbox" id="set-sfx" ${d.soundEnabled ? 'checked' : ''} style="width:20px;height:20px;" />
        </label>
        <label class="toggle-row">
          <span>🎵 背景音乐 (BGM)</span>
          <input type="checkbox" id="set-bgm" ${d.musicEnabled ? 'checked' : ''} style="width:20px;height:20px;" />
        </label>
        <label class="toggle-row" style="border-color:#0284c7;background:#f0f9ff;">
          <span>🔓 全20关自由体验模式</span>
          <input type="checkbox" id="set-unlock-all" ${d.unlockAllDemo ? 'checked' : ''} style="width:20px;height:20px;" />
        </label>
        <div class="modal-actions">
          <button class="btn-secondary" id="set-reset" style="flex:1;color:#dc2626;">清空存档</button>
          <button class="btn-primary blue" id="set-close" style="flex:1.4;height:44px;font-size:17px;">完成</button>
        </div>
      </div>
    `;
    modal.querySelector('#set-sfx')?.addEventListener('change', (e) => {
      this.storage.data.soundEnabled = (e.target as HTMLInputElement).checked;
      this.audio.setSettings(this.storage.data.soundEnabled, this.storage.data.musicEnabled);
      this.storage.save();
    });
    modal.querySelector('#set-bgm')?.addEventListener('change', (e) => {
      this.storage.data.musicEnabled = (e.target as HTMLInputElement).checked;
      this.audio.setSettings(this.storage.data.soundEnabled, this.storage.data.musicEnabled);
      this.storage.save();
    });
    modal.querySelector('#set-unlock-all')?.addEventListener('change', (e) => {
      this.storage.data.unlockAllDemo = (e.target as HTMLInputElement).checked;
      this.storage.save();
      this.showToast(this.storage.data.unlockAllDemo ? '🔓 已解锁全部 20 关（含 Boss 关）！' : '已恢复标准逐关解锁进度');
    });
    modal.querySelector('#set-reset')?.addEventListener('click', () => {
      this.storage.resetProgress();
      this.showToast('存档已重置');
      this.subOverlay = 'none';
      this.phase = 'TITLE';
      this.renderUI();
    });
    modal.querySelector('#set-close')?.addEventListener('click', () => {
      this.audio.playClick();
      this.subOverlay = 'none';
      this.renderUI();
    });
    this.uiRoot.appendChild(modal);
  }

  private appendCertificateModal(): void {
    const dataUrl = generateRankCertificate(this.assets, this.storage);
    const modal = document.createElement('div');
    modal.className = 'modal-backdrop';
    modal.style.zIndex = '55';
    modal.innerHTML = `
      <div class="modal-card">
        <div class="panel-title">🏅 我的牛顿物理段位证书</div>
        <img class="cert-preview" src="${dataUrl}" alt="Certificate" />
        <div class="modal-actions">
          <a class="btn-primary amber" href="${dataUrl}" download="千万别倒-牛顿物理段位证书.png" style="display:flex;align-items:center;justify-content:center;text-decoration:none;height:44px;font-size:15px;">
            💾 保存分享图
          </a>
          <button class="btn-secondary" id="cert-close" style="height:44px;">关闭</button>
        </div>
      </div>
    `;
    modal.querySelector('#cert-close')?.addEventListener('click', () => {
      this.audio.playClick();
      this.subOverlay = 'none';
      this.renderUI();
    });
    this.uiRoot.appendChild(modal);
  }
}
