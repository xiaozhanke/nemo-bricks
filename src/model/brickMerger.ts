import type { Brick, VoxelCell } from './types.ts';
import { NEMO_CX } from './nemoSculpture.ts';

/** 42 格偶数宽度模型的镜像和（CX = 20.5 -> x 对应镜像点 41 - x） */
const MIRROR_SUM = Math.round(NEMO_CX * 2); // 41
const LEFT_MAX_X = Math.floor(NEMO_CX); // 20

/** 跨半整数中轴 x = 20.5 自对称砖候选形状（w 必须为偶数：6/4/2） */
const CENTER_EVEN_SHAPES: Array<[number, number]> = [
  [6, 2],
  [4, 2],
  [2, 6],
  [2, 4],
  [2, 3],
  [2, 2],
  [6, 1],
  [4, 1],
  [2, 1],
];

const CENTER_ODD_SHAPES: Array<[number, number]> = [
  [2, 6],
  [2, 4],
  [6, 2],
  [4, 2],
  [2, 3],
  [2, 2],
  [4, 1],
  [6, 1],
  [2, 1],
];

/** 通用标准乐高矩形砖候选形状（奇偶层交错 Running Bond 错缝咬合） */
const EVEN_LAYER_SHAPES: Array<[number, number]> = [
  [6, 2],
  [2, 6],
  [4, 2],
  [2, 4],
  [3, 2],
  [2, 3],
  [2, 2],
  [6, 1],
  [1, 6],
  [4, 1],
  [1, 4],
  [3, 1],
  [1, 3],
  [2, 1],
  [1, 2],
  [1, 1],
];

const ODD_LAYER_SHAPES: Array<[number, number]> = [
  [2, 6],
  [6, 2],
  [2, 4],
  [4, 2],
  [2, 3],
  [3, 2],
  [2, 2],
  [1, 6],
  [6, 1],
  [1, 4],
  [4, 1],
  [1, 3],
  [3, 1],
  [1, 2],
  [2, 1],
  [1, 1],
];

function rectAvailable(
  remaining: Set<string>,
  x0: number,
  z0: number,
  w: number,
  d: number,
): boolean {
  for (let dx = 0; dx < w; dx++) {
    for (let dz = 0; dz < d; dz++) {
      if (!remaining.has(`${x0 + dx},${z0 + dz}`)) return false;
    }
  }
  return true;
}

function consumeRect(
  remaining: Set<string>,
  x0: number,
  z0: number,
  w: number,
  d: number,
): void {
  for (let dx = 0; dx < w; dx++) {
    for (let dz = 0; dz < d; dz++) {
      remaining.delete(`${x0 + dx},${z0 + dz}`);
    }
  }
}

/**
 * 确定性「镜像对称 + 交错咬合」合砖算法（Symmetric Greedy Brick Meshing）
 * 全 10 步沿 x = 20.5 实现 100% 砖块级镜像对称（仅单向眼神光除外）。
 */
