export type PropKind =
  | 'wedge'
  | 'brick'
  | 'spring'
  | 'cushion'
  | 'iron'
  | 'roller'
  | 'suction'
  | 'tire'
  | 'balloon'
  | 'golden_jack';

export type BackgroundId =
  | 'bg_01_courtyard'
  | 'bg_02_banquet'
  | 'bg_03_canyon'
  | 'bg_04_iceslope'
  | 'bg_05_study';

export type TargetSpriteId =
  | 'bamboo'
  | 'champagne'
  | 'tray'
  | 'seesaw_plank'
  | 'fulcrum_stone'
  | 'crate'
  | 'fridge'
  | 'bookshelf'
  | 'vase'
  | 'cat'
  | 'neon_sign'
  | 'steel_beam'
  | 'plate_stack'
  | 'grand_piano'
  | 'beer_barrel'
  | 'cat_tree'
  | 'bronze_ding'
  | 'grandfather_clock'
  | 'icicle'
  | 'balloon_basket'
  | 'concrete_pipe'
  | 'server_rack'
  | 'boulder'
  | 'noodle_tower'
  | 'electromagnet'
  | 'wrecking_ball'
  | 'snowman'
  | 'fishbowl'
  | 'cat_anxious'
  | 'tent'
  | 'oily_table'
  | 'wood_bridge';

export interface PropSpec {
  kind: PropKind;
  name: string;
  shortName: string;
  spriteKey: string;
  cardBg: string;
  cardBorder: string;
  tagline: string;
  physicsDesc: string;
  /** Physical metrics 1..5 for Encyclopedia UI */
  stats: {
    mass: number;
    friction: number;
    cushion: number;
    bounce: number;
  };
  /** Real Matter.js body properties */
  width: number;
  height: number;
  density: number;
  friction: number;
  frictionStatic: number;
  frictionAir: number;
  restitution: number;
  /** Shape type in physics world */
  shape: 'rect' | 'wedge' | 'circle' | 'tall_rod' | 'balloon';
  /** Impact velocity multiplier when fragile targets strike this prop (<1 cushions, >1 shatters) */
  softCushionFactor: number;
  /** Affected by strong electromagnets */
  ferromagnetic: boolean;
  /** Anchors to ground/slope via stiff constraint */
  vacuumAnchor?: boolean;
  /** Actively bounces targets on contact */
  springBoost?: number;
  /** Upward helium buoyancy multiplier relative to gravity */
  buoyancyScale?: number;
  /** Extra horizontal slide impulse on contact (simulates roller wheels) */
  rollerSlipBoost?: number;
  /** Anchors completely statically in mid-air (Golden Jack IAA super prop) */
  airAnchorStatic?: boolean;
}

export interface DropZoneDef {
  id: string;
  label: string;
  x: number;
  y: number;
  width: number;
  height: number;
  /** Default snap point inside zone */
  defaultX: number;
  defaultY: number;
  /** Optional prop orientation flip (e.g., wedge slope direction: 1 = slope right, -1 = slope left) */
  flipX?: boolean;
  /** Initial angle in degrees for sloped zones */
  angleDeg?: number;
  /** Whether suction rod leans slightly into target */
  braceAngleDeg?: number;
}

export interface SurfaceDef {
  x: number;
  y: number;
  width: number;
  height: number;
  angleDeg?: number;
  friction: number;
  frictionStatic?: number;
  restitution?: number;
  style?: 'invisible' | 'ice' | 'oil' | 'oily_table' | 'wood_table' | 'stone_ledge' | 'fulcrum';
  label?: string;
}

