import { createBuildPlan, isBrickPhysicallySupported } from '../src/game/buildPlan.ts';
import { getNemoBlueprint } from '../src/model/blueprint.ts';
import type { Brick } from '../src/model/types.ts';

const bp = getNemoBlueprint();
const plan = createBuildPlan(bp);

const seen = new Set<string>();
let duplicateCount = 0;
let maxSubStepSize = 0;
let minSubStepSize = Infinity;
let multiLayerSubSteps = 0;

for (const sub of plan.subSteps) {
  if (sub.minY !== sub.maxY) multiLayerSubSteps++;
  maxSubStepSize = Math.max(maxSubStepSize, sub.bricks.length);
  minSubStepSize = Math.min(minSubStepSize, sub.bricks.length);
  for (const b of sub.bricks) {
    if (seen.has(b.id)) duplicateCount++;
    seen.add(b.id);
  }
}

const dirs6: Array<[number, number, number]> = [
  [1, 0, 0], [-1, 0, 0],
  [0, 1, 0], [0, -1, 0],
  [0, 0, 1], [0, 0, -1],
];

const placedSoFar: Brick[] = [];
const placedCells = new Set<string>();
let brickByBrickFloating = 0;
let directBelowSupportedCount = 0;
const floatingBrickSamples: string[] = [];
const substepFloatingIssues: Array<{
  subIndex: number;
  stepId: number;
  title: string;
  part: string;
  floating: number;
}> = [];

for (const sub of plan.subSteps) {
  // 1. 严格逐砖落位模拟：检查每一块砖在被拼放的瞬间是否具备真实支撑（绝不凭空悬置！）
  for (const b of sub.bricks) {
    let hasDirectBelow = b.y === 0;
    for (let dx = 0; dx < b.w && !hasDirectBelow; dx++) {
      for (let dz = 0; dz < b.d && !hasDirectBelow; dz++) {
        if (placedCells.has(`${b.x + dx},${b.y - 1},${b.z + dz}`)) {
          hasDirectBelow = true;
        }
      }
    }
    if (hasDirectBelow) directBelowSupportedCount++;

    if (!isBrickPhysicallySupported(b, placedCells)) {
      brickByBrickFloating++;
      if (floatingBrickSamples.length < 10) {
        floatingBrickSamples.push(
          `sub#${sub.index + 1}(s${sub.stepId},y=${b.y}): ${b.color}@${b.x},${b.z}(${b.w}x${b.d})`,
        );
      }
    }
    for (let dx = 0; dx < b.w; dx++) {
      for (let dz = 0; dz < b.d; dz++) {
        placedCells.add(`${b.x + dx},${b.y},${b.z + dz}`);
      }
    }
  }

  // 2. 小节结束后全局 6 邻域落地连通检查
  placedSoFar.push(...sub.bricks);
  const cellToId = new Map<string, string>();
  for (const b of placedSoFar) {
    for (let dx = 0; dx < b.w; dx++) {
      for (let dz = 0; dz < b.d; dz++) {
        cellToId.set(`${b.x + dx},${b.y},${b.z + dz}`, b.id);
      }
    }
  }
  const adj = new Map<string, Set<string>>(placedSoFar.map((b) => [b.id, new Set()]));
  for (const [k, id] of cellToId) {
    const [x, y, z] = k.split(',').map(Number);
    for (const [dx, dy, dz] of dirs6) {
      const nb = cellToId.get(`${x + dx},${y + dy},${z + dz}`);
      if (nb && nb !== id) adj.get(id)!.add(nb);
    }
  }
  const vis = new Set<string>();
  const q: string[] = [];
  for (const b of placedSoFar) {
    if (b.y === 0) {
      vis.add(b.id);
      q.push(b.id);
    }
  }
  while (q.length > 0) {
    const c = q.shift()!;
    for (const n of adj.get(c) ?? []) {
      if (!vis.has(n)) {
        vis.add(n);
        q.push(n);
      }
    }
  }
  const floating = placedSoFar.filter((b) => !vis.has(b.id)).length;
  if (floating > 0) {
    substepFloatingIssues.push({
      subIndex: sub.index + 1,
      stepId: sub.stepId,
      title: sub.stepTitle,
      part: `${sub.partIndexInStep}/${sub.partTotalInStep}`,
      floating,
    });
  }
}

const missingCount = bp.bricks.filter((b) => !seen.has(b.id)).length;
const ok =
  duplicateCount === 0 &&
  missingCount === 0 &&
  seen.size === bp.bricks.length &&
  multiLayerSubSteps === 0 &&
  brickByBrickFloating === 0 &&
  substepFloatingIssues.length === 0;

console.log('=== 猛兽派对 · 尼莫拼搭计划（BuildPlan）严苛零悬空自检报告 ===');
console.log(`总砖块数: ${plan.totalBricks}`);
console.log(`总小节数: ${plan.subSteps.length} 节（跨层混合小节数: ${multiLayerSubSteps}）`);
console.log(`每小节砖数范围: ${minSubStepSize} ~ ${maxSubStepSize} 块`);
console.log(`重复砖数: ${duplicateCount} | 遗漏砖数: ${missingCount}`);
console.log(
  `逐砖直接坐落下层颗粒占比: ${directBelowSupportedCount} / ${plan.totalBricks} (${((directBelowSupportedCount * 100) / plan.totalBricks).toFixed(1)}%)`,
);
console.log(`逐砖落位瞬间凭空悬置数: ${brickByBrickFloating}`);
console.log(`逐小节中途悬空异常数: ${substepFloatingIssues.length}`);
console.log(`校验结果: ${ok ? 'PASS' : 'FAIL'}`);

if (floatingBrickSamples.length > 0) {
  console.error('逐砖凭空悬置明细:', floatingBrickSamples);
}
if (substepFloatingIssues.length > 0) {
  console.error('逐小节悬空明细:', substepFloatingIssues);
}

for (const step of bp.steps) {
  const subs = plan.subSteps.filter((s) => s.stepId === step.id);
  const sizes = subs.map((s) => s.bricks.length).join(', ');
  console.log(
    `步骤 ${String(step.id).padStart(2, '0')} (${step.title.padEnd(10, '　')}): ${String(subs.length).padStart(2)} 节 [${sizes}]`,
  );
}

if (!ok) process.exit(1);
