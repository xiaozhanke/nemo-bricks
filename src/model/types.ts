/** 尼莫积木色板颜色键值（典藏旗舰级纯本体 + 胸腔小骨头 + 360° 完整红项圈金牌） */
export type BrickColorId =
  | 'fur_orange'       // 暖金柯基橘（主毛色、耳背、连贯后背与短尾）
  | 'fur_orange_deep'  // 烘焙暖深橘（脚底落地阴影）
  | 'fur_white'        // 奶霜柔白（额头白条、前凸嘴套、大圆肚皮、白手套、耳内白绒边）
  | 'ear_pink'         // 柔雾耳粉（统一纯净的立体深凹耳窝内壁）
  | 'collar_red'       // 经典朱红（360° 完整闭合红项圈）
  | 'medal_gold'       // 珠光亮金（胸前 6×6 圆形 nemo 铭牌外圈与亮面）
  | 'medal_gold_deep'  // 古铜暗金（铭牌中央凹刻浮雕质感）
  | 'nose_black'       // 亮黑圆鼻（6×4 倒三角圆润高光大鼻头）
  | 'eye_dark'         // 曜黑亮瞳（4×5 削角曲面平嵌圆润大眼）
  | 'eye_glint'        // 星芒眼神光（被黑瞳完整包裹的单格高光纯白）
  | 'mouth_shadow'     // 柔浅暖褐（干净轻盈的人中与微笑 ω 唇弧）
  | 'core_gray'        // 暖核桃结构棕（内部贯通承重骨架与温润托台）
  | 'bone_white'       // 象牙骨白（胸腔内藏大号 3D 积木小骨头彩蛋）
  | 'bone_cream';      // 骨节暖乳白（小骨头立体圆弧阴影层）

/** 语义拼搭步骤编号（1~10：典藏级尼莫本体与经典红项圈金牌） */
export type BuildStepId = 1 | 2 | 3 | 4 | 5 | 6 | 7 | 8 | 9 | 10;

/** 单个网格体素定义 */
export interface VoxelCell {
  x: number;
  y: number;
  z: number;
  color: BrickColorId;
  stepId: BuildStepId;
  /** 是否使用顶部无凸点的光面平砖（Tile）表现平滑细节 */
  isTile?: boolean;
  /** 是否禁止与邻居合并（保留独立特征砖缝） */
  noMerge?: boolean;
}

/** 合并后的标准积木砖块 */
export interface Brick {
  id: string;
  x: number;
  y: number;
  z: number;
  w: number;
  d: number;
  color: BrickColorId;
  stepId: BuildStepId;
  isTile: boolean;
}

/** 拼搭步骤元信息 */
export interface BuildStepMeta {
  id: BuildStepId;
  title: string;
  subtitle: string;
  storyNote?: string;
  explodeDir: [number, number, number];
  /** 若配置偏移，则该步作为独立悬浮子装配体拼装，完工后自动滑入扣紧 */
  subAssemblyOffset?: [number, number, number];
  brickCount: number;
  voxelCount: number;
}

/** 蓝图结构校验报告 */
export interface BlueprintValidation {
  valid: boolean;
  overlapCount: number;
  disconnectedBrickIds: string[];
  totalVoxels: number;
  totalBricks: number;
  sizeHistogram: Record<string, number>;
  colorHistogram: Record<BrickColorId, number>;
}

/** 完整的尼莫 3D 积木蓝图 */
export interface ModelBlueprint {
  name: string;
  studSize: number;
  brickHeight: number;
  center: [number, number, number];
  bounds: {
    minX: number;
    maxX: number;
    minY: number;
    maxY: number;
    minZ: number;
    maxZ: number;
  };
  steps: BuildStepMeta[];
  bricks: Brick[];
  validation: BlueprintValidation;
}
