export type AdPlacement = 'FORCE_VISION_HINT' | 'GOLDEN_JACK_PROP' | 'FREEZE_RESCUE_PASS';

export interface PlatformInfo {
  env: 'wechat' | 'douyin' | 'web';
  label: string;
}

interface MiniGameGlobal {
  wx?: {
    createRewardedVideoAd?: (opts: { adUnitId: string }) => {
      show: () => Promise<void>;
      load: () => Promise<void>;
      onClose: (cb: (res: { isEnded: boolean }) => void) => void;
      offClose: (cb: (res: { isEnded: boolean }) => void) => void;
      onError: (cb: (err: unknown) => void) => void;
    };
    shareAppMessage?: (opts: Record<string, unknown>) => void;
    vibrateShort?: (opts: { type: string }) => void;
  };
  tt?: {
    createRewardedVideoAd?: (opts: { adUnitId: string }) => {
      show: () => Promise<void>;
      load: () => Promise<void>;
      onClose: (cb: (res: { isEnded: boolean }) => void) => void;
      offClose: (cb: (res: { isEnded: boolean }) => void) => void;
      onError: (cb: (err: unknown) => void) => void;
    };
    getGameRecorderManager?: () => {
      start: (opts: { duration: number }) => void;
      stop: () => void;
      onStop: (cb: (res: { videoPath: string }) => void) => void;
    };
    shareAppMessage?: (opts: Record<string, unknown>) => void;
    vibrateShort?: () => void;
  };
}

/**
 * Unified Commercial Platform SDK:
 * - Production WeChat Mini-Game (`wx.createRewardedVideoAd`, `wx.shareAppMessage`, `wx.vibrateShort`)
 * - Production Douyin Mini-Game (`tt.createRewardedVideoAd`, `tt.getGameRecorderManager`, viral video share)
 * - Web Preview fallback with interactive commercial ad modal simulator so every IAA funnel works live!
 */
export class PlatformSDK {
  public info: PlatformInfo;
  private recordedVideoPath: string | null = null;
  private recordStartMs = 0;
  private adModalHandler?: (placement: AdPlacement) => Promise<boolean>;

  constructor() {
    const g = globalThis as unknown as MiniGameGlobal;
    if (g.tt?.createRewardedVideoAd) {
      this.info = { env: 'douyin', label: '抖音小游戏' };
      this.initDouyinRecorder();
    } else if (g.wx?.createRewardedVideoAd) {
      this.info = { env: 'wechat', label: '微信小游戏' };
    } else {
      this.info = { env: 'web', label: 'H5 商业预览版' };
    }
  }

  public setWebAdSimulator(handler: (placement: AdPlacement) => Promise<boolean>): void {
    this.adModalHandler = handler;
  }

  private initDouyinRecorder(): void {
    const g = globalThis as unknown as MiniGameGlobal;
    const rec = g.tt?.getGameRecorderManager?.();
    if (!rec) return;
    rec.onStop((res) => {
      const dur = (Date.now() - this.recordStartMs) / 1000;
      if (dur >= 3.1 && res.videoPath) {
        this.recordedVideoPath = res.videoPath;
      }
    });
  }

  public startHighlightRecording(): void {
    const g = globalThis as unknown as MiniGameGlobal;
    const rec = g.tt?.getGameRecorderManager?.();
    if (!rec) return;
    this.recordedVideoPath = null;
    this.recordStartMs = Date.now();
    try {
      rec.start({ duration: 30 });
    } catch {
      // ignore if already running
    }
  }

  public stopHighlightRecording(): void {
    const g = globalThis as unknown as MiniGameGlobal;
    try {
      g.tt?.getGameRecorderManager?.().stop();
    } catch {
      // ignore
    }
  }

  public vibrate(heavy = false): void {
    const g = globalThis as unknown as MiniGameGlobal;
    try {
      if (g.wx?.vibrateShort) {
        g.wx.vibrateShort({ type: heavy ? 'heavy' : 'light' });
      } else if (g.tt?.vibrateShort) {
        g.tt.vibrateShort();
      } else if (navigator.vibrate) {
        navigator.vibrate(heavy ? 35 : 14);
      }
    } catch {
      // ignore
    }
  }

  public async showRewardedVideo(placement: AdPlacement): Promise<boolean> {
    const g = globalThis as unknown as MiniGameGlobal;
    const api = this.info.env === 'douyin' ? g.tt : this.info.env === 'wechat' ? g.wx : null;

    if (api?.createRewardedVideoAd) {
      return new Promise<boolean>((resolve) => {
        const adUnitMap: Record<AdPlacement, string> = {
          FORCE_VISION_HINT: 'adunit-force-vision-01',
          GOLDEN_JACK_PROP: 'adunit-golden-jack-02',
          FREEZE_RESCUE_PASS: 'adunit-freeze-rescue-03',
        };
        const ad = api.createRewardedVideoAd!({ adUnitId: adUnitMap[placement] });
        const onClose = (res: { isEnded: boolean }) => {
          ad.offClose(onClose);
          resolve(Boolean(res?.isEnded));
        };
        ad.onClose(onClose);
        ad.show().catch(() => {
          ad.load()
            .then(() => ad.show())
            .catch(() => resolve(false));
        });
      });
    }

    // Web preview interactive ad simulation
    if (this.adModalHandler) {
      return this.adModalHandler(placement);
    }
    return true;
  }

  public shareResult(title: string, isWin: boolean): boolean {
    const g = globalThis as unknown as MiniGameGlobal;
    if (this.info.env === 'douyin' && g.tt?.shareAppMessage) {
      g.tt.shareAppMessage({
        channel: this.recordedVideoPath ? 'video' : 'invite',
        title,
        extra: {
          videoPath: this.recordedVideoPath ?? undefined,
          videoTopics: ['千万别倒', '物理思考题', '休闲解压小游戏'],
          withVideoId: Boolean(this.recordedVideoPath),
        },
      });
      return true;
    }
    if (this.info.env === 'wechat' && g.wx?.shareAppMessage) {
      g.wx.shareAppMessage({
        title: isWin ? `我稳住了！${title}` : `救命！这关物理题太魔性了：${title}`,
      });
      return true;
    }
    return false;
  }
}
