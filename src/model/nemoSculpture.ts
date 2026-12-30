import type { BrickColorId, BuildStepId, VoxelCell } from './types.ts';

/**
 * 80 层手办级超清分辨率《猛兽派对》尼莫 3D 积木雕塑网格常量
 * 严格对齐正视 / 3/4 侧视 / 背视三视图正交基准（Orthographic Turnaround）：
 * - 偶数宽度对称中轴 NEMO_CX = 29.5（MIRROR_SUM = 59），总高 80 层（y = 0..79，物理高 64.0 × 含臂宽 42.0 ≈ 1.52:1）
 * - 核心造型特点：
 *   1. 「上窄圆顶 + 饱满前额穹顶 + 下宽尖翘三角颊毛」钻石萌梨形大头颅 + 背后颈顶锐利奶白倒 V 三角
 *   2. 紧凑矮萌圆润柯基大立耳（y = 64..79，窄耳距、圆拱宽润耳尖、柔和厚橘耳廓、饱满深凹柔粉耳窝）
 *   3. 平整竖直圆润曜黑豆眼 + 同向右上光源 1 格清透眼神光（四面黑瞳完整包裹，同向不斗鸡眼）
 *   4. 极大圆鼓面包团白吻部 + 贴合圆润 8×6 倒三角黑鼻 + 立体 3D 凹雕人中与 ω 微笑唇弧 + 独立圆下巴
 *   5. 极大圆蛋奶白肚皮（占正面 85% 宽并绕过裆底延伸至背面两腿间）+ 连续圆拱收背弧线 + 极短圆腿 + 背面低位小圆尾尖
 *   6. 清晰圆肩收口 + 弧形垂抱双臂 + 内扣圆胖握拳白手套（内侧指尖点缀粉嫩小指肚）
 *   7. 纤细 2 层 360° 无缝朱红项圈 + 8×9 真圆浮雕珠光金 nemo 牌 + 胸腔大号 3D 积木小骨头彩蛋
 */
export const STUD_SIZE = 1.0;
export const BRICK_HEIGHT = 0.8;

export const NEMO_CX = 29.5;
export const NEMO_CZ = 29.5;

export const MODEL_CENTER_X = 30.0;
export const MODEL_CENTER_Z = 30.0;

/** 同向光源眼神光所在层（非镜像对称，供校验脚本豁免单向受光行） */
export const EYE_GLINT_Y = 64;

/** 严格自底向上的 10 步高度层映射（保证零跨层悬空、零悬浮子装配） */
export function getStepIdForLayerY(y: number): BuildStepId {
  if (y <= 4) return 1;
  if (y <= 12) return 2;
  if (y <= 20) return 3;
  if (y <= 35) return 4;
  if (y <= 44) return 5;
  if (y <= 46) return 6;
  if (y <= 54) return 7;
  if (y <= 60) return 8;
  if (y <= 70) return 9;
  return 10;
}

function keyOf(x: number, y: number, z: number): string {
  return `${x},${y},${z}`;
}

/** 饱满水滴蛋形躯干与瘦圆颈核水平截面（y = 4..46） */
function getTorsoRadii(y: number): { rx: number; rz: number; zCenter: number } {
  let rx: number;
  let rz: number;
  if (y <= 18) {
    // 圆滚滚蛋底迅速膨胀至饱满大圆肚（y = 4..18）
    const u = (y - 4) / 14;
    const bulge = Math.sin(u * Math.PI * 0.5);
    rx = 10.6 + bulge * 3.85; // 10.6 -> 14.45
    rz = 9.8 + bulge * 3.75;  // 9.8 -> 13.55
  } else if (y <= 44) {
    // 26 层连续圆拱蛋形收肩收背（幂次曲线避免顶部斜率归零，彻底消除脖子正下方后背笔直断崖！）
    const u = (y - 18) / 26;
    const taper = Math.pow(u, 1.55);
    rx = 14.45 - taper * 6.05; // 14.45 -> 8.40，持续圆润斜收至颈底
    rz = 13.55 - taper * 5.65; // 13.55 -> 7.90，后背一路平滑圆弧流进红项圈！
  } else {
    // 2 层纤细紧凑颈核（y = 45..46），外侧由 2 格厚 360° 朱红项圈严丝合缝包裹
    rx = 7.45;
    rz = 7.05;
  }

  const t = Math.max(0, Math.min(1, (y - 4) / 40));
  // 肚皮中下部圆润前鼓，上背自然前倾收顺至颈中心
  const zCenter = y >= 45 ? NEMO_CZ + 0.3 : NEMO_CZ + 0.3 + Math.sin(t * Math.PI) * 0.65;
  return { rx, rz, zCenter };
}

/** 双极短圆胖小短腿实体域（y = 0..10，仅露出底部约 7 层，极短萌圆润！） */
function isInsideLeg(x: number, y: number, z: number): boolean {
  if (y < 0 || y > 10) return false;
  const legCentersX = [23.0, 36.0]; // 紧实间距 13 格
  const legZ = NEMO_CZ + 0.35;
  const rx =
    y === 0 ? 4.45 :
    y === 1 ? 5.05 :
    y === 2 ? 5.45 :
    y === 3 ? 5.75 :
    6.0;
  const rz =
    y === 0 ? 4.95 :
    y === 1 ? 5.55 :
    y === 2 ? 6.0 :
    y === 3 ? 6.35 :
    6.6;

  for (const lx of legCentersX) {
    const dx = (x - lx) / rx;
    const dz = (z - legZ) / rz;
    if (dx * dx + dz * dz <= 1.0) return true;
  }
  return false;
}

/** 饱满圆蛋梨形躯干实体域（y = 4..46） */
function isInsideTorso(x: number, y: number, z: number): boolean {
  if (y < 4 || y > 46) return false;
  // 极矮柔和裆弧（y = 4 中央留 2 格圆弧微拱，贴合参考图超低圆肚底！）
  if (y === 4 && Math.abs(x - NEMO_CX) <= 1.55) return false;

  const { rx, rz, zCenter } = getTorsoRadii(y);
  const dx = (x - NEMO_CX) / rx;
  const dz = (z - zCenter) / rz;
  const bottomScale = y === 4 ? 0.87 : y === 5 ? 0.94 : y === 6 ? 0.98 : 1.0;
  return (dx / bottomScale) ** 2 + (dz / bottomScale) ** 2 <= 1.0;
}

/**
 * 钻石萌梨形大头颅核心实体域（y = 47..72）
 * 严格还原三视图特征：
 * - 头顶上半球（y = 58..72）明显收窄成圆润小圆顶，为两只饱满水滴大耳留出紧密贴合的斜坡
 * - 下半脸（y = 49..60）左右拉出标志性锐利外翘三角颊毛（最高尖点在 y = 53..55，半宽达 17.6 格！）
 */
