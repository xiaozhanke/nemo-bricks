import { NEMO_CX, NEMO_CZ } from '../model/nemoSculpture.ts';
import type { Brick, BrickColorId, BuildStepId, ModelBlueprint } from '../model/types.ts';

/** 托盘内聚合的一组同色同规格零件 */
export interface TrayPartGroup {
  key: string;
  color: BrickColorId;
  w: number;
  d: number;
  isTile: boolean;
  brickIds: string[];
  /** 组内最小支撑波次（0 = 直接坐落在下层颗粒上，>= 1 = 需紧贴本层已落位相邻砖） */
  minSupportWave: number;
}

/** 单个可交互施工小节（严格单层 minY === maxY，彻底杜绝跨层悬空） */
export interface BuildSubStep {
  index: number;
  stepId: BuildStepId;
  stepTitle: string;
  stepSubtitle: string;
  partIndexInStep: number;
  partTotalInStep: number;
  minY: number;
  maxY: number;
  bricks: Brick[];
  trayGroups: TrayPartGroup[];
  recommendedCamera: 'hero' | 'front' | 'side' | 'back';
}

export interface BuildPlan {
  totalBricks: number;
  subSteps: BuildSubStep[];
  brickToSubStep: Map<string, number>;
}

export function getPartGroupKey(brick: Pick<Brick, 'color' | 'w' | 'd' | 'isTile'>): string {
  const minS = Math.min(brick.w, brick.d);
  const maxS = Math.max(brick.w, brick.d);
  return `${brick.color}|${minS}x${maxS}|${brick.isTile ? 'T' : 'B'}`;
}

function getRecommendedCameraForStep(stepId: BuildStepId): BuildSubStep['recommendedCamera'] {
  switch (stepId) {
    case 5: // 浑圆双肩与圆形金牌
    case 6: // 360° 经典朱红项圈
    case 7: // 圆鼓白吻部与外翘颊毛
    case 8: // 大黑圆鼻与上脸颊
    case 9: // 曜黑豆眼与饱满前额
      return 'front';
    default:
      return 'hero';
  }
}

/**
 * 判断某块砖在当前已拼好的网格集合下是否具备真实物理支撑（杜绝凭空悬置拼放）：
 * - y === 0 落地层直接可拼；
 * - 任一颗粒正下方（y - 1）已有已拼砖块，直接可拼；
 * - 任一侧面在同层 y 与已有已拼砖块相邻贴合（外扩悬挑顺着已落位主砖向外延展），可拼。
 */
export function isBrickPhysicallySupported(brick: Brick, placedCells: Set<string>): boolean {
  if (brick.y === 0) return true;
  for (let dx = 0; dx < brick.w; dx++) {
    for (let dz = 0; dz < brick.d; dz++) {
      const cx = brick.x + dx;
      const cz = brick.z + dz;
      if (placedCells.has(`${cx},${brick.y - 1},${cz}`)) return true;
    }
  }
  // 检查同层四邻域是否紧贴已落位主砖（仅用于外扩悬挑唇/手套底等边界砖）
  for (let dx = 0; dx < brick.w; dx++) {
    for (let dz = 0; dz < brick.d; dz++) {
      const cx = brick.x + dx;
      const cz = brick.z + dz;
      if (
        placedCells.has(`${cx + 1},${brick.y},${cz}`) ||
        placedCells.has(`${cx - 1},${brick.y},${cz}`) ||
        placedCells.has(`${cx},${brick.y},${cz + 1}`) ||
        placedCells.has(`${cx},${brick.y},${cz - 1}`)
      ) {
        return true;
      }
    }
  }
  return false;
}

