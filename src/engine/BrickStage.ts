import * as THREE from 'three';
import { OrbitControls } from 'three/examples/jsm/controls/OrbitControls.js';
import { RoomEnvironment } from 'three/examples/jsm/environments/RoomEnvironment.js';
import type { KnollingBrickPose, KnollingLayout } from '../game/knollingLayout.ts';
import type { AppMode } from '../game/progressStorage.ts';
import { BRICK_PALETTE } from '../model/palette.ts';
import type { Brick, BrickColorId, BuildStepId, ModelBlueprint } from '../model/types.ts';
import { getBrickGeometry } from './brickGeometry.ts';

export type CameraPreset = 'hero' | 'front' | 'side' | 'back' | 'knolling' | 'top';
export type PhysicsMode = 'idle' | 'collapsed' | 'rewinding';

export interface BrickStageCallbacks {
  onGhostClick?: (brickId: string) => void;
  onIntroBrickTick?: (progress: number) => void;
  onIntroComplete?: () => void;
  onKnollingSelect?: (groupKey: string | null) => void;
  onMedalClick?: () => void;
  onPhysicsPoke?: () => void;
  onPhysicsRewindComplete?: () => void;
}

interface PhysicsBrickState {
  pos: THREE.Vector3;
  vel: THREE.Vector3;
  rot: THREE.Euler;
  angVel: THREE.Vector3;
  hx: number;
  hy: number;
  hz: number;
  floorBias: number;
  sleeping: boolean;
  rewindStartPos: THREE.Vector3;
  rewindStartQuat: THREE.Quaternion;
  rewindDelay: number;
}

interface ConfettiParticle {
  pos: THREE.Vector3;
  vel: THREE.Vector3;
  rot: THREE.Euler;
  rotVel: THREE.Vector3;
  scale: number;
  delay: number;
}

interface BrickMeshEntry {
  brick: Brick;
  mesh: THREE.Mesh;
  ghostMesh: THREE.Mesh;
  basePos: THREE.Vector3;
  explodeOffset: THREE.Vector3;
  knollingPose: KnollingBrickPose | null;
  physics: PhysicsBrickState;
  introDelay: number;
  dropProgress: number;
  isMedal: boolean;
}

/**
 * 原生 Three.js「尼莫 · 积木工坊」全功能交互舞台引擎
 * - 开场（intro）：3D 暖橘红丝带礼盒拆封 + 2.75s 全模波浪拼装秀
 * - 拼搭（building）：严格自底向上单层虚影高亮点击、托盘长按连发、10 步只读回看、零凭空悬置
 * - 赏玩（showcase）：点击圆形金牌闪跃互动、爆炸拆解视图、3D Knolling 12 色零件盘点、
 *   物理推倒与时光倒流、高清纪念卡与纯透明抠图导出
 */
export class BrickStage {
  private readonly container: HTMLElement;
  private readonly blueprint: ModelBlueprint;
  private readonly knollingLayout: KnollingLayout;
  private readonly callbacks: BrickStageCallbacks;

  private readonly renderer: THREE.WebGLRenderer;
  private readonly scene: THREE.Scene;
  private readonly camera: THREE.PerspectiveCamera;
  private readonly controls: OrbitControls;
  private readonly pmremGenerator: THREE.PMREMGenerator;
  private readonly envRT: THREE.WebGLRenderTarget;

  private readonly solidMaterials = new Map<BrickColorId, THREE.MeshPhysicalMaterial>();
  private readonly dimmedMaterials = new Map<BrickColorId, THREE.MeshStandardMaterial>();
  private readonly ghostMaterials = new Map<BrickColorId, THREE.MeshStandardMaterial>();
  private readonly hoveredGhostMaterial: THREE.MeshStandardMaterial;

  private plinthMesh!: THREE.Mesh;
  private shadowPlane!: THREE.Mesh;
  private readonly brickEntries: BrickMeshEntry[] = [];
  private readonly entryById = new Map<string, BrickMeshEntry>();
  private readonly medalMeshes: THREE.Mesh[] = [];
  private readonly activeDroppingEntries = new Set<BrickMeshEntry>();
  private readonly modelGroup = new THREE.Group();
  private readonly ghostGroup = new THREE.Group();

  // 开场 3D 暖橘红丝带定制礼盒
  private giftBoxGroup!: THREE.Group;
  private giftLidGroup!: THREE.Group;
  private giftWallPivots: Array<{ pivot: THREE.Group; axis: 'x' | 'z'; dir: 1 | -1 }> = [];
  private giftBoxMaterials: THREE.MeshPhysicalMaterial[] = [];
  private giftBoxState: 'hidden' | 'sealed' | 'opening' = 'hidden';
  private giftBoxElapsed = 0;
  private giftBoxTriggeredIntro = false;
  private readonly GIFT_UNBOX_DURATION = 0.78;
  private readonly GIFT_LID_REST_Y = 21.34;

  private readonly raycaster = new THREE.Raycaster();
  private readonly pointerNdc = new THREE.Vector2();
  private activeGhostMeshes: THREE.Mesh[] = [];
  private hoveredBrickId: string | null = null;
  private highlightedKnollingGroupKey: string | null = null;
  private pointerDownPos: { x: number; y: number; time: number } | null = null;

  private readonly resizeObserver: ResizeObserver;
  private readonly clock = new THREE.Clock();
  private rafId = 0;
  private disposed = false;

  // 舞台模式与拼搭动效状态
  private mode: AppMode = 'intro';
  private activeGhostIds = new Set<string>();
  private hoveredTrayColor: BrickColorId | null = null;

  // 开场 2.75s 波浪拼装动画
  private introElapsed = 0;
  private introLastSoundElapsed = -1;
  private introPlaying = false;
  private introNotified = false;
  private readonly INTRO_DURATION = 2.75;

  // 拆盒过渡动画
  private disassembling = false;
  private disassembleElapsed = 0;
  private readonly DISASSEMBLE_DURATION = 0.42;
  private onDisassembleDone: (() => void) | null = null;

  // 赏玩模式控制量
  private targetExplode = 0;
  private currentExplode = 0;
  private activePreset: CameraPreset = 'hero';

  // 3D Knolling 变形进度
  private knollingTarget = 0;
  private knollingProgress = 0;
  private readonly KNOLLING_MORPH_DURATION = 1.08;

  // 点击圆形金牌的俏皮互动动效
  private medalBounceAnim = {
    active: false,
    elapsed: 0,
    duration: 0.72,
    amount: 0,
  };

  // 物理推倒与时光倒流
  private physicsState: PhysicsMode = 'idle';
  private rewindElapsed = 0;
  private readonly REWIND_DURATION = 1.35;
  private readonly identityQuat = new THREE.Quaternion();
  private readonly floorPlane = new THREE.Plane(new THREE.Vector3(0, 1, 0), 0);
  private readonly tmpRayPoint = new THREE.Vector3();
  private readonly tmpRotMat = new THREE.Matrix4();

  // 完工高光庆典（3D 尼莫主题积木彩屑 + 英雄缓转 + 金牌闪跃）
  private readonly CONFETTI_COUNT = 110;
  private confettiMesh!: THREE.InstancedMesh;
  private confettiParticles: ConfettiParticle[] = [];
  private readonly confettiDummy = new THREE.Object3D();
  private celebration = {
    active: false,
    elapsed: 0,
    duration: 4.3,
    orbitEnd: 5.2,
    medalPopPlayed: false,
  };

  // 球面轨道相机平滑插值
  private camLerpStart: THREE.Vector3 | null = null;
  private camLerpEnd: THREE.Vector3 | null = null;
  private targetLerpStart: THREE.Vector3 | null = null;
  private targetLerpEnd: THREE.Vector3 | null = null;
  private camLerpProgress = 1;
  private ghostPulseTime = 0;

