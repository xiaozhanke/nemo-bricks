import * as THREE from 'three';
import { OrbitControls } from 'three/examples/jsm/controls/OrbitControls.js';
import { RoomEnvironment } from 'three/examples/jsm/environments/RoomEnvironment.js';
import { CUTAWAY_FRONT_Z, CUTAWAY_MAX_Y } from '../model/nemoSculpture.ts';
import { BRICK_PALETTE } from '../model/palette.ts';
import type { Brick, BrickColorId, BuildStepMeta, ModelBlueprint } from '../model/types.ts';
import { getBrickGeometry } from './brickGeometry.ts';

export type PreviewCameraAngle = 'hero' | 'front' | 'left' | 'right' | 'back' | 'top' | 'closeup';

interface BrickEntry {
  brick: Brick;
  mesh: THREE.Mesh;
  basePos: THREE.Vector3;
  explodeOffset: THREE.Vector3;
}

/**
 * 典藏旗舰 42 格尼莫 3D 造型审定台引擎
 * 支持 360° 轨道查看、多角度预设、剖视骨架看大号胸腔小骨头与爆炸视图
 */
export class PreviewStage {
  private readonly container: HTMLElement;
  private readonly blueprint: ModelBlueprint;
  private readonly renderer: THREE.WebGLRenderer;
  private readonly scene: THREE.Scene;
  private readonly camera: THREE.PerspectiveCamera;
  private readonly controls: OrbitControls;
  private readonly pmremGenerator: THREE.PMREMGenerator;
  private readonly envRT: THREE.WebGLRenderTarget;

  private readonly solidMaterials = new Map<BrickColorId, THREE.MeshPhysicalMaterial>();
  private readonly entries: BrickEntry[] = [];
  private readonly modelGroup = new THREE.Group();

  private readonly resizeObserver: ResizeObserver;
  private rafId = 0;
  private disposed = false;

  private maxVisibleStep = 10;
  private cutawayShell = false;
  private explodeFactor = 0;

