import { BRICK_PALETTE } from '../model/palette.ts';
import type { Brick, BrickColorId, ModelBlueprint } from '../model/types.ts';
import { getPartGroupKey } from './buildPlan.ts';

/** 单块砖在 3D Knolling 分类堆叠态下的目标姿态 */
export interface KnollingBrickPose {
  brickId: string;
  groupKey: string;
  x: number;
  y: number;
  z: number;
  rotateY: number;
  stagger: number;
}

/** 单个分类堆叠分组（同颜色 + 同规格 + 同平砖标记） */
export interface KnollingGroup {
  key: string;
  color: BrickColorId;
  colorLabel: string;
  shortSide: number;
  longSide: number;
  isTile: boolean;
  count: number;
  brickIds: string[];
  center: [number, number, number];
  footprintW: number;
  footprintD: number;
  height: number;
}

export interface KnollingLayout {
  totalBricks: number;
  groups: KnollingGroup[];
  colorSummaries: Array<{
    color: BrickColorId;
    label: string;
    hex: string;
    totalCount: number;
    groups: KnollingGroup[];
  }>;
  posesByBrickId: Map<string, KnollingBrickPose>;
  bounds: {
    width: number;
    depth: number;
    maxHeight: number;
  };
}

/** 暖金柯基橘 → 奶霜柔白 → 柔雾耳粉 → 项圈朱红 → 珠光金牌 → 黑鼻亮瞳 → 暖核桃骨架与小骨头（14 色） */
const COLOR_DISPLAY_ORDER: BrickColorId[] = [
  'fur_orange',
  'fur_orange_deep',
  'fur_white',
  'ear_pink',
  'collar_red',
  'medal_gold',
  'medal_gold_deep',
  'nose_black',
  'eye_dark',
  'eye_glint',
  'mouth_shadow',
  'core_gray',
  'bone_white',
  'bone_cream',
];

const MAX_STACK_LAYERS = 24;
const INTRA_COL_GAP = 0.28;
const GROUP_GAP_X = 2.6;
const ROW_GAP_Z = 3.2;
const MAX_ROW_WIDTH = 82.0;

/**
 * 计算 4,107 块尼莫积木的 3D Knolling 分类堆叠布局：
 * - 同颜色同规格自动统一长边沿 X 轴对齐（rotateY = 0 或 π/2），零穿模；
 * - 超过 24 层的海量橘色/白色规格自动折列成紧凑柱阵；
 * - 按色系流式排版并居中至展示台原点 (0, 0)。
 */
