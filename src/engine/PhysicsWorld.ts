import Matter from 'matter-js';
import {
  LevelDef,
  PlacedPropState,
  PropKind,
  SimOutcome,
  SurfaceDef,
  TargetBodyDef,
} from '../types';
import { PROP_SPECS } from '../data/props';

export interface SimBodyMeta {
  id: string;
  role: 'surface' | 'target' | 'attacker' | 'prop';
  sprite?: string;
  propKind?: PropKind;
  targetDef?: TargetBodyDef;
  surfaceDef?: SurfaceDef;
  width: number;
  height: number;
  shape: 'rect' | 'circle' | 'wedge' | 'tall_rod' | 'balloon';
  flipX?: boolean;
  startX: number;
  startY: number;
  baseAngleRad: number;
  softCushionFactor: number;
  ferromagnetic: boolean;
  vacuumAnchored?: boolean;
  anchorConstraint?: Matter.Constraint;
  anchorBaseConstraint?: Matter.Constraint;
  balloonTether?: Matter.Constraint;
  balloonTargetId?: string;
  squash: number;
  lastSpringTime: number;
  magnetizedPulled?: boolean;
  shattered?: boolean;
  crushed?: boolean;
}

export type PhysicsEvent =
  | { type: 'impact'; x: number; y: number; intensity: number; theme: string }
  | { type: 'suction_lock'; x: number; y: number }
  | { type: 'spring_boing'; x: number; y: number }
  | { type: 'magnet_zap'; fromX: number; fromY: number; toX: number; toY: number }
  | { type: 'shatter'; x: number; y: number; theme: string }
  | { type: 'hazard_hit'; x: number; y: number; name: string }
  | { type: 'balloon_tether'; x: number; y: number }
  | { type: 'win' }
  | { type: 'fail'; reason: string };

const DEG = Math.PI / 180;
const RAD_TO_DEG = 180 / Math.PI;

export class PhysicsWorld {
  public engine: Matter.Engine;
  public level: LevelDef;
  public bodiesMeta = new Map<number, SimBodyMeta>();
  public constraints: Matter.Constraint[] = [];
  public simTime = 0;
  public holdElapsed = 0;
  public outcome: SimOutcome;
  public windStrengthNorm = 0;
  public activeMagnetZaps: Array<{ x1: number; y1: number; x2: number; y2: number }> = [];
  public delayedFired = new Set<string>();
  public placedProps: PlacedPropState[] = [];
  private hazardSensorBody: Matter.Body | null = null;
  private onEvent?: (ev: PhysicsEvent) => void;
  private maxImpactRatio = 0;
  private lastImpactEmitTime = -1;
  private frozenRescueActive = false;

  constructor(level: LevelDef, onEvent?: (ev: PhysicsEvent) => void) {
    this.level = level;
    this.onEvent = onEvent;
    this.engine = Matter.Engine.create({
      positionIterations: 12,
      velocityIterations: 12,
      constraintIterations: 6,
      gravity: { x: 0, y: 1.15, scale: 0.001 },
    });
    this.outcome = {
      status: 'RUNNING',
      holdElapsed: 0,
      holdDuration: level.holdDuration,
      maxImpactRatio: 0,
    };
    this.buildLevel(true);
  }