  constructor(container: HTMLElement, blueprint: ModelBlueprint) {
    this.container = container;
    this.blueprint = blueprint;

    this.renderer = new THREE.WebGLRenderer({
      antialias: true,
      alpha: true,
      preserveDrawingBuffer: true,
      powerPreference: 'high-performance',
    });
    this.renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 2));
    this.renderer.setSize(container.clientWidth || 1000, container.clientHeight || 720);
    this.renderer.shadowMap.enabled = true;
    this.renderer.shadowMap.type = THREE.PCFSoftShadowMap;
    this.renderer.toneMapping = THREE.ACESFilmicToneMapping;
    this.renderer.toneMappingExposure = 1.04;
    this.renderer.outputColorSpace = THREE.SRGBColorSpace;
    container.appendChild(this.renderer.domElement);

    this.scene = new THREE.Scene();
    this.scene.background = new THREE.Color('#FAF3E8');

    this.pmremGenerator = new THREE.PMREMGenerator(this.renderer);
    this.envRT = this.pmremGenerator.fromScene(new RoomEnvironment(), 0.04);
    this.scene.environment = this.envRT.texture;
    this.scene.environmentIntensity = 0.56;

    const aspect = (container.clientWidth || 1000) / Math.max(container.clientHeight || 720, 1);
    this.camera = new THREE.PerspectiveCamera(34, aspect, 0.5, 480);

    this.controls = new OrbitControls(this.camera, this.renderer.domElement);
    this.controls.enableDamping = true;
    this.controls.dampingFactor = 0.07;
    this.controls.minDistance = 42;
    this.controls.maxDistance = 280;
    this.controls.maxPolarAngle = Math.PI * 0.495;

    this.setupLighting();
    this.setupStudioFloor();
    this.initMaterials();
    this.buildMeshes();
    this.scene.add(this.modelGroup);

    this.setCameraAngle('hero');

    this.resizeObserver = new ResizeObserver(() => this.handleResize());
    this.resizeObserver.observe(container);

    this.animate();
  }

  private setupLighting(): void {
    const hemi = new THREE.HemisphereLight('#FFFDF8', '#E4D0B8', 0.74);
    this.scene.add(hemi);

    const key = new THREE.DirectionalLight('#FFF6E6', 1.62);
    key.position.set(54, 94, 74);
    key.castShadow = true;
    key.shadow.mapSize.set(2048, 2048);
    key.shadow.camera.near = 10;
    key.shadow.camera.far = 280;
    const d = 74;
    key.shadow.camera.left = -d;
    key.shadow.camera.right = d;
    key.shadow.camera.top = d;
    key.shadow.camera.bottom = -d;
    key.shadow.bias = -0.00045;
    key.shadow.normalBias = 0.035;
    this.scene.add(key);

    const fill = new THREE.DirectionalLight('#FFEAD2', 0.58);
    fill.position.set(-44, 30, 28);
    this.scene.add(fill);

    const rim = new THREE.DirectionalLight('#FFF3E0', 0.52);
    rim.position.set(-14, 42, -48);
    this.scene.add(rim);
  }

  private setupStudioFloor(): void {
    const shadowPlane = new THREE.Mesh(
      new THREE.PlaneGeometry(260, 260),
      new THREE.ShadowMaterial({ opacity: 0.14, color: '#6E4A26' }),
    );
    shadowPlane.rotation.x = -Math.PI / 2;
    shadowPlane.position.y = -0.015;
    shadowPlane.receiveShadow = true;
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
    this.scene.add(plinth);
  }

  private initMaterials(): void {
    for (const spec of Object.values(BRICK_PALETTE)) {
      const solid = new THREE.MeshPhysicalMaterial({
        color: new THREE.Color(spec.hex),
        roughness: spec.roughness,
        metalness: spec.metalness ?? 0.02,
        clearcoat: spec.clearcoat,
        clearcoatRoughness: spec.clearcoatRoughness,
        envMapIntensity: 0.9,
      });
      this.solidMaterials.set(spec.id, solid);
    }
  }

  private buildMeshes(): void {
    const { bricks, studSize, brickHeight, center, steps } = this.blueprint;
    const stepMap = new Map<number, BuildStepMeta>(steps.map((s) => [s.id, s]));

    for (const b of bricks) {
      const geo = getBrickGeometry(b.w, b.d, studSize, brickHeight, b.isTile);
      const mat = this.solidMaterials.get(b.color)!;
      const mesh = new THREE.Mesh(geo, mat);
      mesh.castShadow = true;
      mesh.receiveShadow = true;

      const px = (b.x + b.w * 0.5) * studSize - center[0];
      const py = b.y * brickHeight;
      const pz = (b.z + b.d * 0.5) * studSize - center[2];
      const basePos = new THREE.Vector3(px, py, pz);
      mesh.position.copy(basePos);

      const step = stepMap.get(b.stepId);
      const dir = step?.explodeDir ?? [0, 1, 0];
      const explodeOffset = new THREE.Vector3(dir[0] * 4.5, dir[1] * 3.8, dir[2] * 4.5);

      this.modelGroup.add(mesh);
      this.entries.push({ brick: b, mesh, basePos, explodeOffset });
    }
  }

  public setState(options: {
    maxVisibleStep?: number;
    cutawayShell?: boolean;
    explodeFactor?: number;
  }): void {
    if (options.maxVisibleStep !== undefined) this.maxVisibleStep = options.maxVisibleStep;
    if (options.cutawayShell !== undefined) this.cutawayShell = options.cutawayShell;
    if (options.explodeFactor !== undefined) this.explodeFactor = options.explodeFactor;
    this.syncMeshes();
  }

  private syncMeshes(): void {
    for (const entry of this.entries) {
      const { brick, mesh, basePos, explodeOffset } = entry;
      const stepVisible = brick.stepId <= this.maxVisibleStep;

      // 剖视骨架模式：干净切开正面胸腹外壳与大白肚皮（保留上胸与项圈），清晰亮出胸腔超大 3D 小骨头与贯通主脊柱！
      const isFrontBellyCut =
        this.cutawayShell &&
        ((brick.stepId === 4 && brick.y <= CUTAWAY_MAX_Y) ||
          (brick.stepId === 3 &&
            brick.z >= CUTAWAY_FRONT_Z &&
            brick.y >= 7 &&
            brick.y <= CUTAWAY_MAX_Y));

      mesh.visible = stepVisible && !isFrontBellyCut;
      mesh.position.copy(basePos).addScaledVector(explodeOffset, this.explodeFactor);
    }
  }

  public setCameraAngle(angle: PreviewCameraAngle): void {
    const targetY = this.blueprint.center[1] - 0.5;
    const dist = 148;
    this.controls.target.set(0, targetY, 0);

    switch (angle) {
      case 'hero':
        this.camera.position.set(dist * 0.5, targetY + 16, dist * 0.86);
        break;
      case 'front':
        this.camera.position.set(0, targetY + 2, dist);
        break;
      case 'left':
        this.camera.position.set(-dist, targetY + 2, 0);
        break;
      case 'right':
        this.camera.position.set(dist, targetY + 2, 0);
        break;
      case 'back':
        this.camera.position.set(0, targetY + 5, -dist);
        break;
      case 'top':
        this.camera.position.set(0, targetY + dist * 0.96, dist * 0.28);
        break;
      case 'closeup':
        // 头部、水灵竖椭圆黑豆眼、大面包团双嘴囊与正圆浮雕金牌高清特写视角
        this.controls.target.set(0, 47.0, 5);
        this.camera.position.set(28, 53.5, 64);
        break;
    }
    this.controls.update();
    this.renderer.render(this.scene, this.camera);
  }

  private handleResize(): void {
    if (this.disposed) return;
    const w = this.container.clientWidth || 800;
    const h = Math.max(this.container.clientHeight || 600, 1);
    this.camera.aspect = w / h;
    this.camera.updateProjectionMatrix();
    this.renderer.setSize(w, h);
  }

  private animate = (): void => {
    if (this.disposed) return;
    this.rafId = requestAnimationFrame(this.animate);
    this.controls.update();
    this.renderer.render(this.scene, this.camera);
  };

  public dispose(): void {
    this.disposed = true;
    cancelAnimationFrame(this.rafId);
    this.resizeObserver.disconnect();
    this.controls.dispose();
    this.envRT.dispose();
    this.pmremGenerator.dispose();
    for (const m of this.solidMaterials.values()) m.dispose();
    this.renderer.dispose();
    this.renderer.domElement.remove();
  }
}