/** 计算当前小节中此刻物理可拼（绝不悬空）的砖块 ID 集合 */
export function computeAttachableGhostIds(
  subStep: BuildSubStep,
  placedBeforeSubStepCells: Set<string>,
  currentPlacedIds: Set<string>,
): Set<string> {
  const placedCells = new Set(placedBeforeSubStepCells);
  for (const b of subStep.bricks) {
    if (!currentPlacedIds.has(b.id)) continue;
    for (let dx = 0; dx < b.w; dx++) {
      for (let dz = 0; dz < b.d; dz++) {
        placedCells.add(`${b.x + dx},${b.y},${b.z + dz}`);
      }
    }
  }

  const attachable = new Set<string>();
  for (const b of subStep.bricks) {
    if (currentPlacedIds.has(b.id)) continue;
    if (isBrickPhysicallySupported(b, placedCells)) {
      attachable.add(b.id);
    }
  }
  return attachable;
}

/**
 * 将 10 个严格自底向上的高度步骤划分为「单层零跨层 + 支撑波次有序」的施工小节：
 * 1. 绝不把两个不同高度 y 的砖块混入同一小节（minY === maxY），杜绝上层虚影飘在未拼下层之上；
 * 2. 层内通过 BFS 计算每块砖的支撑波次（wave 0 = 直接坐落 y - 1，wave 1+ = 依附本层内侧主砖），
 *    保证按顺序或分块拼放时 100% 砖块在落位瞬间均有真实依托，0 凭空悬置！
 */