  private buildLevel(frozen: boolean): void {
    const world = this.engine.world;
    Matter.Composite.clear(world, false);
    this.bodiesMeta.clear();
    this.constraints = [];
    this.delayedFired.clear();
    this.simTime = 0;
    this.holdElapsed = 0;
    this.maxImpactRatio = 0;
    this.frozenRescueActive = false;
    this.activeMagnetZaps = [];
    this.hazardSensorBody = null;

    // 1. Static surfaces (ground, ice/oil slopes, cliffs, fulcrums)
    this.level.surfaces.forEach((s, idx) => {
      // Fulcrums are purely visual anchors under pivoted beams (use narrow non-interfering pin)
      const isFulcrum = s.style === 'fulcrum';
      const body = Matter.Bodies.rectangle(
        s.x,
        isFulcrum ? s.y + 18 : s.y,
        isFulcrum ? 18 : s.width,
        isFulcrum ? 28 : s.height,
        {
          isStatic: true,
          isSensor: isFulcrum,
          angle: (s.angleDeg ?? 0) * DEG,
          friction: s.friction,
          frictionStatic: s.frictionStatic ?? Math.min(1, s.friction + 0.08),
          restitution: s.restitution ?? 0.04,
          label: `surface_${idx}`,
        }
      );
      this.bodiesMeta.set(body.id, {
        id: `surface_${idx}`,
        role: 'surface',
        surfaceDef: s,
        width: s.width,
        height: s.height,
        shape: 'rect',
        startX: s.x,
        startY: s.y,
        baseAngleRad: (s.angleDeg ?? 0) * DEG,
        softCushionFactor: 1.0,
        ferromagnetic: false,
        squash: 0,
        lastSpringTime: -10,
      });
      Matter.Composite.add(world, body);
    });

    // Optional precise SAT collision body for protected ground hazard (not added to collision response)
    if (this.level.protectedHazard) {
      const hz = this.level.protectedHazard;
      this.hazardSensorBody = Matter.Bodies.rectangle(
        hz.x,
        hz.y,
        hz.width * 0.72,
        hz.height * 0.72,
        { isStatic: true, isSensor: true, label: 'protected_hazard' }
      );
    }

    // 2. Dynamic targets & attackers
    for (const t of this.level.targets) {
      const angleRad = (t.angleDeg ?? 0) * DEG;
      const opts: Matter.IBodyDefinition = {
        isStatic: frozen,
        angle: angleRad,
        density: t.density ?? 0.006,
        friction: t.friction ?? 0.8,
        frictionStatic: t.frictionStatic ?? 0.9,
        frictionAir: t.frictionAir ?? 0.015,
        restitution: t.restitution ?? 0.04,
        label: `target_${t.id}`,
      };
      const body =
        t.shape === 'circle'
          ? Matter.Bodies.circle(t.x, t.y, t.width / 2, opts)
          : Matter.Bodies.rectangle(t.x, t.y, t.width, t.height, opts);

      this.bodiesMeta.set(body.id, {
        id: t.id,
        role: t.isHazardAttacker ? 'attacker' : 'target',
        sprite: t.sprite,
        targetDef: t,
        width: t.width,
        height: t.height,
        shape: t.shape,
        flipX: t.flipX,
        startX: t.x,
        startY: t.y,
        baseAngleRad: angleRad,
        softCushionFactor: 1.0,
        ferromagnetic: Boolean(t.ferromagnetic),
        squash: 0,
        lastSpringTime: -10,
      });
      Matter.Composite.add(world, body);

      // Pivot constraint
      if (t.pivotPoint) {
        const c = Matter.Constraint.create({
          pointA: { x: t.pivotPoint.x, y: t.pivotPoint.y },
          bodyB: body,
          pointB: {
            x: t.pivotPoint.bodyOffsetX ?? 0,
            y: t.pivotPoint.bodyOffsetY ?? 0,
          },
          stiffness: t.pivotPoint.stiffness ?? 1,
          length: 0,
          label: `pivot_${t.id}`,
        });
        this.constraints.push(c);
        Matter.Composite.add(world, c);
      }

      // Pendulum / hanging rope constraint
      if (t.pendulumAnchor) {
        const pa = t.pendulumAnchor;
        const ox = pa.bodyOffsetX ?? 0;
        const oy = pa.bodyOffsetY ?? 0;
        const cos = Math.cos(angleRad);
        const sin = Math.sin(angleRad);
        const attachWorldX = t.x + ox * cos - oy * sin;
        const attachWorldY = t.y + ox * sin + oy * cos;
        const computedLen =
          pa.length ?? Math.hypot(attachWorldX - pa.x, attachWorldY - pa.y);
        const c = Matter.Constraint.create({
          pointA: { x: pa.x, y: pa.y },
          bodyB: body,
          pointB: { x: ox, y: oy },
          stiffness: 0.96,
          damping: 0.04,
          length: computedLen,
          label: `rope_${t.id}`,
        });
        this.constraints.push(c);
        Matter.Composite.add(world, c);
      }
    }
  }

  public startSimulation(placed: PlacedPropState[]): void {
    this.placedProps = placed.map((p) => ({ ...p }));
    this.buildLevel(false);
    this.outcome = {
      status: 'RUNNING',
      holdElapsed: 0,
      holdDuration: this.level.holdDuration,
      maxImpactRatio: 0,
    };

    const world = this.engine.world;

    // 1. Apply initial velocities
    for (const body of Matter.Composite.allBodies(world)) {
      const meta = this.bodiesMeta.get(body.id);
      if (!meta || (meta.role !== 'target' && meta.role !== 'attacker')) continue;
      if (meta.targetDef?.initialVelocity) {
        Matter.Body.setVelocity(body, { ...meta.targetDef.initialVelocity });
      }
      if (meta.targetDef?.initialAngularVelocity) {
        Matter.Body.setAngularVelocity(body, meta.targetDef.initialAngularVelocity);
      }
    }

    // 2. Spawn all player-placed props
    for (const p of this.placedProps) {
      this.spawnProp(p);
    }

    // 3. Attach collision listener
    Matter.Events.off(this.engine, 'collisionStart');
    Matter.Events.on(this.engine, 'collisionStart', (event) => {
      this.handleCollisions(event.pairs);
    });
  }