export interface TargetBodyDef {
  id: string;
  sprite: TargetSpriteId;
  shape: 'rect' | 'circle';
  x: number;
  y: number;
  width: number;
  height: number;
  angleDeg?: number;
  density?: number;
  friction?: number;
  frictionStatic?: number;
  frictionAir?: number;
  restitution?: number;
  /** If true, this is a main target that must not fall/tilt/shatter */
  isPrimary?: boolean;
  /** Maximum allowed absolute tilt from upright (or from base angle) in degrees before failing */
  maxTiltDeg?: number;
  /** Maximum allowed Y position before considered fallen */
  maxY?: number;
  /** Maximum allowed center-of-mass drop delta from start */
  maxDropY?: number;
  /** Impact speed limit above which target shatters */
  fragileLimit?: number;
  /** Fragile shatter particle palette */
  shatterTheme?: 'glass' | 'porcelain' | 'ice' | 'egg' | 'wood';
  /** Initial angular velocity on release (rad/s) */
  initialAngularVelocity?: number;
  /** Initial linear velocity on release */
  initialVelocity?: { x: number; y: number };
  /** Optional pin/pivot constraint relative to world */
  pivotPoint?: { x: number; y: number; bodyOffsetX?: number; bodyOffsetY?: number; stiffness?: number };
  /** Optional rope/pendulum suspension from ceiling point */
  pendulumAnchor?: { x: number; y: number; bodyOffsetX?: number; bodyOffsetY?: number; length?: number };
  /** Optional delayed impulse event (e.g., cat kick or boulder wave) */
  delayedImpulse?: { atSec: number; fx: number; fy: number; angVel?: number };
  /** Flip sprite horizontally */
  flipX?: boolean;
  /** Custom visual scale multiplier */
  visualScaleX?: number;
  visualScaleY?: number;
  /** Marks body as ferromagnetic (affected by magnets) */
  ferromagnetic?: boolean;
  /** Optional subtle torque nudging unstable lean if unsupported */
  leanTorque?: number;
  /** If true, renders as a hinged bridge plank pinned on one end */
  isBridge?: boolean;
  /** If true, this is an external hazard (e.g. wrecking ball) rather than a saved target */
  isHazardAttacker?: boolean;
}

export interface ProtectedHazardDef {
  sprite: TargetSpriteId;
  name: string;
  x: number;
  y: number;
  width: number;
  height: number;
  /** If primary target touches this hazard box with speed > threshold, fail! */
  fragile?: boolean;
  shatterTheme?: 'porcelain' | 'glass' | 'ice';
}

export interface WindFieldConfig {
  forceX: number;
  periodSec: number;
  direction: 1 | -1;
  label?: string;
}

export interface MagnetFieldConfig {
  x: number;
  y: number;
  strength: number;
  maxRadius: number;
  flipX?: boolean;
}

export interface TrajectoryArrowDef {
  fromX: number;
  fromY: number;
  ctrlX: number;
  ctrlY: number;
  toX: number;
  toY: number;
}

export interface LevelDef {
  id: number;
  chapter: number;
  chapterTitle: string;
  title: string;
  subtitle: string;
  isBoss?: boolean;
  isChokepoint?: boolean;
  bg: BackgroundId;
  holdDuration: number;
  /** Ground / static platform surfaces */
  surfaces: SurfaceDef[];
  /** Dynamic target bodies (and optional attackers like wrecking ball / rolling boulder) */
  targets: TargetBodyDef[];
  /** Protected ground object (cat, porcelain vase, snowman, fishbowl) */
  protectedHazard?: ProtectedHazardDef;
  /** 1 or 2 placement slots */
  dropZones: DropZoneDef[];
  /** Candidate prop choices in bottom dock */
  choices: PropKind[];
  /** Optimal winning prop combination (aligned with dropZones order; unordered set match for hint) */
  solution: PropKind[];
  /** Crisis trajectory arrow(s) shown in Prepare phase */
  arrows: TrajectoryArrowDef[];
  /** Optional environmental fields */
  wind?: WindFieldConfig;
  magnet?: MagnetFieldConfig;
  /** Newton physics explanations */
  winTitle: string;
  winTip: string;
  hintText: string;
  /** Specific hilarious failure diagnoses keyed by wrong prop or cause */
  failTips: Partial<Record<PropKind | 'none' | 'shatter' | 'hazard' | 'magnet' | 'tilt' | 'fall', string>>;
}

export type GamePhase = 'TITLE' | 'LEVEL_SELECT' | 'PREPARE' | 'SIMULATING' | 'FREEZE_OFFER' | 'WIN' | 'FAIL';

export interface PlacedPropState {
  zoneId: string;
  kind: PropKind;
  x: number;
  y: number;
  flipX: boolean;
  angleDeg: number;
}

export interface SimOutcome {
  status: 'RUNNING' | 'WIN' | 'FAIL';
  reason?: 'tilt' | 'fall' | 'shatter' | 'hazard' | 'magnet' | 'none';
  culpritProp?: PropKind;
  message?: string;
  holdElapsed: number;
  holdDuration: number;
  maxImpactRatio: number;
  nearWinRescueEligible?: boolean;
}

export interface SaveData {
  unlockedLevel: number;
  starsByLevel: Record<number, number>;
  attemptsByLevel: Record<number, number>;
  hintTickets: number;
  soundEnabled: boolean;
  musicEnabled: boolean;
  unlockAllDemo: boolean;
  unlockedProps: PropKind[];
  totalWins: number;
  totalFails: number;
}