  constructor(
    container: HTMLElement,
    blueprint: ModelBlueprint,
    knollingLayout: KnollingLayout,
    callbacks: BrickStageCallbacks = {},
  ) {
    this.container = container;
    this.blueprint = blueprint;
    this.knollingLayout = knollingLayout;
    this.callbacks = callbacks;

    this.renderer = new THREE.WebGLRenderer({
      antialias: true,
      alpha: true,
      preserveDrawingBuffer: true,
      powerPreference: 'high-performance',
    });
    this.renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 2));
    this.renderer.setSize(container.clientWidth || 960, container.clientHeight || 680);
    this.renderer.shadowMap.enabled = true;
    this.renderer.shadowMap.type = THREE.PCFSoftShadowMap;
    this.renderer.toneMapping = THREE.ACESFilmicToneMapping;
    this.renderer.toneMappingExposure = 1.04;
    this.renderer.outputColorSpace = THREE.SRGBColorSpace;
    container.appendChild(this.renderer.domElement);

    this.scene = new THREE.Scene();
    this.scene.background = new THREE.Color('#FAF3E8');
    this.scene.fog = new THREE.Fog('#FAF3E8', 240, 520);

    this.pmremGenerator = new THREE.PMREMGenerator(this.renderer);
    this.envRT = this.pmremGenerator.fromScene(new RoomEnvironment(), 0.04);
    this.scene.environment = this.envRT.texture;
    this.scene.environmentIntensity = 0.56;

    const aspect = (container.clientWidth || 960) / Math.max(container.clientHeight || 680, 1);
    this.camera = new THREE.PerspectiveCamera(this.computeResponsiveFov(aspect), aspect, 0.8, 660);

    this.controls = new OrbitControls(this.camera, this.renderer.domElement);
    this.controls.enableDamping = true;
    this.controls.dampingFactor = 0.068;
    this.controls.enablePan = false;
    this.controls.minDistance = 44;
    this.controls.maxDistance = 340;
    this.controls.minPolarAngle = 0.12;
    this.controls.maxPolarAngle = Math.PI * 0.495;
    this.controls.autoRotateSpeed = 0.72;

    this.controls.addEventListener('start', () => {
      this.camLerpProgress = 1;
      if (this.mode === 'intro' || this.celebration.active) {
        this.controls.autoRotate = false;
      }
    });

    this.hoveredGhostMaterial = new THREE.MeshStandardMaterial({
      color: new THREE.Color('#F28A2E'),
      emissive: new THREE.Color('#D96B14'),
      emissiveIntensity: 0.45,
      transparent: true,
      opacity: 0.72,
      roughness: 0.25,
      depthWrite: false,
    });

    this.setupLighting();
    this.setupStudioFloor();
    this.initMaterials();
    this.buildModelMeshes();
    this.setupGiftBox();
    this.setupConfettiParticles();

    this.scene.add(this.modelGroup);
    this.scene.add(this.ghostGroup);

    this.setCameraPreset('hero', true);

    this.bindPointerEvents();
    this.resizeObserver = new ResizeObserver(() => this.handleResize());
    this.resizeObserver.observe(container);

    this.clock.start();
    this.animate();
  }

  private setupLighting(): void {
    const hemiLight = new THREE.HemisphereLight('#FFFDF8', '#E4D0B8', 0.74);
    this.scene.add(hemiLight);

    const keyLight = new THREE.DirectionalLight('#FFF6E6', 1.62);
    keyLight.position.set(58, 108, 82);
    keyLight.castShadow = true;
    keyLight.shadow.mapSize.set(2048, 2048);
    keyLight.shadow.camera.near = 10;
    keyLight.shadow.camera.far = 330;
    const d = 82;
    keyLight.shadow.camera.left = -d;
    keyLight.shadow.camera.right = d;
    keyLight.shadow.camera.top = d;
    keyLight.shadow.camera.bottom = -d;
    keyLight.shadow.bias = -0.00045;
    keyLight.shadow.normalBias = 0.036;
    this.scene.add(keyLight);

    const fillLight = new THREE.DirectionalLight('#FFEAD2', 0.58);
    fillLight.position.set(-48, 34, 30);
    this.scene.add(fillLight);

    const rimLight = new THREE.DirectionalLight('#FFF3E0', 0.52);
    rimLight.position.set(-16, 46, -54);
    this.scene.add(rimLight);
  }

  private setupStudioFloor(): void {
    const shadowPlane = new THREE.Mesh(
      new THREE.PlaneGeometry(380, 380),
      new THREE.ShadowMaterial({ opacity: 0.14, color: '#6E4A26' }),
    );
    shadowPlane.rotation.x = -Math.PI / 2;
    shadowPlane.position.y = -0.015;
    shadowPlane.receiveShadow = true;
    this.shadowPlane = shadowPlane;
    this.scene.add(shadowPlane);

    const plinth = new THREE.Mesh(
      new THREE.CylinderGeometry(35, 36.8, 0.7, 72),
      new THREE.MeshStandardMaterial({
        color: '#FFF9F0',
        roughness: 0.86,
        metalness: 0.02,
      }),
    );
    plinth.position.set(0, -0.36, 0);
    plinth.receiveShadow = true;
    this.plinthMesh = plinth;
    this.scene.add(plinth);
  }

  private initMaterials(): void {
    for (const spec of Object.values(BRICK_PALETTE)) {
      const solidMat = new THREE.MeshPhysicalMaterial({
        color: new THREE.Color(spec.hex),
        roughness: spec.roughness,
        metalness: spec.metalness ?? 0.02,
        clearcoat: spec.clearcoat,
        clearcoatRoughness: spec.clearcoatRoughness,
        envMapIntensity: 0.9,
      });
      this.solidMaterials.set(spec.id, solidMat);

      const dimColor = new THREE.Color(spec.hex).lerp(new THREE.Color('#FAF3E8'), 0.72);
      const dimMat = new THREE.MeshStandardMaterial({
        color: dimColor,
        roughness: 0.72,
        metalness: 0.0,
        transparent: true,
        opacity: 0.34,
      });
      this.dimmedMaterials.set(spec.id, dimMat);

      const baseColor = new THREE.Color(spec.hex);
      const isVeryLight =
        spec.id === 'fur_white' ||
        spec.id === 'bone_white' ||
        spec.id === 'bone_cream' ||
        spec.id === 'eye_glint';
      const ghostColor = isVeryLight
        ? baseColor.clone().lerp(new THREE.Color('#E8B886'), 0.36)
        : baseColor.clone().lerp(new THREE.Color('#FFFBF5'), 0.14);
      const ghostMat = new THREE.MeshStandardMaterial({
        color: ghostColor,
        emissive: isVeryLight ? new THREE.Color('#D96B14') : baseColor,
        emissiveIntensity: 0.11,
        transparent: true,
        opacity: 0.42,
        roughness: 0.3,
        depthWrite: false,
      });
      this.ghostMaterials.set(spec.id, ghostMat);
    }
  }

  /**
   * 按语义结构部件计算爆炸拆解位移（彻底替代按高度切片错位挪移）：
   * - 胸腔主脊柱与 3D 小骨头锚定正中，外壳向前后左右四向优雅绽开；
   * - 双臂左右平移、大白肚皮前移、橘色背壳后移、红项圈微升、圆形金牌前浮、头颅上抬、吻部/五官前探、双立耳斜上展翅。
   */
  private computeSemanticExplodeOffset(
    brick: Brick,
    worldX: number,
    worldZ: number,
  ): THREE.Vector3 {
    const { color, y } = brick;
    const signX = worldX >= 0 ? 1 : -1;

    // 1. 内部承重脊柱与 3D 小骨头彩蛋：稳锚正心，外壳展开后完整亮出
    if (color === 'core_gray' || color === 'bone_white' || color === 'bone_cream') {
      return new THREE.Vector3(0, 0, 0);
    }

    // 2. 360° 经典朱红项圈（整环保持完整微升）与胸前圆形金牌（前浮展示）
    if (color === 'collar_red') {
      return new THREE.Vector3(0, 2.2, 1.8);
    }
    if (color === 'medal_gold' || color === 'medal_gold_deep') {
      return new THREE.Vector3(0, 2.0, 13.5);
    }

    // 3. 头部区域（y >= 47）
    if (y >= 47) {
      // 柯基大立耳（柔粉耳窝、耳尖或耳廓区间，高度控制在画幅内不裁顶）
      const isEar =
        y >= 73 ||
        color === 'ear_pink' ||
        (y >= 64 && Math.abs(worldX) >= 4.5 && worldZ <= 3.5);
      if (isEar) {
        return new THREE.Vector3(signX * 5.2, 9.0, -1.2);
      }

      // 亮黑圆鼻、曜黑豆眼与清透眼神光前探
      if (color === 'nose_black' || color === 'eye_dark' || color === 'eye_glint') {
        return new THREE.Vector3(0, 5.2, 11.5);
      }

      // 正面奶白大嘴套（含 ω 微笑唇弧阴影）与额头白条整体前移
      if ((color === 'fur_white' || color === 'mouth_shadow') && worldZ >= 4.5) {
        return new THREE.Vector3(0, 5.0, 7.0);
      }

      // 头颅主体、外翘颊毛与后颈白三角
      return new THREE.Vector3(0, 4.8, -3.2);
    }

    // 4. 躯干与四肢区域（y <= 46）
    // 按躯干真实椭圆截面精准分离左右垂落双臂与白手套（杜绝误抓躯干外侧橘条）
    let torsoRx = 14.4;
    let torsoRz = 13.5;
    if (y <= 18) {
      const u = Math.max(0, (y - 4) / 14);
      const bulge = Math.sin(u * Math.PI * 0.5);
      torsoRx = 10.6 + bulge * 3.85;
      torsoRz = 9.8 + bulge * 3.75;
    } else if (y <= 44) {
      const u = (y - 18) / 26;
      const taper = Math.pow(u, 1.55);
      torsoRx = 14.45 - taper * 6.05;
      torsoRz = 13.55 - taper * 5.65;
    } else {
      torsoRx = 7.45;
      torsoRz = 7.05;
    }
    const tTorso = Math.max(0, Math.min(1, (y - 4) / 40));
    const torsoCenterZ = 0.3 + (y >= 45 ? 0 : Math.sin(tTorso * Math.PI) * 0.65);
    const outsideTorsoEllipse =
      (worldX / torsoRx) ** 2 + ((worldZ - torsoCenterZ) / torsoRz) ** 2 > 1.0;

    // y = 9..18 为纯白手套与粉指肚（绝不含橘色躯干条或前凸白肚皮）；y = 19..44 为橘色圆肩与上臂
    const isGlove =
      y >= 9 &&
      y <= 18 &&
      (color === 'ear_pink' ||
        (color === 'fur_white' && Math.abs(worldX) >= 10.8 && outsideTorsoEllipse));
    const isUpperArm =
      y >= 19 &&
      y <= 44 &&
      color === 'fur_orange' &&
      (outsideTorsoEllipse || (y >= 39 && Math.abs(worldX) > torsoRx - 0.5));
    if (isGlove || isUpperArm) {
      return new THREE.Vector3(signX * 10.5, 0.8, 1.0);
    }

    // 底部小短腿（y <= 8 的非白色底脚轻柔左右微展，贴地不浮空）
    if (y <= 8 && color !== 'fur_white' && Math.abs(worldX) >= 1.5) {
      return new THREE.Vector3(signX * 3.0, 0, 0);
    }

    // 正面大圆奶白肚皮（仅前半弧前移亮出胸腔小骨头，后裆白弧随背壳后移）
    if (color === 'fur_white' && worldZ >= 0.5) {
      return new THREE.Vector3(0, 0.4, 12.2);
    }

    // 橘色梨形背壳与臀后小圆尾（后移打开内部空间）
    return new THREE.Vector3(0, 0.4, -9.2);
  }

  private buildModelMeshes(): void {
    const { bricks, studSize, brickHeight, center } = this.blueprint;

    const offsetX = -center[0];
    const offsetZ = -center[2];
    const total = Math.max(bricks.length - 1, 1);

    bricks.forEach((brick, idx) => {
      const geo = getBrickGeometry(brick.w, brick.d, studSize, brickHeight, brick.isTile);
      const solidMat = this.solidMaterials.get(brick.color)!;
      const ghostMat = this.ghostMaterials.get(brick.color)!;
      const knollingPose = this.knollingLayout.posesByBrickId.get(brick.id) ?? null;

      const mesh = new THREE.Mesh(geo, solidMat);
      mesh.castShadow = true;
      mesh.receiveShadow = true;
      mesh.userData.knollingGroupKey = knollingPose?.groupKey ?? null;

      const isMedal =
        brick.color === 'medal_gold' || brick.color === 'medal_gold_deep';
      if (isMedal) this.medalMeshes.push(mesh);

      const ghostMesh = new THREE.Mesh(geo, ghostMat);
      ghostMesh.visible = false;
      ghostMesh.userData.brickId = brick.id;

      const worldX = (brick.x + brick.w * 0.5) * studSize + offsetX;
      const worldY = brick.y * brickHeight;
      const worldZ = (brick.z + brick.d * 0.5) * studSize + offsetZ;

      const basePos = new THREE.Vector3(worldX, worldY, worldZ);
      mesh.position.copy(basePos);
      ghostMesh.position.copy(basePos);

      const explodeOffset = this.computeSemanticExplodeOffset(brick, worldX, worldZ);

      this.modelGroup.add(mesh);
      this.ghostGroup.add(ghostMesh);

      const entry: BrickMeshEntry = {
        brick,
        mesh,
        ghostMesh,
        basePos,
        explodeOffset,
        knollingPose,
        physics: {
          pos: basePos.clone(),
          vel: new THREE.Vector3(),
          rot: new THREE.Euler(),
          angVel: new THREE.Vector3(),
          hx: brick.w * studSize * 0.5,
          hy: (brickHeight + (brick.isTile ? 0 : 0.22)) * 0.5,
          hz: brick.d * studSize * 0.5,
          floorBias: 0.018 + (idx % 6) * 0.008,
          sleeping: false,
          rewindStartPos: basePos.clone(),
          rewindStartQuat: new THREE.Quaternion(),
          rewindDelay: 0,
        },
        introDelay: (idx / total) * 0.82,
        dropProgress: 1,
        isMedal,
      };

      this.brickEntries.push(entry);
      this.entryById.set(brick.id, entry);
    });
  }

  /** 构建 3D 尼莫主题定制礼盒（暖金柯基橘盒身 + 奶霜白内衬 + 朱红丝带蝴蝶结 + 珠光金乐高角粒） */
  private setupGiftBox(): void {
    const boxSize = 26.0;
    const half = boxSize * 0.5;
    const wallH = 21.0;
    const wallT = 0.82;
    const ribbonW = 4.0;

    const boxMat = new THREE.MeshPhysicalMaterial({
      color: new THREE.Color('#E78323'),
      roughness: 0.3,
      clearcoat: 0.32,
      clearcoatRoughness: 0.22,
      transparent: true,
      opacity: 1,
    });
    const innerMat = new THREE.MeshPhysicalMaterial({
      color: new THREE.Color('#FAF7F1'),
      roughness: 0.5,
      clearcoat: 0.12,
      transparent: true,
      opacity: 1,
    });
    const ribbonMat = new THREE.MeshPhysicalMaterial({
      color: new THREE.Color('#C82226'),
      roughness: 0.24,
      metalness: 0.04,
      clearcoat: 0.42,
      clearcoatRoughness: 0.2,
      transparent: true,
      opacity: 1,
    });
    const lidAccentMat = new THREE.MeshPhysicalMaterial({
      color: new THREE.Color('#F29638'),
      roughness: 0.26,
      clearcoat: 0.36,
      clearcoatRoughness: 0.18,
      transparent: true,
      opacity: 1,
    });
    const goldStudMat = new THREE.MeshPhysicalMaterial({
      color: new THREE.Color('#EBB934'),
      roughness: 0.2,
      metalness: 0.48,
      clearcoat: 0.65,
      clearcoatRoughness: 0.14,
      transparent: true,
      opacity: 1,
    });

    this.giftBoxMaterials = [boxMat, innerMat, ribbonMat, lidAccentMat, goldStudMat];

    const root = new THREE.Group();
    root.visible = false;

    const baseMesh = new THREE.Mesh(new THREE.BoxGeometry(boxSize, 0.72, boxSize), innerMat);
    baseMesh.position.y = 0.36;
    baseMesh.castShadow = true;
    baseMesh.receiveShadow = true;
    root.add(baseMesh);

    const wallSpecs: Array<{
      pos: [number, number, number];
      axis: 'x' | 'z';
      dir: 1 | -1;
      alongZ: boolean;
    }> = [
      { pos: [0, 0.36, half], axis: 'x', dir: 1, alongZ: false },
      { pos: [0, 0.36, -half], axis: 'x', dir: -1, alongZ: false },
      { pos: [-half, 0.36, 0], axis: 'z', dir: 1, alongZ: true },
      { pos: [half, 0.36, 0], axis: 'z', dir: -1, alongZ: true },
    ];

    this.giftWallPivots = [];
    for (const spec of wallSpecs) {
      const pivot = new THREE.Group();
      pivot.position.set(spec.pos[0], spec.pos[1], spec.pos[2]);

      const wallGeo = spec.alongZ
        ? new THREE.BoxGeometry(wallT, wallH, boxSize)
        : new THREE.BoxGeometry(boxSize, wallH, wallT);
      const wallMesh = new THREE.Mesh(wallGeo, boxMat);
      wallMesh.position.y = wallH * 0.5;
      wallMesh.castShadow = true;
      wallMesh.receiveShadow = true;
      pivot.add(wallMesh);

      const stripGeo = spec.alongZ
        ? new THREE.BoxGeometry(wallT + 0.2, wallH + 0.06, ribbonW)
        : new THREE.BoxGeometry(ribbonW, wallH + 0.06, wallT + 0.2);
      const stripMesh = new THREE.Mesh(stripGeo, ribbonMat);
      stripMesh.position.y = wallH * 0.5;
      pivot.add(stripMesh);

      root.add(pivot);
      this.giftWallPivots.push({ pivot, axis: spec.axis, dir: spec.dir });
    }

    const lidGroup = new THREE.Group();
    lidGroup.position.set(0, this.GIFT_LID_REST_Y, 0);

    const lidW = boxSize + 1.45;
    const lidH = 3.6;
    const lidMesh = new THREE.Mesh(new THREE.BoxGeometry(lidW, lidH, lidW), lidAccentMat);
    lidMesh.position.y = 0.3;
    lidMesh.castShadow = true;
    lidMesh.receiveShadow = true;
    lidGroup.add(lidMesh);

    const cornerStudGeo = new THREE.CylinderGeometry(1.1, 1.15, 0.68, 18);
    const cornerOffset = half - 2.7;
    for (const sx of [-1, 1]) {
      for (const sz of [-1, 1]) {
        const stud = new THREE.Mesh(cornerStudGeo, goldStudMat);
        stud.position.set(sx * cornerOffset, lidH * 0.5 + 0.62, sz * cornerOffset);
        lidGroup.add(stud);
      }
    }

    const crossX = new THREE.Mesh(
      new THREE.BoxGeometry(lidW + 0.2, lidH + 0.2, ribbonW),
      ribbonMat,
    );
    crossX.position.y = 0.32;
    lidGroup.add(crossX);

    const crossZ = new THREE.Mesh(
      new THREE.BoxGeometry(ribbonW, lidH + 0.2, lidW + 0.2),
      ribbonMat,
    );
    crossZ.position.y = 0.32;
    lidGroup.add(crossZ);

    // 扁平折叠丝带蝴蝶结（按 1.52x 等比缩放匹配 26 格礼盒）
    const lidTopY = lidH * 0.5 + 0.42;
    const bowGroup = new THREE.Group();
    bowGroup.position.set(0, lidTopY, 0);
    bowGroup.scale.setScalar(1.52);

    const createFoldedRibbonLoopGeo = (sign: 1 | -1, ribbonDepth: number): THREE.ExtrudeGeometry => {
      const s = sign;
      const shape = new THREE.Shape();
      if (s > 0) {
        shape.moveTo(0, 0.14);
        shape.bezierCurveTo(1.1, 2.75, 4.15, 2.98, 4.38, 1.38);
        shape.bezierCurveTo(4.52, 0.36, 3.62, -0.02, 2.15, 0.0);
        shape.bezierCurveTo(1.1, 0.02, 0.42, 0.05, 0, 0.14);

        const hole = new THREE.Path();
        hole.moveTo(0.45, 0.36);
        hole.bezierCurveTo(1.3, 2.34, 3.74, 2.52, 3.94, 1.34);
        hole.bezierCurveTo(4.04, 0.56, 3.32, 0.24, 2.08, 0.26);
        hole.bezierCurveTo(1.22, 0.28, 0.72, 0.32, 0.45, 0.36);
        shape.holes.push(hole);
      } else {
        shape.moveTo(0, 0.14);
        shape.bezierCurveTo(-0.42, 0.05, -1.1, 0.02, -2.15, 0.0);
        shape.bezierCurveTo(-3.62, -0.02, -4.52, 0.36, -4.38, 1.38);
        shape.bezierCurveTo(-4.15, 2.98, -1.1, 2.75, 0, 0.14);

        const hole = new THREE.Path();
        hole.moveTo(-0.45, 0.36);
        hole.bezierCurveTo(-0.72, 0.32, -1.22, 0.28, -2.08, 0.26);
        hole.bezierCurveTo(-3.32, 0.24, -4.04, 0.56, -3.94, 1.34);
        hole.bezierCurveTo(-3.74, 2.52, -1.3, 2.34, -0.45, 0.36);
        shape.holes.push(hole);
      }

      const geo = new THREE.ExtrudeGeometry(shape, {
        depth: ribbonDepth,
        bevelEnabled: true,
        bevelThickness: 0.06,
        bevelSize: 0.05,
        bevelSegments: 3,
        curveSegments: 28,
      });
      geo.translate(0, 0, -ribbonDepth * 0.5);
      return geo;
    };

    const rightLoop = new THREE.Mesh(createFoldedRibbonLoopGeo(1, 2.2), ribbonMat);
    rightLoop.position.set(0.24, 0, 0);
    rightLoop.rotation.set(0, 0.15, 0.04);
    rightLoop.castShadow = true;
    rightLoop.receiveShadow = true;
    bowGroup.add(rightLoop);

    const leftLoop = new THREE.Mesh(createFoldedRibbonLoopGeo(-1, 2.2), ribbonMat);
    leftLoop.position.set(-0.24, 0, 0);
    leftLoop.rotation.set(0, -0.15, -0.04);
    leftLoop.castShadow = true;
    leftLoop.receiveShadow = true;
    bowGroup.add(leftLoop);

    const knotW = 1.44;
    const knotH = 1.12;
    const knotR = 0.38;
    const knotShape = new THREE.Shape();
    knotShape.moveTo(-knotW * 0.5 + knotR, 0);
    knotShape.lineTo(knotW * 0.5 - knotR, 0);
    knotShape.quadraticCurveTo(knotW * 0.5, 0, knotW * 0.5, knotR);
    knotShape.lineTo(knotW * 0.5, knotH - knotR);
    knotShape.quadraticCurveTo(knotW * 0.5, knotH, knotW * 0.5 - knotR, knotH);
    knotShape.lineTo(-knotW * 0.5 + knotR, knotH);
    knotShape.quadraticCurveTo(-knotW * 0.5, knotH, -knotW * 0.5, knotH - knotR);
    knotShape.lineTo(-knotW * 0.5, knotR);
    knotShape.quadraticCurveTo(-knotW * 0.5, 0, -knotW * 0.5 + knotR, 0);

    const knotDepth = 2.48;
    const knotGeo = new THREE.ExtrudeGeometry(knotShape, {
      depth: knotDepth,
      bevelEnabled: true,
      bevelThickness: 0.1,
      bevelSize: 0.08,
      bevelSegments: 4,
      curveSegments: 16,
    });
    knotGeo.translate(0, -0.04, -knotDepth * 0.5);
    const bowKnot = new THREE.Mesh(knotGeo, ribbonMat);
    bowKnot.castShadow = true;
    bowKnot.receiveShadow = true;
    bowGroup.add(bowKnot);

    const createTailGeo = (): THREE.ExtrudeGeometry => {
      const len = 4.55;
      const halfW = 0.92;
      const tailShape = new THREE.Shape();
      tailShape.moveTo(0, -halfW * 0.72);
      tailShape.lineTo(len, -halfW);
      tailShape.lineTo(len - 0.82, 0);
      tailShape.lineTo(len, halfW);
      tailShape.lineTo(0, halfW * 0.72);
      tailShape.closePath();

      const geo = new THREE.ExtrudeGeometry(tailShape, {
        depth: 0.14,
        bevelEnabled: true,
        bevelThickness: 0.03,
        bevelSize: 0.03,
        bevelSegments: 2,
        steps: 1,
      });
      geo.rotateX(-Math.PI * 0.5);
      const pos = geo.attributes.position as THREE.BufferAttribute;
      for (let i = 0; i < pos.count; i++) {
        const x = pos.getX(i);
        const y = pos.getY(i);
        const u = Math.max(0, Math.min(1, x / len));
        const arch = Math.sin(u * Math.PI) * 0.36 * (1 - u * 0.25);
        pos.setY(i, y + arch);
      }
      pos.needsUpdate = true;
      geo.computeVertexNormals();
      return geo;
    };

    const tailRight = new THREE.Mesh(createTailGeo(), ribbonMat);
    tailRight.position.set(0.2, 0.04, 0.55);
    tailRight.rotation.y = -0.58;
    tailRight.castShadow = true;
    tailRight.receiveShadow = true;
    bowGroup.add(tailRight);

    const tailLeft = new THREE.Mesh(createTailGeo(), ribbonMat);
    tailLeft.position.set(-0.2, 0.04, 0.55);
    tailLeft.rotation.y = -(Math.PI - 0.58);
    tailLeft.castShadow = true;
    tailLeft.receiveShadow = true;
    bowGroup.add(tailLeft);

    lidGroup.add(bowGroup);
    root.add(lidGroup);
    this.giftLidGroup = lidGroup;
    this.giftBoxGroup = root;
    this.scene.add(root);
  }

  private resetGiftBoxPose(): void {
    this.giftBoxGroup.position.set(0, 0, 0);
    this.giftBoxGroup.rotation.set(0, 0, 0);
    this.giftLidGroup.position.set(0, this.GIFT_LID_REST_Y, 0);
    this.giftLidGroup.rotation.set(0, 0, 0);
    for (const w of this.giftWallPivots) {
      w.pivot.rotation.set(0, 0, 0);
    }
    for (const mat of this.giftBoxMaterials) {
      mat.opacity = 1;
    }
  }

  private hideGiftBox(): void {
    this.giftBoxState = 'hidden';
    this.giftBoxGroup.visible = false;
  }

  public showSealedGiftBox(): void {
    this.stopCelebration();
    this.physicsState = 'idle';
    this.mode = 'intro';
    this.introPlaying = false;
    this.disassembling = false;
    this.knollingTarget = 0;
    this.knollingProgress = 0;
    this.targetExplode = 0;
    this.currentExplode = 0;
    this.activeDroppingEntries.clear();
    this.setKnollingHighlight(null);
    this.setHoveredBrick(null);
    this.clearAllGhosts();
    this.plinthMesh.scale.set(1, 1, 1);

    for (const entry of this.brickEntries) {
      entry.mesh.visible = false;
      entry.mesh.scale.setScalar(1);
      entry.mesh.rotation.set(0, 0, 0);
      entry.mesh.position.copy(entry.basePos);
    }

    this.resetGiftBoxPose();
    this.giftBoxGroup.visible = true;
    this.giftBoxState = 'sealed';
    this.giftBoxElapsed = 0;
    this.giftBoxTriggeredIntro = false;

    this.controls.autoRotate = true;
    this.controls.autoRotateSpeed = 0.82;
    this.controls.target.set(0, 2.0, 0);
    this.camera.position.set(42, 40, 108);
    this.camLerpProgress = 1;
    this.controls.update();
  }

  public playUnboxToIntro(): void {
    if (this.giftBoxState === 'hidden') {
      this.playIntroShowcase();
      return;
    }
    this.giftBoxState = 'opening';
    this.giftBoxElapsed = 0;
    this.giftBoxTriggeredIntro = false;
    this.controls.autoRotate = true;
    this.controls.autoRotateSpeed = 0.72;
    this.setCameraPreset('hero', false);
  }

  private updateGiftBoxAnimation(dt: number): void {
    if (this.giftBoxState === 'sealed') {
      this.giftBoxElapsed += dt;
      this.giftBoxGroup.position.y = Math.sin(this.giftBoxElapsed * 2.1) * 0.36;
      return;
    }

    if (this.giftBoxState === 'opening') {
      this.giftBoxElapsed += dt;
      const t = Math.min(1, this.giftBoxElapsed / this.GIFT_UNBOX_DURATION);
      this.giftBoxGroup.position.y = 0;

      const lidT = Math.min(1, t / 0.62);
      const lidEase = 1 - (1 - lidT) ** 3;
      this.giftLidGroup.position.y = this.GIFT_LID_REST_Y + lidEase * 28.0;
      this.giftLidGroup.rotation.y = lidEase * 0.75;
      this.giftLidGroup.rotation.z = lidEase * 0.16;

      const wallT = Math.max(0, Math.min(1, (t - 0.12) / 0.7));
      const wallEase = 1 - (1 - wallT) ** 3;
      const openAngle = wallEase * (Math.PI * 0.51);
      for (const w of this.giftWallPivots) {
        if (w.axis === 'x') w.pivot.rotation.x = w.dir * openAngle;
        else w.pivot.rotation.z = w.dir * openAngle;
      }

      const fadeT = Math.max(0, (t - 0.34) / 0.66);
      const opacity = Math.max(0, 1 - fadeT * fadeT);
      for (const mat of this.giftBoxMaterials) {
        mat.opacity = opacity;
      }

      if (!this.giftBoxTriggeredIntro && t >= 0.36) {
        this.giftBoxTriggeredIntro = true;
        this.startIntroWaveOnly();
      }

      if (t >= 1) {
        this.hideGiftBox();
      }
    }
  }

  private startIntroWaveOnly(): void {
    this.introElapsed = 0;
    this.introLastSoundElapsed = -0.09;
    this.introPlaying = true;
    this.introNotified = false;
    this.controls.autoRotate = true;
    this.controls.autoRotateSpeed = 0.72;

    for (const entry of this.brickEntries) {
      entry.mesh.visible = false;
      entry.mesh.scale.setScalar(1);
      entry.mesh.rotation.set(0, 0, 0);
      entry.mesh.position.copy(entry.basePos);
    }
  }

  private setupConfettiParticles(): void {
    const geo = new THREE.BoxGeometry(1.35, 0.72, 0.92);
    const mat = new THREE.MeshStandardMaterial({
      color: '#FFFFFF',
      roughness: 0.3,
      metalness: 0.05,
    });
    const mesh = new THREE.InstancedMesh(geo, mat, this.CONFETTI_COUNT);
    mesh.visible = false;
    mesh.frustumCulled = false;

    const paletteHexes = ['#E78323', '#FAF7F1', '#ECC0B5', '#C82226', '#EBB934', '#5AB2FF'];
    const tmpColor = new THREE.Color();
    for (let i = 0; i < this.CONFETTI_COUNT; i++) {
      tmpColor.set(paletteHexes[i % paletteHexes.length]);
      mesh.setColorAt(i, tmpColor);
      this.confettiParticles.push({
        pos: new THREE.Vector3(),
        vel: new THREE.Vector3(),
        rot: new THREE.Euler(),
        rotVel: new THREE.Vector3(),
        scale: 1,
        delay: 0,
      });
    }
    if (mesh.instanceColor) mesh.instanceColor.needsUpdate = true;

    this.confettiMesh = mesh;
    this.scene.add(mesh);
  }

  private stopCelebration(): void {
    const hadMotion = this.celebration.active || this.medalBounceAnim.active;
    if (hadMotion) {
      this.celebration.active = false;
      this.medalBounceAnim.active = false;
      this.medalBounceAnim.amount = 0;
      this.confettiMesh.visible = false;
      if (this.mode !== 'intro') {
        this.controls.autoRotate = false;
      }
      if (this.mode === 'showcase' && this.knollingTarget < 0.1 && this.physicsState === 'idle') {
        this.applyShowcaseTransformsAndVisibility();
      }
    }
  }

  /** 赏玩态点击胸前圆形金牌触发俏皮闪跃共鸣 */
  public triggerMedalBounce(): void {
    if (
      this.mode !== 'showcase' ||
      this.knollingTarget > 0.1 ||
      this.physicsState !== 'idle' ||
      this.targetExplode > 0.08
    ) {
      return;
    }
    this.medalBounceAnim = {
      active: true,
      elapsed: 0,
      duration: 0.72,
      amount: 0,
    };
    this.callbacks.onMedalClick?.();
  }

  public triggerPhysicsCollapse(): void {
    this.stopCelebration();
    this.mode = 'showcase';
    this.introPlaying = false;
    this.disassembling = false;
    this.knollingTarget = 0;
    this.knollingProgress = 0;
    this.targetExplode = 0;
    this.currentExplode = 0;
    this.activeDroppingEntries.clear();
    this.setKnollingHighlight(null);
    this.setHoveredBrick(null);
    this.clearAllGhosts();
    this.controls.autoRotate = false;

    this.physicsState = 'collapsed';
    this.plinthMesh.scale.set(2.05, 1, 2.05);

    const centerY = this.blueprint.center[1];
    for (const entry of this.brickEntries) {
      entry.mesh.visible = true;
      entry.mesh.scale.setScalar(1);

      const p = entry.physics;
      p.pos.copy(entry.basePos);
      p.rot.set(0, 0, 0);
      p.sleeping = false;

      const heightRatio = Math.max(0.15, entry.basePos.y / Math.max(centerY * 2.0, 1));
      const radialLen = Math.hypot(entry.basePos.x, entry.basePos.z) || 1;
      const radialSpeed = (10.5 + Math.random() * 17.5) * (0.55 + heightRatio * 0.88);
      const nx = entry.basePos.x / radialLen;
      const nz = entry.basePos.z / radialLen;

      p.vel.set(
        nx * radialSpeed + 4.0 + (Math.random() - 0.5) * 9.5,
        5.5 + Math.random() * 13.5 + heightRatio * 6.5,
        nz * radialSpeed + 2.5 + (Math.random() - 0.5) * 9.5,
      );
      p.angVel.set(
        (Math.random() - 0.5) * 11,
        (Math.random() - 0.5) * 11,
        (Math.random() - 0.5) * 11,
      );
    }

    this.camLerpStart = this.camera.position.clone();
    this.camLerpEnd = new THREE.Vector3(62, 74, 152);
    this.targetLerpStart = this.controls.target.clone();
    this.targetLerpEnd = new THREE.Vector3(0, 5.0, 0);
    this.camLerpProgress = 0;
  }

  public pokePhysicsPile(worldCenter?: THREE.Vector3): void {
    if (this.physicsState !== 'collapsed') return;
    let movedAny = false;

    for (const entry of this.brickEntries) {
      const p = entry.physics;
      if (worldCenter) {
        const dx = p.pos.x - worldCenter.x;
        const dz = p.pos.z - worldCenter.z;
        const dist = Math.hypot(dx, dz);
        if (dist > 24.0) continue;
        const falloff = 1 - dist / 24.0;
        const inv = 1 / Math.max(dist, 0.8);
        const push = (13 + Math.random() * 12) * falloff;
        p.vel.x += dx * inv * push + (Math.random() - 0.5) * 4.5;
        p.vel.z += dz * inv * push + (Math.random() - 0.5) * 4.5;
        p.vel.y = Math.max(p.vel.y, (8.0 + Math.random() * 11.5) * (0.45 + falloff * 0.55));
        p.angVel.set(
          (Math.random() - 0.5) * 12,
          (Math.random() - 0.5) * 12,
          (Math.random() - 0.5) * 12,
        );
        p.sleeping = false;
        movedAny = true;
      } else {
        const angle = Math.random() * Math.PI * 2;
        const push = 6 + Math.random() * 13.5;
        p.vel.x += Math.cos(angle) * push;
        p.vel.z += Math.sin(angle) * push;
        p.vel.y = Math.max(p.vel.y, 10 + Math.random() * 15);
        p.angVel.set(
          (Math.random() - 0.5) * 13,
          (Math.random() - 0.5) * 13,
          (Math.random() - 0.5) * 13,
        );
        p.sleeping = false;
        movedAny = true;
      }
    }

    if (movedAny) {
      this.callbacks.onPhysicsPoke?.();
    }
  }

  public triggerPhysicsRewind(): void {
    if (this.physicsState !== 'collapsed') return;
    this.physicsState = 'rewinding';
    this.rewindElapsed = 0;

    const maxLayer = Math.max(this.blueprint.bounds.maxY, 1);
    for (const entry of this.brickEntries) {
      const p = entry.physics;
      p.sleeping = false;
      p.rewindStartPos.copy(entry.mesh.position);
      p.rewindStartQuat.copy(entry.mesh.quaternion);
      p.rewindDelay = (entry.brick.y / maxLayer) * 0.34 + Math.random() * 0.08;
    }
    this.setCameraPreset('hero', false);
  }

  public playVictoryCelebration(): void {
    this.stopCelebration();
    this.enterShowcaseMode();
    this.setCameraPreset('hero', false);

    this.controls.autoRotate = true;
    this.controls.autoRotateSpeed = 1.38;

    this.celebration = {
      active: true,
      elapsed: 0,
      duration: 4.3,
      orbitEnd: 5.2,
      medalPopPlayed: false,
    };

    for (let i = 0; i < this.CONFETTI_COUNT; i++) {
      const p = this.confettiParticles[i];
      const angle = (i / this.CONFETTI_COUNT) * Math.PI * 2 + (Math.random() - 0.5) * 0.45;
      const radius = 10.5 + Math.random() * 13.5;
      const startY = 34 + Math.random() * 22;
      p.pos.set(Math.cos(angle) * radius, startY, Math.sin(angle) * radius);

      const radialSpeed = 7.5 + Math.random() * 11.5;
      p.vel.set(
        Math.cos(angle) * radialSpeed + (Math.random() - 0.5) * 3.5,
        15.0 + Math.random() * 15,
        Math.sin(angle) * radialSpeed + (Math.random() - 0.5) * 3.5,
      );
      p.rot.set(
        Math.random() * Math.PI * 2,
        Math.random() * Math.PI * 2,
        Math.random() * Math.PI * 2,
      );
      p.rotVel.set(
        (Math.random() - 0.5) * 9,
        (Math.random() - 0.5) * 9,
        (Math.random() - 0.5) * 9,
      );
      p.scale = 0.78 + Math.random() * 0.58;
      p.delay = Math.random() * 0.32;

      this.confettiDummy.position.copy(p.pos);
      this.confettiDummy.scale.setScalar(0.001);
      this.confettiDummy.updateMatrix();
      this.confettiMesh.setMatrixAt(i, this.confettiDummy.matrix);
    }
    this.confettiMesh.instanceMatrix.needsUpdate = true;
    this.confettiMesh.visible = true;
  }

  private bindPointerEvents(): void {
    const dom = this.renderer.domElement;
    dom.addEventListener('pointerdown', this.handlePointerDown);
    dom.addEventListener('pointermove', this.handlePointerMove);
    dom.addEventListener('pointerup', this.handlePointerUp);
    dom.addEventListener('pointerleave', this.handlePointerLeave);
  }

  private updatePointerNdc(e: PointerEvent): void {
    const rect = this.renderer.domElement.getBoundingClientRect();
    this.pointerNdc.x = ((e.clientX - rect.left) / rect.width) * 2 - 1;
    this.pointerNdc.y = -((e.clientY - rect.top) / rect.height) * 2 + 1;
  }

  private pickGhostBrickId(e: PointerEvent): string | null {
    if (this.mode !== 'building' || this.disassembling || this.activeGhostMeshes.length === 0) {
      return null;
    }
    this.updatePointerNdc(e);
    this.raycaster.setFromCamera(this.pointerNdc, this.camera);
    const hits = this.raycaster.intersectObjects(this.activeGhostMeshes, false);
    if (hits.length === 0) return null;
    const hitId = hits[0].object.userData.brickId;
    return typeof hitId === 'string' ? hitId : null;
  }

  private pickKnollingGroupKey(e: PointerEvent): string | null {
    if (this.mode !== 'showcase' || this.knollingTarget <= 0.5 || this.knollingProgress <= 0.85) {
      return null;
    }
    this.updatePointerNdc(e);
    this.raycaster.setFromCamera(this.pointerNdc, this.camera);
    const hits = this.raycaster.intersectObjects(this.modelGroup.children, false);
    if (hits.length === 0) return null;
    const key = hits[0].object.userData.knollingGroupKey;
    return typeof key === 'string' ? key : null;
  }

  private handlePointerDown = (e: PointerEvent): void => {
    if (e.button !== 0) return;
    this.pointerDownPos = { x: e.clientX, y: e.clientY, time: performance.now() };
  };

  private handlePointerMove = (e: PointerEvent): void => {
    if (e.buttons !== 0) {
      this.setHoveredBrick(null);
      return;
    }

    if (this.mode === 'building' && !this.disassembling) {
      const hitId = this.pickGhostBrickId(e);
      this.setHoveredBrick(hitId);
      return;
    }

    if (
      this.mode === 'showcase' &&
      this.knollingTarget < 0.1 &&
      this.physicsState === 'idle' &&
      this.targetExplode < 0.08
    ) {
      this.updatePointerNdc(e);
      this.raycaster.setFromCamera(this.pointerNdc, this.camera);
      const hitMedal = this.raycaster.intersectObjects(this.medalMeshes, false).length > 0;
      this.renderer.domElement.style.cursor = hitMedal ? 'pointer' : '';
      return;
    }

    this.setHoveredBrick(null);
  };

  private handlePointerUp = (e: PointerEvent): void => {
    if (!this.pointerDownPos) return;
    const dx = e.clientX - this.pointerDownPos.x;
    const dy = e.clientY - this.pointerDownPos.y;
    const elapsed = performance.now() - this.pointerDownPos.time;
    this.pointerDownPos = null;

    if (Math.hypot(dx, dy) > 6 || elapsed > 360) return;

    if (this.mode === 'building') {
      const hitId = this.pickGhostBrickId(e);
      if (hitId) {
        this.setHoveredBrick(null);
        this.callbacks.onGhostClick?.(hitId);
      }
      return;
    }

    if (this.mode === 'showcase' && this.knollingTarget > 0.5 && this.knollingProgress > 0.85) {
      const hitGroupKey = this.pickKnollingGroupKey(e);
      if (hitGroupKey) {
        this.callbacks.onKnollingSelect?.(hitGroupKey);
      } else if (this.highlightedKnollingGroupKey !== null) {
        this.callbacks.onKnollingSelect?.(null);
      }
      return;
    }

    if (this.mode === 'showcase' && this.physicsState === 'collapsed') {
      this.updatePointerNdc(e);
      this.raycaster.setFromCamera(this.pointerNdc, this.camera);
      const brickHits = this.raycaster.intersectObjects(this.modelGroup.children, false);
      if (brickHits.length > 0) {
        this.pokePhysicsPile(brickHits[0].point);
      } else if (this.raycaster.ray.intersectPlane(this.floorPlane, this.tmpRayPoint)) {
        this.pokePhysicsPile(this.tmpRayPoint);
      }
      return;
    }

    if (
      this.mode === 'showcase' &&
      this.knollingTarget < 0.1 &&
      this.physicsState === 'idle' &&
      this.targetExplode < 0.08
    ) {
      this.updatePointerNdc(e);
      this.raycaster.setFromCamera(this.pointerNdc, this.camera);
      if (this.raycaster.intersectObjects(this.medalMeshes, false).length > 0) {
        this.triggerMedalBounce();
      }
    }
  };

  private handlePointerLeave = (): void => {
    this.pointerDownPos = null;
    this.setHoveredBrick(null);
  };

  private setHoveredBrick(brickId: string | null): void {
    if (this.hoveredBrickId === brickId) return;

    if (this.hoveredBrickId) {
      const prev = this.entryById.get(this.hoveredBrickId);
      if (prev) {
        prev.ghostMesh.material = this.ghostMaterials.get(prev.brick.color)!;
        prev.ghostMesh.position.copy(prev.basePos);
      }
    }

    this.hoveredBrickId = brickId;

    if (brickId) {
      const next = this.entryById.get(brickId);
      if (next && next.ghostMesh.visible) {
        next.ghostMesh.material = this.hoveredGhostMaterial;
        next.ghostMesh.position.set(next.basePos.x, next.basePos.y + 0.24, next.basePos.z);
        this.renderer.domElement.style.cursor = 'pointer';
        return;
      }
    }

    this.renderer.domElement.style.cursor = '';
  }

  public playIntroShowcase(): void {
    this.stopCelebration();
    this.hideGiftBox();
    this.physicsState = 'idle';
    this.mode = 'intro';
    this.disassembling = false;
    this.targetExplode = 0;
    this.currentExplode = 0;
    this.knollingTarget = 0;
    this.knollingProgress = 0;
    this.activeDroppingEntries.clear();
    this.setKnollingHighlight(null);
    this.setHoveredBrick(null);
    this.clearAllGhosts();
    this.plinthMesh.scale.set(1, 1, 1);

    this.setCameraPreset('hero', false);
    this.startIntroWaveOnly();
  }

  public playDisassembleTransition(onComplete: () => void): void {
    this.stopCelebration();
    this.hideGiftBox();
    this.physicsState = 'idle';
    this.disassembling = true;
    this.disassembleElapsed = 0;
    this.onDisassembleDone = onComplete;
    this.introPlaying = false;
    this.knollingTarget = 0;
    this.knollingProgress = 0;
    this.activeDroppingEntries.clear();
    this.setKnollingHighlight(null);
    this.plinthMesh.scale.set(1, 1, 1);
    this.controls.autoRotate = false;
    this.setHoveredBrick(null);
    this.clearAllGhosts();
  }

  public enterShowcaseMode(): void {
    this.stopCelebration();
    this.hideGiftBox();
    this.physicsState = 'idle';
    this.mode = 'showcase';
    this.introPlaying = false;
    this.disassembling = false;
    this.knollingTarget = 0;
    this.knollingProgress = 0;
    this.activeDroppingEntries.clear();
    this.setKnollingHighlight(null);
    this.plinthMesh.scale.set(1, 1, 1);
    this.controls.autoRotate = false;
    this.setHoveredBrick(null);
    this.clearAllGhosts();

    for (const entry of this.brickEntries) {
      entry.dropProgress = 1;
      entry.mesh.scale.setScalar(1);
      entry.mesh.rotation.set(0, 0, 0);
      entry.mesh.position.copy(entry.basePos);
    }
    this.applyShowcaseTransformsAndVisibility();
  }

  public enterReviewStep(maxStepId: BuildStepId): void {
    this.stopCelebration();
    this.hideGiftBox();
    this.physicsState = 'idle';
    this.mode = 'building';
    this.introPlaying = false;
    this.disassembling = false;
    this.knollingTarget = 0;
    this.knollingProgress = 0;
    this.targetExplode = 0;
    this.currentExplode = 0;
    this.controls.autoRotate = false;
    this.activeDroppingEntries.clear();
    this.setKnollingHighlight(null);
    this.setHoveredBrick(null);
    this.clearAllGhosts();
    this.plinthMesh.scale.set(1, 1, 1);

    for (const entry of this.brickEntries) {
      const visible = entry.brick.stepId <= maxStepId;
      entry.mesh.visible = visible;
      entry.mesh.rotation.set(0, 0, 0);
      if (visible && entry.brick.stepId === maxStepId) {
        entry.dropProgress = 0.55;
        entry.mesh.position.set(entry.basePos.x, entry.basePos.y + 3.6, entry.basePos.z);
        entry.mesh.scale.setScalar(0.94);
        this.activeDroppingEntries.add(entry);
      } else {
        entry.dropProgress = 1;
        entry.mesh.position.copy(entry.basePos);
        entry.mesh.scale.setScalar(1);
      }
    }
  }

  public setKnollingActive(active: boolean): void {
    this.stopCelebration();
    this.hideGiftBox();
    this.physicsState = 'idle';
    this.knollingTarget = active ? 1 : 0;
    if (active) {
      this.targetExplode = 0;
      this.currentExplode = 0;
      this.applyShowcaseTransformsAndVisibility();
      this.setCameraPreset('knolling');
    } else {
      this.setKnollingHighlight(null);
      this.setCameraPreset('hero');
    }
  }

  public setKnollingHighlight(groupKey: string | null): void {
    if (this.highlightedKnollingGroupKey === groupKey) return;
    this.highlightedKnollingGroupKey = groupKey;
    for (const entry of this.brickEntries) {
      const mat =
        groupKey === null || entry.knollingPose?.groupKey === groupKey
          ? this.solidMaterials.get(entry.brick.color)!
          : this.dimmedMaterials.get(entry.brick.color)!;
      entry.mesh.material = mat;
    }
    if (this.mode === 'showcase' && this.knollingProgress > 0.99) {
      this.applyKnollingTransform(1);
    }
  }

  public syncBuildState(
    placedIds: Set<string>,
    activeGhostIds: Set<string>,
    newlyPlacedIds: string[] = [],
  ): void {
    this.stopCelebration();
    this.hideGiftBox();
    this.physicsState = 'idle';
    this.mode = 'building';
    this.introPlaying = false;
    this.disassembling = false;
    this.controls.autoRotate = false;
    this.targetExplode = 0;
    this.currentExplode = 0;
    this.knollingTarget = 0;
    this.knollingProgress = 0;
    this.setKnollingHighlight(null);
    this.plinthMesh.scale.set(1, 1, 1);

    this.activeGhostIds = activeGhostIds;
    const newlySet = new Set(newlyPlacedIds);

    if (this.hoveredBrickId && !activeGhostIds.has(this.hoveredBrickId)) {
      this.setHoveredBrick(null);
    }

    this.activeGhostMeshes = [];

    for (const entry of this.brickEntries) {
      const id = entry.brick.id;
      const isPlaced = placedIds.has(id);
      const isGhost = !isPlaced && activeGhostIds.has(id);

      entry.mesh.visible = isPlaced;
      entry.ghostMesh.visible = isGhost;

      if (isPlaced) {
        entry.mesh.rotation.set(0, 0, 0);
        if (newlySet.has(id)) {
          entry.dropProgress = 0;
          entry.mesh.position.set(entry.basePos.x, entry.basePos.y + 8.6, entry.basePos.z);
          entry.mesh.scale.setScalar(0.86);
          this.activeDroppingEntries.add(entry);
        } else if (entry.dropProgress >= 1) {
          entry.mesh.position.copy(entry.basePos);
          entry.mesh.scale.setScalar(1);
        }
      } else {
        entry.dropProgress = 1;
        this.activeDroppingEntries.delete(entry);
      }

      if (isGhost) {
        entry.ghostMesh.position.copy(entry.basePos);
        const isHovered = this.hoveredBrickId === id;
        entry.ghostMesh.material = isHovered
          ? this.hoveredGhostMaterial
          : this.ghostMaterials.get(entry.brick.color)!;
        this.activeGhostMeshes.push(entry.ghostMesh);
      }
    }
  }

  public setHighlightedTrayColor(color: BrickColorId | null): void {
    this.hoveredTrayColor = color;
  }

  private clearAllGhosts(): void {
    this.activeGhostMeshes = [];
    this.activeGhostIds.clear();
    for (const entry of this.brickEntries) {
      entry.ghostMesh.visible = false;
    }
  }

  public setExplodeFactor(factor: number): void {
    this.targetExplode = Math.max(0, Math.min(1, factor));
  }

  private applyShowcaseTransformsAndVisibility(): void {
    const medalPop = this.medalBounceAnim.amount;

    for (const entry of this.brickEntries) {
      const { mesh, basePos, explodeOffset, isMedal } = entry;

      mesh.visible = true;

      let ox = explodeOffset.x * this.currentExplode;
      let oy = explodeOffset.y * this.currentExplode;
      let oz = explodeOffset.z * this.currentExplode;
      mesh.rotation.set(0, 0, 0);

      if (isMedal && medalPop > 0.001) {
        oy += medalPop * 1.1;
        oz += medalPop * 2.1;
        mesh.rotation.z = Math.sin(this.medalBounceAnim.elapsed * 18) * medalPop * 0.09;
      }

      mesh.scale.setScalar(1);
      mesh.position.set(basePos.x + ox, basePos.y + oy, basePos.z + oz);
    }
  }

  public setCameraPreset(preset: CameraPreset, immediate = false, focusLayerY?: number): void {
    this.activePreset = preset;
    const defaultTargetY = this.blueprint.center[1] - 0.5;
    const isFocusedBuild = focusLayerY !== undefined;

    const targetY =
      preset === 'knolling' || preset === 'top'
        ? 4.8
        : isFocusedBuild
          ? Math.max(4.5, focusLayerY * this.blueprint.brickHeight * 0.96)
          : defaultTargetY;

    const isNarrow = (this.container.clientWidth || 960) <= 720;
    const knollingShiftX = isNarrow ? 0 : 7.5;
    const nextTarget = new THREE.Vector3(
      preset === 'knolling' || preset === 'top' ? knollingShiftX : 0,
      targetY,
      0,
    );

    const baseDist = isFocusedBuild ? 112 : 148;
    const dest = new THREE.Vector3();

    switch (preset) {
      case 'knolling':
        if (isNarrow) {
          dest.set(0, 146, 212);
        } else {
          dest.set(knollingShiftX, 114, 168);
        }
        break;
      case 'top':
        if (isNarrow) {
          dest.set(0, 252, 24);
        } else {
          dest.set(knollingShiftX, 206, 20);
        }
        break;
      case 'front':
        dest.set(0, targetY + 3.0, baseDist);
        break;
      case 'side':
        dest.set(baseDist, targetY + 6.0, 10);
        break;
      case 'back':
        dest.set(0, targetY + 7.5, -baseDist);
        break;
      case 'hero':
      default:
        dest.set(baseDist * 0.5, targetY + 16.0, baseDist * 0.86);
        break;
    }

    if (immediate) {
      this.controls.target.copy(nextTarget);
      this.camera.position.copy(dest);
      this.camLerpProgress = 1;
      this.controls.update();
    } else {
      this.camLerpStart = this.camera.position.clone();
      this.camLerpEnd = dest;
      this.targetLerpStart = this.controls.target.clone();
      this.targetLerpEnd = nextTarget;
      this.camLerpProgress = 0;
    }
  }

  public captureSnapshotDataUrl(options?: { transparent?: boolean }): string {
    if (options?.transparent) {
      const prevBg = this.scene.background;
      const prevFog = this.scene.fog;
      const prevPlinthVisible = this.plinthMesh.visible;
      const prevShadowVisible = this.shadowPlane.visible;

      this.scene.background = null;
      this.scene.fog = null;
      this.plinthMesh.visible = false;
      this.shadowPlane.visible = false;
      this.renderer.setClearColor(0x000000, 0);
      this.renderer.render(this.scene, this.camera);
      const dataUrl = this.renderer.domElement.toDataURL('image/png');

      this.scene.background = prevBg;
      this.scene.fog = prevFog;
      this.plinthMesh.visible = prevPlinthVisible;
      this.shadowPlane.visible = prevShadowVisible;
      this.renderer.setClearColor(0xfaf3e8, 1);
      this.renderer.render(this.scene, this.camera);
      return dataUrl;
    }

    this.renderer.render(this.scene, this.camera);
    return this.renderer.domElement.toDataURL('image/png');
  }

  public exportSnapshotPng(filename = 'nemo-bricks.png'): void {
    const dataUrl = this.captureSnapshotDataUrl();
    const link = document.createElement('a');
    link.href = dataUrl;
    link.download = filename;
    document.body.appendChild(link);
    link.click();
    document.body.removeChild(link);
  }

  private computeResponsiveFov(aspect: number): number {
    if (aspect >= 0.95) return 34;
    const ratio = Math.max(0.56, aspect / 0.95);
    return Math.min(50, 34 / ratio);
  }

  private handleResize(): void {
    if (this.disposed) return;
    const width = this.container.clientWidth;
    const height = this.container.clientHeight;
    if (width === 0 || height === 0) return;
    const aspect = width / height;
    this.camera.aspect = aspect;
    this.camera.fov = this.computeResponsiveFov(aspect);
    this.camera.updateProjectionMatrix();
    this.renderer.setSize(width, height);
  }

  private updateIntroAnimation(dt: number): void {
    if (!this.introPlaying) return;

    this.introElapsed += dt;
    const normalized = this.introElapsed / this.INTRO_DURATION;

    if (normalized <= 0.98 && this.introElapsed - this.introLastSoundElapsed >= 0.088) {
      this.introLastSoundElapsed = this.introElapsed;
      this.callbacks.onIntroBrickTick?.(normalized);
    }

    for (const entry of this.brickEntries) {
      const localT = (normalized - entry.introDelay) / 0.18;
      if (localT <= 0) {
        entry.mesh.visible = false;
      } else if (localT < 1) {
        entry.mesh.visible = true;
        const ease = 1 - (1 - localT) ** 3;
        const dropY = (1 - ease) * 14.0;
        entry.mesh.position.set(entry.basePos.x, entry.basePos.y + dropY, entry.basePos.z);
        entry.mesh.scale.setScalar(0.82 + 0.18 * ease);
      } else {
        entry.mesh.visible = true;
        entry.mesh.position.copy(entry.basePos);
        entry.mesh.scale.setScalar(1);
      }
    }

    if (normalized >= 1.04) {
      this.introPlaying = false;
      if (!this.introNotified) {
        this.introNotified = true;
        this.callbacks.onIntroComplete?.();
      }
    }
  }

  private updateDisassembleAnimation(dt: number): void {
    if (!this.disassembling) return;
    this.disassembleElapsed += dt;
    const t = Math.min(1, this.disassembleElapsed / this.DISASSEMBLE_DURATION);
    const ease = t * t;

    for (const entry of this.brickEntries) {
      if (!entry.mesh.visible) continue;
      entry.mesh.position
        .copy(entry.basePos)
        .addScaledVector(entry.explodeOffset, ease * 1.45);
      entry.mesh.position.y += ease * 6.0;
      entry.mesh.scale.setScalar(Math.max(0.01, 1 - ease));
    }

    if (t >= 1) {
      this.disassembling = false;
      for (const entry of this.brickEntries) {
        entry.mesh.scale.setScalar(1);
        entry.mesh.position.copy(entry.basePos);
      }
      const cb = this.onDisassembleDone;
      this.onDisassembleDone = null;
      cb?.();
    }
  }

  private updateBuildingAnimations(dt: number): void {
    if (this.activeDroppingEntries.size > 0) {
      for (const entry of this.activeDroppingEntries) {
        entry.dropProgress = Math.min(1, entry.dropProgress + dt / 0.22);
        const t = entry.dropProgress;
        const c1 = 1.70158;
        const c3 = c1 + 1;
        const easeBack = 1 + c3 * (t - 1) ** 3 + c1 * (t - 1) ** 2;
        const clampedEase = Math.min(1.03, easeBack);
        const yOffset = (1 - clampedEase) * 8.6;
        const target = entry.basePos;
        entry.mesh.position.set(
          target.x,
          Math.max(target.y - 0.08, target.y + yOffset),
          target.z,
        );
        entry.mesh.scale.setScalar(0.86 + 0.14 * Math.min(1, t * 1.35));

        if (entry.dropProgress >= 1) {
          entry.mesh.position.copy(target);
          entry.mesh.scale.setScalar(1);
          this.activeDroppingEntries.delete(entry);
        }
      }
    }

    this.ghostPulseTime += dt;
    const pulse = 0.5 + 0.5 * Math.sin(this.ghostPulseTime * 3.4);
    for (const [colorId, mat] of this.ghostMaterials) {
      const highlighted = this.hoveredTrayColor === colorId;
      mat.opacity = highlighted ? 0.68 + pulse * 0.14 : 0.42 + pulse * 0.12;
      mat.emissiveIntensity = highlighted ? 0.36 : 0.08 + pulse * 0.08;
    }
  }

  private applyKnollingTransform(progress: number): void {
    const easePlinth = progress * progress * (3 - 2 * progress);
    this.plinthMesh.scale.set(1 + easePlinth * 0.78, 1, 1 + easePlinth * 0.52);

    for (const entry of this.brickEntries) {
      const kp = entry.knollingPose;
      if (!kp) continue;

      const localRaw = (progress - kp.stagger) / (1 - 0.48);
      const localT = Math.max(0, Math.min(1, localRaw));
      const ease =
        localT < 0.5 ? 4 * localT * localT * localT : 1 - (-2 * localT + 2) ** 3 / 2;

      const arcLift = Math.sin(ease * Math.PI) * 16.5;
      const highlightLift =
        progress >= 0.99 &&
        this.highlightedKnollingGroupKey !== null &&
        kp.groupKey === this.highlightedKnollingGroupKey
          ? 0.85
          : 0;

      entry.mesh.position.set(
        THREE.MathUtils.lerp(entry.basePos.x, kp.x, ease),
        THREE.MathUtils.lerp(entry.basePos.y, kp.y, ease) + arcLift + highlightLift,
        THREE.MathUtils.lerp(entry.basePos.z, kp.z, ease),
      );
      entry.mesh.rotation.set(0, kp.rotateY * ease, 0);
      entry.mesh.scale.setScalar(1);
    }
  }

  private updatePhysicsSimulation(dt: number): void {
    if (this.physicsState === 'collapsed') {
      const gravity = -52.0;
      const maxRadius = 64.0;
      const halfPi = Math.PI * 0.5;

      for (const entry of this.brickEntries) {
        const p = entry.physics;
        if (p.sleeping) continue;

        p.vel.y += gravity * dt;
        p.pos.addScaledVector(p.vel, dt);

        p.rot.x += p.angVel.x * dt;
        p.rot.y += p.angVel.y * dt;
        p.rot.z += p.angVel.z * dt;

        this.tmpRotMat.makeRotationFromEuler(p.rot);
        const e = this.tmpRotMat.elements;
        const m10 = e[1];
        const m11 = e[5];
        const m12 = e[9];
        const downReach = Math.abs(m10) * p.hx + Math.abs(m11) * p.hy + Math.abs(m12) * p.hz;
        const minAllowedY = downReach - m11 * p.hy + p.floorBias;

        if (p.pos.y <= minAllowedY) {
          p.pos.y = minAllowedY;
          if (p.vel.y < -2.6) {
            p.vel.y = -p.vel.y * 0.3;
          } else {
            p.vel.y = 0;
          }
          const drag = Math.pow(0.055, dt);
          p.vel.x *= drag;
          p.vel.z *= drag;
          const angDrag = Math.pow(0.035, dt);
          p.angVel.multiplyScalar(angDrag);

          const horizSpeed = Math.hypot(p.vel.x, p.vel.z);
          if (Math.abs(p.vel.y) < 0.1 && horizSpeed < 0.9) {
            const isLongBrick = Math.max(entry.brick.w, entry.brick.d) >= 3;
            const snapUnit = isLongBrick ? Math.PI : halfPi;
            const snapX = Math.round(p.rot.x / snapUnit) * snapUnit;
            const snapZ = Math.round(p.rot.z / snapUnit) * snapUnit;
            p.rot.x += (snapX - p.rot.x) * Math.min(1, dt * 10);
            p.rot.z += (snapZ - p.rot.z) * Math.min(1, dt * 10);

            this.tmpRotMat.makeRotationFromEuler(p.rot);
            const e2 = this.tmpRotMat.elements;
            const downReach2 =
              Math.abs(e2[1]) * p.hx + Math.abs(e2[5]) * p.hy + Math.abs(e2[9]) * p.hz;
            p.pos.y = downReach2 - e2[5] * p.hy + p.floorBias;

            if (
              horizSpeed < 0.04 &&
              Math.abs(snapX - p.rot.x) < 0.01 &&
              Math.abs(snapZ - p.rot.z) < 0.01 &&
              p.angVel.lengthSq() < 0.002
            ) {
              p.vel.set(0, 0, 0);
              p.angVel.set(0, 0, 0);
              p.rot.x = snapX;
              p.rot.z = snapZ;
              p.sleeping = true;
            }
          }
        } else {
          const airDrag = 1 - 0.12 * dt;
          p.vel.x *= airDrag;
          p.vel.z *= airDrag;
        }

        const r = Math.hypot(p.pos.x, p.pos.z);
        if (r > maxRadius) {
          const scale = maxRadius / r;
          p.pos.x *= scale;
          p.pos.z *= scale;
          p.vel.x *= -0.45;
          p.vel.z *= -0.45;
        }

        entry.mesh.position.copy(p.pos);
        entry.mesh.rotation.copy(p.rot);
      }
      return;
    }

    if (this.physicsState === 'rewinding') {
      this.rewindElapsed += dt;
      const rawProgress = Math.min(1, this.rewindElapsed / this.REWIND_DURATION);
      const easePlinth = rawProgress * rawProgress * (3 - 2 * rawProgress);
      const plinthScale = THREE.MathUtils.lerp(2.05, 1.0, easePlinth);
      this.plinthMesh.scale.set(plinthScale, 1, plinthScale);

      for (const entry of this.brickEntries) {
        const p = entry.physics;
        const localRaw = (rawProgress - p.rewindDelay) / (1 - 0.42);
        const localT = Math.max(0, Math.min(1, localRaw));
        const ease =
          localT < 0.5 ? 4 * localT * localT * localT : 1 - (-2 * localT + 2) ** 3 / 2;
        const lift = Math.sin(ease * Math.PI) * 8.2;

        entry.mesh.position.set(
          THREE.MathUtils.lerp(p.rewindStartPos.x, entry.basePos.x, ease),
          THREE.MathUtils.lerp(p.rewindStartPos.y, entry.basePos.y, ease) + lift,
          THREE.MathUtils.lerp(p.rewindStartPos.z, entry.basePos.z, ease),
        );
        entry.mesh.quaternion.slerpQuaternions(p.rewindStartQuat, this.identityQuat, ease);
      }

      if (rawProgress >= 1) {
        this.physicsState = 'idle';
        this.plinthMesh.scale.set(1, 1, 1);
        for (const entry of this.brickEntries) {
          entry.mesh.position.copy(entry.basePos);
          entry.mesh.rotation.set(0, 0, 0);
          entry.mesh.scale.setScalar(1);
        }
        this.callbacks.onPhysicsRewindComplete?.();
      }
    }
  }

  private updateShowcaseAnimations(dt: number): void {
    if (this.physicsState !== 'idle') {
      this.updatePhysicsSimulation(dt);
      return;
    }

    if (Math.abs(this.knollingProgress - this.knollingTarget) > 0.0005) {
      const dir = this.knollingTarget > this.knollingProgress ? 1 : -1;
      this.knollingProgress = Math.max(
        0,
        Math.min(1, this.knollingProgress + (dir * dt) / this.KNOLLING_MORPH_DURATION),
      );
      this.applyKnollingTransform(this.knollingProgress);
      return;
    }

    if (this.knollingProgress >= 0.999) {
      return;
    }

    let needsUpdate = false;

    if (this.celebration.active) {
      this.celebration.elapsed += dt;
      const t = this.celebration.elapsed;

      if (this.confettiMesh.visible) {
        const lifeT = t / this.celebration.duration;
        for (let i = 0; i < this.CONFETTI_COUNT; i++) {
          const p = this.confettiParticles[i];
          const localT = t - p.delay;
          if (localT <= 0) {
            this.confettiDummy.scale.setScalar(0.001);
            this.confettiDummy.updateMatrix();
            this.confettiMesh.setMatrixAt(i, this.confettiDummy.matrix);
            continue;
          }

          p.vel.y -= 18.5 * dt;
          p.vel.multiplyScalar(1 - 0.55 * dt);
          p.pos.addScaledVector(p.vel, dt);
          if (p.pos.y < 0.35) {
            p.pos.y = 0.35;
            p.vel.y = Math.abs(p.vel.y) * 0.28;
            p.vel.x *= 0.72;
            p.vel.z *= 0.72;
          }
          p.rot.x += p.rotVel.x * dt;
          p.rot.y += p.rotVel.y * dt;
          p.rot.z += p.rotVel.z * dt;

          const fadeOut = lifeT > 0.72 ? Math.max(0.001, 1 - (lifeT - 0.72) / 0.28) : 1;
          this.confettiDummy.position.copy(p.pos);
          this.confettiDummy.rotation.copy(p.rot);
          this.confettiDummy.scale.setScalar(p.scale * fadeOut);
          this.confettiDummy.updateMatrix();
          this.confettiMesh.setMatrixAt(i, this.confettiDummy.matrix);
        }
        this.confettiMesh.instanceMatrix.needsUpdate = true;
        if (t >= this.celebration.duration) {
          this.confettiMesh.visible = false;
        }
      }

      if (!this.celebration.medalPopPlayed && t >= 0.75 && this.targetExplode < 0.05) {
        this.celebration.medalPopPlayed = true;
        this.triggerMedalBounce();
      }

      if (t >= this.celebration.orbitEnd) {
        this.controls.autoRotate = false;
        this.controls.autoRotateSpeed = 0.72;
        this.celebration.active = false;
        needsUpdate = true;
      }
    }

    if (this.medalBounceAnim.active) {
      this.medalBounceAnim.elapsed += dt;
      const u = Math.min(1, this.medalBounceAnim.elapsed / this.medalBounceAnim.duration);
      this.medalBounceAnim.amount = Math.sin(u * Math.PI);
      if (u >= 1) {
        this.medalBounceAnim.active = false;
        this.medalBounceAnim.amount = 0;
      }
      needsUpdate = true;
    }

    if (Math.abs(this.currentExplode - this.targetExplode) > 0.0008) {
      this.currentExplode += (this.targetExplode - this.currentExplode) * Math.min(1, dt * 8.5);
      if (Math.abs(this.currentExplode - this.targetExplode) <= 0.001) {
        this.currentExplode = this.targetExplode;
      }
      needsUpdate = true;
    }

    if (needsUpdate) {
      this.applyShowcaseTransformsAndVisibility();
    }
  }

  private animate = (): void => {
    if (this.disposed) return;
    this.rafId = requestAnimationFrame(this.animate);

    const dt = Math.min(this.clock.getDelta(), 0.05);

    if (this.disassembling) {
      this.updateDisassembleAnimation(dt);
    } else if (this.mode === 'intro') {
      if (this.giftBoxState !== 'hidden') {
        this.updateGiftBoxAnimation(dt);
      }
      if (this.introPlaying) {
        this.updateIntroAnimation(dt);
      }
    } else if (this.mode === 'building') {
      this.updateBuildingAnimations(dt);
    } else if (this.mode === 'showcase') {
      this.updateShowcaseAnimations(dt);
    }

    if (this.camLerpProgress < 1 && this.camLerpStart && this.camLerpEnd) {
      this.camLerpProgress = Math.min(1, this.camLerpProgress + dt * 2.4);
      const t = 1 - (1 - this.camLerpProgress) ** 3;
      const startTarget = this.targetLerpStart ?? this.controls.target;
      const endTarget = this.targetLerpEnd ?? this.controls.target;
      if (this.targetLerpStart && this.targetLerpEnd) {
        this.controls.target.lerpVectors(startTarget, endTarget, t);
      }

      const startSph = new THREE.Spherical().setFromVector3(
        this.camLerpStart.clone().sub(startTarget),
      );
      const endSph = new THREE.Spherical().setFromVector3(
        this.camLerpEnd.clone().sub(endTarget),
      );
      let dTheta = endSph.theta - startSph.theta;
      while (dTheta > Math.PI) dTheta -= Math.PI * 2;
      while (dTheta < -Math.PI) dTheta += Math.PI * 2;

      const curSph = new THREE.Spherical(
        THREE.MathUtils.lerp(startSph.radius, endSph.radius, t),
        THREE.MathUtils.lerp(startSph.phi, endSph.phi, t),
        startSph.theta + dTheta * t,
      );
      this.camera.position.setFromSpherical(curSph).add(this.controls.target);
    }

    this.controls.update();
    this.renderer.render(this.scene, this.camera);
  };

  public getActivePreset(): CameraPreset {
    return this.activePreset;
  }

  public dispose(): void {
    this.disposed = true;
    cancelAnimationFrame(this.rafId);
    this.resizeObserver.disconnect();

    const dom = this.renderer.domElement;
    dom.removeEventListener('pointerdown', this.handlePointerDown);
    dom.removeEventListener('pointermove', this.handlePointerMove);
    dom.removeEventListener('pointerup', this.handlePointerUp);
    dom.removeEventListener('pointerleave', this.handlePointerLeave);

    this.controls.dispose();
    for (const mat of this.solidMaterials.values()) mat.dispose();
    for (const mat of this.dimmedMaterials.values()) mat.dispose();
    for (const mat of this.ghostMaterials.values()) mat.dispose();
    this.hoveredGhostMaterial.dispose();
    this.giftBoxGroup.traverse((obj) => {
      if (obj instanceof THREE.Mesh) obj.geometry.dispose();
    });
    for (const mat of this.giftBoxMaterials) mat.dispose();
    this.confettiMesh.geometry.dispose();
    (this.confettiMesh.material as THREE.Material).dispose();
    this.envRT.dispose();
    this.pmremGenerator.dispose();
    this.renderer.dispose();
    if (dom.parentElement === this.container) {
      this.container.removeChild(dom);
    }
  }
}