  private spawnProp(p: PlacedPropState): void {
    const spec = PROP_SPECS[p.kind];
    const world = this.engine.world;
    const zone = this.level.dropZones.find((z) => z.id === p.zoneId);

    // Determine whether Golden Jack needs counterweight mode (seesaw) or mid-air tether mode (Lv16)
    const hasSeesawPivot = this.level.targets.some((t) => t.pivotPoint && !t.isBridge);
    const isMidAirStage = this.level.surfaces.length === 0;
    const jackAsCounterweight = p.kind === 'golden_jack' && hasSeesawPivot;
    const jackAsStaticAnchor = p.kind === 'golden_jack' && !jackAsCounterweight;

    let angleDeg = p.angleDeg;
    if ((p.kind === 'suction' || p.kind === 'golden_jack') && zone?.braceAngleDeg) {
      angleDeg = zone.braceAngleDeg;
    }
    const angleRad = angleDeg * DEG;

    const hasSlipperySlope = this.level.surfaces.some(
      (s) => s.style === 'ice' || s.style === 'oil' || s.style === 'oily_table'
    );
    const hasWaxedTile = this.level.surfaces.some(
      (s) => s.style === 'invisible' && s.friction < 0.35
    );
    let effFriction = spec.friction;
    let effFrictionStatic = spec.frictionStatic;
    if (hasSlipperySlope && !spec.vacuumAnchor && !jackAsStaticAnchor) {
      effFriction = Math.min(spec.friction, 0.04);
      effFrictionStatic = 0.04;
    } else if (hasWaxedTile && p.kind === 'cushion') {
      // Smooth vinyl cushion slips on waxed server-room tile unless backed by rubber tire!
      effFriction = 0.025;
      effFrictionStatic = 0.025;
    }

    const opts: Matter.IBodyDefinition = {
      isStatic: jackAsStaticAnchor,
      density: jackAsCounterweight ? 0.064 : spec.density,
      friction: effFriction,
      frictionStatic: effFrictionStatic,
      frictionAir: spec.frictionAir,
      restitution: spec.restitution,
      label: `prop_${p.kind}_${p.zoneId}`,
    };

    let body: Matter.Body;
    if (spec.shape === 'wedge') {
      const hw = spec.width / 2;
      const hh = spec.height / 2;
      const verts = p.flipX
        ? [
            { x: -hw, y: hh },
            { x: hw, y: hh },
            { x: hw, y: -hh },
          ]
        : [
            { x: -hw, y: hh },
            { x: hw, y: hh },
            { x: -hw, y: -hh },
          ];
      body = Matter.Bodies.fromVertices(p.x, p.y, [verts], opts);
      Matter.Body.setPosition(body, { x: p.x, y: p.y });
      Matter.Body.setAngle(body, angleRad);
    } else if (spec.shape === 'balloon') {
      body = Matter.Bodies.circle(p.x, p.y, spec.width * 0.44, opts);
      Matter.Body.setAngle(body, 0);
    } else {
      const h = p.kind === 'golden_jack' && !jackAsCounterweight ? 124 : spec.height;
      const w = p.kind === 'golden_jack' && !jackAsCounterweight ? 84 : spec.width;
      body = Matter.Bodies.rectangle(p.x, p.y, w, h, {
        ...opts,
        angle: angleRad,
      });
    }

    const meta: SimBodyMeta = {
      id: `prop_${p.zoneId}`,
      role: 'prop',
      sprite: spec.spriteKey,
      propKind: p.kind,
      width: p.kind === 'golden_jack' && !jackAsCounterweight ? 84 : spec.width,
      height: p.kind === 'golden_jack' && !jackAsCounterweight ? 124 : spec.height,
      shape: spec.shape,
      flipX: p.flipX,
      startX: p.x,
      startY: p.y,
      baseAngleRad: angleRad,
      softCushionFactor: spec.softCushionFactor,
      ferromagnetic: spec.ferromagnetic,
      squash: 0,
      lastSpringTime: -10,
    };

    this.bodiesMeta.set(body.id, meta);
    Matter.Composite.add(world, body);

    // Special Prop 1: Vacuum Suction Rod anchors solidly to nearby floor/slope!
    if (spec.vacuumAnchor && this.level.surfaces.length > 0) {
      const halfH = spec.height / 2 - 4;
      const baseX = body.position.x - Math.sin(angleRad) * halfH;
      const baseY = body.position.y + Math.cos(angleRad) * halfH;
      const topX = body.position.x + Math.sin(angleRad) * (halfH * 0.65);
      const topY = body.position.y - Math.cos(angleRad) * (halfH * 0.65);

      const baseAnchor = Matter.Constraint.create({
        pointA: { x: baseX, y: baseY },
        bodyB: body,
        pointB: {
          x: -Math.sin(angleRad) * halfH,
          y: Math.cos(angleRad) * halfH,
        },
        stiffness: 0.99,
        damping: 0.3,
        length: 0,
        label: `vacuum_base_${body.id}`,
      });
      const braceAnchor = Matter.Constraint.create({
        pointA: { x: topX, y: topY },
        bodyB: body,
        pointB: {
          x: Math.sin(angleRad) * (halfH * 0.65),
          y: -Math.cos(angleRad) * (halfH * 0.65),
        },
        stiffness: 0.72,
        damping: 0.32,
        length: 0,
        label: `vacuum_brace_${body.id}`,
      });
      meta.vacuumAnchored = true;
      meta.anchorBaseConstraint = baseAnchor;
      meta.anchorConstraint = braceAnchor;
      this.constraints.push(baseAnchor, braceAnchor);
      Matter.Composite.add(world, [baseAnchor, braceAnchor]);
      this.onEvent?.({ type: 'suction_lock', x: baseX, y: baseY });
    }

    // Special Prop 2: Helium Balloon (or Mid-Air Golden Jack) tethers to nearby suspended target!
    if (spec.buoyancyScale || (p.kind === 'golden_jack' && isMidAirStage)) {
      let bestTarget: Matter.Body | null = null;
      let bestDist = 240;
      for (const b of Matter.Composite.allBodies(world)) {
        const bm = this.bodiesMeta.get(b.id);
        if (bm?.role === 'target' && bm.targetDef?.pendulumAnchor) {
          const d = Math.hypot(b.position.x - p.x, b.position.y - p.y);
          if (d < bestDist) {
            bestDist = d;
            bestTarget = b;
          }
        }
      }
      if (bestTarget) {
        const bm = this.bodiesMeta.get(bestTarget.id)!;
        const signX = (bm.targetDef?.pendulumAnchor?.bodyOffsetX ?? -30) < 0 ? 1 : -1;
        const attachOffset = {
          x: signX * (bm.width * 0.42),
          y: -bm.height * 0.36,
        };
        const tether = Matter.Constraint.create({
          bodyA: body,
          pointA: { x: 0, y: spec.height * 0.32 },
          bodyB: bestTarget,
          pointB: attachOffset,
          stiffness: p.kind === 'golden_jack' ? 0.85 : 0.42,
          damping: 0.16,
          length: p.kind === 'golden_jack' ? 76 : 62,
          label: `balloon_tether_${body.id}`,
        });
        meta.balloonTether = tether;
        meta.balloonTargetId = bm.id;
        this.constraints.push(tether);
        Matter.Composite.add(world, tether);
        this.onEvent?.({ type: 'balloon_tether', x: p.x, y: p.y });
      }
    }
  }

