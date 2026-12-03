const ASSET_MANIFEST: Record<string, string> = {
  // 5 Optimized 9:16 Commercial Scene Backgrounds
  bg_01_courtyard: './assets/backgrounds/bg_01_courtyard.webp',
  bg_02_banquet: './assets/backgrounds/bg_02_banquet.webp',
  bg_03_canyon: './assets/backgrounds/bg_03_canyon.webp',
  bg_04_iceslope: './assets/backgrounds/bg_04_iceslope.webp',
  bg_05_study: './assets/backgrounds/bg_05_study.webp',

  // 10 Support Props (9 core + Golden Jack IAA Super Prop)
  prop_wedge: './assets/props/wedge.png',
  prop_brick: './assets/props/brick.png',
  prop_spring: './assets/props/spring.png',
  prop_cushion: './assets/props/cushion.png',
  prop_iron: './assets/props/iron.png',
  prop_roller: './assets/props/roller.png',
  prop_suction: './assets/props/suction.png',
  prop_tire: './assets/props/tire.png',
  prop_balloon: './assets/props/balloon.png',
  prop_golden_jack: './assets/props/golden_jack.png',

  // 29 Targets, Protected Hazards & Mechanical Objects
  bamboo: './assets/targets/bamboo.png',
  champagne: './assets/targets/champagne.png',
  tray: './assets/targets/tray.png',
  seesaw_plank: './assets/targets/seesaw_plank.png',
  fulcrum_stone: './assets/targets/fulcrum_stone.png',
  crate: './assets/targets/crate.png',
  fridge: './assets/targets/fridge.png',
  bookshelf: './assets/targets/bookshelf.png',
  vase: './assets/targets/vase.png',
  cat: './assets/targets/cat.png',
  neon_sign: './assets/targets/neon_sign.png',
  steel_beam: './assets/targets/steel_beam.png',
  plate_stack: './assets/targets/plate_stack.png',
  grand_piano: './assets/targets/grand_piano.png',
  beer_barrel: './assets/targets/beer_barrel.png',
  cat_tree: './assets/targets/cat_tree.png',
  bronze_ding: './assets/targets/bronze_ding.png',
  grandfather_clock: './assets/targets/grandfather_clock.png',
  icicle: './assets/targets/icicle.png',
  balloon_basket: './assets/targets/balloon_basket.png',
  concrete_pipe: './assets/targets/concrete_pipe.png',
  server_rack: './assets/targets/server_rack.png',
  boulder: './assets/targets/boulder.png',
  noodle_tower: './assets/targets/noodle_tower.png',
  electromagnet: './assets/targets/electromagnet.png',
  wrecking_ball: './assets/targets/wrecking_ball.png',
  snowman: './assets/targets/snowman.png',
  fishbowl: './assets/targets/fishbowl.png',
  cat_anxious: './assets/targets/cat_anxious.png',
  tent: './assets/targets/tent.png',

  // UI Mascots
  newton_thumbsup: './assets/ui/newton_thumbsup.png',
};

export class AssetManager {
  private images = new Map<string, HTMLImageElement>();
  public loaded = 0;
  public total = Object.keys(ASSET_MANIFEST).length;

  public async loadAll(onProgress?: (ratio: number) => void): Promise<void> {
    const entries = Object.entries(ASSET_MANIFEST);
    this.loaded = 0;
    this.total = entries.length;

    await Promise.all(
      entries.map(
        ([key, src]) =>
          new Promise<void>((resolve) => {
            const img = new Image();
            img.decoding = 'async';
            img.onload = () => {
              this.images.set(key, img);
              this.loaded++;
              onProgress?.(this.loaded / this.total);
              resolve();
            };
            img.onerror = () => {
              // Non-fatal fallback: renderer handles missing sprite gracefully
              this.loaded++;
              onProgress?.(this.loaded / this.total);
              resolve();
            };
            img.src = src;
          })
      )
    );
  }

  public get(key: string): HTMLImageElement | undefined {
    return this.images.get(key);
  }

  public getUrl(key: string): string {
    return ASSET_MANIFEST[key] ?? '';
  }
}
