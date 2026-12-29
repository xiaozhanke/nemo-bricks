import { getNemoBlueprint } from '../src/model/blueprint.ts';
import { EYE_GLINT_Y, NEMO_CX } from '../src/model/nemoSculpture.ts';
import { BRICK_PALETTE } from '../src/model/palette.ts';
import type { Brick, BrickColorId } from '../src/model/types.ts';

const bp = getNemoBlueprint();
const { validation, steps, bricks } = bp;

const dirs6: Array<[number, number, number]> = [
  [1, 0, 0], [-1, 0, 0],
  [0, 1, 0], [0, -1, 0],
  [0, 0, 1], [0, 0, -1],
];

/** 1. 逐步骤单调可构建性校验（1~10 每步拼完累计悬空必须为 0） */
const stepFloatingCounts: Array<{ stepId: number; title: string; floating: number }> = [];
let maxStepFloating = 0;

for (let maxStep = 1; maxStep <= steps.length; maxStep++) {
  const sub = bricks.filter((b) => b.stepId <= maxStep);
  const cellToId = new Map<string, string>();
  for (const b of sub) {
    for (let dx = 0; dx < b.w; dx++) {
      for (let dz = 0; dz < b.d; dz++) {
        cellToId.set(`${b.x + dx},${b.y},${b.z + dz}`, b.id);
      }
    }
  }
  const adj = new Map<string, Set<string>>(sub.map((b) => [b.id, new Set()]));
  for (const [k, id] of cellToId) {
    const [x, y, z] = k.split(',').map(Number);
    for (const [dx, dy, dz] of dirs6) {
      const nb = cellToId.get(`${x + dx},${y + dy},${z + dz}`);
      if (nb && nb !== id) adj.get(id)!.add(nb);
    }
  }
  const vis = new Set<string>();
  const q: string[] = [];
  for (const b of sub) {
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
  const floating = sub.filter((b) => !vis.has(b.id)).length;
  maxStepFloating = Math.max(maxStepFloating, floating);
  stepFloatingCounts.push({
    stepId: maxStep,
    title: steps[maxStep - 1].title,
    floating,
  });
}

/** 2. 实体级乐高垂直颗粒咬合校验 + 光面平砖叠压校验 */
const allCells = new Map<string, Brick>();
for (const b of bricks) {
  for (let dx = 0; dx < b.w; dx++) {
    for (let dz = 0; dz < b.d; dz++) {
      allCells.set(`${b.x + dx},${b.y},${b.z + dz}`, b);
    }
  }
}

const sideOnlyBricks: Brick[] = [];
let tileCoveredAbove = 0;
const verticalAdj = new Map<string, Set<string>>(bricks.map((b) => [b.id, new Set()]));

for (const b of bricks) {
  let hasBelow = false;
  let hasAbove = false;
  for (let dx = 0; dx < b.w; dx++) {
    for (let dz = 0; dz < b.d; dz++) {
      const below = allCells.get(`${b.x + dx},${b.y - 1},${b.z + dz}`);
      const above = allCells.get(`${b.x + dx},${b.y + 1},${b.z + dz}`);
      if (below) {
        hasBelow = true;
        if (below.id !== b.id) verticalAdj.get(b.id)!.add(below.id);
      }
      if (above) {
        hasAbove = true;
        if (above.id !== b.id) verticalAdj.get(b.id)!.add(above.id);
        if (b.isTile) tileCoveredAbove++;
      }
    }
  }
  if (b.y > 0 && !hasBelow && !hasAbove) {
    sideOnlyBricks.push(b);
  }
}

const vVis = new Set<string>();
const vQueue: string[] = [];
for (const b of bricks) {
  if (b.y === 0) {
    vVis.add(b.id);
    vQueue.push(b.id);
  }
}
while (vQueue.length > 0) {
  const curr = vQueue.shift()!;
  for (const nb of verticalAdj.get(curr) ?? []) {
    if (!vVis.has(nb)) {
      vVis.add(nb);
      vQueue.push(nb);
    }
  }
}

/** 3. 全模砖块级镜像对称校验（仅豁免同向光源眼神光所在行） */
const MIRROR_SUM = Math.round(NEMO_CX * 2);
const symBricks = bricks.filter(
  (b) => b.color !== 'eye_glint' && !(b.stepId === 8 && b.y === EYE_GLINT_Y),
);
const brickKeySet = new Set(
  symBricks.map((b) => [b.x, b.y, b.z, b.w, b.d, b.color, b.stepId, b.isTile].join('|')),
);
const asymBricks = symBricks.filter((b) => {
  const mx = MIRROR_SUM - (b.x + b.w - 1);
  const key = [mx, b.y, b.z, b.w, b.d, b.color, b.stepId, b.isTile].join('|');
  return !brickKeySet.has(key);
});

/** 4. 完整体外壳密封性校验（内部骨架与胸腔小骨头 0 外露） */
function countExposedInternal(subset: Brick[]): Brick[] {
  const map = new Map<string, Brick>();
  for (const b of subset) {
    for (let dx = 0; dx < b.w; dx++) {
      for (let dz = 0; dz < b.d; dz++) {
        map.set(`${b.x + dx},${b.y},${b.z + dz}`, b);
      }
    }
  }
  const minX = bp.bounds.minX - 1;
  const maxX = bp.bounds.maxX + 1;
  const minY = -1;
  const maxY = bp.bounds.maxY + 1;
  const minZ = bp.bounds.minZ - 1;
  const maxZ = bp.bounds.maxZ + 1;
  const outsideAir = new Set<string>();
  const airQueue: Array<[number, number, number]> = [[minX, maxY, minZ]];
  outsideAir.add(`${minX},${maxY},${minZ}`);
  while (airQueue.length > 0) {
    const [cx, cy, cz] = airQueue.shift()!;
    for (const [dx, dy, dz] of dirs6) {
      const nx = cx + dx;
      const ny = cy + dy;
      const nz = cz + dz;
      if (nx < minX || nx > maxX || ny < minY || ny > maxY || nz < minZ || nz > maxZ) continue;
      const nk = `${nx},${ny},${nz}`;
      if (outsideAir.has(nk) || map.has(nk)) continue;
      outsideAir.add(nk);
      airQueue.push([nx, ny, nz]);
    }
  }
  return subset.filter((b) => {
    if (b.stepId !== 2) return false;
    for (let dx = 0; dx < b.w; dx++) {
      for (let dz = 0; dz < b.d; dz++) {
        for (const [ox, oy, oz] of dirs6) {
          if (outsideAir.has(`${b.x + dx + ox},${b.y + oy},${b.z + dz + oz}`)) {
            return true;
          }
        }
      }
    }
    return false;
  });
}

const exposedWithCollar = countExposedInternal(bricks);
const noCollarBricks = bricks.filter((b) => b.stepId <= 9);

const allPassed =
  validation.valid &&
  maxStepFloating === 0 &&
  sideOnlyBricks.length === 0 &&
  vVis.size === bricks.length &&
  tileCoveredAbove === 0 &&
  asymBricks.length === 0 &&
  exposedWithCollar.length === 0;

console.log('=== 80 层手办级超清 · 尼莫 3D 积木蓝图自检报告 ===');
console.log(`总计体素数: ${validation.totalVoxels}`);
console.log(`合砖后总数: ${validation.totalBricks} 块 (尼莫本体 ${noCollarBricks.length} 块 + 红项圈金牌 ${bricks.length - noCollarBricks.length} 块)`);
console.log(`平均合砖比: ${(validation.totalVoxels / validation.totalBricks).toFixed(2)} 体素/砖`);
console.log(`空间重叠数: ${validation.overlapCount}`);
console.log(`全模悬空孤砖数: ${validation.disconnectedBrickIds.length}`);
console.log(`逐步骤最大中途悬空数: ${maxStepFloating}`);
console.log(`纯侧面无上下咬合砖数: ${sideOnlyBricks.length}`);
console.log(
  `纯垂直颗粒咬合连通率(无胶水): ${vVis.size} / ${bricks.length} (${((vVis.size * 100) / bricks.length).toFixed(1)}%)`,
);
console.log(`光面平砖(Tile)上方叠砖数: ${tileCoveredAbove}`);
console.log(`全模对称步非对称砖数: ${asymBricks.length} / ${symBricks.length}`);
console.log(`内部骨架/小骨头外露砖数: ${exposedWithCollar.length}`);
console.log(`综合校验结果: ${allPassed ? 'PASS' : 'FAIL'}`);

console.log('\n--- 10 步零件分布与中途悬空检查 ---');
for (let i = 0; i < steps.length; i++) {
  const s = steps[i];
  const fl = stepFloatingCounts[i].floating;
  console.log(
    `步骤 ${String(s.id).padStart(2, '0')} | ${s.title.padEnd(10, '　')} | ${String(s.brickCount).padStart(4)} 块砖 (${String(s.voxelCount).padStart(4)} 格) | 累计悬空: ${fl}`,
  );
}

console.log('\n--- 配色分布 ---');
(Object.entries(validation.colorHistogram) as Array<[BrickColorId, number]>)
  .filter(([, count]) => count > 0)
  .sort((a, b) => b[1] - a[1])
  .forEach(([colorId, count]) => {
    console.log(`  ${BRICK_PALETTE[colorId].label} (${colorId}): ${count} 块`);
  });

if (sideOnlyBricks.length > 0) {
  console.error('\n纯侧贴砖示例:', sideOnlyBricks.slice(0, 10).map((b) => `${b.id}(s${b.stepId},y=${b.y},${b.x},${b.z})`));
}
if (exposedWithCollar.length > 0) {
  console.error('\n内构外露示例:', exposedWithCollar.slice(0, 10).map((b) => `${b.id}(${b.color},y=${b.y},${b.x},${b.z})`));
}
if (asymBricks.length > 0) {
  console.error('\n非对称砖示例:', asymBricks.slice(0, 10).map((b) => `${b.id}(s${b.stepId},${b.color},y=${b.y},x=${b.x},z=${b.z},${b.w}x${b.d})`));
}
if (vVis.size < bricks.length) {
  const notVert = bricks.filter((b) => !vVis.has(b.id));
  const byStep: Record<number, Brick[]> = {};
  for (const b of notVert) {
    byStep[b.stepId] = byStep[b.stepId] ?? [];
    byStep[b.stepId].push(b);
  }
  console.error('\n未垂直连通砖按步骤汇总:');
  for (const [sid, arr] of Object.entries(byStep)) {
    console.error(`  Step ${sid}: ${arr.length} 块`, arr.slice(0, 6).map((b) => `${b.color}@y=${b.y}:${b.x},${b.z}(${b.w}x${b.d})`));
  }
}

if (!allPassed) {
  process.exit(1);
}