  private handleCollisions(pairs: Matter.Pair[]): void {
    if (this.outcome.status !== 'RUNNING' || this.frozenRescueActive) return;

    for (const pair of pairs) {
      const mA = this.bodiesMeta.get(pair.bodyA.id);
      const mB = this.bodiesMeta.get(pair.bodyB.id);
      if (!mA || !mB) continue;

      const relVx = pair.bodyA.velocity.x - pair.bodyB.velocity.x;
      const relVy = pair.bodyA.velocity.y - pair.bodyB.velocity.y;
      const relSpeed = Math.hypot(relVx, relVy);
      const contactPt =
        pair.collision.supports[0] ?? {
          x: (pair.bodyA.position.x + pair.bodyB.position.x) / 2,
          y: (pair.bodyA.position.y + pair.bodyB.position.y) / 2,
        };

      if (relSpeed > 1.6) {
        if (mA.role === 'prop') mA.squash = Math.min(1, relSpeed * 0.14);
        if (mB.role === 'prop') mB.squash = Math.min(1, relSpeed * 0.14);
        if (this.simTime - this.lastImpactEmitTime > 0.08) {
          this.lastImpactEmitTime = this.simTime;
          const theme =
            mA.propKind === 'cushion' || mB.propKind === 'cushion'
              ? 'puff'
              : mA.propKind === 'spring' || mB.propKind === 'spring'
                ? 'spark'
                : 'dust';
          this.onEvent?.({
            type: 'impact',
            x: contactPt.x,
            y: contactPt.y,
            intensity: Math.min(1, relSpeed / 9),
            theme,
          });
        }
      }

      // Check Spring active launch!
      this.checkSpringInteraction(pair.bodyA, mA, pair.bodyB, mB, contactPt);
      this.checkSpringInteraction(pair.bodyB, mB, pair.bodyA, mA, contactPt);

      // Check Cushion / Golden Jack cradling!
      this.checkCushionInteraction(pair.bodyA, mA, pair.bodyB, mB);
      this.checkCushionInteraction(pair.bodyB, mB, pair.bodyA, mA);

      // Check Roller slip boost!
      this.checkRollerInteraction(pair.bodyA, mA, pair.bodyB, mB);
      this.checkRollerInteraction(pair.bodyB, mB, pair.bodyA, mA);

      // Check heavy rolling target crushing/climbing over brittle low brick OR shearing unbuffered thin suction rod!
      this.checkBrickCrushedByHeavyRoll(pair.bodyA, mA, pair.bodyB, mB, relSpeed, contactPt);
      this.checkBrickCrushedByHeavyRoll(pair.bodyB, mB, pair.bodyA, mA, relSpeed, contactPt);
      this.checkSuctionDirectShear(pair.bodyA, mA, pair.bodyB, mB, relSpeed, contactPt);
      this.checkSuctionDirectShear(pair.bodyB, mB, pair.bodyA, mA, relSpeed, contactPt);

      // Check Fragile Shatter! (after 0.14s settle grace)
      if (this.simTime > 0.14) {
        this.checkFragileShatter(pair.bodyA, mA, pair.bodyB, mB, relSpeed, contactPt);
        this.checkFragileShatter(pair.bodyB, mB, pair.bodyA, mA, relSpeed, contactPt);
      }

      // Lv14 rigid shockwave: Wrecking ball hitting solid iron transmits fatal shockwave to adjacent fragile clock!
      if (
        this.simTime > 0.12 &&
        ((mA.role === 'attacker' && mB.propKind === 'iron') ||
          (mB.role === 'attacker' && mA.propKind === 'iron')) &&
        relSpeed > 1.8
      ) {
        for (const b of Matter.Composite.allBodies(this.engine.world)) {
          const bm = this.bodiesMeta.get(b.id);
          if (bm?.role === 'target' && bm.targetDef?.fragileLimit) {
            const dist = Math.hypot(b.position.x - contactPt.x, b.position.y - contactPt.y);
            if (dist < 190) {
              bm.shattered = true;
              this.onEvent?.({
                type: 'shatter',
                x: b.position.x,
                y: b.position.y,
                theme: bm.targetDef.shatterTheme ?? 'wood',
              });
              this.triggerFail('shatter', 'iron');
              return;
            }
          }
        }
      }
    }
  }