export function mergeVoxelsToBricks(voxels: VoxelCell[]): Brick[] {
  const bricks: Brick[] = [];
  let seq = 1;

  const groups = new Map<string, Map<string, VoxelCell>>();

  for (const v of voxels) {
    if (v.noMerge) {
      bricks.push({
        id: `b-${seq++}`,
        x: v.x,
        y: v.y,
        z: v.z,
        w: 1,
        d: 1,
        color: v.color,
        stepId: v.stepId,
        isTile: Boolean(v.isTile),
      });
      continue;
    }

    const groupKey = `${v.y}|${v.stepId}|${v.color}|${v.isTile ? 1 : 0}`;
    let grid = groups.get(groupKey);
    if (!grid) {
      grid = new Map<string, VoxelCell>();
      groups.set(groupKey, grid);
    }
    grid.set(`${v.x},${v.z}`, v);
  }

  const sortedGroupKeys = Array.from(groups.keys()).sort((a, b) => {
    const [ya, sa] = a.split('|').map(Number);
    const [yb, sb] = b.split('|').map(Number);
    if (sa !== sb) return sa - sb;
    if (ya !== yb) return ya - yb;
    return a.localeCompare(b);
  });

  for (const groupKey of sortedGroupKeys) {
    const grid = groups.get(groupKey)!;
    const [yStr, stepStr, colorStr, tileStr] = groupKey.split('|');
    const y = Number(yStr);
    const stepId = Number(stepStr) as Brick['stepId'];
    const color = colorStr as Brick['color'];
    const isTile = tileStr === '1';

    const remaining = new Set<string>(grid.keys());

    // Phase A：跨中轴 x = 20.5 铺设居中自对称偶数宽砖
    const centerShapes = y % 2 === 0 ? CENTER_EVEN_SHAPES : CENTER_ODD_SHAPES;
    const zValues = Array.from(
      new Set(Array.from(remaining).map((k) => Number(k.split(',')[1]))),
    ).sort((a, b) => a - b);

    for (const [w, d] of centerShapes) {
      const x0 = Math.round(NEMO_CX + 0.5 - w / 2);
      for (const z0 of zValues) {
        if (rectAvailable(remaining, x0, z0, w, d)) {
          consumeRect(remaining, x0, z0, w, d);
          bricks.push({
            id: `b-${seq++}`,
            x: x0,
            y,
            z: z0,
            w,
            d,
            color,
            stepId,
            isTile,
          });
        }
      }
    }

    // Phase B：左半区（x <= 20）与右半区（x >= 21）成对镜像合砖
    const pairShapes = y % 2 === 0 ? EVEN_LAYER_SHAPES : ODD_LAYER_SHAPES;
    const leftKeys = Array.from(remaining)
      .filter((k) => Number(k.split(',')[0]) <= LEFT_MAX_X)
      .sort((a, b) => {
        const [xa, za] = a.split(',').map(Number);
        const [xb, zb] = b.split(',').map(Number);
        if (y % 2 === 0) {
          return za !== zb ? za - zb : xa - xb;
        }
        return xa !== xb ? xa - xb : za - zb;
      });

    for (const [w, d] of pairShapes) {
      for (const k of leftKeys) {
        if (!remaining.has(k)) continue;
        const [x0, z0] = k.split(',').map(Number);
        if (x0 + w - 1 > LEFT_MAX_X) continue;

        const mirrorX0 = MIRROR_SUM - (x0 + w - 1);
        if (
          rectAvailable(remaining, x0, z0, w, d) &&
          rectAvailable(remaining, mirrorX0, z0, w, d)
        ) {
          consumeRect(remaining, x0, z0, w, d);
          consumeRect(remaining, mirrorX0, z0, w, d);
          bricks.push(
            {
              id: `b-${seq++}`,
              x: x0,
              y,
              z: z0,
              w,
              d,
              color,
              stepId,
              isTile,
            },
            {
              id: `b-${seq++}`,
              x: mirrorX0,
              y,
              z: z0,
              w,
              d,
              color,
              stepId,
              isTile,
            },
          );
        }
      }
    }

    // Phase C：单向高光残余格走奇偶交错贪心兜底
    if (remaining.size > 0) {
      const shapes = y % 2 === 0 ? EVEN_LAYER_SHAPES : ODD_LAYER_SHAPES;
      const orderedKeys = Array.from(remaining).sort((a, b) => {
        const [xa, za] = a.split(',').map(Number);
        const [xb, zb] = b.split(',').map(Number);
        return y % 2 === 0
          ? za !== zb
            ? za - zb
            : xa - xb
          : xa !== xb
            ? xa - xb
            : za - zb;
      });

      for (const [w, d] of shapes) {
        for (const k of orderedKeys) {
          if (!remaining.has(k)) continue;
          const [x0, z0] = k.split(',').map(Number);
          if (!rectAvailable(remaining, x0, z0, w, d)) continue;
          consumeRect(remaining, x0, z0, w, d);
          bricks.push({
            id: `b-${seq++}`,
            x: x0,
            y,
            z: z0,
            w,
            d,
            color,
            stepId,
            isTile,
          });
        }
      }
    }
  }

  bricks.sort((a, b) => {
    if (a.stepId !== b.stepId) return a.stepId - b.stepId;
    if (a.y !== b.y) return a.y - b.y;
    if (a.z !== b.z) return a.z - b.z;
    return a.x - b.x;
  });

  return bricks;
}