function isInsideHead(x: number, y: number, z: number): boolean {
  if (y < 47 || y > 72) return false;
  const headCy = 58.6;
  const headCz = NEMO_CZ + 0.5;
  const dy = ((y - headCy) * BRICK_HEIGHT) / 11.45;

  // 标志性外翘尖三角颊毛（y = 48..61，在 y = 53.5 处拉出利落锐角，前后自然削薄成毛簇尖翼！）
  let cheekFluff = 0;
  if (y >= 48 && y <= 61) {
    const distY = y >= 53.5 ? (y - 53.5) / 7.5 : (53.5 - y) / 5.5;
    const wave = Math.max(0, 1 - distY);
    // 尖锐三次幂收尖（保留三视图正/背视角里极醒目的三角腮毛尖！）
    const sharpWave = wave * Math.pow(wave, 0.55);
    const zFocus = Math.max(0, 1 - Math.abs(z - (headCz - 0.6)) / 6.8);
    cheekFluff = sharpWave * zFocus * zFocus * 5.85;
  }

  // 头顶上半球明显向内收窄（告别胖圆直筒头！）
  let topTaperX = 1.0;
  let topTaperZ = 1.0;
  if (y > 57) {
    const u = (y - 57) / 15; // 0 -> 1
    topTaperX = 1 - u * 0.28;
    topTaperZ = 1 - u * 0.16;
  }

  // 头底圆润内收坐落于纤细红项圈之上
  const bottomTaper = y === 47 ? 0.90 : y === 48 ? 0.96 : y === 49 ? 0.99 : 1.0;

  const rx = (12.75 * topTaperX + cheekFluff) * bottomTaper;
  const rz = 12.6 * topTaperZ * bottomTaper;

  const dx = (x - NEMO_CX) / rx;
  const dz = (z - headCz) / rz;
  if (dx * dx + dy * dy + dz * dz <= 1.0) return true;

  // 饱满圆润的前额隆起穹顶（Forehead Dome，y = 57..71）：
  // 还原参考图 3/4 侧视图中幼态饱满、接近竖直的上脸部曲线，让双眼的嵌合面平整圆润不再呈 45° 阶梯斜坡！
  if (y >= 57 && y <= 71 && z >= headCz) {
    const fdx = (x - NEMO_CX) / 10.6;
    const fdy = (y - 63.2) / 7.4;
    const fdz = (z - (headCz + 3.2)) / 8.4;
    if (fdx * fdx + fdy * fdy + fdz * fdz <= 1.0) return true;
  }

  return false;
}

/**
 * 极大圆鼓面包团奶白吻部实体域（y = 47..60）
 * 严格还原 3/4 侧视图与正视图：
 * - 饱满大圆包覆半张下半脸 + 左右双圆鼓大嘴囊 + 底部独立圆润小下巴
 */
function isInsideMuzzle(x: number, y: number, z: number): boolean {
  if (y < 47 || y > 60) return false;
  if (z < NEMO_CZ + 5.5) return false;

  // 1. 饱满圆弧大吻部主体（顺滑融入两颊并前凸至 z ≈ 45.8）
  const mCy = 53.5;
  const mCz = NEMO_CZ + 10.6;
  const rx =
    y === 47 ? 6.8 :
    y === 48 ? 8.2 :
    y === 49 ? 9.3 :
    y === 59 ? 7.6 :
    y === 60 ? 5.6 :
    10.4;
  const ry = 6.6;
  const rz =
    y === 47 ? 4.4 :
    y === 48 ? 5.1 :
    y === 59 ? 5.0 :
    y === 60 ? 4.1 :
    5.95;

  const dx = (x - NEMO_CX) / rx;
  const dy = ((y - mCy) * BRICK_HEIGHT) / (ry * BRICK_HEIGHT);
  const dz = (z - mCz) / rz;
  const inBase = dx * dx + dy * dy + dz * dz <= 1.0;

  // 2. 左右两瓣极其饱满圆鼓的大白嘴囊（y = 51..57，向前圆鼓至 z ≈ 47.0，中间自然夹出人中与 ω 唇沟！）
  let inCheekPouch = false;
  if (y >= 51 && y <= 57) {
    for (const side of [-1, 1] as const) {
      const px = NEMO_CX + side * 4.05;
      const py = 53.6;
      const pz = NEMO_CZ + 13.0;
      const d2 = ((x - px) / 4.45) ** 2 + ((y - py) / 3.1) ** 2 + ((z - pz) / 4.2) ** 2;
      if (d2 <= 1.0) {
        inCheekPouch = true;
        break;
      }
    }
  }

  // 3. 嘴缝正下方独立圆润小下巴（y = 47..50）
  let inChin = false;
  if (y >= 47 && y <= 50) {
    const dChin =
      ((x - NEMO_CX) / 5.4) ** 2 +
      ((y - 48.6) / 2.2) ** 2 +
      ((z - (NEMO_CZ + 12.6)) / 3.6) ** 2;
    if (dChin <= 1.0) inChin = true;
  }

  return inBase || inCheekPouch || inChin;
}

/**
 * 极大圆蛋奶白肚皮与白喉色区（y = 4..46）
 * 严格对齐原图特写并采用「单调平滑前向切面 seamNz(y)」：
 * - 彻底消除双条件交叉引起的侧面锯齿橘牙，从红项圈一路到底端腿根的侧面橘白分界线如丝带般单调顺滑！
 * - 上半段紧贴梨形前胸宽敞铺开，整个金牌背后与红项圈正下方均为洁白胸毛，与白脸无缝连通；
 * - 底部圆弧包过裆底，背面两腿间亦可看到一小段可爱白色底弧。
 */
function isBellyWhiteZone(x: number, y: number, z: number): boolean {
  if (y < 4 || y > 46) return false;

  // 背面两腿之间裆底露出的一小段柔和白色弧底（还原参考图 3 背面细节）
  if (y >= 4 && y <= 6) {
    const backHalfW = y === 4 ? 5.6 : y === 5 ? 4.8 : 3.2;
    if (Math.abs(x - NEMO_CX) <= backHalfW && z >= NEMO_CZ - 8.5) {
      return true;
    }
  }

  const { rz, zCenter } = getTorsoRadii(y);

  // 单调平滑的前向归一化切面 seamNz(y)：确保 zCut 随 y 从上到下严格单调变化，零来回跳齿！
  let seamNz: number;
  if (y >= 20) {
    // y = 46 -> 20：从 0.32 平缓过渡到 0.40（正面占宽 ~92%..95%，左右各留匀称 1~1.5 格精致橘边）
    const u = Math.min(1, (y - 20) / 26);
    seamNz = 0.40 - u * 0.08;
  } else {
    // y = 19 -> 4：平滑向内圆弧收向双腿内侧与裆底
    const u = (20 - y) / 16;
    seamNz = 0.40 + Math.pow(u, 1.65) * 0.38;
  }

  const zCut = Math.round(zCenter + rz * seamNz);
  return z >= zCut;
}

/**
 * 头部白色毛区（正面大白嘴套 + 优雅顶收额头白条 + 脖子正后方标志性奶白倒 V 三角块！）
 */