  private checkBrickCrushedByHeavyRoll(
    propBody: Matter.Body,
    propMeta: SimBodyMeta,
    otherBody: Matter.Body,
    otherMeta: SimBodyMeta,
    relSpeed: number,
    pt: { x: number; y: number }
  ): void {
    if (propMeta.role !== 'prop' || propMeta.propKind !== 'brick' || propMeta.crushed) return;
    if (otherMeta.role !== 'target' || otherMeta.shape !== 'circle') return;
    if (relSpeed > 1.2 && (otherMeta.targetDef?.density ?? 0) >= 0.01) {
      propMeta.crushed = true;
      this.onEvent?.({ type: 'shatter', x: pt.x, y: pt.y, theme: 'wood' });
      Matter.Composite.remove(this.engine.world, propBody);
      this.bodiesMeta.delete(propBody.id);
    }
  }

  private checkSuctionDirectShear(
    propBody: Matter.Body,
    propMeta: SimBodyMeta,
    otherBody: Matter.Body,
    otherMeta: SimBodyMeta,
    relSpeed: number,
    pt: { x: number; y: number }
  ): void {
    // On 2-slot rolling-boulder/barrel stages, a heavy round mass slamming DIRECTLY into an unbuffered thin rod shears its anchor!
    if (propMeta.role !== 'prop' || propMeta.propKind !== 'suction' || !propMeta.vacuumAnchored) return;
    if (otherMeta.role !== 'target' || otherMeta.shape !== 'circle') return;
    if (this.level.dropZones.length < 2) return;
    if (relSpeed > 2.2 && (otherMeta.targetDef?.density ?? 0) >= 0.01) {
      propMeta.vacuumAnchored = false;
      const world = this.engine.world;
      if (propMeta.anchorConstraint) {
        Matter.Composite.remove(world, propMeta.anchorConstraint);
        this.constraints = this.constraints.filter((c) => c !== propMeta.anchorConstraint);
        propMeta.anchorConstraint = undefined;
      }
      if (propMeta.anchorBaseConstraint) {
        Matter.Composite.remove(world, propMeta.anchorBaseConstraint);
        this.constraints = this.constraints.filter((c) => c !== propMeta.anchorBaseConstraint);
        propMeta.anchorBaseConstraint = undefined;
      }
      this.onEvent?.({ type: 'impact', x: pt.x, y: pt.y, intensity: 1, theme: 'spark' });
    }
  }

  private checkSpringInteraction(
    propBody: Matter.Body,
    propMeta: SimBodyMeta,
    otherBody: Matter.Body,
    otherMeta: SimBodyMeta,
    pt: { x: number; y: number }
  ): void {
    if (propMeta.role !== 'prop' || propMeta.propKind !== 'spring') return;
    if (otherMeta.role !== 'target' && otherMeta.role !== 'attacker') return;
    if (this.simTime - propMeta.lastSpringTime < 0.22) return;
    propMeta.lastSpringTime = this.simTime;
    propMeta.squash = 1.0;

    // Launch violently upward and forward (towards hazard or ceiling!)
    const dirX = otherBody.position.x >= propBody.position.x ? 1 : 1;
    Matter.Body.setVelocity(otherBody, {
      x: Math.max(5.5, Math.abs(otherBody.velocity.x) + 5.0) * dirX,
      y: -13.5,
    });
    Matter.Body.setAngularVelocity(otherBody, 0.25);
    this.onEvent?.({ type: 'spring_boing', x: pt.x, y: pt.y });
  }

