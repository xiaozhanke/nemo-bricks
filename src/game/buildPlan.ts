import type { Brick, BrickColorId, BuildStepId, ModelBlueprint } from '../model/types.ts';

/** 托盘内聚合的一组同色同规格零件 */
export interface TrayPartGroup {
  key: string;
  color: BrickColorId;
  w: number;
  d: number;
  isTile: boolean;
  brickIds: string[];
}

/** 单个可交互施工小节 */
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
    case 2: // 核心骨架与小骨头
    case 4: // 奶霜大圆肚皮
    case 7: // 前凸奶白圆吻部
    case 8: // 大黑圆鼻与水灵豆眼
    case 10: // 红项圈与圆形金牌
      return 'front';
    default:
      return 'hero';
  }
}

/**
 * 将 10 个典藏语义大步按网格高度层 y 划分为视野干净、单调零悬空的施工小节
 */
export function createBuildPlan(blueprint: ModelBlueprint): BuildPlan {
  const MAX_BRICKS_PER_SUBSTEP = 58;
  const TARGET_MERGE_LIMIT = 46;

  const subSteps: BuildSubStep[] = [];
  const brickToSubStep = new Map<string, number>();

  for (const stepMeta of blueprint.steps) {
    const stepBricks = blueprint.bricks
      .filter((b) => b.stepId === stepMeta.id)
      .sort((a, b) => {
        if (a.y !== b.y) return a.y - b.y;
        if (a.z !== b.z) return a.z - b.z;
        return a.x - b.x;
      });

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
    const chunks: Brick[][] = [];
    let currentChunk: Brick[] = [];

    for (const y of sortedLayers) {
      const layerBricks = byLayer.get(y)!;

      if (layerBricks.length > MAX_BRICKS_PER_SUBSTEP) {
        if (currentChunk.length > 0) {
          chunks.push(currentChunk);
          currentChunk = [];
        }
        const batchCount = Math.ceil(layerBricks.length / MAX_BRICKS_PER_SUBSTEP);
        const batchSize = Math.ceil(layerBricks.length / batchCount);
        for (let i = 0; i < layerBricks.length; i += batchSize) {
          chunks.push(layerBricks.slice(i, i + batchSize));
        }
        continue;
      }

      if (
        currentChunk.length > 0 &&
        currentChunk.length + layerBricks.length > TARGET_MERGE_LIMIT
      ) {
        chunks.push(currentChunk);
        currentChunk = [];
      }
      currentChunk.push(...layerBricks);
    }

    if (currentChunk.length > 0) {
      if (
        chunks.length > 0 &&
        currentChunk.length <= 6 &&
        chunks[chunks.length - 1].length + currentChunk.length <= 40
      ) {
        chunks[chunks.length - 1].push(...currentChunk);
      } else {
        chunks.push(currentChunk);
      }
    }

    const partTotalInStep = chunks.length;
    const recommendedCamera = getRecommendedCameraForStep(stepMeta.id);

    chunks.forEach((chunkBricks, idxInStep) => {
      const globalIndex = subSteps.length;
      let minY = Infinity;
      let maxY = -Infinity;

      const groupMap = new Map<string, TrayPartGroup>();

      for (const b of chunkBricks) {
        brickToSubStep.set(b.id, globalIndex);
        if (b.y < minY) minY = b.y;
        if (b.y > maxY) maxY = b.y;

        const key = getPartGroupKey(b);
        let group = groupMap.get(key);
        if (!group) {
          group = {
            key,
            color: b.color,
            w: Math.min(b.w, b.d),
            d: Math.max(b.w, b.d),
            isTile: b.isTile,
            brickIds: [],
          };
          groupMap.set(key, group);
        }
        group.brickIds.push(b.id);
      }

      const trayGroups = Array.from(groupMap.values()).sort((a, b) => {
        if (b.brickIds.length !== a.brickIds.length) {
          return b.brickIds.length - a.brickIds.length;
        }
        return b.w * b.d - a.w * a.d;
      });

      subSteps.push({
        index: globalIndex,
        stepId: stepMeta.id,
        stepTitle: stepMeta.title,
        stepSubtitle: stepMeta.subtitle,
        partIndexInStep: idxInStep + 1,
        partTotalInStep,
        minY,
        maxY,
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
