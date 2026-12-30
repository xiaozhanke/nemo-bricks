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
 * 精准取色自官方《猛兽派对》尼莫渲染图与局部特写的 ABS 积木物理色板（14 色）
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
}

/** 严格按高度层（y = 0..79）自底向上逐层咬合的 10 步拼搭顺序（零悬空、100% 砖块级对称） */
export const STEP_DEFINITIONS: StepDefinition[] = [
  {
    id: 1,
    title: '稳固橘色小短腿',
    subtitle: '双腿墩实落地，稳稳托起整个身体（y = 0~4）',
    storyNote: '一步一站稳，胖嘟嘟的尼莫准备登场',
    explodeDir: [0, -2.0, 0.2],
  },
  {
    id: 2,
    title: '下腹底盘与小尾尖',
    subtitle: '裆底合拢、承重底盘、臀后小圆尾与白手套底缘（y = 5~12）',
    storyNote: '圆滚滚的底盘与小尾尖稳稳衔接',
    explodeDir: [0, -1.3, -0.5],
  },
  {
    id: 3,
    title: '奶白肚底与白手套',
    subtitle: '饱满下腹奶白肚皮、圆胖白手套与粉嫩小指肚（y = 13~20）',
    storyNote: '套上软萌白手套，随时准备开派对',
    explodeDir: [0, -0.8, 0.8],
  },
  {
    id: 4,
    title: '圆滚滚躯干与双臂',
    subtitle: '梨形暖橘后背、大片奶霜大圆肚与抱肚圆胖双臂（y = 21~35）',
    storyNote: '软乎乎的大圆肚皮与暖橘双臂成形',
    explodeDir: [0, -0.2, 0.5],
  },
  {
    id: 5,
    title: '浑圆双肩与圆形金牌',
    subtitle: '连续圆拱收肩与胸前 8×9 正圆浮雕珠光金 nemo 牌（y = 36~44）',
    storyNote: '亮闪闪的正圆 nemo 金牌挂上胸前',
    explodeDir: [0, 0.4, 1.2],
  },
  {
    id: 6,
    title: '360° 经典朱红项圈',
    subtitle: '紧贴颈沟严丝合缝包裹的 2 层朱红项圈与挂扣（y = 45~46）',
    storyNote: '扣紧标志性朱红项圈，皇家柯基认证',
    explodeDir: [0, 0.9, 1.4],
  },
  {
    id: 7,
    title: '圆鼓白吻部与外翘颊毛',
    subtitle: '独立圆下巴、立体 ω 微笑唇弧与蓬松外翘三角颊毛（y = 47~54）',
    storyNote: '两撮蓬松外翘腮毛与憨笑嘴套初现神韵',
    explodeDir: [0, 1.3, 1.0],
  },
  {
    id: 8,
    title: '大黑圆鼻与上脸颊',
    subtitle: '8×6 贴合圆角倒三角亮黑圆鼻与饱满上脸颊（y = 55~60）',
    storyNote: '亮晶晶的大黑圆鼻稳稳落位',
    explodeDir: [0, 1.8, 1.4],
  },
  {
    id: 9,
    title: '曜黑豆眼与饱满前额',
    subtitle: '竖椭圆亮黑豆眼、右上眼神光、额头白条与耳基（y = 61~70）',
    storyNote: '点亮清澈眼神光，呆萌无辜的尼莫活过来了',
    explodeDir: [0, 2.3, 0.8],
  },
  {
    id: 10,
    title: '圆润头顶与柯基大立耳',
    subtitle: '收窄圆润头顶、微拱圆钝双立耳与柔粉深凹耳窝（y = 71~79）',
    storyNote: '竖起两只圆润大耳朵，尼莫正式完工！',
    explodeDir: [0, 3.0, 0.2],
  },
];