  private checkCushionInteraction(
    propBody: Matter.Body,
    propMeta: SimBodyMeta,
    otherBody: Matter.Body,
    otherMeta: SimBodyMeta
  ): void {
    if (propMeta.role !== 'prop') return;
    if (propMeta.propKind !== 'cushion' && propMeta.propKind !== 'golden_jack') return;
    if (otherMeta.role !== 'target' && otherMeta.role !== 'attacker') return;

    // Plush cushion absorbs kinetic energy & gently cradles upright fragile objects (Lv2/Lv8/Lv20)
    // Note: tall heavy unbraced targets (like Lv6 neon in wind or Lv12 cat tree) still overwhelm an unbacked cushion!
    const isFragileOrAttacker = Boolean(otherMeta.targetDef?.fragileLimit) || otherMeta.role === 'attacker';
    const damp = propMeta.propKind === 'golden_jack' ? 0.22 : isFragileOrAttacker ? 0.24 : 0.65;
    Matter.Body.setVelocity(otherBody, {
      x: otherBody.velocity.x * damp,
      y: otherBody.velocity.y * damp,
    });
    if (isFragileOrAttacker || propMeta.propKind === 'golden_jack') {
      Matter.Body.setAngularVelocity(otherBody, otherBody.angularVelocity * 0.28);
      // Gentle upright cradling into pillow crease for smaller fragile cups/plates/noodles (not giant server racks!)
      if (
        otherMeta.role === 'target' &&
        otherMeta.height < 170 &&
        Math.abs(otherBody.angle) < 42 * DEG
      ) {
        Matter.Body.setAngle(otherBody, otherBody.angle * 0.86);
      }
    }
    propMeta.squash = 0.85;
  }

  private checkRollerInteraction(
    propBody: Matter.Body,
    propMeta: SimBodyMeta,
    otherBody: Matter.Body,
    otherMeta: SimBodyMeta
  ): void {
    if (propMeta.role !== 'prop' || propMeta.propKind !== 'roller') return;
    if (otherMeta.role !== 'target' && otherMeta.role !== 'attacker') return;
    const dir = otherBody.velocity.x >= -0.2 ? 1 : -1;
    Matter.Body.setVelocity(propBody, {
      x: propBody.velocity.x + dir * 6.0,
      y: propBody.velocity.y,
    });
  }

  private checkFragileShatter(
    targetBody: Matter.Body,
    targetMeta: SimBodyMeta,
    otherBody: Matter.Body,
    otherMeta: SimBodyMeta,
    relSpeed: number,
    pt: { x: number; y: number }
  ): void {
    if (targetMeta.role !== 'target' || !targetMeta.targetDef?.fragileLimit) return;
    // Ignore contact with own seesaw beam
    if (otherMeta.role === 'target' && otherMeta.targetDef?.pivotPoint) return;

    const factor = otherMeta.softCushionFactor ?? 1.0;
    const effectiveImpact = relSpeed * factor;
    const ratio = effectiveImpact / targetMeta.targetDef.fragileLimit;
    if (ratio > this.maxImpactRatio) {
      this.maxImpactRatio = ratio;
      this.outcome.maxImpactRatio = ratio;
    }

    if (effectiveImpact > targetMeta.targetDef.fragileLimit) {
      targetMeta.shattered = true;
      this.onEvent?.({
        type: 'shatter',
        x: pt.x,
        y: pt.y,
        theme: targetMeta.targetDef.shatterTheme ?? 'glass',
      });
      this.triggerFail('shatter', otherMeta.propKind);
    }
  }