export function createKnollingLayout(blueprint: ModelBlueprint): KnollingLayout {
  const { bricks, studSize, brickHeight } = blueprint;

  const rawMap = new Map<string, Brick[]>();
  for (const brick of bricks) {
    const key = getPartGroupKey(brick);
    let list = rawMap.get(key);
    if (!list) {
      list = [];
      rawMap.set(key, list);
    }
    list.push(brick);
  }

  const colorOrderIndex = new Map<BrickColorId, number>(
    COLOR_DISPLAY_ORDER.map((c, idx) => [c, idx]),
  );

  const sortedEntries = Array.from(rawMap.entries()).sort((a, b) => {
    const ba = a[1][0];
    const bb = b[1][0];
    const ca = colorOrderIndex.get(ba.color) ?? 99;
    const cb = colorOrderIndex.get(bb.color) ?? 99;
    if (ca !== cb) return ca - cb;
    if (b[1].length !== a[1].length) return b[1].length - a[1].length;
    const areaA = ba.w * ba.d;
    const areaB = bb.w * bb.d;
    if (areaB !== areaA) return areaB - areaA;
    return a[0].localeCompare(b[0]);
  });

  interface DraftGroup {
    key: string;
    color: BrickColorId;
    shortSide: number;
    longSide: number;
    isTile: boolean;
    bricks: Brick[];
    unitW: number;
    unitD: number;
    gridCols: number;
    gridRows: number;
    stackLayers: number;
    footprintW: number;
    footprintD: number;
    height: number;
  }

  const drafts: DraftGroup[] = sortedEntries.map(([key, list]) => {
    const sample = list[0];
    const shortSide = Math.min(sample.w, sample.d);
    const longSide = Math.max(sample.w, sample.d);
    const unitW = longSide * studSize;
    const unitD = shortSide * studSize;

    const totalColumns = Math.ceil(list.length / MAX_STACK_LAYERS);
    const gridCols = Math.ceil(Math.sqrt(totalColumns * (unitD / unitW) * 1.15));
    const safeGridCols = Math.max(1, Math.min(totalColumns, gridCols));
    const gridRows = Math.ceil(totalColumns / safeGridCols);
    const stackLayers = Math.min(list.length, MAX_STACK_LAYERS);

    const footprintW = safeGridCols * unitW + (safeGridCols - 1) * INTRA_COL_GAP;
    const footprintD = gridRows * unitD + (gridRows - 1) * INTRA_COL_GAP;
    const height = stackLayers * brickHeight;

    return {
      key,
      color: sample.color,
      shortSide,
      longSide,
      isTile: sample.isTile,
      bricks: list,
      unitW,
      unitD,
      gridCols: safeGridCols,
      gridRows,
      stackLayers,
      footprintW,
      footprintD,
      height,
    };
  });

  interface PlacedShelfRow {
    items: Array<{ draft: DraftGroup; localX: number }>;
    rowWidth: number;
    rowDepth: number;
  }

  const rows: PlacedShelfRow[] = [];
  let currItems: Array<{ draft: DraftGroup; localX: number }> = [];
  let cursorX = 0;
  let currRowDepth = 0;

  for (const draft of drafts) {
    const neededW = currItems.length === 0 ? draft.footprintW : GROUP_GAP_X + draft.footprintW;
    if (currItems.length > 0 && cursorX + neededW > MAX_ROW_WIDTH) {
      rows.push({ items: currItems, rowWidth: cursorX, rowDepth: currRowDepth });
      currItems = [];
      cursorX = 0;
      currRowDepth = 0;
    }
    const startX = currItems.length === 0 ? 0 : cursorX + GROUP_GAP_X;
    currItems.push({ draft, localX: startX });
    cursorX = startX + draft.footprintW;
    currRowDepth = Math.max(currRowDepth, draft.footprintD);
  }
  if (currItems.length > 0) {
    rows.push({ items: currItems, rowWidth: cursorX, rowDepth: currRowDepth });
  }

  const totalDepth =
    rows.reduce((sum, r) => sum + r.rowDepth, 0) + Math.max(0, rows.length - 1) * ROW_GAP_Z;
  let maxRowW = 0;
  let maxHeight = 0;

  const groups: KnollingGroup[] = [];
  const posesByBrickId = new Map<string, KnollingBrickPose>();

  let cursorZ = -totalDepth * 0.5;
  let globalGroupIdx = 0;
  const totalGroups = Math.max(drafts.length - 1, 1);

  for (const row of rows) {
    maxRowW = Math.max(maxRowW, row.rowWidth);
    const rowStartX = -row.rowWidth * 0.5;
    const rowCenterZ = cursorZ + row.rowDepth * 0.5;

    for (const { draft, localX } of row.items) {
      const groupMinX = rowStartX + localX;
      const groupMinZ = rowCenterZ - draft.footprintD * 0.5;
      const groupCenterX = groupMinX + draft.footprintW * 0.5;
      const groupCenterZ = rowCenterZ;
      maxHeight = Math.max(maxHeight, draft.height);

      const groupStaggerBase = (globalGroupIdx / totalGroups) * 0.34;
      globalGroupIdx++;

      draft.bricks.forEach((brick, idx) => {
        const colIdx = Math.floor(idx / MAX_STACK_LAYERS);
        const layerIdx = idx % MAX_STACK_LAYERS;

        const cX = colIdx % draft.gridCols;
        const cZ = Math.floor(colIdx / draft.gridCols);

        const worldX = groupMinX + cX * (draft.unitW + INTRA_COL_GAP) + draft.unitW * 0.5;
        const worldY = layerIdx * brickHeight;
        const worldZ = groupMinZ + cZ * (draft.unitD + INTRA_COL_GAP) + draft.unitD * 0.5;

        const rotateY = brick.d > brick.w ? Math.PI * 0.5 : 0;
        const layerStagger = (layerIdx / MAX_STACK_LAYERS) * 0.14;

        posesByBrickId.set(brick.id, {
          brickId: brick.id,
          groupKey: draft.key,
          x: worldX,
          y: worldY,
          z: worldZ,
          rotateY,
          stagger: Math.min(0.48, groupStaggerBase + layerStagger),
        });
      });

      groups.push({
        key: draft.key,
        color: draft.color,
        colorLabel: BRICK_PALETTE[draft.color].label,
        shortSide: draft.shortSide,
        longSide: draft.longSide,
        isTile: draft.isTile,
        count: draft.bricks.length,
        brickIds: draft.bricks.map((b) => b.id),
        center: [groupCenterX, draft.height * 0.5, groupCenterZ],
        footprintW: draft.footprintW,
        footprintD: draft.footprintD,
        height: draft.height,
      });
    }

    cursorZ += row.rowDepth + ROW_GAP_Z;
  }

  const colorSummaryMap = new Map<
    BrickColorId,
    {
      color: BrickColorId;
      label: string;
      hex: string;
      totalCount: number;
      groups: KnollingGroup[];
    }
  >();

  for (const g of groups) {
    let summary = colorSummaryMap.get(g.color);
    if (!summary) {
      summary = {
        color: g.color,
        label: BRICK_PALETTE[g.color].label,
        hex: BRICK_PALETTE[g.color].hex,
        totalCount: 0,
        groups: [],
      };
      colorSummaryMap.set(g.color, summary);
    }
    summary.totalCount += g.count;
    summary.groups.push(g);
  }

  return {
    totalBricks: bricks.length,
    groups,
    colorSummaries: Array.from(colorSummaryMap.values()),
    posesByBrickId,
    bounds: {
      width: maxRowW,
      depth: totalDepth,
      maxHeight,
    },
  };
}
