import { PropKind, SaveData } from '../types';

const STORAGE_KEY = 'dont_fall_commercial_save_v1';

const DEFAULT_SAVE: SaveData = {
  unlockedLevel: 1,
  starsByLevel: {},
  attemptsByLevel: {},
  hintTickets: 2,
  soundEnabled: true,
  musicEnabled: true,
  unlockAllDemo: false,
  unlockedProps: ['wedge', 'brick', 'spring'],
  totalWins: 0,
  totalFails: 0,
};

function readRaw(): string | null {
  try {
    const g = globalThis as unknown as {
      wx?: { getStorageSync?: (k: string) => string };
      tt?: { getStorageSync?: (k: string) => string };
    };
    if (g.wx?.getStorageSync) return g.wx.getStorageSync(STORAGE_KEY) || null;
    if (g.tt?.getStorageSync) return g.tt.getStorageSync(STORAGE_KEY) || null;
    return window.localStorage.getItem(STORAGE_KEY);
  } catch {
    return null;
  }
}

function writeRaw(val: string): void {
  try {
    const g = globalThis as unknown as {
      wx?: { setStorageSync?: (k: string, v: string) => void };
      tt?: { setStorageSync?: (k: string, v: string) => void };
    };
    if (g.wx?.setStorageSync) {
      g.wx.setStorageSync(STORAGE_KEY, val);
      return;
    }
    if (g.tt?.setStorageSync) {
      g.tt.setStorageSync(STORAGE_KEY, val);
      return;
    }
    window.localStorage.setItem(STORAGE_KEY, val);
  } catch {
    // ignore storage quota errors
  }
}

export class StorageManager {
  public data: SaveData;

  constructor() {
    this.data = this.load();
  }

  private load(): SaveData {
    const raw = readRaw();
    if (!raw) return { ...DEFAULT_SAVE, starsByLevel: {}, attemptsByLevel: {}, unlockedProps: [...DEFAULT_SAVE.unlockedProps] };
    try {
      const parsed = JSON.parse(raw) as Partial<SaveData>;
      return {
        ...DEFAULT_SAVE,
        ...parsed,
        starsByLevel: { ...(parsed.starsByLevel ?? {}) },
        attemptsByLevel: { ...(parsed.attemptsByLevel ?? {}) },
        unlockedProps: Array.isArray(parsed.unlockedProps)
          ? Array.from(new Set([...DEFAULT_SAVE.unlockedProps, ...parsed.unlockedProps]))
          : [...DEFAULT_SAVE.unlockedProps],
      };
    } catch {
      return { ...DEFAULT_SAVE, starsByLevel: {}, attemptsByLevel: {}, unlockedProps: [...DEFAULT_SAVE.unlockedProps] };
    }
  }

  public save(): void {
    writeRaw(JSON.stringify(this.data));
  }

  public getTotalStars(): number {
    return Object.values(this.data.starsByLevel).reduce((a, b) => a + b, 0);
  }

  public getClearedCount(): number {
    return Object.keys(this.data.starsByLevel).length;
  }

  public getRankInfo(): { title: string; badge: string; color: string } {
    const stars = this.getTotalStars();
    if (stars >= 54 || this.data.starsByLevel[20]) {
      return { title: '牛顿亲传 · 物理学宗师', badge: '👑', color: '#F59E0B' };
    }
    if (stars >= 36) {
      return { title: '结构力学大师', badge: '🏆', color: '#8B5CF6' };
    }
    if (stars >= 20) {
      return { title: '杠杆平衡达人', badge: '⚙️', color: '#0EA5E9' };
    }
    if (stars >= 8) {
      return { title: '重力驯服学徒', badge: '📐', color: '#10B981' };
    }
    return { title: '力学见习萌新', badge: '🍎', color: '#F97316' };
  }

  public unlockProps(props: PropKind[]): void {
    let changed = false;
    for (const p of props) {
      if (p !== 'golden_jack' && !this.data.unlockedProps.includes(p)) {
        this.data.unlockedProps.push(p);
        changed = true;
      }
    }
    if (changed) this.save();
  }

  public recordWin(levelId: number, stars: number): void {
    const prev = this.data.starsByLevel[levelId] ?? 0;
    this.data.starsByLevel[levelId] = Math.max(prev, stars);
    this.data.unlockedLevel = Math.max(this.data.unlockedLevel, Math.min(20, levelId + 1));
    this.data.totalWins++;
    this.save();
  }

  public recordFail(levelId: number): number {
    this.data.attemptsByLevel[levelId] = (this.data.attemptsByLevel[levelId] ?? 0) + 1;
    this.data.totalFails++;
    this.save();
    return this.data.attemptsByLevel[levelId];
  }

  public isLevelUnlocked(levelId: number): boolean {
    return this.data.unlockAllDemo || levelId <= this.data.unlockedLevel;
  }

  public resetProgress(): void {
    this.data = {
      ...DEFAULT_SAVE,
      starsByLevel: {},
      attemptsByLevel: {},
      unlockedProps: [...DEFAULT_SAVE.unlockedProps],
      soundEnabled: this.data.soundEnabled,
      musicEnabled: this.data.musicEnabled,
    };
    this.save();
  }
}