function isFaceWhiteZone(x: number, y: number, z: number): boolean {
  const headCz = NEMO_CZ + 0.5;
  const absX = Math.abs(x - NEMO_CX);

  // 1. 额头正中白竖条（y = 60..70，顶部在 y = 70 前额处圆润收顶，不越过头顶到背面！）
  if (z >= headCz + 4.8 && y >= 60 && y <= 70) {
    const stripHalfW =
      y <= 61 ? 3.4 :
      y <= 65 ? 2.6 :
      y <= 68 ? 2.2 :
      y === 69 ? 1.8 :
      1.2;
    if (absX <= stripHalfW) return true;
  }

  // 2. 宽大饱满的白色大嘴套正面与圆弧两侧颊（还原图 1 & 图 2 大面积白脸颊包覆！）
  if (z >= headCz + 4.2 && y >= 47 && y <= 60) {
    if (y === 60 && absX > 3.6 && z < headCz + 11.0) return false;
    if (y === 59 && absX > 6.0 && z < headCz + 10.2) return false;
    if (y === 58 && absX > 8.2 && z < headCz + 9.0) return false;
    if (y === 57 && absX > 10.0 && z < headCz + 7.4) return false;
    if (y === 56 && absX > 11.2 && z < headCz + 6.4) return false;
    if (absX <= 11.6) return true;
  }

  // 3. 嘴套底部向两侧下颌圆润衔接（绝不切出硬直边）
  if (y === 47 && z >= headCz + 1.4 && absX <= 10.5) return true;
  if (y === 48 && z >= headCz + 2.6 && absX <= 11.5) return true;
  if (y === 49 && z >= headCz + 3.4 && absX <= 12.0) return true;

  // 4. 脖子正后方标志性锐利奶白倒 V 三角块（y = 47..51，紧贴红项圈正上方！）
  if (z <= headCz - 4.5 && y >= 47 && y <= 51) {
    const triHalfW =
      y === 47 ? 5.2 :
      y === 48 ? 4.1 :
      y === 49 ? 3.0 :
      y === 50 ? 1.9 :
      0.95;
    if (absX <= triHalfW) return true;
  }

  return false;
}

/**
 * 清晰圆肩收口 + 顺应大圆肚弧形外垂双臂 + 内扣圆胖握拳白手套（y = 9..44）
 * 严格还原三视图的「小圆肩收口 + `(` `)` 抱肚弧线 + 干脆水平白腕线 + 圆拳内扣」！
 */
function isInsideArm(x: number, y: number, z: number, side: -1 | 1): boolean {
  if (y < 9 || y > 44) return false;

  let centerDistX: number;
  let rx: number;
  let rz: number;
  let azOffset: number;

  if (y >= 40) {
    // 清晰可爱的圆球肩顶收口（y = 40..44），像参考图里红项圈外侧那对圆润小肩头！
    const s = (44 - y) / 4; // 0 (肩顶) -> 1 (上臂顶)
    const ease = Math.sin(s * Math.PI * 0.5);
    centerDistX = 9.9 + ease * 1.65; // 9.9 -> 11.55
    rx = 1.95 + ease * 1.25;         // 1.95 -> 3.20
    rz = 2.35 + ease * 1.35;         // 2.35 -> 3.70
    azOffset = 0.2 + ease * 0.4;
  } else if (y >= 19) {
    // 顺着大圆肚弧线优雅向外垂抱的圆润橘色小胖臂（y = 19..39）
    const t = (40 - y) / 21; // 0 -> 1
    centerDistX = 11.55 + Math.sin(t * Math.PI * 0.55) * 5.35; // 11.55 -> 16.90（最外沿约 ±20.6！）
    rx = 3.2 + Math.sin(t * Math.PI * 0.5) * 0.75; // 3.2 -> 3.95
    rz = 3.7 + Math.sin(t * Math.PI * 0.5) * 0.85; // 3.7 -> 4.55
    azOffset = 0.6 + t * 1.8;
  } else {
    // 干脆水平腕线下方：饱满圆胖、微微向内扣的小白拳手套（y = 9..18）
    const g = (19 - y) / 10; // 0.1 -> 1.0 (拳底)
    // 手套中下段圆鼓并向身体内侧柔和扣回！
    centerDistX = 16.85 - g * g * 1.65; // 16.85 -> 15.20
    const fistScale =
      y === 9  ? 0.62 :
      y === 10 ? 0.78 :
      y === 11 ? 0.90 :
      y === 12 ? 0.97 :
      y <= 16  ? 1.03 :
      0.99;
    rx = 3.95 * fistScale;
    rz = 4.65 * fistScale;
    azOffset = 2.4 + Math.sin(g * Math.PI * 0.7) * 0.6;
  }

  const ax = NEMO_CX + side * centerDistX;
  const az = NEMO_CZ + azOffset;

  const dx = (x - ax) / rx;
  const dz = (z - az) / rz;
  return dx * dx + dz * dz <= 1.0;
}

/** 判断坐标是否位于白手套内侧指尖的小粉肉垫彩蛋区（参考图 1、2、3 皆可见的可爱小细节！） */
function isGlovePinkTip(x: number, y: number, z: number, side: -1 | 1): boolean {
  if (y < 10 || y > 12) return false;
  // 贴在两只小白拳头朝向大腿的内下缘前沿，正面、3/4 与背面都能瞄见一点精致柔粉
  const innerX = NEMO_CX + side * 12.6;
  const distFromInner = Math.abs(x - innerX);
  const zTarget = NEMO_CZ + 2.5;
  return distFromInner <= 1.35 && Math.abs(z - zTarget) <= 1.8;
}

/**
 * 生成 85 层手办级超清《猛兽派对》尼莫 3D 积木体素集合
 */
