import { LEVELS } from '../src/data/levels.ts';
import { PhysicsWorld } from '../src/engine/PhysicsWorld.ts';
import type { LevelDef, PlacedPropState, PropKind } from '../src/types.ts';

function runCase(level: LevelDef, kinds: PropKind[], offsetX = 0) {
  const world = new PhysicsWorld(level);
  const placed: PlacedPropState[] = kinds.map((kind, i) => {
    const z = level.dropZones[i];
    return {
      zoneId: z.id,
      kind,
      x: z.defaultX + offsetX,
      y: z.defaultY,
      flipX: Boolean(z.flipX),
      angleDeg: z.angleDeg ?? 0,
    };
  });
  world.startSimulation(placed);
  const maxSteps = Math.ceil((level.holdDuration + 1.0) * 60);
  for (let s = 0; s < maxSteps; s++) {
    const out = world.step(1 / 60);
    if (out.status !== 'RUNNING') return out;
  }
  return world.outcome;
}

let failures = 0;

for (const lv of LEVELS) {
  const issues: string[] = [];

  // 1. No-prop baseline must FAIL
  const baseOut = runCase(lv, []);
  if (baseOut.status !== 'FAIL') {
    issues.push(`NO_PROP expected FAIL, got ${baseOut.status}`);
  }

  // 2. Solution must WIN at default position and ±10px offset
  const solOut = runCase(lv, lv.solution, 0);
  if (solOut.status !== 'WIN') {
    issues.push(`SOLUTION [${lv.solution.join('+')}] expected WIN, got ${solOut.status} (${solOut.reason} at ${solOut.holdElapsed.toFixed(2)}s: ${solOut.message})`);
  } else {
    for (const dx of [-10, 10]) {
      const offOut = runCase(lv, lv.solution, dx);
      if (offOut.status !== 'WIN') {
        issues.push(`SOLUTION offset(${dx}) failed (${offOut.reason} at ${offOut.holdElapsed.toFixed(2)}s)`);
      }
    }
  }

  // 3. Wrong choices must FAIL
  if (lv.dropZones.length === 1) {
    for (const ch of lv.choices) {
      if (lv.solution.includes(ch)) continue;
      const wOut = runCase(lv, [ch]);
      if (wOut.status !== 'FAIL') {
        issues.push(`TRAP [${ch}] unexpectedly WON!`);
      }
    }
  } else {
    // 2-slot level: test every non-solution ordered pair with trap props
    const traps = lv.choices.filter((c) => !lv.solution.includes(c));
    const testCombos: PropKind[][] = [];
    // Trap in slot 1 + solution[1] in slot 2
    for (const tr of traps) {
      testCombos.push([tr, lv.solution[1]]);
      testCombos.push([lv.solution[0], tr]);
    }
    // Single prop only (missing slot 2)
    testCombos.push([lv.solution[0]]);
    for (const combo of testCombos) {
      const cOut = runCase(lv, combo);
      if (cOut.status !== 'FAIL') {
        issues.push(`TRAP_COMBO [${combo.join('+')}] unexpectedly WON!`);
      }
    }
  }

  // 4. Golden Jack rescue must WIN
  const jackCombo = lv.dropZones.map(() => 'golden_jack' as PropKind);
  const jackOut = runCase(lv, jackCombo);
  if (jackOut.status !== 'WIN') {
    issues.push(`GOLDEN_JACK expected WIN, got ${jackOut.status} (${jackOut.reason} at ${jackOut.holdElapsed.toFixed(2)}s)`);
  }

  if (issues.length === 0) {
    console.log(`PASS Lv${String(lv.id).padStart(2, '0')} ${lv.title} | sol=[${lv.solution.join('+')}] OK | all traps FAIL | jack OK`);
  } else {
    failures++;
    console.log(`FAIL Lv${String(lv.id).padStart(2, '0')} ${lv.title}:`);
    for (const iss of issues) console.log(`   - ${iss}`);
  }
}

console.log(`\nSUMMARY: ${LEVELS.length - failures}/${LEVELS.length} levels passed all checks.`);
process.exit(failures > 0 ? 1 : 0);