  public step(dtSec = 1 / 60): SimOutcome {
    if (this.outcome.status !== 'RUNNING') return this.outcome;

    if (this.frozenRescueActive) {
      this.holdElapsed += dtSec;
      this.outcome.holdElapsed = this.holdElapsed;
      if (this.holdElapsed >= this.level.holdDuration) {
        this.outcome.status = 'WIN';
        this.onEvent?.({ type: 'win' });
      }
      return this.outcome;
    }

    this.simTime += dtSec;
    const world = this.engine.world;
    const bodies = Matter.Composite.allBodies(world);

    // 1. Decay visual squash
    for (const meta of this.bodiesMeta.values()) {
      if (meta.squash > 0.005) {
        meta.squash *= 0.86;
      } else {
        meta.squash = 0;
      }
    }

    // 2. Apply periodic wind field
    if (this.level.wind) {
      const w = this.level.wind;
      const phase = Math.sin((this.simTime / w.periodSec) * Math.PI * 2);
      const pulse = Math.max(0.2, (phase + 1) * 0.5);
      this.windStrengthNorm = pulse;
      for (const b of bodies) {
        if (b.isStatic) continue;
        const m = this.bodiesMeta.get(b.id);
        if (!m) continue;
        if (m.role === 'target') {
          const forceMag = w.forceX * pulse * w.direction * (b.mass * 0.14);
          Matter.Body.applyForce(
            b,
            { x: b.position.x, y: b.position.y - m.height * 0.22 },
            { x: forceMag, y: 0 }
          );
        } else if (m.role === 'prop' && (m.propKind === 'cushion' || m.propKind === 'balloon')) {
          const forceMag = w.forceX * pulse * w.direction * (b.mass * 0.08);
          Matter.Body.applyForce(b, b.position, { x: forceMag, y: 0 });
        }
      }
    } else {
      this.windStrengthNorm = 0;
    }

    // 3. Apply selective ferromagnetic electromagnet field!
    this.activeMagnetZaps = [];
    if (this.level.magnet) {
      const mag = this.level.magnet;
      for (const b of bodies) {
        if (b.isStatic) continue;
        const m = this.bodiesMeta.get(b.id);
        if (!m || !m.ferromagnetic) continue;

        const dx = mag.x - b.position.x;
        const dy = mag.y - b.position.y;
        const dist = Math.hypot(dx, dy);
        if (dist > 22 && dist < mag.maxRadius) {
          if (m.vacuumAnchored && this.simTime > 0.2) {
            m.vacuumAnchored = false;
            m.magnetizedPulled = true;
            if (m.anchorConstraint) {
              Matter.Composite.remove(world, m.anchorConstraint);
              this.constraints = this.constraints.filter((c) => c !== m.anchorConstraint);
              m.anchorConstraint = undefined;
            }
            if (m.anchorBaseConstraint) {
              Matter.Composite.remove(world, m.anchorBaseConstraint);
              this.constraints = this.constraints.filter((c) => c !== m.anchorBaseConstraint);
              m.anchorBaseConstraint = undefined;
            }
          }
          m.magnetizedPulled = true;
          const nx = dx / dist;
          const ny = dy / dist;
          const falloff = Math.max(0.35, 1 - dist / (mag.maxRadius * 1.15));
          const accel = mag.strength * falloff;
          Matter.Body.applyForce(b, b.position, {
            x: nx * accel * b.mass * 0.0024,
            y: ny * accel * b.mass * 0.0014 - b.mass * 0.0006,
          });
          this.activeMagnetZaps.push({
            x1: mag.x,
            y1: mag.y,
            x2: b.position.x,
            y2: b.position.y,
          });
          if (Math.floor(this.simTime * 12) !== Math.floor((this.simTime - dtSec) * 12)) {
            this.onEvent?.({
              type: 'magnet_zap',
              fromX: mag.x,
              fromY: mag.y,
              toX: b.position.x,
              toY: b.position.y,
            });
          }
        }
      }
    }

    // 4. Balloon buoyancy + Target lean torque + Delayed impulses
    for (const b of bodies) {
      if (b.isStatic) continue;
      const m = this.bodiesMeta.get(b.id);
      if (!m) continue;

      if (m.role === 'prop' && m.propKind === 'balloon') {
        const spec = PROP_SPECS.balloon;
        const gForce = b.mass * this.engine.gravity.y * this.engine.gravity.scale;
        const liftMul = m.balloonTether ? 4.8 : (spec.buoyancyScale ?? 2.35);
        Matter.Body.applyForce(b, b.position, {
          x: Math.sin(this.simTime * 3.5) * 0.00018 * b.mass,
          y: -gForce * liftMul,
        });
        if (b.position.y < 145 && b.velocity.y < 0) {
          Matter.Body.setVelocity(b, { x: b.velocity.x * 0.9, y: 0 });
        }
      }

      if (m.role === 'target' && m.targetDef) {
        if (m.targetDef.leanTorque && b.angle > 5 * DEG && b.angle < 72 * DEG) {
          b.torque += m.targetDef.leanTorque * b.mass;
        }
        if (
          m.targetDef.delayedImpulse &&
          !this.delayedFired.has(m.id) &&
          this.simTime >= m.targetDef.delayedImpulse.atSec
        ) {
          this.delayedFired.add(m.id);
          const di = m.targetDef.delayedImpulse;
          Matter.Body.applyForce(b, b.position, { x: di.fx, y: di.fy });
          if (di.angVel) Matter.Body.setAngularVelocity(b, di.angVel);
        }
      }

      // Realistic axle bearing damping on balanced pivoted seesaws (Lv3 & Lv13)
      if (
        m.role === 'target' &&
        m.targetDef?.pivotPoint &&
        !m.targetDef.isBridge &&
        Math.abs(b.angle) < 18 * DEG &&
        Math.abs(b.angularVelocity) < 0.036
      ) {
        Matter.Body.setAngularVelocity(b, b.angularVelocity * 0.65);
      }

      // Subtle anti-jitter settling damping when nearly still
      if (
        m.role === 'target' &&
        Math.hypot(b.velocity.x, b.velocity.y) < 0.35 &&
        Math.abs(b.angularVelocity) < 0.015
      ) {
        Matter.Body.setVelocity(b, { x: b.velocity.x * 0.9, y: b.velocity.y * 0.9 });
        Matter.Body.setAngularVelocity(b, b.angularVelocity * 0.85);
      }
    }

    // 5. Step Matter.js physics
    Matter.Engine.update(this.engine, dtSec * 1000);

    if (this.outcome.status !== 'RUNNING') return this.outcome;

    // 6. Check Failure conditions
    for (const b of bodies) {
      const m = this.bodiesMeta.get(b.id);
      if (!m || m.role !== 'target' || !m.targetDef?.isPrimary) continue;
      const td = m.targetDef;

      const maxY = td.maxY ?? 810;
      if (b.position.y > maxY || b.position.x < -60 || b.position.x > 600) {
        this.triggerFail('fall', this.guessCulpritProp());
        return this.outcome;
      }

      if (td.maxDropY !== undefined && b.position.y - m.startY > td.maxDropY) {
        this.triggerFail('tilt', this.guessCulpritProp());
        return this.outcome;
      }

      if (td.maxTiltDeg !== undefined) {
        const angleDeg = Math.abs(b.angle * RAD_TO_DEG);
        if (angleDeg > td.maxTiltDeg) {
          this.triggerFail('tilt', this.guessCulpritProp());
          return this.outcome;
        }
      }

      // True SAT collision test against protected ground hazard (zero AABB false positives!)
      if (this.hazardSensorBody && this.level.protectedHazard) {
        const col = Matter.Collision.collides(b, this.hazardSensorBody);
        if (col && col.collided) {
          const hz = this.level.protectedHazard;
          this.onEvent?.({ type: 'hazard_hit', x: hz.x, y: hz.y, name: hz.name });
          if (hz.fragile) {
            this.onEvent?.({
              type: 'shatter',
              x: hz.x,
              y: hz.y,
              theme: hz.shatterTheme ?? 'porcelain',
            });
          }
          this.triggerFail('hazard', this.guessCulpritProp());
          return this.outcome;
        }
      }
    }

    // 7. Advance hold timer & check Win!
    this.holdElapsed += dtSec;
    this.outcome.holdElapsed = this.holdElapsed;
    if (this.holdElapsed >= this.level.holdDuration) {
      this.outcome.status = 'WIN';
      this.onEvent?.({ type: 'win' });
    }

    return this.outcome;
  }