export function generateNemoVoxels(): VoxelCell[] {
  const cells = new Map<string, VoxelCell>();

  const setCell = (
    x: number,
    y: number,
    z: number,
    color: BrickColorId,
    stepId: BuildStepId,
    options?: { isTile?: boolean; noMerge?: boolean },
  ) => {
    cells.set(keyOf(x, y, z), {
      x,
      y,
      z,
      color,
      stepId,
      isTile: options?.isTile ?? false,
      noMerge: options?.noMerge ?? false,
    });
  };

  const setSymCell = (
    x: number,
    y: number,
    z: number,
    color: BrickColorId,
    stepId: BuildStepId,
    options?: { isTile?: boolean; noMerge?: boolean },
  ) => {
    setCell(x, y, z, color, stepId, options);
    const mx = Math.round(NEMO_CX * 2 - x);
    if (mx !== x) {
      setCell(mx, y, z, color, stepId, options);
    }
  };

  // =========================================================================
  // 1. 预计算实体布尔场（2 格厚中空外壳：3D 极其顺滑且兼顾 100% 强垂直咬合与轻量化）
  // =========================================================================
  const solidTorso = new Set<string>();
  for (let y = 4; y <= 46; y++) {
    for (let x = 12; x <= 47; x++) {
      for (let z = 12; z <= 47; z++) {
        if (isInsideTorso(x, y, z)) {
          solidTorso.add(keyOf(x, y, z));
        }
      }
    }
  }

  const solidHeadAll = new Set<string>();
  for (let y = 47; y <= 72; y++) {
    for (let x = 9; x <= 50; x++) {
      for (let z = 12; z <= 50; z++) {
        if (isInsideHead(x, y, z) || isInsideMuzzle(x, y, z)) {
          solidHeadAll.add(keyOf(x, y, z));
        }
      }
    }
  }

  const dirs6: Array<[number, number, number]> = [
    [1, 0, 0], [-1, 0, 0],
    [0, 1, 0], [0, -1, 0],
    [0, 0, 1], [0, 0, -1],
  ];

  const isShellOf = (
    solid: Set<string>,
    x: number,
    y: number,
    z: number,
    thickness: 1 | 2,
  ): boolean => {
    if (!solid.has(keyOf(x, y, z))) return false;
    for (const [dx, dy, dz] of dirs6) {
      if (!solid.has(keyOf(x + dx, y + dy, z + dz))) return true;
    }
    if (thickness === 1) return false;
    for (const [dx, dy, dz] of dirs6) {
      const nx = x + dx;
      const ny = y + dy;
      const nz = z + dz;
      for (const [dx2, dy2, dz2] of dirs6) {
        if (!solid.has(keyOf(nx + dx2, ny + dy2, nz + dz2))) return true;
      }
    }
    return false;
  };

  const isHorizontalInteriorOf = (
    solid: Set<string>,
    x: number,
    y: number,
    z: number,
    margin = 2,
  ): boolean => {
    if (!solid.has(keyOf(x, y, z))) return false;
    for (let ox = -margin; ox <= margin; ox++) {
      for (let oz = -margin; oz <= margin; oz++) {
        if (!solid.has(keyOf(x + ox, y, z + oz))) return false;
      }
    }
    return true;
  };

  // =========================================================================
  // 步骤 1：极短圆萌橘色小短腿（y = 0..10）
  // =========================================================================
  for (let y = 0; y <= 10; y++) {
    for (let x = 15; x <= 44; x++) {
      for (let z = 20; z <= 39; z++) {
        if (!isInsideLeg(x, y, z)) continue;
        const color: BrickColorId = y === 0 ? 'fur_orange_deep' : 'fur_orange';
        setCell(x, y, z, color, 1);
      }
    }
  }

  // =========================================================================
  // 内部承重主脊柱（y = 7..55，暖核桃结构棕，纯直柱无外露、为上下外壳提供稳固支撑）
  // =========================================================================
  // 2A. 锁牢双腿与下腹的稳固承重底盘（y = 7..12，留出 y = 4..6 完整外壳确保 0 外露）
  for (let y = 7; y <= 12; y++) {
    for (let x = 22; x <= 37; x++) {
      for (let z = 25; z <= 33; z++) {
        if (isHorizontalInteriorOf(solidTorso, x, y, z, 2) && !cells.has(keyOf(x, y, z))) {
          setCell(x, y, z, 'core_gray', 2);
        }
      }
    }
  }

  // 2B. 从底盘一路笔直竖立贯通至头颅内部的暖核桃棕主脊柱（y = 13..55，x = 27..32，z = 27..30）
  for (let y = 13; y <= 55; y++) {
    for (let x = 27; x <= 32; x++) {
      for (let z = 27; z <= 30; z++) {
        const domain = y >= 47 ? solidHeadAll : solidTorso;
        if (!isHorizontalInteriorOf(domain, x, y, z, 2)) continue;
        setCell(x, y, z, 'core_gray', 2);
      }
    }
  }

  // 2C. 胸腔下承托底座（y = 13..20）+ 骨杆上下 100% 镜像对称夹托块（下 y = 21..24，上 y = 29..32）
  for (let y = 13; y <= 20; y++) {
    const xPad = y >= 18 ? 25 : 26;
    for (let x = xPad; x <= 59 - xPad; x++) {
      for (let z = 27; z <= 32; z++) {
        if (isHorizontalInteriorOf(solidTorso, x, y, z, 2)) {
          setCell(x, y, z, 'core_gray', 2);
        }
      }
    }
  }
  for (const y of [21, 22, 23, 24, 29, 30, 31, 32]) {
    for (let x = 26; x <= 33; x++) {
      for (let z = 29; z <= 32; z++) {
        setCell(x, y, z, 'core_gray', 2);
      }
    }
  }

  // 2D. 胸腔内藏超大立体 3D「积木小骨头」（y = 21..32, x = 21..38, z = 29..33）
  for (let y = 25; y <= 28; y++) {
    for (let x = 25; x <= 34; x++) {
      for (let z = 29; z <= 32; z++) {
        if ((y === 25 || y === 28) && z === 29) continue;
        const color: BrickColorId = y === 28 ? 'bone_white' : 'bone_cream';
        setCell(x, y, z, color, 2);
      }
    }
  }
  for (let z = 29; z <= 33; z++) {
    setSymCell(24, 21, z, 'bone_cream', 2);
    setSymCell(24, 22, z, 'bone_cream', 2);
    setSymCell(25, 22, z, 'bone_cream', 2);
  }
  for (let x = 21; x <= 25; x++) {
    for (let y = 21; y <= 32; y++) {
      for (let z = 29; z <= 33; z++) {
        const dBot = ((x - 23.0) / 2.45) ** 2 + ((y - 23.2) / 2.65) ** 2 + ((z - 31.0) / 2.45) ** 2;
        const dTop = ((x - 23.0) / 2.45) ** 2 + ((y - 29.8) / 2.65) ** 2 + ((z - 31.0) / 2.45) ** 2;
        const isNeck = x >= 24 && y >= 23 && y <= 30 && z >= 30 && z <= 32;
        if (dBot <= 1.0 || dTop <= 1.0 || isNeck) {
          const isTopHighlight = y >= 28;
          setSymCell(x, y, z, isTopHighlight ? 'bone_white' : 'bone_cream', 2, {
            isTile: y === 32,
          });
        }
      }
    }
  }

  // 2E. 颈底（y = 44）内部隐形环形承托托板，确保 y = 45 颈核与朱红项圈内壁 100% 垂直落座
  for (let x = 24; x <= 35; x++) {
    for (let z = 24; z <= 35; z++) {
      if (isHorizontalInteriorOf(solidTorso, x, 44, z, 2) && !cells.has(keyOf(x, 44, z))) {
        setCell(x, 44, z, 'core_gray', 2);
      }
    }
  }

  // =========================================================================
  // 步骤 3（圆润橘色梨形躯干与低位小圆尾） & 步骤 4（极大圆蛋奶霜白肚皮与白喉）
  // =========================================================================
  for (let y = 4; y <= 46; y++) {
    for (let x = 12; x <= 47; x++) {
      for (let z = 12; z <= 47; z++) {
        if (!isShellOf(solidTorso, x, y, z, 2)) continue;
        if (cells.has(keyOf(x, y, z))) continue;

        if (isBellyWhiteZone(x, y, z)) {
          setCell(x, y, z, 'fur_white', 4);
        } else {
          setCell(x, y, z, 'fur_orange', 3);
        }
      }
    }
  }

  // 裆底 y = 5..6 实心封底 + 正面下腹衔接桥接，确保 0 针眼、骨架 0 外露且 100% 垂直锁死
  for (let y = 5; y <= 6; y++) {
    for (let x = 25; x <= 34; x++) {
      for (let z = 22; z <= 35; z++) {
        if (solidTorso.has(keyOf(x, y, z)) && !cells.has(keyOf(x, y, z))) {
          const isWhite = isBellyWhiteZone(x, y, z);
          setCell(x, y, z, isWhite ? 'fur_white' : 'fur_orange', isWhite ? 4 : 3);
        }
      }
    }
  }
  for (let x = 26; x <= 33; x++) {
    for (let z = 35; z <= 39; z++) {
      if (solidTorso.has(keyOf(x, 8, z)) && !cells.has(keyOf(x, 8, z))) {
        setCell(x, 8, z, 'fur_white', 4);
      }
    }
  }

  // 背面低位极小巧圆锥柯基小尾尖（y = 7..14，还原图 3 背面屁股下端那一点点圆萌小肉尾！）
  const tailCx = NEMO_CX;
  const tailCy = 10.2;
  const tailCz = 18.2;
  for (let y = 7; y <= 14; y++) {
    for (let x = 26; x <= 33; x++) {
      for (let z = 14; z <= 21; z++) {
        const taper = y < 10 ? 0.85 : 1.0 - (y - 10) * 0.08;
        const d2 =
          ((x - tailCx) / (3.3 * taper)) ** 2 +
          ((y - tailCy) / 3.6) ** 2 +
          ((z - tailCz) / (3.2 * taper)) ** 2;
        if (d2 <= 1.0 && !cells.has(keyOf(x, y, z))) {
          setCell(x, y, z, 'fur_orange', 3);
        }
      }
    }
  }

  // =========================================================================
  // 步骤 5：圆肩收口 + 弧形垂抱双臂 + 内扣圆胖白手套与小粉指肚（y = 9..44）
  // =========================================================================
  for (const side of [-1, 1] as const) {
    for (let y = 9; y <= 44; y++) {
      for (let x = 6; x <= 53; x++) {
        for (let z = 22; z <= 42; z++) {
          if (!isInsideArm(x, y, z, side)) continue;
          // 保留清晰的肩沟与腋窝边界，避免吞噬正面大白肚皮
          if (y <= 38 && solidTorso.has(keyOf(x, y, z))) continue;
          if (cells.has(keyOf(x, y, z))) continue;

          let color: BrickColorId = y <= 18 ? 'fur_white' : 'fur_orange';
          if (y <= 18 && isGlovePinkTip(x, y, z, side)) {
            color = 'ear_pink';
          }
          setCell(x, y, z, color, 5);
        }
      }
    }
  }

  // 圆肩内侧隐藏垂直锁接（藏在躯干与小圆肩交界处，不破坏圆肩外轮廓，确保 100% 强咬合）
  for (let z = 28; z <= 32; z++) {
    for (let y = 39; y <= 42; y++) {
      for (const sx of [18, 19, 20]) {
        if (!cells.has(keyOf(sx, y, z))) {
          setSymCell(sx, y, z, 'fur_orange', 5);
        }
      }
    }
  }

  // =========================================================================
  // 步骤 6（钻石萌梨形大头、外翘尖颊毛与后颈白三角） & 步骤 7（大面包团白吻部与 ω 凹雕嘴）
  // =========================================================================
  for (let y = 47; y <= 72; y++) {
    for (let x = 9; x <= 50; x++) {
      for (let z = 12; z <= 50; z++) {
        if (!isShellOf(solidHeadAll, x, y, z, 2)) continue;
        if (cells.has(keyOf(x, y, z))) continue;

        const isMuzzleFront = isInsideMuzzle(x, y, z) && z >= NEMO_CZ + 9.2 && y <= 60;
        const isWhite = isFaceWhiteZone(x, y, z);

        if (isMuzzleFront) {
          setCell(x, y, z, 'fur_white', 7);
        } else {
          setCell(x, y, z, isWhite ? 'fur_white' : 'fur_orange', 6);
        }
      }
    }
  }

  // 3D 实体高低凹凸雕刻人中沟 + 完整 ω 微笑双唇弧（还原参考图 1 & 2 的立体柔软狗嘴 + 独立圆下巴！）
  const carveGroove = (xLeft: number, y: number, shadeRecessed: boolean) => {
    let frontZ = -1;
    for (let z = 50; z >= 38; z--) {
      const c = cells.get(keyOf(xLeft, y, z));
      if (c && c.stepId === 7) {
        frontZ = z;
        break;
      }
    }
    if (frontZ === -1) return;

    const mx = Math.round(NEMO_CX * 2 - xLeft);
    // 确保凹槽背后拥有 2 格厚实白壳支撑，绝不凿穿露洞
    if (!cells.has(keyOf(xLeft, y, frontZ - 2))) setSymCell(xLeft, y, frontZ - 2, 'fur_white', 7);
    if (!cells.has(keyOf(xLeft, y, frontZ - 1))) setSymCell(xLeft, y, frontZ - 1, 'fur_white', 7);

    // 物理削去最前 1 格形成真实立体凹凸凹槽
    cells.delete(keyOf(xLeft, y, frontZ));
    cells.delete(keyOf(mx, y, frontZ));

    if (shadeRecessed) {
      setSymCell(xLeft, y, frontZ - 1, 'mouth_shadow', 7);
    }
  };

  // 1) 细长垂直人中沟（鼻底 y = 55 正下方 y = 54, 53, 52 居中凹进 1 格，左右两瓣圆鼓白嘴囊自然凸出！）
  carveGroove(29, 54, true);
  carveGroove(29, 53, true);
  carveGroove(29, 52, true);

  // 2) 温柔优雅的 ω 微笑双唇弧（从人中底部向左右弧形延展并微翘，下方完整露出独立圆润小下巴 y = 47..50！）
  carveGroove(28, 51, true);
  carveGroove(27, 51, true);
  carveGroove(26, 51, true);
  carveGroove(25, 51, true);
  carveGroove(24, 52, true);
  carveGroove(23, 52, true);

  // 吻部下巴与双嘴囊内衬垂直咬合桥接（y = 48..52），保证独立圆下巴 100% 垂直锁死
  for (let y = 48; y <= 52; y++) {
    for (let x = 23; x <= 36; x++) {
      for (let z = 38; z <= 44; z++) {
        if (solidHeadAll.has(keyOf(x, y, z)) && !cells.has(keyOf(x, y, z))) {
          setCell(x, y, z, 'fur_white', 7);
        }
      }
    }
  }

  // 眉心下方内部隐形横向连梁（y = 57..61, z = 38..40），从 y = 57 稳稳承托 y = 58..61 额头白条与眼眶内壁
  for (let y = 57; y <= 61; y++) {
    for (let x = 20; x <= 39; x++) {
      for (let z = 38; z <= (y >= 59 ? 40 : 39); z++) {
        if (solidHeadAll.has(keyOf(x, y, z)) && !cells.has(keyOf(x, y, z))) {
          setCell(x, y, z, 'fur_white', 6);
        }
      }
    }
  }
  // 耳基正下方（y = 62）头颅内部隐形托台（仅在下层 y = 61 已有实体承托处补强，绝不向空腔垂挂）
  for (let x = 21; x <= 25; x++) {
    for (let z = 25; z <= 31; z++) {
      if (
        solidHeadAll.has(keyOf(x, 62, z)) &&
        cells.has(keyOf(x, 61, z)) &&
        !cells.has(keyOf(x, 62, z))
      ) {
        setSymCell(x, 62, z, 'fur_orange', 6);
      }
    }
  }
  // 吻部与脸颊交界处（x = 22/37, y = 53..56, z = 38）垂直衔接补强
  for (let y = 53; y <= 56; y++) {
    if (solidHeadAll.has(keyOf(22, y, 38)) && !cells.has(keyOf(22, y, 38))) {
      setSymCell(22, y, 38, 'fur_white', 6);
    }
  }

  // 头顶前额圆弧内衬托桥（y = 67..70），顺应饱满圆润前额穹顶，确保额顶收圆处 100% 垂直连通
  for (let y = 67; y <= 70; y++) {
    const zMin = 37 - (y - 67);
    const zMax = zMin + 2;
    for (let x = 27; x <= 32; x++) {
      for (let z = zMin; z <= zMax; z++) {
        if (solidHeadAll.has(keyOf(x, y, z)) && !cells.has(keyOf(x, y, z))) {
          const isWhite = isFaceWhiteZone(x, y, z);
          setCell(x, y, z, isWhite ? 'fur_white' : 'fur_orange', 6);
        }
      }
    }
  }

  // 头底 y = 47 实心承托封底（圆润下巴与后颈直落纤细红项圈之上，绝不留悬空洞）
  for (let x = 18; x <= 41; x++) {
    for (let z = 18; z <= 43; z++) {
      const underMuzzle = z >= 36 && z <= 41 && x >= 23 && x <= 36;
      const aboveNeck = solidTorso.has(keyOf(x, 46, z));
      if (
        (solidHeadAll.has(keyOf(x, 47, z)) || underMuzzle || aboveNeck) &&
        !cells.has(keyOf(x, 47, z))
      ) {
        const isWhite = isFaceWhiteZone(x, 47, z);
        setCell(x, 47, z, isWhite ? 'fur_white' : 'fur_orange', 6);
      }
    }
  }

  // =========================================================================
  // 步骤 8：贴合圆润 8×6 倒三角大黑鼻（y = 55..60）+ 小巧秀气 4×7 竖椭圆水灵豆眼（y = 61..67）
  // =========================================================================
  // 8A. 8×6 贴合圆润倒三角黑鼻头（严格贴合白吻部顶端圆弧，绝不往前探出平头踏板！）
  const noseBaseZ = 45; // 4 格深度偶/奇层整砖跨接，确保最前端 100% 垂直颗粒咬合！
  const noseRows: Array<{ y: number; leftXs: number[]; maxZByCol: Record<number, number>; tileTop?: boolean }> = [
    // y = 55 鼻底圆尖（宽 2：x = 29..30）
    { y: 55, leftXs: [29], maxZByCol: { 29: 47 } },
    // y = 56 鼻中下（宽 4：x = 28..31）
    { y: 56, leftXs: [28, 29], maxZByCol: { 28: 47, 29: 48 } },
    // y = 57 鼻中（宽 6：x = 27..32）
    { y: 57, leftXs: [27, 28, 29], maxZByCol: { 27: 47, 28: 48, 29: 48 } },
    // y = 58 鼻最宽饱满圆弧（宽 8：x = 26..33）
    { y: 58, leftXs: [26, 27, 28, 29], maxZByCol: { 26: 46, 27: 47, 28: 48, 29: 48 } },
    // y = 59 鼻顶前弧自然内收（宽 6：x = 27..32）
    { y: 59, leftXs: [27, 28, 29], maxZByCol: { 27: 46, 28: 47, 29: 47 } },
    // y = 60 鼻顶圆润光面收顶（宽 4：x = 28..31），平顺融入白吻部上坡！
    { y: 60, leftXs: [28, 29], maxZByCol: { 28: 46, 29: 46 }, tileTop: true },
  ];

  for (const row of noseRows) {
    for (const lx of row.leftXs) {
      const zMax = row.maxZByCol[lx];
      for (let z = noseBaseZ; z <= zMax; z++) {
        setSymCell(lx, row.y, z, 'nose_black', 8, {
          isTile: Boolean(row.tileTop && z === zMax),
        });
      }
    }
  }
  // 鼻背 y = 57..59 在 z = 44 补强锚入 Step 7 吻部上壳
  for (let y = 57; y <= 59; y++) {
    setSymCell(28, y, 44, 'nose_black', 8);
    setSymCell(29, y, 44, 'nose_black', 8);
  }

  // 8B. 平整圆润竖椭圆曜黑豆眼 + 同向右上光源清透眼神光（左眼 x = 22..25，右眼 x = 34..37，y = 61..66）
  // - 配合饱满前凸且接近竖直的上脸部穹顶，眼睛各层几乎落在同一平整竖直面上
  // - 去掉外列最上格（y = 65 外眼角）在侧后方多出的那 1 格黑色，确保侧面轮廓干干净净无突刺！
  // - 两眼同向右上（非镜像对称！）各嵌 1 格清透白眼神光（左眼 x = 24, y = 64；右眼 x = 36, y = 64），
  //   四面均被黑瞳完整包裹且绝对不斗鸡眼！
  const eyeSides: Array<{ xs: number[]; outerX: number; innerX: number; glintX: number }> = [
    { xs: [22, 23, 24, 25], outerX: 22, innerX: 25, glintX: 24 },
    { xs: [34, 35, 36, 37], outerX: 37, innerX: 34, glintX: 36 },
  ];

  for (const es of eyeSides) {
    const surfaceZMap = new Map<string, number>();
    for (const ex of es.xs) {
      for (let ey = 61; ey <= 66; ey++) {
        for (let z = 47; z >= 34; z--) {
          if (cells.get(keyOf(ex, ey, z))?.stepId === 6) {
            surfaceZMap.set(`${ex},${ey}`, z);
            break;
          }
        }
      }
    }

    for (const ex of es.xs) {
      const isOuterCol = ex === es.outerX;
      const isSideCol = ex === es.outerX || ex === es.innerX;
      for (let ey = 61; ey <= 66; ey++) {
        if ((ey === 61 || ey === 66) && isSideCol) continue;
        // 去掉外列 y = 65 在额头侧后方退让出的单格黑色，侧面彻底平整顺滑！
        if (isOuterCol && ey === 65) continue;

        const surfaceZ = surfaceZMap.get(`${ex},${ey}`);
        if (surfaceZ === undefined) continue;

        const isGlint = ey === EYE_GLINT_Y && ex === es.glintX;
        setCell(ex, ey, surfaceZ, isGlint ? 'eye_glint' : 'eye_dark', 8, { noMerge: isGlint });
        if (cells.get(keyOf(ex, ey, surfaceZ - 1))?.stepId === 6) {
          setCell(ex, ey, surfaceZ - 1, 'eye_dark', 8);
          if (ey >= 63 && !cells.has(keyOf(ex, ey - 1, surfaceZ - 1))) {
            setCell(ex, ey - 1, surfaceZ - 1, 'eye_dark', 8);
          }
        }
        if (ey >= 64 && cells.get(keyOf(ex, ey, surfaceZ - 2))?.stepId === 6) {
          setCell(ex, ey, surfaceZ - 2, 'eye_dark', 8);
          if (!cells.has(keyOf(ex, ey - 1, surfaceZ - 2))) {
            setCell(ex, ey - 1, surfaceZ - 2, 'eye_dark', 8);
          }
        }
      }
    }
  }

  // =========================================================================
  // 步骤 9：紧贴太阳穴向上延展、顶部向内优雅拱合的圆润柯基立耳（y = 63..79）
  // 严格对齐原图与参考红线：外缘绝不向外鼓成招风耳，耳尖峰顶落于两眼上方偏外（x = 21..23），圆润紧实！
  // =========================================================================
  interface EarLayerProfile {
    y: number;
    xOuter: number;
    xInner: number;
    zBack: number;
    zFront: number;
    whiteOuter: number;
    whiteInner: number;
    pinkOuter: number;
    pinkInner: number;
    isTipTile?: boolean;
  }

  const earProfiles: EarLayerProfile[] = [
    // 外缘呈饱满圆润微鼓水滴弧（19 -> 18 -> 17 -> 18 -> 19 -> 20 -> 21），告别竖直平墙，顶部自然向内拱收！
    { y: 63, xOuter: 19, xInner: 24, zBack: 25, zFront: 31, whiteOuter: 99, whiteInner: -1, pinkOuter: 99, pinkInner: -1 },
    { y: 64, xOuter: 18, xInner: 25, zBack: 25, zFront: 31, whiteOuter: 99, whiteInner: -1, pinkOuter: 99, pinkInner: -1 },
    { y: 65, xOuter: 18, xInner: 25, zBack: 25, zFront: 31, whiteOuter: 99, whiteInner: -1, pinkOuter: 99, pinkInner: -1 },
    { y: 66, xOuter: 18, xInner: 26, zBack: 25, zFront: 32, whiteOuter: 20, whiteInner: 24, pinkOuter: 99, pinkInner: -1 },
    { y: 67, xOuter: 17, xInner: 26, zBack: 25, zFront: 32, whiteOuter: 19, whiteInner: 25, pinkOuter: 20, pinkInner: 24 },
    { y: 68, xOuter: 17, xInner: 26, zBack: 25, zFront: 32, whiteOuter: 19, whiteInner: 25, pinkOuter: 20, pinkInner: 24 },
    { y: 69, xOuter: 17, xInner: 26, zBack: 25, zFront: 32, whiteOuter: 19, whiteInner: 25, pinkOuter: 20, pinkInner: 24 },
    { y: 70, xOuter: 17, xInner: 26, zBack: 25, zFront: 32, whiteOuter: 19, whiteInner: 25, pinkOuter: 20, pinkInner: 24 },
    { y: 71, xOuter: 17, xInner: 26, zBack: 25, zFront: 32, whiteOuter: 19, whiteInner: 25, pinkOuter: 20, pinkInner: 24 },
    { y: 72, xOuter: 18, xInner: 26, zBack: 25, zFront: 32, whiteOuter: 19, whiteInner: 25, pinkOuter: 20, pinkInner: 23 },
    { y: 73, xOuter: 18, xInner: 25, zBack: 25, zFront: 32, whiteOuter: 19, whiteInner: 24, pinkOuter: 20, pinkInner: 23 },
    { y: 74, xOuter: 18, xInner: 25, zBack: 25, zFront: 32, whiteOuter: 20, whiteInner: 24, pinkOuter: 21, pinkInner: 23 },
    { y: 75, xOuter: 19, xInner: 25, zBack: 26, zFront: 32, whiteOuter: 20, whiteInner: 24, pinkOuter: 21, pinkInner: 23 },
    { y: 76, xOuter: 19, xInner: 24, zBack: 26, zFront: 32, whiteOuter: 20, whiteInner: 23, pinkOuter: 21, pinkInner: 22 },
    // 顶部橘毛前缘圆润覆顶（y = 77..78），从正上方俯视严密盖住耳窝白边，0 露白！
    { y: 77, xOuter: 20, xInner: 24, zBack: 27, zFront: 31, whiteOuter: 21, whiteInner: 22, pinkOuter: 99, pinkInner: -1 },
    { y: 78, xOuter: 20, xInner: 23, zBack: 27, zFront: 31, whiteOuter: 99, whiteInner: -1, pinkOuter: 99, pinkInner: -1 },
    { y: 79, xOuter: 21, xInner: 23, zBack: 28, zFront: 30, whiteOuter: 99, whiteInner: -1, pinkOuter: 99, pinkInner: -1, isTipTile: true },
  ];

  for (const row of earProfiles) {
    const { y, xOuter, xInner, zBack, zFront, whiteOuter, whiteInner, pinkOuter, pinkInner } = row;
    for (let x = xOuter; x <= xInner; x++) {
      const isPink = x >= pinkOuter && x <= pinkInner;
      const isWhite = !isPink && x >= whiteOuter && x <= whiteInner;
      const isSideEdge = x === xOuter || x === xInner;
      // 背面圆润削角（单阶安全退让，保持背面弧面饱满且 100% 垂直咬合不断层！）
      const zMinCurr = isSideEdge && zFront - zBack >= 3 ? zBack + 1 : zBack;

      for (let z = zMinCurr; z <= zFront; z++) {
        if (cells.has(keyOf(x, y, z))) continue;

        // 2 格深凹柔粉耳窝 + 1 格浅凹柔白细过渡边 + 饱满暖橘耳廓
        if (isPink && z >= zFront - 1) continue;
        if (isWhite && z === zFront) continue;

        let color: BrickColorId = 'fur_orange';
        if (isPink && z === zFront - 2) {
          color = 'ear_pink';
        } else if (isWhite && z === zFront - 1) {
          color = 'fur_white';
        }

        setSymCell(x, y, z, color, 9, { isTile: Boolean(row.isTipTile) });
      }
    }
  }

  // 耳窝顶部正中 2 格（y = 77, x = 21..22, z = 31）设为奶霜柔白，与左右白边在同一浅凹平面闭合圆拱，
  // 同时被上方 y = 78 橘毛顶檐完整遮盖（俯视 0 露白、正面圆拱无缝）
  setSymCell(21, 77, 31, 'fur_white', 9);
  setSymCell(22, 77, 31, 'fur_white', 9);

  // =========================================================================
  // 步骤 10：纤细 2 层 360° 无缝朱红项圈（y = 45..46）+ 8×9 正圆浮雕珠光金 nemo 牌（y = 36..44）
  // =========================================================================
  const collarCz = NEMO_CZ + 0.3;
  for (let y = 45; y <= 46; y++) {
    const outerRx = 9.75;
    const outerRz = 9.35;
    const innerRx = 7.15;
    const innerRz = 6.75;

    for (let x = 18; x <= 41; x++) {
      for (let z = 18; z <= 42; z++) {
        if (cells.has(keyOf(x, y, z))) continue;
        const outD = ((x - NEMO_CX) / outerRx) ** 2 + ((z - collarCz) / outerRz) ** 2;
        const inD = ((x - NEMO_CX) / innerRx) ** 2 + ((z - collarCz) / innerRz) ** 2;
        if (outD <= 1.0 && inD >= 0.82) {
          setCell(x, y, z, 'collar_red', 10);
        }
      }
    }
  }

  // 隐形红色挂扣（藏在 y = 45 红项圈前下内侧，并在正心 z = 41 垂直扣牢金牌顶部凸金环！）
  const medalBackZ = 39;
  for (let z = 36; z <= medalBackZ + 2; z++) {
    setSymCell(29, 45, z, 'collar_red', 10);
  }
  setSymCell(28, 45, 38, 'collar_red', 10);
  setSymCell(28, 45, 39, 'collar_red', 10);

  // 修剪项圈前斜角一对非垂直咬合 1×1 尖角（更圆润贴合且 100% 垂直咬合）
  for (let y = 45; y <= 46; y++) {
    cells.delete(keyOf(22, y, 35));
    cells.delete(keyOf(Math.round(NEMO_CX * 2 - 22), y, 35));
  }

  // 真圆形 8×9 珠光金浮雕 nemo 圆章（y = 36..44，轮廓 4 -> 6 -> 8 -> 8 -> 8 -> 8 -> 8 -> 6 -> 4）
  // 物理高 9×0.8 = 7.2，物理宽 8×1.0 = 8.0，饱满正圆 + 立体凸金环 + 内凹古铜金心 + 正中亮金字纹！
  const medalRows: Array<{ y: number; xs: number[]; ringXs: number[]; emblemXs?: number[] }> = [
    { y: 44, xs: [28, 29, 30, 31],                     ringXs: [28, 29, 30, 31] },
    { y: 43, xs: [27, 28, 29, 30, 31, 32],             ringXs: [27, 28, 31, 32] },
    { y: 42, xs: [26, 27, 28, 29, 30, 31, 32, 33],     ringXs: [26, 27, 32, 33] },
    { y: 41, xs: [26, 27, 28, 29, 30, 31, 32, 33],     ringXs: [26, 33] },
    { y: 40, xs: [26, 27, 28, 29, 30, 31, 32, 33],     ringXs: [26, 33], emblemXs: [28, 29, 30, 31] },
    { y: 39, xs: [26, 27, 28, 29, 30, 31, 32, 33],     ringXs: [26, 33] },
    { y: 38, xs: [26, 27, 28, 29, 30, 31, 32, 33],     ringXs: [26, 27, 32, 33] },
    { y: 37, xs: [27, 28, 29, 30, 31, 32],             ringXs: [27, 28, 31, 32] },
    { y: 36, xs: [28, 29, 30, 31],                     ringXs: [28, 29, 30, 31] },
  ];

  for (const row of medalRows) {
    const ringSet = new Set(row.ringXs);
    const emblemSet = new Set(row.emblemXs ?? []);
    for (const x of row.xs) {
      if (!cells.has(keyOf(x, row.y, medalBackZ))) {
        setCell(x, row.y, medalBackZ, 'medal_gold', 10);
      }
      if (ringSet.has(x)) {
        setCell(x, row.y, medalBackZ + 1, 'medal_gold', 10);
        setCell(x, row.y, medalBackZ + 2, 'medal_gold', 10);
      } else if (emblemSet.has(x)) {
        // 圆牌凹心正中 4 格亮金微缩 nemo 字纹（与古铜金凹底同平且 100% 垂直咬合！）
        setCell(x, row.y, medalBackZ + 1, 'medal_gold', 10);
      } else {
        setCell(x, row.y, medalBackZ + 1, 'medal_gold_deep', 10);
      }
    }
  }

  // =========================================================================
  // 质量防线：垂直颗粒咬合自动兜底 + 光面平砖防叠压清理 + 严格自底向上步骤分配
  // =========================================================================
  enforceVerticalInterlock(cells, solidTorso, solidHeadAll);
  sanitizeTiles(cells);

  const result = Array.from(cells.values());
  for (const cell of result) {
    cell.stepId = getStepIdForLayerY(cell.y);
  }
  return result;
}

