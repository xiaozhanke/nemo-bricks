import type { BrickColorId, BuildStepId } from './types.ts';

export interface BrickMaterialSpec {
  id: BrickColorId;
  label: string;
  hex: string;
  roughness: number;
  clearcoat: number;
  clearcoatRoughness: number;
  metalness?: number;
}

/**
 * 精准取色自官方《猛兽派对》尼莫渲染图与局部特写的 ABS 积木物理色板
 */
export const BRICK_PALETTE: Record<BrickColorId, BrickMaterialSpec> = {
  fur_orange: {
    id: 'fur_orange',
    label: '暖金柯基橘',
    hex: '#E78323',
    roughness: 0.26,
    clearcoat: 0.34,
    clearcoatRoughness: 0.22,
  },
  fur_orange_deep: {
    id: 'fur_orange_deep',
    label: '烘焙深橘',
    hex: '#C46414',
    roughness: 0.29,
    clearcoat: 0.28,
    clearcoatRoughness: 0.26,
  },
  fur_white: {
    id: 'fur_white',
    label: '奶霜柔白',
    hex: '#FAF7F1',
    roughness: 0.23,
    clearcoat: 0.36,
    clearcoatRoughness: 0.2,
  },
  ear_pink: {
    id: 'ear_pink',
    label: '柔雾耳粉',
    hex: '#ECC0B5',
    roughness: 0.28,
    clearcoat: 0.22,
    clearcoatRoughness: 0.26,
  },
  collar_red: {
    id: 'collar_red',
    label: '项圈朱红',
    hex: '#C82226',
    roughness: 0.22,
    clearcoat: 0.48,
    clearcoatRoughness: 0.16,
  },
  medal_gold: {
    id: 'medal_gold',
    label: '铭牌珠光金',
    hex: '#EBB934',
    roughness: 0.19,
    clearcoat: 0.72,
    clearcoatRoughness: 0.12,
    metalness: 0.54,
  },
  medal_gold_deep: {
    id: 'medal_gold_deep',
    label: '刻纹古铜金',
    hex: '#BD8616',
    roughness: 0.26,
    clearcoat: 0.52,
    clearcoatRoughness: 0.18,
    metalness: 0.46,
  },
  nose_black: {
    id: 'nose_black',
    label: '亮黑圆鼻',
    hex: '#191A1F',
    roughness: 0.11,
    clearcoat: 0.9,
    clearcoatRoughness: 0.06,
    metalness: 0.06,
  },
  eye_dark: {
    id: 'eye_dark',
    label: '曜黑亮瞳',
    hex: '#111216',
    roughness: 0.04,
    clearcoat: 1.0,
    clearcoatRoughness: 0.02,
    metalness: 0.14,
  },
  eye_glint: {
    id: 'eye_glint',
    label: '清透眼神光',
    hex: '#F6F9FF',
    roughness: 0.05,
    clearcoat: 1.0,
    clearcoatRoughness: 0.02,
  },
  mouth_shadow: {
    id: 'mouth_shadow',
    label: '嘴缝柔影灰',
    hex: '#CCC2B4',
    roughness: 0.34,
    clearcoat: 0.16,
    clearcoatRoughness: 0.3,
  },
  core_gray: {
    id: 'core_gray',
    label: '暖核桃结构棕',
    hex: '#8B6F5C',
    roughness: 0.36,
    clearcoat: 0.18,
    clearcoatRoughness: 0.3,
  },
  bone_white: {
    id: 'bone_white',
    label: '彩蛋小骨白',
    hex: '#FFFDF7',
    roughness: 0.19,
    clearcoat: 0.46,
    clearcoatRoughness: 0.16,
  },
  bone_cream: {
    id: 'bone_cream',
    label: '骨节暖乳白',
    hex: '#EDE2CC',
    roughness: 0.26,
    clearcoat: 0.3,
    clearcoatRoughness: 0.22,
  },
};

export interface StepDefinition {
  id: BuildStepId;
  title: string;
  subtitle: string;
  storyNote?: string;
  explodeDir: [number, number, number];
  subAssemblyOffset?: [number, number, number];
}

/** 10 步典藏语义组装顺序（自底向上、零悬空、100% 砖块级镜像对称） */
export const STEP_DEFINITIONS: StepDefinition[] = [
  {
    id: 1,
    title: '稳固橘色小短腿',
    subtitle: '左右对称墩实落地的柯基圆胖小短腿',
    storyNote: '一步一站稳，胖嘟嘟的尼莫准备登场',
    explodeDir: [0, -2.0, 0.3],
  },
  {
    id: 2,
    title: '核心骨架与小骨头',
    subtitle: '承重十字支架与藏在胸腔里的大号 3D 积木小骨头',
    storyNote: '把一根最爱的小骨头悄悄藏进尼莫肚子里',
    explodeDir: [0, 0, -0.4],
  },
  {
    id: 3,
    title: '橘色躯干与短尾尖',
    subtitle: '饱满梨形暖橘背壳、光滑后颈与臀后极短小圆尾',
    storyNote: '圆滚滚的柯基后背与藏不住的小尾尖',
    explodeDir: [0, -0.4, -1.6],
  },
  {
    id: 4,
    title: '奶霜大圆肚皮',
    subtitle: '正面丝滑圆弧嵌合的大片倒卵形奶白肚皮与白喉',
    storyNote: '软乎乎的大白肚皮拼上，柯基的萌感瞬间出来',
    explodeDir: [0, -0.3, 2.8],
  },
  {
    id: 5,
    title: '垂落双臂与白手套',
    subtitle: '橘色圆胖小臂与末端无分指白色小手套',
    storyNote: '套上软萌白手套，随时准备开派对',
    explodeDir: [0, 0.2, 1.4],
    subAssemblyOffset: [0, 2.5, 8.5],
  },
  {
    id: 6,
    title: '柯基圆头与外翘颊毛',
    subtitle: '高精曲面大圆头颅、额头白竖条与蓬松外翘腮毛',
    storyNote: '标志性的两撮蓬松外翘腮毛，一眼认出是尼莫',
    explodeDir: [0, 1.8, -0.4],
  },
  {
    id: 7,
    title: '前凸奶白圆吻部',
    subtitle: '饱满左右双嘴囊与温柔微翘的 ω 微笑唇弧',
    storyNote: '奶呼呼的小嘴套支棱起来，憨笑神韵初现',
    explodeDir: [0, 0.5, 3.6],
  },
  {
    id: 8,
    title: '大黑圆鼻与曜黑豆眼',
    subtitle: '8×6 贴合圆角倒三角亮黑圆鼻与圆润高光曜黑豆眼',
    storyNote: '点亮清澈眼神光，呆萌无辜的尼莫瞬间活过来了',
    explodeDir: [0, 0.8, 4.4],
  },
  {
    id: 9,
    title: '圆润微外撇大立耳',
    subtitle: '微外撇柯基圆钝大耳、奶白绒边与纯净深凹柔粉耳窝',
    storyNote: '竖起两只圆润大耳朵，听见派对开场铃声',
    explodeDir: [0, 3.2, 0.2],
  },
  {
    id: 10,
    title: '红项圈与圆形金牌',
    subtitle: '紧贴颈沟的 360° 无缝朱红项圈与正圆珠光金 nemo 牌',
    storyNote: '戴上专属红项圈与圆金牌，皇家柯基正式认证',
    explodeDir: [0, 0.5, 3.8],
    subAssemblyOffset: [0, 1.2, 9.0],
  },
];