export function createBuildPlan(blueprint: ModelBlueprint): BuildPlan {
  const MAX_BRICKS_PER_SUBSTEP = 58;

  const subSteps: BuildSubStep[] = [];
  const brickToSubStep = new Map<string, number>();

  // 预建全模各层体素集合，用于精确计算每块砖是否直接坐落在 y - 1 实体上
  const allVoxelKeys = new Set<string>();
  for (const b of blueprint.bricks) {
    for (let dx = 0; dx < b.w; dx++) {
      for (let dz = 0; dz < b.d; dz++) {
        allVoxelKeys.add(`${b.x + dx},${b.y},${b.z + dz}`);
      }
    }
  }

  const hasDirectBelow = (b: Brick): boolean => {
    if (b.y === 0) return true;
    for (let dx = 0; dx < b.w; dx++) {
      for (let dz = 0; dz < b.d; dz++) {
        if (allVoxelKeys.has(`${b.x + dx},${b.y - 1},${b.z + dz}`)) return true;
      }
    }
    return false;
  };

  for (const stepMeta of blueprint.steps) {
    const stepBricks = blueprint.bricks.filter((b) => b.stepId === stepMeta.id);
    if (stepBricks.length === 0) continue;

    const byLayer = new Map<number, Brick[]>();
    for (const b of stepBricks) {
      let arr = byLayer.get(b.y);
      if (!arr) {
        arr = [];
        byLayer.set(b.y, arr);
      }
      arr.push(b);
    }

    const sortedLayers = Array.from(byLayer.keys()).sort((a, b) => a - b);
    const chunks: Array<{ bricks: Brick[]; waveMap: Map<string, number> }> = [];

    for (const y of sortedLayers) {
      const layerBricks = byLayer.get(y)!;

      // 层内水平四邻域 BFS 计算支撑波次（wave 0 -> wave 1 -> ...）
      const cellToId = new Map<string, string>();
      for (const b of layerBricks) {
        for (let dx = 0; dx < b.w; dx++) {
          for (let dz = 0; dz < b.d; dz++) {
            cellToId.set(`${b.x + dx},${b.z + dz}`, b.id);
          }
        }
      }
      const adj = new Map<string, Set<string>>(layerBricks.map((b) => [b.id, new Set()]));
      for (const [ck, id] of cellToId) {
        const [cx, cz] = ck.split(',').map(Number);
        for (const [ox, oz] of [
          [1, 0],
          [-1, 0],
          [0, 1],
          [0, -1],
        ]) {
          const nb = cellToId.get(`${cx + ox},${cz + oz}`);
          if (nb && nb !== id) adj.get(id)!.add(nb);
        }
      }

      const waveMap = new Map<string, number>();
      const queue: string[] = [];
      for (const b of layerBricks) {
        if (hasDirectBelow(b)) {
          waveMap.set(b.id, 0);
          queue.push(b.id);
        }
      }
      while (queue.length > 0) {
        const curr = queue.shift()!;
        const cw = waveMap.get(curr)!;
        for (const nb of adj.get(curr) ?? []) {
          if (!waveMap.has(nb)) {
            waveMap.set(nb, cw + 1);
            queue.push(nb);
          }
        }
      }

      // 排序：支撑波次升序 -> 大砖优先 -> 由内向外（紧靠中心先铺，外沿收边后铺）
      const sortedLayerBricks = [...layerBricks].sort((a, b) => {
        const wa = waveMap.get(a.id) ?? 99;
        const wb = waveMap.get(b.id) ?? 99;
        if (wa !== wb) return wa - wb;
        const areaDiff = b.w * b.d - a.w * a.d;
        if (areaDiff !== 0) return areaDiff;
        const da = Math.hypot(a.x + a.w * 0.5 - NEMO_CX, a.z + a.d * 0.5 - NEMO_CZ);
        const db = Math.hypot(b.x + b.w * 0.5 - NEMO_CX, b.z + b.d * 0.5 - NEMO_CZ);
        if (Math.abs(da - db) > 0.01) return da - db;
        return a.z !== b.z ? a.z - b.z : a.x - b.x;
      });

      if (sortedLayerBricks.length <= MAX_BRICKS_PER_SUBSTEP) {
        chunks.push({ bricks: sortedLayerBricks, waveMap });
      } else {
        const batchCount = Math.ceil(sortedLayerBricks.length / MAX_BRICKS_PER_SUBSTEP);
        const batchSize = Math.ceil(sortedLayerBricks.length / batchCount);
        for (let i = 0; i < sortedLayerBricks.length; i += batchSize) {
          chunks.push({
            bricks: sortedLayerBricks.slice(i, i + batchSize),
            waveMap,
          });
        }
      }
    }

    const partTotalInStep = chunks.length;
    const recommendedCamera = getRecommendedCameraForStep(stepMeta.id);

    chunks.forEach(({ bricks: chunkBricks, waveMap }, idxInStep) => {
      const globalIndex = subSteps.length;
      const layerY = chunkBricks[0].y;

      const groupMap = new Map<string, TrayPartGroup>();

      for (const b of chunkBricks) {
        brickToSubStep.set(b.id, globalIndex);

        const key = getPartGroupKey(b);
        const wv = waveMap.get(b.id) ?? 0;
        let group = groupMap.get(key);
        if (!group) {
          group = {
            key,
            color: b.color,
            w: Math.min(b.w, b.d),
            d: Math.max(b.w, b.d),
            isTile: b.isTile,
            brickIds: [],
            minSupportWave: wv,
          };
          groupMap.set(key, group);
        }
        group.brickIds.push(b.id);
        if (wv < group.minSupportWave) group.minSupportWave = wv;
      }

      // 托盘排序：直接坐落下层的稳固大砖靠左，1×1 细小收边砖靠右
      const trayGroups = Array.from(groupMap.values()).sort((a, b) => {
        if (a.minSupportWave !== b.minSupportWave) return a.minSupportWave - b.minSupportWave;
        const areaDiff = b.w * b.d - a.w * a.d;
        if (areaDiff !== 0) return areaDiff;
        return b.brickIds.length - a.brickIds.length;
      });

      subSteps.push({
        index: globalIndex,
        stepId: stepMeta.id,
        stepTitle: stepMeta.title,
        stepSubtitle: stepMeta.subtitle,
        partIndexInStep: idxInStep + 1,
        partTotalInStep,
        minY: layerY,
        maxY: layerY,
        bricks: chunkBricks,
        trayGroups,
        recommendedCamera,
      });
    });
  }

  return {
    totalBricks: blueprint.bricks.length,
    subSteps,
    brickToSubStep,
  };
}