/**
 * 实体级垂直颗粒咬合兜底（同时严格维护左右镜像对称）
 */
function enforceVerticalInterlock(
  cells: Map<string, VoxelCell>,
  solidTorso: Set<string>,
  solidHeadAll: Set<string>,
): void {
  const mirrorSum = Math.round(NEMO_CX * 2);

  for (let pass = 0; pass < 4; pass++) {
    let changed = 0;
    const snapshot = Array.from(cells.values());

    for (const cell of snapshot) {
      if (cell.y === 0) continue;
      if (!cells.has(keyOf(cell.x, cell.y, cell.z))) continue;

      const hasBelow = cells.has(keyOf(cell.x, cell.y - 1, cell.z));
      const hasAbove = cells.has(keyOf(cell.x, cell.y + 1, cell.z));
      if (hasBelow || hasAbove) continue;

      if (cell.stepId === 5 && cell.y <= 9) {
        cells.delete(keyOf(cell.x, cell.y, cell.z));
        cells.delete(keyOf(mirrorSum - cell.x, cell.y, cell.z));
        changed++;
        continue;
      }

      const tryPositions: Array<[number, number, number]> = [
        [cell.x, cell.y - 1, cell.z],
        [cell.x, cell.y + 1, cell.z],
      ];

      let patched = false;
      for (const [bx, by, bz] of tryPositions) {
        if (by < 1 || by > 79) continue;
        if (
          (cell.stepId === 3 || cell.stepId === 4) &&
          !solidTorso.has(keyOf(bx, by, bz))
        ) {
          continue;
        }
        if (
          (cell.stepId === 6 || cell.stepId === 7) &&
          !solidHeadAll.has(keyOf(bx, by, bz))
        ) {
          continue;
        }

        const bk = keyOf(bx, by, bz);
        if (!cells.has(bk)) {
          cells.set(bk, {
            x: bx,
            y: by,
            z: bz,
            color: cell.color,
            stepId: cell.stepId,
            isTile: false,
            noMerge: false,
          });
          const mx = mirrorSum - bx;
          const mk = keyOf(mx, by, bz);
          if (!cells.has(mk)) {
            cells.set(mk, {
              x: mx,
              y: by,
              z: bz,
              color: cell.color,
              stepId: cell.stepId,
              isTile: false,
              noMerge: false,
            });
          }
          changed++;
          patched = true;
          break;
        }
      }

      if (!patched) {
        cells.delete(keyOf(cell.x, cell.y, cell.z));
        cells.delete(keyOf(mirrorSum - cell.x, cell.y, cell.z));
        changed++;
      }
    }
    if (changed === 0) break;
  }
}

/**
 * 光面平砖防叠压清理
 */
function sanitizeTiles(cells: Map<string, VoxelCell>): void {
  for (const cell of cells.values()) {
    if (cell.isTile && cells.has(keyOf(cell.x, cell.y + 1, cell.z))) {
      cell.isTile = false;
    }
  }
}