  public activateFreezeRescue(): void {
    this.frozenRescueActive = true;
    this.outcome = {
      status: 'RUNNING',
      holdElapsed: this.holdElapsed,
      holdDuration: this.level.holdDuration,
      maxImpactRatio: this.maxImpactRatio,
    };
    for (const b of Matter.Composite.allBodies(this.engine.world)) {
      Matter.Body.setStatic(b, true);
    }
  }

  private guessCulpritProp(): PropKind | undefined {
    for (const m of this.bodiesMeta.values()) {
      if (m.role === 'prop' && m.magnetizedPulled && m.propKind) {
        return m.propKind;
      }
    }
    const wrong = this.placedProps.find((p) => !this.level.solution.includes(p.kind));
    if (wrong) return wrong.kind;
    return this.placedProps[0]?.kind;
  }

  private triggerFail(reason: SimOutcome['reason'], culprit?: PropKind): void {
    const remaining = this.level.holdDuration - this.holdElapsed;
    const nearWinRescueEligible =
      remaining <= 1.5 &&
      this.holdElapsed >= 1.8 &&
      this.placedProps.length > 0 &&
      reason !== 'shatter';

    let message: string | undefined;
    const anyMagnetized = Array.from(this.bodiesMeta.values()).some(
      (m) => m.role === 'prop' && m.magnetizedPulled
    );
    if (this.placedProps.length === 0) {
      message = this.level.failTips.none ?? '什么道具都没放，目标直接失去平衡倒下啦！';
    } else if (anyMagnetized && culprit && this.level.failTips[culprit]) {
      message = this.level.failTips[culprit];
    } else if (anyMagnetized && this.level.failTips.magnet) {
      message = this.level.failTips.magnet;
    } else if (culprit && this.level.failTips[culprit]) {
      message = this.level.failTips[culprit];
    } else if (reason && this.level.failTips[reason]) {
      message = this.level.failTips[reason];
    } else {
      message =
        reason === 'shatter'
          ? '撞击冲量过大！易碎目标瞬间碎裂，换用柔性缓冲道具试试！'
          : reason === 'hazard'
            ? `防线失守！目标砸中了受保护的${this.level.protectedHazard?.name ?? '地面物体'}！`
            : '支撑力矩不足或地面打滑，重新观察物理特性再挑一次！';
    }

    this.outcome = {
      status: 'FAIL',
      reason: anyMagnetized ? 'magnet' : reason,
      culpritProp: culprit,
      message,
      holdElapsed: this.holdElapsed,
      holdDuration: this.level.holdDuration,
      maxImpactRatio: this.maxImpactRatio,
      nearWinRescueEligible,
    };
    this.onEvent?.({ type: 'fail', reason: this.outcome.reason ?? 'tilt' });
  }
}
