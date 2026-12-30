import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { brickAudio } from './audio/brickAudio.ts';
import { GIFT_CARD_CONFIG } from './config/giftCard.ts';
import { BrickStage, type CameraPreset, type PhysicsMode } from './engine/BrickStage.ts';
import {
  computeAttachableGhostIds,
  createBuildPlan,
  type BuildSubStep,
  type TrayPartGroup,
} from './game/buildPlan.ts';
import { downloadDataUrlPng, renderCommemorativeCardPng } from './game/commemorativeCard.ts';
import { createKnollingLayout, type KnollingGroup } from './game/knollingLayout.ts';
import {
  clearProgressKeepPrefs,
  loadProgress,
  resetToInitialProgress,
  saveProgress,
  type AppMode,
  type PersistedProgress,
} from './game/progressStorage.ts';
import { getNemoBlueprint } from './model/blueprint.ts';
import { BRICK_PALETTE } from './model/palette.ts';
import type { BrickColorId, BuildStepId, BuildStepMeta } from './model/types.ts';

type SheetSnap = 'collapsed' | 'half' | 'expanded';

interface ToastNotice {
  id: number;
  text: string;
  accent?: 'easter' | 'victory' | 'step';
}

const LIGHT_SWATCH_COLORS = new Set<BrickColorId>([
  'fur_white',
  'bone_white',
  'bone_cream',
  'eye_glint',
]);

/** 迷你积木俯视图标（克制表现零件颜色、尺寸比例与平砖/颗粒差异） */
function BrickSwatch({
  color,
  w,
  d,
  isTile,
}: {
  color: BrickColorId;
  w: number;
  d: number;
  isTile: boolean;
}) {
  const hex = BRICK_PALETTE[color].hex;
  const cols = Math.min(d, 4);
  const rows = Math.min(w, 2);
  const dotCount = cols * rows;
  const isLight = LIGHT_SWATCH_COLORS.has(color);

  return (
    <span
      className={`brick-swatch ${isTile ? 'is-tile' : ''} ${isLight ? 'is-light' : ''}`}
      style={{
        backgroundColor: hex,
        gridTemplateColumns: `repeat(${cols}, 1fr)`,
      }}
      aria-hidden="true"
    >
      {!isTile &&
        Array.from({ length: dotCount }).map((_, idx) => (
          <span key={idx} className="brick-stud-dot" />
        ))}
    </span>
  );
}

export function App() {
  const blueprint = useMemo(() => getNemoBlueprint(), []);
  const plan = useMemo(() => createBuildPlan(blueprint), [blueprint]);
  const knollingLayout = useMemo(() => createKnollingLayout(blueprint), [blueprint]);
  const knollingGroupMap = useMemo(
    () => new Map<string, KnollingGroup>(knollingLayout.groups.map((g) => [g.key, g])),
    [knollingLayout],
  );
  const stepMetaMap = useMemo(
    () => new Map<BuildStepId, BuildStepMeta>(blueprint.steps.map((s) => [s.id, s])),
    [blueprint],
  );
  const stepFirstSubStepIndex = useMemo(() => {
    const map = new Map<BuildStepId, number>();
    plan.subSteps.forEach((sub, idx) => {
      if (!map.has(sub.stepId)) map.set(sub.stepId, idx);
    });
    return map;
  }, [plan]);
  const stepCumulativeBricks = useMemo(() => {
    const map = new Map<BuildStepId, number>();
    let acc = 0;
    for (const step of blueprint.steps) {
      acc += step.brickCount;
      map.set(step.id, acc);
    }
    return map;
  }, [blueprint]);

  const initialProgress = useMemo(() => loadProgress(plan), [plan]);

  const [progress, setProgress] = useState<PersistedProgress>(initialProgress);
  const progressRef = useRef<PersistedProgress>(initialProgress);

  const stageContainerRef = useRef<HTMLDivElement | null>(null);
  const stageRef = useRef<BrickStage | null>(null);

  // 开场未拆封礼盒贺卡阶段（sealed 未拆 -> flying 飞入左上角 -> opened 已展开）
  const [giftStage, setGiftStage] = useState<'sealed' | 'flying' | 'opened'>(() =>
    initialProgress.mode === 'intro' ? 'sealed' : 'opened',
  );
  const [greetingFlyStyle, setGreetingFlyStyle] = useState<React.CSSProperties | undefined>(
    undefined,
  );
  const titleCardRef = useRef<HTMLDivElement | null>(null);
  const greetingCardRef = useRef<HTMLDivElement | null>(null);
  const giftFlyTimerRef = useRef<number | null>(null);

  const [introFinished, setIntroFinished] = useState<boolean>(initialProgress.mode !== 'intro');
  const [isTransitioning, setIsTransitioning] = useState<boolean>(false);

  // 赏玩状态
  const [explodeFactor, setExplodeFactor] = useState<number>(0);
  const [activePreset, setActivePreset] = useState<CameraPreset>('hero');
  const [toast, setToast] = useState<ToastNotice | null>(null);

  // 10 步说明书目录与只读回看态
  const [showStepCatalog, setShowStepCatalog] = useState<boolean>(false);
  const [reviewStepId, setReviewStepId] = useState<BuildStepId | null>(null);

  // 3D Knolling 零件盘点与窄屏底部抽屉
  const [knollingMode, setKnollingMode] = useState<boolean>(false);
  const [isNarrowScreen, setIsNarrowScreen] = useState<boolean>(
    () => typeof window !== 'undefined' && window.innerWidth <= 720,
  );
  const [showInventoryDrawer, setShowInventoryDrawer] = useState<boolean>(
    () => typeof window !== 'undefined' && window.innerWidth > 900,
  );
  const [sheetSnap, setSheetSnap] = useState<SheetSnap>('collapsed');
  const [sheetDragHeightPx, setSheetDragHeightPx] = useState<number | null>(null);
  const sheetDragRef = useRef<{
    pointerId: number;
    startY: number;
    startHeight: number;
    moved: boolean;
  } | null>(null);
  const inventoryDrawerRef = useRef<HTMLElement | null>(null);
  const inventoryRowRefs = useRef<Map<string, HTMLButtonElement>>(new Map());
  const [hoveredKnollingKey, setHoveredKnollingKey] = useState<string | null>(null);
  const [selectedKnollingKey, setSelectedKnollingKey] = useState<string | null>(null);

  // 纪念卡 / 透明背景导出原生 <dialog> 浮层
  const victoryDialogRef = useRef<HTMLDialogElement | null>(null);
  const [showVictoryCard, setShowVictoryCard] = useState<boolean>(false);
  const [exportMode, setExportMode] = useState<'card' | 'transparent'>('card');
  const [victoryCardUrl, setVictoryCardUrl] = useState<string | null>(null);
  const [transparentSnapshotUrl, setTransparentSnapshotUrl] = useState<string | null>(null);
  const [isRenderingCard, setIsRenderingCard] = useState<boolean>(false);

  // 自由拆玩物理推倒与重置二次确认
  const [physicsMode, setPhysicsMode] = useState<PhysicsMode>('idle');
  const [confirmingReset, setConfirmingReset] = useState<boolean>(false);
  const resetConfirmTimerRef = useRef<number | null>(null);

  // 各类定时器引用
  const holdTimeoutRef = useRef<number | null>(null);
  const holdIntervalRef = useRef<number | null>(null);
  const waveIntervalRef = useRef<number | null>(null);
  const toastTimerRef = useRef<number | null>(null);
  const victoryCardTimerRef = useRef<number | null>(null);

  const totalSubSteps = plan.subSteps.length;
  const isAllCompleted = progress.completedSubSteps >= totalSubSteps;
  const currentSubStep: BuildSubStep | null = isAllCompleted
    ? null
    : plan.subSteps[progress.completedSubSteps];

  const placedTotalCount = useMemo(() => {
    let count = 0;
    for (let i = 0; i < progress.completedSubSteps; i++) {
      count += plan.subSteps[i].bricks.length;
    }
    count += progress.currentPlacedIds.length;
    return count;
  }, [plan, progress.completedSubSteps, progress.currentPlacedIds.length]);

  const percentDone = Math.round((placedTotalCount / plan.totalBricks) * 100);

  /** 缓存已完工小节占据的网格坐标（供实时物理支撑校验，杜绝凭空悬置） */
  const placedBeforeSubStepCells = useMemo(() => {
    const cells = new Set<string>();
    const limit = Math.min(progress.completedSubSteps, plan.subSteps.length);
    for (let i = 0; i < limit; i++) {
      for (const b of plan.subSteps[i].bricks) {
        for (let dx = 0; dx < b.w; dx++) {
          for (let dz = 0; dz < b.d; dz++) {
            cells.add(`${b.x + dx},${b.y},${b.z + dz}`);
          }
        }
      }
    }
    return cells;
  }, [plan, progress.completedSubSteps]);

  const showToast = useCallback(
    (text: string, accent: ToastNotice['accent'] = 'step', duration = 2800) => {
      if (toastTimerRef.current !== null) {
        window.clearTimeout(toastTimerRef.current);
      }
      setToast({ id: Date.now(), text, accent });
      toastTimerRef.current = window.setTimeout(() => {
        setToast(null);
        toastTimerRef.current = null;
      }, duration);
    },
    [],
  );

  const stopAutoTimers = useCallback(() => {
    if (holdTimeoutRef.current !== null) {
      window.clearTimeout(holdTimeoutRef.current);
      holdTimeoutRef.current = null;
    }
    if (holdIntervalRef.current !== null) {
      window.clearInterval(holdIntervalRef.current);
      holdIntervalRef.current = null;
    }
    if (waveIntervalRef.current !== null) {
      window.clearInterval(waveIntervalRef.current);
      waveIntervalRef.current = null;
    }
  }, []);

  const cancelTransitionTimers = useCallback(() => {
    if (victoryCardTimerRef.current !== null) {
      window.clearTimeout(victoryCardTimerRef.current);
      victoryCardTimerRef.current = null;
    }
    if (resetConfirmTimerRef.current !== null) {
      window.clearTimeout(resetConfirmTimerRef.current);
      resetConfirmTimerRef.current = null;
    }
    if (giftFlyTimerRef.current !== null) {
      window.clearTimeout(giftFlyTimerRef.current);
      giftFlyTimerRef.current = null;
    }
  }, []);

  const openCommemorativeCard = useCallback(async () => {
    const stage = stageRef.current;
    if (!stage) return;
    setExportMode('card');
    setShowVictoryCard(true);
    setIsRenderingCard(true);
    try {
      const snapshotDataUrl = stage.captureSnapshotDataUrl();
      const transparentUrl = stage.captureSnapshotDataUrl({ transparent: true });
      const cardDataUrl = await renderCommemorativeCardPng({
        snapshotDataUrl,
        totalBricks: plan.totalBricks,
        totalSteps: blueprint.steps.length,
      });
      setVictoryCardUrl(cardDataUrl);
      setTransparentSnapshotUrl(transparentUrl);
    } catch {
      showToast('图片生成失败，请重试', 'step', 2200);
      setShowVictoryCard(false);
    } finally {
      setIsRenderingCard(false);
    }
  }, [blueprint.steps.length, plan.totalBricks, showToast]);

  // 同步原生 <dialog> 的 showModal() / close() 状态与无 closedby 浏览器回退
  useEffect(() => {
    const dialog = victoryDialogRef.current;
    if (!dialog) return;

    if (showVictoryCard && !dialog.open) {
      dialog.showModal();
    } else if (!showVictoryCard && dialog.open) {
      dialog.close();
    }
  }, [showVictoryCard]);

  useEffect(() => {
    const dialog = victoryDialogRef.current;
    if (!dialog || 'closedBy' in HTMLDialogElement.prototype) return;

    const isOutside = (e: PointerEvent) => {
      const r = dialog.getBoundingClientRect();
      return e.clientX < r.left || e.clientX > r.right || e.clientY < r.top || e.clientY > r.bottom;
    };

    let pressedOutside = false;
    const onPointerDown = (e: PointerEvent) => {
      pressedOutside = isOutside(e);
    };
    const onPointerUp = (e: PointerEvent) => {
      if (pressedOutside && isOutside(e)) {
        dialog.close();
      }
      pressedOutside = false;
    };

    dialog.addEventListener('pointerdown', onPointerDown);
    dialog.addEventListener('pointerup', onPointerUp);
    return () => {
      dialog.removeEventListener('pointerdown', onPointerDown);
      dialog.removeEventListener('pointerup', onPointerUp);
    };
  }, []);

  const getSubStepFocusY = useCallback((sub: BuildSubStep): number => {
    return (sub.minY + sub.maxY) * 0.5;
  }, []);

  const getRecommendedCameraForStepId = useCallback(
    (stepId: BuildStepId): CameraPreset => {
      const idx = stepFirstSubStepIndex.get(stepId);
      if (idx !== undefined) {
        return plan.subSteps[idx].recommendedCamera;
      }
      return 'hero';
    },
    [plan, stepFirstSubStepIndex],
  );

  /** 计算当前已拼集合与「此刻具备真实物理支撑」的虚影砖块集合（杜绝凭空悬置） */
  const computeBrickSets = useCallback(
    (snap: PersistedProgress): { placedSet: Set<string>; ghostSet: Set<string> } => {
      const placedSet = new Set<string>();
      const placedBeforeCells = new Set<string>();

      for (let i = 0; i < snap.completedSubSteps; i++) {
        for (const b of plan.subSteps[i].bricks) {
          placedSet.add(b.id);
          for (let dx = 0; dx < b.w; dx++) {
            for (let dz = 0; dz < b.d; dz++) {
              placedBeforeCells.add(`${b.x + dx},${b.y},${b.z + dz}`);
            }
          }
        }
      }
      const currPlacedSet = new Set(snap.currentPlacedIds);
      for (const id of snap.currentPlacedIds) {
        placedSet.add(id);
      }

      let ghostSet = new Set<string>();
      if (snap.completedSubSteps < plan.subSteps.length) {
        const sub = plan.subSteps[snap.completedSubSteps];
        ghostSet = computeAttachableGhostIds(sub, placedBeforeCells, currPlacedSet);
      }
      return { placedSet, ghostSet };
    },
    [plan],
  );

  const commitProgress = useCallback((next: PersistedProgress) => {
    progressRef.current = next;
    setProgress(next);
    saveProgress(next);
  }, []);

  /** 拼放当前小节内的指定砖块（仅允许放置此刻具备真实物理支撑的砖块） */
  const placeBrickById = useCallback(
    (brickId: string): boolean => {
      const snap = progressRef.current;
      if (snap.mode !== 'building') return false;
      if (snap.completedSubSteps >= plan.subSteps.length) return false;

      const sub = plan.subSteps[snap.completedSubSteps];
      const targetBrick = sub.bricks.find((b) => b.id === brickId);
      if (!targetBrick) return false;
      if (snap.currentPlacedIds.includes(brickId)) return false;

      const { ghostSet: attachableNow } = computeBrickSets(snap);
      if (!attachableNow.has(brickId)) return false;

      brickAudio.playSnap(targetBrick.w * targetBrick.d);

      const nextCurrentPlaced = [...snap.currentPlacedIds, brickId];
      const finishedSubStep = nextCurrentPlaced.length >= sub.bricks.length;

      let nextCompletedSubSteps = snap.completedSubSteps;
      let nextMode: AppMode = 'building';
      let finalCurrentPlaced = nextCurrentPlaced;

      if (finishedSubStep) {
        nextCompletedSubSteps = snap.completedSubSteps + 1;
        finalCurrentPlaced = [];

        const isLastSubStepOfAll = nextCompletedSubSteps >= plan.subSteps.length;
        const nextSub = isLastSubStepOfAll ? null : plan.subSteps[nextCompletedSubSteps];
        const finishedMajorStep = !nextSub || nextSub.stepId !== sub.stepId;
        const finishedMeta = stepMetaMap.get(sub.stepId);

        if (isLastSubStepOfAll) {
          nextMode = 'showcase';
          stopAutoTimers();
          window.setTimeout(() => {
            brickAudio.playVictory();
            showToast(
              `拼装完成！${GIFT_CARD_CONFIG.greeting} · 可随时旋转赏玩、零件盘点或保存纪念卡`,
              'victory',
              4800,
            );
          }, 180);
        } else if (finishedMajorStep) {
          brickAudio.playStepDone();
          showToast(
            finishedMeta?.storyNote
              ? `完成步骤 ${sub.stepId} · ${finishedMeta.storyNote}`
              : `完成步骤 ${sub.stepId} · ${sub.stepTitle}`,
            'step',
            2600,
          );

          if (nextSub) {
            const nextFocusY = getSubStepFocusY(nextSub);
            setActivePreset(nextSub.recommendedCamera);
            stageRef.current?.setCameraPreset(nextSub.recommendedCamera, false, nextFocusY);
          }
        } else {
          brickAudio.playSubStepDone();
          if (nextSub && Math.abs(nextSub.minY - sub.minY) >= 2) {
            const nextFocusY = getSubStepFocusY(nextSub);
            stageRef.current?.setCameraPreset(nextSub.recommendedCamera, false, nextFocusY);
          }
        }
      }

      const nextSnap: PersistedProgress = {
        ...snap,
        mode: nextMode,
        completedSubSteps: nextCompletedSubSteps,
        currentPlacedIds: finalCurrentPlaced,
        hasCompletedOnce: snap.hasCompletedOnce || nextCompletedSubSteps >= plan.subSteps.length,
      };
      commitProgress(nextSnap);

      if (nextMode === 'showcase') {
        const { placedSet } = computeBrickSets(nextSnap);
        stageRef.current?.syncBuildState(placedSet, new Set(), [brickId]);
        window.setTimeout(() => {
          setActivePreset('hero');
          stageRef.current?.playVictoryCelebration();
        }, 260);
        victoryCardTimerRef.current = window.setTimeout(() => {
          victoryCardTimerRef.current = null;
          void openCommemorativeCard();
        }, 2950);
      } else {
        const { placedSet, ghostSet } = computeBrickSets(nextSnap);
        stageRef.current?.syncBuildState(placedSet, ghostSet, [brickId]);
      }

      return true;
    },
    [
      commitProgress,
      computeBrickSets,
      getSubStepFocusY,
      openCommemorativeCard,
      plan,
      showToast,
      stepMetaMap,
      stopAutoTimers,
    ],
  );

  const placeNextInGroup = useCallback(
    (groupKey: string): boolean => {
      const snap = progressRef.current;
      if (snap.mode !== 'building' || snap.completedSubSteps >= plan.subSteps.length) return false;
      const sub = plan.subSteps[snap.completedSubSteps];
      const group = sub.trayGroups.find((g) => g.key === groupKey);
      if (!group) return false;
      const { ghostSet } = computeBrickSets(snap);
      const nextId = group.brickIds.find((id) => ghostSet.has(id));
      if (!nextId) return false;
      return placeBrickById(nextId);
    },
    [computeBrickSets, placeBrickById, plan],
  );

  const placeNextInSubStep = useCallback((): boolean => {
    const snap = progressRef.current;
    if (snap.mode !== 'building' || snap.completedSubSteps >= plan.subSteps.length) return false;
    const sub = plan.subSteps[snap.completedSubSteps];
    const { ghostSet } = computeBrickSets(snap);
    const nextBrick = sub.bricks.find((b) => ghostSet.has(b.id));
    if (!nextBrick) return false;
    return placeBrickById(nextBrick.id);
  }, [computeBrickSets, placeBrickById, plan]);

  /** 初始化 Three.js 舞台 */
  useEffect(() => {
    brickAudio.setMuted(initialProgress.muted);

    const el = stageContainerRef.current;
    if (!el) return;

    const stage = new BrickStage(el, blueprint, knollingLayout, {
      onGhostClick: (brickId) => {
        placeBrickById(brickId);
      },
      onIntroBrickTick: (p) => {
        brickAudio.playIntroWaveTick(p);
      },
      onIntroComplete: () => {
        setIntroFinished(true);
        brickAudio.playIntroFinish();
      },
      onKnollingSelect: (groupKey) => {
        if (groupKey !== null) {
          brickAudio.playSnap(2);
        }
        setSelectedKnollingKey((prev) => (prev === groupKey ? null : groupKey));
      },
      onMedalClick: () => {
        brickAudio.playMedalChime();
      },
      onPhysicsPoke: () => {
        brickAudio.playPokeClatter();
      },
      onPhysicsRewindComplete: () => {
        setPhysicsMode('idle');
        setActivePreset('hero');
        showToast(
          `时光倒流完成！${plan.totalBricks.toLocaleString()} 块积木已完好合体`,
          'step',
          2200,
        );
      },
    });
    stageRef.current = stage;

    if (initialProgress.mode === 'intro') {
      setIntroFinished(false);
      stage.showSealedGiftBox();
    } else if (initialProgress.mode === 'showcase') {
      stage.enterShowcaseMode();
    } else {
      const { placedSet, ghostSet } = computeBrickSets(initialProgress);
      stage.syncBuildState(placedSet, ghostSet, []);
      const sub = plan.subSteps[initialProgress.completedSubSteps];
      if (sub) {
        setActivePreset(sub.recommendedCamera);
        stage.setCameraPreset(sub.recommendedCamera, true, getSubStepFocusY(sub));
      }
    }

    return () => {
      stopAutoTimers();
      cancelTransitionTimers();
      stage.dispose();
      stageRef.current = null;
    };
  }, [
    blueprint,
    cancelTransitionTimers,
    computeBrickSets,
    getSubStepFocusY,
    initialProgress,
    knollingLayout,
    placeBrickById,
    plan,
    showToast,
    stopAutoTimers,
  ]);

  useEffect(() => {
    if (
      progress.mode === 'showcase' &&
      !knollingMode &&
      physicsMode === 'idle' &&
      reviewStepId === null
    ) {
      stageRef.current?.setExplodeFactor(explodeFactor);
    }
  }, [explodeFactor, knollingMode, physicsMode, progress.mode, reviewStepId]);

  useEffect(() => {
    const unlock = () => brickAudio.unlockOnUserGesture();
    window.addEventListener('pointerdown', unlock, { passive: true });
    window.addEventListener('keydown', unlock);
    return () => {
      window.removeEventListener('pointerdown', unlock);
      window.removeEventListener('keydown', unlock);
    };
  }, []);

  useEffect(() => {
    if (typeof window === 'undefined') return;
    const mq = window.matchMedia('(max-width: 720px)');
    const onChange = () => setIsNarrowScreen(mq.matches);
    onChange();
    mq.addEventListener('change', onChange);
    return () => mq.removeEventListener('change', onChange);
  }, []);

  useEffect(() => {
    if (!knollingMode || !selectedKnollingKey || !showInventoryDrawer) return;
    if (isNarrowScreen && sheetSnap === 'collapsed') return;
    inventoryRowRefs.current
      .get(selectedKnollingKey)
      ?.scrollIntoView({ behavior: 'smooth', block: 'nearest' });
  }, [isNarrowScreen, knollingMode, selectedKnollingKey, sheetSnap, showInventoryDrawer]);

  const activeKnollingKey = selectedKnollingKey ?? hoveredKnollingKey;
  const activeKnollingGroup = activeKnollingKey
    ? knollingGroupMap.get(activeKnollingKey) ?? null
    : null;

  useEffect(() => {
    if (progress.mode === 'showcase' && knollingMode) {
      stageRef.current?.setKnollingHighlight(activeKnollingKey);
    }
  }, [activeKnollingKey, knollingMode, progress.mode]);

  useEffect(() => {
    if (progress.mode !== 'building' || reviewStepId !== null) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.code !== 'Space') return;
      const tag = (e.target as HTMLElement | null)?.tagName;
      if (tag === 'INPUT' || tag === 'TEXTAREA') return;
      e.preventDefault();
      placeNextInSubStep();
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [placeNextInSubStep, progress.mode, reviewStepId]);

  const handleStartFreshBuild = useCallback(() => {
    if (isTransitioning) return;
    stopAutoTimers();
    cancelTransitionTimers();
    setIsTransitioning(true);
    setReviewStepId(null);
    setShowStepCatalog(false);
    setShowVictoryCard(false);
    setPhysicsMode('idle');
    setKnollingMode(false);
    setHoveredKnollingKey(null);
    setSelectedKnollingKey(null);
    setExplodeFactor(0);
    brickAudio.playDisassemble();

    stageRef.current?.playDisassembleTransition(() => {
      const fresh = clearProgressKeepPrefs(
        progressRef.current.muted,
        progressRef.current.hasCompletedOnce,
      );
      progressRef.current = fresh;
      setProgress(fresh);
      const { placedSet, ghostSet } = computeBrickSets(fresh);
      stageRef.current?.syncBuildState(placedSet, ghostSet, []);
      const firstSub = plan.subSteps[0];
      setActivePreset('hero');
      stageRef.current?.setCameraPreset(
        'hero',
        false,
        firstSub ? getSubStepFocusY(firstSub) : 2,
      );
      setIsTransitioning(false);
      showToast('第 1 步：稳固橘色小短腿 · 点击画布虚影或下方零件开始拼装', 'step', 2800);
    });
  }, [
    cancelTransitionTimers,
    computeBrickSets,
    getSubStepFocusY,
    isTransitioning,
    plan.subSteps,
    showToast,
    stopAutoTimers,
  ]);

  const handleUnboxGift = useCallback(() => {
    if (giftStage !== 'sealed') return;
    brickAudio.unlockOnUserGesture();
    brickAudio.playGiftUnbox();

    const cardEl = greetingCardRef.current;
    const targetEl = titleCardRef.current;
    if (cardEl && targetEl) {
      const cardRect = cardEl.getBoundingClientRect();
      const targetRect = targetEl.getBoundingClientRect();
      const dx =
        targetRect.left + targetRect.width * 0.5 - (cardRect.left + cardRect.width * 0.5);
      const dy =
        targetRect.top + targetRect.height * 0.5 - (cardRect.top + cardRect.height * 0.5);
      const scale = Math.max(
        0.28,
        Math.min(0.68, targetRect.width / Math.max(cardRect.width, 1)),
      );
      setGreetingFlyStyle({
        transform: `translate(${dx.toFixed(1)}px, ${dy.toFixed(1)}px) scale(${scale.toFixed(3)})`,
        opacity: 0,
      });
    } else {
      setGreetingFlyStyle({ transform: 'translate(-220px, -260px) scale(0.38)', opacity: 0 });
    }

    setGiftStage('flying');
    setIntroFinished(false);
    stageRef.current?.playUnboxToIntro();

    if (giftFlyTimerRef.current !== null) {
      window.clearTimeout(giftFlyTimerRef.current);
    }
    giftFlyTimerRef.current = window.setTimeout(() => {
      giftFlyTimerRef.current = null;
      setGiftStage('opened');
      setGreetingFlyStyle(undefined);
    }, 520);
  }, [giftStage]);

  const handleReplayIntro = useCallback(() => {
    stopAutoTimers();
    cancelTransitionTimers();
    brickAudio.unlockOnUserGesture();
    setGiftStage('opened');
    setGreetingFlyStyle(undefined);
    setIntroFinished(false);
    setConfirmingReset(false);
    setReviewStepId(null);
    setShowStepCatalog(false);
    setShowVictoryCard(false);
    setPhysicsMode('idle');
    setExplodeFactor(0);
    const next: PersistedProgress = { ...progressRef.current, mode: 'intro' };
    commitProgress(next);
    stageRef.current?.playIntroShowcase();
  }, [cancelTransitionTimers, commitProgress, stopAutoTimers]);

  const handleResetToInitial = useCallback(() => {
    const hasPartialBuild =
      progressRef.current.mode === 'building' &&
      (progressRef.current.completedSubSteps > 0 ||
        progressRef.current.currentPlacedIds.length > 0);
    if (hasPartialBuild && !confirmingReset) {
      setConfirmingReset(true);
      if (resetConfirmTimerRef.current !== null) {
        window.clearTimeout(resetConfirmTimerRef.current);
      }
      resetConfirmTimerRef.current = window.setTimeout(() => {
        resetConfirmTimerRef.current = null;
        setConfirmingReset(false);
      }, 3200);
      return;
    }

    stopAutoTimers();
    cancelTransitionTimers();
    setConfirmingReset(false);
    setReviewStepId(null);
    setShowStepCatalog(false);
    setShowVictoryCard(false);
    setKnollingMode(false);
    setHoveredKnollingKey(null);
    setSelectedKnollingKey(null);
    setPhysicsMode('idle');
    setExplodeFactor(0);
    setIntroFinished(false);
    setGiftStage('sealed');
    setGreetingFlyStyle(undefined);
    setActivePreset('hero');

    const fresh = resetToInitialProgress();
    progressRef.current = fresh;
    setProgress(fresh);
    brickAudio.setMuted(false);
    brickAudio.unlockOnUserGesture();
    stageRef.current?.showSealedGiftBox();
  }, [cancelTransitionTimers, confirmingReset, stopAutoTimers]);

  const handleEnterShowcase = useCallback(() => {
    stopAutoTimers();
    cancelTransitionTimers();
    setReviewStepId(null);
    setShowStepCatalog(false);
    setPhysicsMode('idle');
    setKnollingMode(false);
    setHoveredKnollingKey(null);
    setSelectedKnollingKey(null);
    const next: PersistedProgress = { ...progressRef.current, mode: 'showcase' };
    commitProgress(next);
    stageRef.current?.enterShowcaseMode();
    setActivePreset('hero');
    stageRef.current?.setCameraPreset('hero');
  }, [cancelTransitionTimers, commitProgress, stopAutoTimers]);

  const handleToggleKnolling = useCallback(() => {
    if (progressRef.current.mode !== 'showcase') return;
    cancelTransitionTimers();
    setReviewStepId(null);
    setShowStepCatalog(false);
    setShowVictoryCard(false);
    setPhysicsMode('idle');
    setKnollingMode((prev) => {
      const next = !prev;
      setHoveredKnollingKey(null);
      setSelectedKnollingKey(null);
      setSheetDragHeightPx(null);
      if (next) {
        setExplodeFactor(0);
        if (window.innerWidth <= 720) {
          setShowInventoryDrawer(true);
          setSheetSnap('collapsed');
        }
        setActivePreset('knolling');
        brickAudio.playDisassemble();
        stageRef.current?.setKnollingActive(true);
      } else {
        setActivePreset('hero');
        brickAudio.playStepDone();
        stageRef.current?.setKnollingActive(false);
      }
      return next;
    });
  }, [cancelTransitionTimers]);

  const getSnapHeightPx = useCallback((snap: SheetSnap): number => {
    const vh = typeof window !== 'undefined' ? window.innerHeight : 760;
    if (snap === 'collapsed') return 54;
    if (snap === 'half') return Math.round(vh * 0.42);
    return Math.round(vh * 0.72);
  }, []);

  const handleSheetPointerDown = (e: React.PointerEvent<HTMLDivElement>) => {
    if (!isNarrowScreen) return;
    e.currentTarget.setPointerCapture(e.pointerId);
    const currentH =
      inventoryDrawerRef.current?.getBoundingClientRect().height ?? getSnapHeightPx(sheetSnap);
    sheetDragRef.current = {
      pointerId: e.pointerId,
      startY: e.clientY,
      startHeight: currentH,
      moved: false,
    };
  };

  const handleSheetPointerMove = (e: React.PointerEvent<HTMLDivElement>) => {
    const drag = sheetDragRef.current;
    if (!drag || drag.pointerId !== e.pointerId) return;
    const dy = drag.startY - e.clientY;
    if (Math.abs(dy) > 5) drag.moved = true;
    if (!drag.moved) return;
    const maxH = Math.round(window.innerHeight * 0.78);
    setSheetDragHeightPx(Math.max(52, Math.min(maxH, drag.startHeight + dy)));
  };

  const handleSheetPointerUp = (e: React.PointerEvent<HTMLDivElement>) => {
    const drag = sheetDragRef.current;
    if (!drag || drag.pointerId !== e.pointerId) return;
    sheetDragRef.current = null;
    if (e.currentTarget.hasPointerCapture(e.pointerId)) {
      e.currentTarget.releasePointerCapture(e.pointerId);
    }

    if (!drag.moved) {
      setSheetDragHeightPx(null);
      setSheetSnap((prev) =>
        prev === 'collapsed' ? 'half' : prev === 'half' ? 'expanded' : 'collapsed',
      );
      return;
    }

    const finalH = sheetDragHeightPx ?? drag.startHeight;
    const candidates: SheetSnap[] = ['collapsed', 'half', 'expanded'];
    let best: SheetSnap = 'half';
    let bestDist = Infinity;
    for (const snap of candidates) {
      const dist = Math.abs(finalH - getSnapHeightPx(snap));
      if (dist < bestDist) {
        bestDist = dist;
        best = snap;
      }
    }
    setSheetDragHeightPx(null);
    setSheetSnap(best);
  };

  const handleResumeBuild = useCallback(() => {
    stopAutoTimers();
    cancelTransitionTimers();
    setReviewStepId(null);
    setShowStepCatalog(false);
    setShowVictoryCard(false);
    setPhysicsMode('idle');
    setKnollingMode(false);
    setHoveredKnollingKey(null);
    setSelectedKnollingKey(null);
    setExplodeFactor(0);
    const next: PersistedProgress = { ...progressRef.current, mode: 'building' };
    commitProgress(next);
    const { placedSet, ghostSet } = computeBrickSets(next);
    stageRef.current?.syncBuildState(placedSet, ghostSet, []);
    const sub = plan.subSteps[next.completedSubSteps];
    if (sub) {
      setActivePreset(sub.recommendedCamera);
      stageRef.current?.setCameraPreset(sub.recommendedCamera, false, getSubStepFocusY(sub));
    }
  }, [
    cancelTransitionTimers,
    commitProgress,
    computeBrickSets,
    getSubStepFocusY,
    plan,
    stopAutoTimers,
  ]);

  const handlePreviewStep = useCallback(
    (stepId: BuildStepId) => {
      stopAutoTimers();
      cancelTransitionTimers();
      setKnollingMode(false);
      setShowVictoryCard(false);
      setPhysicsMode('idle');
      setExplodeFactor(0);
      setReviewStepId(stepId);
      stageRef.current?.enterReviewStep(stepId);
      const preset = getRecommendedCameraForStepId(stepId);
      setActivePreset(preset);
      stageRef.current?.setCameraPreset(preset, false);
    },
    [cancelTransitionTimers, getRecommendedCameraForStepId, stopAutoTimers],
  );

  const handleExitReview = useCallback(() => {
    setReviewStepId(null);
    const snap = progressRef.current;
    if (snap.mode === 'showcase') {
      stageRef.current?.enterShowcaseMode();
      setActivePreset('hero');
      stageRef.current?.setCameraPreset('hero', false);
    } else if (snap.mode === 'building') {
      const { placedSet, ghostSet } = computeBrickSets(snap);
      stageRef.current?.syncBuildState(placedSet, ghostSet, []);
      const sub = plan.subSteps[snap.completedSubSteps];
      if (sub) {
        setActivePreset(sub.recommendedCamera);
        stageRef.current?.setCameraPreset(sub.recommendedCamera, false, getSubStepFocusY(sub));
      }
    }
  }, [computeBrickSets, getSubStepFocusY, plan]);

  const handleJumpBuildToStep = useCallback(
    (stepId: BuildStepId) => {
      stopAutoTimers();
      const targetSubIndex = stepFirstSubStepIndex.get(stepId) ?? 0;
      const next: PersistedProgress = {
        ...progressRef.current,
        mode: 'building',
        completedSubSteps: targetSubIndex,
        currentPlacedIds: [],
      };
      commitProgress(next);
      setReviewStepId(null);
      setShowStepCatalog(false);
      setPhysicsMode('idle');
      setKnollingMode(false);
      setExplodeFactor(0);

      const { placedSet, ghostSet } = computeBrickSets(next);
      stageRef.current?.syncBuildState(placedSet, ghostSet, []);
      const sub = plan.subSteps[targetSubIndex];
      if (sub) {
        setActivePreset(sub.recommendedCamera);
        stageRef.current?.setCameraPreset(sub.recommendedCamera, false, getSubStepFocusY(sub));
        showToast(`已定位至步骤 ${stepId} · ${sub.stepTitle}`, 'step', 2200);
      }
    },
    [
      commitProgress,
      computeBrickSets,
      getSubStepFocusY,
      plan,
      showToast,
      stepFirstSubStepIndex,
      stopAutoTimers,
    ],
  );

  const handleCompleteCurrentSubStep = useCallback(() => {
    stopAutoTimers();
    const targetSubIndex = progressRef.current.completedSubSteps;
    if (targetSubIndex >= plan.subSteps.length) return;

    placeNextInSubStep();
    waveIntervalRef.current = window.setInterval(() => {
      if (
        progressRef.current.mode !== 'building' ||
        progressRef.current.completedSubSteps !== targetSubIndex
      ) {
        stopAutoTimers();
        return;
      }
      const ok = placeNextInSubStep();
      if (!ok) stopAutoTimers();
    }, 18);
  }, [placeNextInSubStep, plan, stopAutoTimers]);

  const handleTrayPointerDown = (group: TrayPartGroup) => {
    stopAutoTimers();
    placeNextInGroup(group.key);

    holdTimeoutRef.current = window.setTimeout(() => {
      holdIntervalRef.current = window.setInterval(() => {
        const ok = placeNextInGroup(group.key);
        if (!ok) stopAutoTimers();
      }, 64);
    }, 200);
  };

  const handleToggleMute = () => {
    const nextMuted = !progressRef.current.muted;
    brickAudio.setMuted(nextMuted);
    commitProgress({ ...progressRef.current, muted: nextMuted });
  };

  const handlePreset = (preset: CameraPreset) => {
    setActivePreset(preset);
    const focusY =
      reviewStepId === null && progressRef.current.mode === 'building' && currentSubStep
        ? getSubStepFocusY(currentSubStep)
        : undefined;
    stageRef.current?.setCameraPreset(preset, false, focusY);
  };

  const handleExportSnapshot = () => {
    const filename = knollingMode ? 'nemo-bricks-inventory.png' : 'nemo-bricks.png';
    stageRef.current?.exportSnapshotPng(filename);
    showToast(`高清图片已保存为 ${filename}`, 'step', 2200);
  };

  const handleDownloadVictoryCard = () => {
    const targetUrl = exportMode === 'card' ? victoryCardUrl : transparentSnapshotUrl;
    if (!targetUrl) return;
    const filename =
      exportMode === 'card'
        ? `nemo-bricks-set-${GIFT_CARD_CONFIG.setCode}-card.png`
        : 'nemo-bricks-transparent.png';
    downloadDataUrlPng(targetUrl, filename);
    showToast(`图片已保存为 ${filename}`, 'victory', 2400);
  };

  const handleTriggerPhysicsCollapse = () => {
    if (progressRef.current.mode !== 'showcase') return;
    stopAutoTimers();
    cancelTransitionTimers();
    setReviewStepId(null);
    setShowStepCatalog(false);
    setShowVictoryCard(false);
    setKnollingMode(false);
    setExplodeFactor(0);
    setPhysicsMode('collapsed');
    setActivePreset('hero');
    brickAudio.playCollapseClatter();
    stageRef.current?.triggerPhysicsCollapse();
  };

  const handleTriggerPhysicsRewind = () => {
    if (physicsMode !== 'collapsed') return;
    setPhysicsMode('rewinding');
    brickAudio.playRewind();
    stageRef.current?.triggerPhysicsRewind();
  };

  const activeExportUrl = exportMode === 'card' ? victoryCardUrl : transparentSnapshotUrl;

  const currentPlacedSet = useMemo(
    () => new Set(progress.currentPlacedIds),
    [progress.currentPlacedIds],
  );

  const currentAttachableSet = useMemo(() => {
    if (!currentSubStep) return new Set<string>();
    return computeAttachableGhostIds(currentSubStep, placedBeforeSubStepCells, currentPlacedSet);
  }, [currentPlacedSet, currentSubStep, placedBeforeSubStepCells]);

  const currentSubRemaining = currentSubStep
    ? currentSubStep.bricks.length - progress.currentPlacedIds.length
    : 0;

  const activeStepIdForCatalog: BuildStepId | null = isAllCompleted
    ? null
    : currentSubStep?.stepId ?? null;
  const reviewStepMeta = reviewStepId ? stepMetaMap.get(reviewStepId) ?? null : null;

  return (
    <main className="studio-shell">
      <div
        ref={stageContainerRef}
        className="stage-viewport"
        aria-label="尼莫积木工坊 3D 交互画布"
      />

      {/* 顶部极简导航与进度栏 */}
      <header className="top-bar">
        {reviewStepMeta ? (
          <div className="title-card progress-card">
            <div className="title-row">
              <span className="step-pill">
                回看 {reviewStepMeta.id} / {blueprint.steps.length}
              </span>
              <h1 className="title-text">{reviewStepMeta.title}</h1>
            </div>
            <div className="meta-line">
              <span>{reviewStepMeta.subtitle}</span>
              <span>·</span>
              <span>只读预览（不改当前进度）</span>
            </div>
          </div>
        ) : progress.mode === 'building' && currentSubStep ? (
          <div className="title-card progress-card">
            <div className="title-row">
              <span className="step-pill">
                步骤 {currentSubStep.stepId} / {blueprint.steps.length}
              </span>
              <h1 className="title-text">{currentSubStep.stepTitle}</h1>
              {currentSubStep.partTotalInStep > 1 && (
                <span className="substep-badge">
                  第 {currentSubStep.partIndexInStep}/{currentSubStep.partTotalInStep} 节
                </span>
              )}
              <button
                type="button"
                className={`reset-initial-btn ${confirmingReset ? 'is-confirming' : ''}`}
                onClick={handleResetToInitial}
                title="清空全部进度并回到最初始开场状态"
              >
                {confirmingReset ? '确认重置？' : '重置'}
              </button>
            </div>
            <div className="progress-track-row">
              <div className="progress-track" aria-hidden="true">
                <div className="progress-fill" style={{ width: `${percentDone}%` }} />
              </div>
              <span className="progress-num">
                {placedTotalCount.toLocaleString()} / {plan.totalBricks.toLocaleString()} (
                {percentDone}%)
              </span>
            </div>
          </div>
        ) : (
          <div
            ref={titleCardRef}
            className={`title-card ${
              progress.mode === 'intro' && giftStage !== 'opened' ? 'is-hidden-for-gift' : ''
            }`}
          >
            <div className="title-row">
              <h1 className="title-text">
                {progress.mode === 'showcase' && physicsMode !== 'idle'
                  ? '尼莫 · 自由拆玩'
                  : progress.mode === 'showcase' && knollingMode
                    ? '尼莫 · 零件盘点'
                    : GIFT_CARD_CONFIG.title}
              </h1>
              {progress.mode === 'showcase' && physicsMode !== 'idle' && (
                <span className="step-pill">物理推倒</span>
              )}
              {progress.mode === 'showcase' && physicsMode === 'idle' && knollingMode && (
                <span className="step-pill">3D Knolling</span>
              )}
              {progress.mode === 'showcase' &&
                physicsMode === 'idle' &&
                !knollingMode &&
                isAllCompleted && <span className="status-tag">已完工</span>}
              {progress.mode !== 'intro' && !knollingMode && physicsMode === 'idle' && (
                <button
                  type="button"
                  className="reset-initial-btn"
                  onClick={handleResetToInitial}
                  title="清空全部进度并回到最初始开场状态"
                >
                  重置
                </button>
              )}
            </div>
            <div className="meta-line">
              {progress.mode === 'showcase' && physicsMode !== 'idle' ? (
                <>
                  <span>已散落 {plan.totalBricks.toLocaleString()} 块积木</span>
                  <span>·</span>
                  <span>点击任意散砖可拨动推开</span>
                </>
              ) : progress.mode === 'showcase' && knollingMode ? (
                <>
                  <span>共 {knollingLayout.totalBricks.toLocaleString()} 块</span>
                  <span>·</span>
                  <span>{knollingLayout.colorSummaries.length} 种颜色</span>
                  <span>·</span>
                  <span>{knollingLayout.groups.length} 种规格</span>
                </>
              ) : progress.mode === 'intro' ? (
                <>
                  <span>{plan.totalBricks.toLocaleString()} PCS</span>
                  <span>·</span>
                  <span>{GIFT_CARD_CONFIG.editionBadge}</span>
                  <span>·</span>
                  <span className="meta-greeting">{GIFT_CARD_CONFIG.greeting}</span>
                </>
              ) : (
                <>
                  <span>{plan.totalBricks.toLocaleString()} 块实体级咬合积木</span>
                  <span>·</span>
                  <span>10 步逐层立体拼搭</span>
                </>
              )}
            </div>
          </div>
        )}

        <nav
          className={`toolbar-group ${
            progress.mode !== 'intro' && !knollingMode && physicsMode === 'idle'
              ? 'is-mobile-grid'
              : 'is-mobile-row'
          }`}
          aria-label="视角与工具"
        >
          {progress.mode === 'showcase' && knollingMode ? (
            <>
              {(
                [
                  ['knolling', '斜俯视'],
                  ['top', '顶视'],
                ] as Array<[CameraPreset, string]>
              ).map(([preset, label]) => (
                <button
                  key={preset}
                  type="button"
                  className={`icon-btn ${activePreset === preset ? 'is-active' : ''}`}
                  onClick={() => handlePreset(preset)}
                >
                  {label}
                </button>
              ))}
              <button
                type="button"
                className={`icon-btn ${
                  showInventoryDrawer && (!isNarrowScreen || sheetSnap !== 'collapsed')
                    ? 'is-active'
                    : ''
                }`}
                onClick={() => {
                  if (isNarrowScreen) {
                    setShowInventoryDrawer(true);
                    setSheetSnap((prev) => (prev === 'collapsed' ? 'half' : 'collapsed'));
                  } else {
                    setShowInventoryDrawer((prev) => !prev);
                  }
                }}
              >
                分类清单
              </button>
            </>
          ) : (
            progress.mode !== 'intro' &&
            (
              [
                ['hero', '45°'],
                ['front', '正面'],
                ['side', '侧面'],
                ['back', '背面'],
              ] as Array<[CameraPreset, string]>
            ).map(([preset, label]) => (
              <button
                key={preset}
                type="button"
                className={`icon-btn ${activePreset === preset ? 'is-active' : ''}`}
                onClick={() => handlePreset(preset)}
              >
                {label}
              </button>
            ))
          )}

          {progress.mode !== 'intro' &&
            !(progress.mode === 'showcase' && (knollingMode || physicsMode !== 'idle')) && (
              <button
                type="button"
                className={`icon-btn ${showStepCatalog || reviewStepId !== null ? 'is-active' : ''}`}
                onClick={() => setShowStepCatalog((prev) => !prev)}
              >
                步骤目录
              </button>
            )}

          <button
            type="button"
            className={`icon-btn ${progress.muted ? 'is-muted' : ''}`}
            onClick={handleToggleMute}
            aria-label={progress.muted ? '开启音效' : '静音'}
          >
            {progress.muted ? '静音' : '音效开'}
          </button>

          {progress.mode === 'building' && (
            <button type="button" className="icon-btn" onClick={handleEnterShowcase}>
              看成品
            </button>
          )}

          {progress.mode === 'showcase' && !isAllCompleted && (
            <button type="button" className="icon-btn is-primary-soft" onClick={handleResumeBuild}>
              {isNarrowScreen ? `续拼 ${percentDone}%` : `继续拼搭 (${percentDone}%)`}
            </button>
          )}
        </nav>
      </header>

      {/* 轻柔非阻塞提示 */}
      {toast && (
        <div
          key={toast.id}
          className={`toast-banner toast-${toast.accent ?? 'step'}`}
          role="status"
          aria-live="polite"
        >
          {toast.text}
        </div>
      )}

      {/* 零件盘点浮标 */}
      {progress.mode === 'showcase' && knollingMode && activeKnollingGroup && (
        <div
          className={`knolling-pill ${showInventoryDrawer && !isNarrowScreen ? 'has-drawer' : ''}`}
          role="status"
          aria-live="polite"
        >
          <BrickSwatch
            color={activeKnollingGroup.color}
            w={activeKnollingGroup.shortSide}
            d={activeKnollingGroup.longSide}
            isTile={activeKnollingGroup.isTile}
          />
          <span className="knolling-pill-title">
            {activeKnollingGroup.colorLabel} · {activeKnollingGroup.shortSide}×
            {activeKnollingGroup.longSide}
            {activeKnollingGroup.isTile ? ' 平砖' : ''}
          </span>
          <span className="knolling-pill-count">
            {activeKnollingGroup.count} 块 (
            {((activeKnollingGroup.count / knollingLayout.totalBricks) * 100).toFixed(1)}%)
          </span>
          {selectedKnollingKey && (
            <button
              type="button"
              className="knolling-clear-btn"
              onClick={() => setSelectedKnollingKey(null)}
              aria-label="取消高亮锁定"
            >
              取消
            </button>
          )}
        </div>
      )}

      {/* 零件盘点统计清单（桌面右侧 / 窄屏可拖拽底部抽屉） */}
      {progress.mode === 'showcase' && knollingMode && showInventoryDrawer && (
        <aside
          ref={inventoryDrawerRef}
          className={`inventory-drawer ${
            isNarrowScreen ? `is-bottom-sheet snap-${sheetSnap}` : ''
          } ${sheetDragHeightPx !== null ? 'is-dragging' : ''}`}
          style={
            isNarrowScreen && sheetDragHeightPx !== null
              ? { height: `${sheetDragHeightPx}px` }
              : undefined
          }
          aria-label="积木分类统计清单"
        >
          <div
            className={`inventory-drawer-header ${isNarrowScreen ? 'sheet-drag-handle' : ''}`}
            onPointerDown={handleSheetPointerDown}
            onPointerMove={handleSheetPointerMove}
            onPointerUp={handleSheetPointerUp}
            onPointerCancel={handleSheetPointerUp}
          >
            {isNarrowScreen && <span className="sheet-grab-bar" aria-hidden="true" />}
            <div className="inventory-header-row">
              <span className="inventory-drawer-title">分类统计清单</span>
              <span className="inventory-drawer-total">
                {knollingLayout.totalBricks.toLocaleString()} 块
                {isNarrowScreen
                  ? sheetSnap === 'collapsed'
                    ? ' · 上滑展开'
                    : ' · 下滑收起'
                  : ''}
              </span>
            </div>
          </div>
          <div className="inventory-drawer-body">
            {knollingLayout.colorSummaries.map((cs) => (
              <div key={cs.color} className="inventory-color-block">
                <div className="inventory-color-head">
                  <span className="inventory-color-dot" style={{ backgroundColor: cs.hex }} />
                  <span className="inventory-color-name">{cs.label}</span>
                  <span className="inventory-color-sum">{cs.totalCount} 块</span>
                </div>
                <div className="inventory-spec-list">
                  {cs.groups.map((g) => {
                    const isSelected = selectedKnollingKey === g.key;
                    const isHovered = hoveredKnollingKey === g.key;
                    return (
                      <button
                        key={g.key}
                        ref={(el) => {
                          if (el) inventoryRowRefs.current.set(g.key, el);
                          else inventoryRowRefs.current.delete(g.key);
                        }}
                        type="button"
                        className={`inventory-spec-row ${
                          isSelected ? 'is-selected' : isHovered ? 'is-hovered' : ''
                        }`}
                        onMouseEnter={() => !isNarrowScreen && setHoveredKnollingKey(g.key)}
                        onMouseLeave={() => !isNarrowScreen && setHoveredKnollingKey(null)}
                        onClick={() => {
                          brickAudio.playSnap(2);
                          setSelectedKnollingKey((prev) => (prev === g.key ? null : g.key));
                          if (isNarrowScreen) {
                            setSheetDragHeightPx(null);
                            setSheetSnap('collapsed');
                          }
                        }}
                      >
                        <span className="inventory-spec-label">
                          {g.shortSide}×{g.longSide}
                          {g.isTile ? ' 平砖' : ''}
                        </span>
                        <span className="inventory-spec-count">×{g.count}</span>
                      </button>
                    );
                  })}
                </div>
              </div>
            ))}
          </div>
        </aside>
      )}

      {/* 10 步说明书目录 */}
      {showStepCatalog && progress.mode !== 'intro' && !knollingMode && (
        <aside className="step-catalog-drawer" aria-label="10 步拼搭目录">
          <div className="inventory-drawer-header">
            <span className="inventory-drawer-title">10 步说明书目录</span>
            <button
              type="button"
              className="knolling-clear-btn"
              onClick={() => setShowStepCatalog(false)}
            >
              收起
            </button>
          </div>
          <div className="step-catalog-list">
            {blueprint.steps.map((step) => {
              const firstIdx = stepFirstSubStepIndex.get(step.id) ?? 0;
              const isCompletedStep =
                isAllCompleted ||
                (activeStepIdForCatalog !== null && step.id < activeStepIdForCatalog);
              const isCurrentRealStep = activeStepIdForCatalog === step.id;
              const isReviewing = reviewStepId === step.id;

              return (
                <button
                  key={step.id}
                  type="button"
                  className={`step-catalog-item ${isReviewing ? 'is-selected' : ''} ${
                    isCurrentRealStep ? 'is-current' : ''
                  }`}
                  onClick={() => handlePreviewStep(step.id)}
                  title={`点击回看步骤 ${step.id}（第 ${firstIdx + 1} 节起）`}
                >
                  <span className="step-catalog-num">{String(step.id).padStart(2, '0')}</span>
                  <span className="step-catalog-main">
                    <span className="step-catalog-title-row">
                      <span className="step-catalog-name">{step.title}</span>
                    </span>
                    <span className="step-catalog-sub">{step.brickCount} 块</span>
                  </span>
                  <span className="step-catalog-state">
                    {isReviewing
                      ? '回看中'
                      : isCurrentRealStep
                        ? '当前'
                        : isCompletedStep
                          ? '✓'
                          : ''}
                  </span>
                </button>
              );
            })}
          </div>
        </aside>
      )}

      {/* 底部工作台：优先展示只读说明书回看 */}
      {reviewStepId !== null && reviewStepMeta && (
        <section className="bottom-dock review-dock" aria-label="说明书回看控制台">
          <div className="review-slider-wrap">
            <div className="slider-label-row">
              <span>
                说明书回看：步骤 {reviewStepId} / {blueprint.steps.length} · {reviewStepMeta.title}
              </span>
              <span>
                累计 {(stepCumulativeBricks.get(reviewStepId) ?? 0).toLocaleString()} /{' '}
                {plan.totalBricks.toLocaleString()} 块
              </span>
            </div>
            <div className="review-slider-controls">
              <button
                type="button"
                className="icon-btn review-step-btn"
                disabled={reviewStepId <= 1}
                onClick={() =>
                  reviewStepId > 1 && handlePreviewStep((reviewStepId - 1) as BuildStepId)
                }
              >
                上一步
              </button>
              <input
                type="range"
                min={1}
                max={blueprint.steps.length}
                step={1}
                value={reviewStepId}
                onChange={(e) => handlePreviewStep(Number(e.target.value) as BuildStepId)}
              />
              <button
                type="button"
                className="icon-btn review-step-btn"
                disabled={reviewStepId >= blueprint.steps.length}
                onClick={() =>
                  reviewStepId < blueprint.steps.length &&
                  handlePreviewStep((reviewStepId + 1) as BuildStepId)
                }
              >
                下一步
              </button>
            </div>
          </div>

          <div className="dock-actions">
            <button
              type="button"
              className="icon-btn"
              onClick={() => handleJumpBuildToStep(reviewStepId)}
            >
              从第 {reviewStepId} 步开始拼
            </button>
            <button
              type="button"
              className="primary-cta knolling-restore-btn"
              onClick={handleExitReview}
            >
              {progress.mode === 'showcase' ? '返回赏玩' : '返回当前进度'}
            </button>
          </div>
        </section>
      )}

      {/* 未拆封礼盒态：2027 新年祝福贺卡 */}
      {progress.mode === 'intro' && giftStage !== 'opened' && (
        <section
          className={`greeting-stage ${giftStage === 'flying' ? 'is-flying' : ''}`}
          aria-label="2027 新年礼物贺卡"
        >
          <div
            ref={greetingCardRef}
            className={`greeting-card ${giftStage === 'flying' ? 'is-flying' : ''}`}
            style={greetingFlyStyle}
          >
            <div className="greeting-card-top">
              <span className="greeting-set-code">SET #{GIFT_CARD_CONFIG.setCode}</span>
              <span className="greeting-pcs">
                {plan.totalBricks.toLocaleString()} PCS · {GIFT_CARD_CONFIG.editionBadge}
              </span>
            </div>

            <div className="greeting-dots" aria-hidden="true">
              {['#E78323', '#FAF7F1', '#ECC0B5', '#C82226', '#EBB934'].map((hex) => (
                <span
                  key={hex}
                  className={`greeting-dot ${hex === '#FAF7F1' ? 'is-light' : ''}`}
                  style={{ backgroundColor: hex }}
                />
              ))}
            </div>

            <h2 className="greeting-headline">{GIFT_CARD_CONFIG.greeting}</h2>
            <p className="greeting-desc">
              {GIFT_CARD_CONFIG.blessingLines.map((line, idx) => (
                <span key={idx} className="greeting-desc-line">
                  {line}
                </span>
              ))}
            </p>

            <button
              type="button"
              className="primary-cta greeting-open-btn"
              disabled={giftStage !== 'sealed'}
              onClick={handleUnboxGift}
            >
              拆开礼物
            </button>
          </div>
        </section>
      )}

      {reviewStepId === null && progress.mode === 'intro' && giftStage === 'opened' && (
        <section className="bottom-dock intro-dock intro-dock-reveal" aria-label="开场礼盒引导">
          <div className="intro-copy">
            <span className="intro-headline">
              {introFinished
                ? `${plan.totalBricks.toLocaleString()} 块积木 · 10 步逐层立体还原尼莫`
                : '正在开盒演示拼装过程…'}
            </span>
          </div>
          <div className="intro-actions">
            <button
              type="button"
              className="primary-cta"
              disabled={isTransitioning}
              onClick={handleStartFreshBuild}
            >
              {isTransitioning ? '正在拆盒…' : '拆盒拼搭'}
            </button>
            {introFinished && (
              <button type="button" className="icon-btn" onClick={handleReplayIntro}>
                重播演示
              </button>
            )}
          </div>
        </section>
      )}

      {reviewStepId === null && progress.mode === 'building' && currentSubStep && (
        <section className="bottom-dock build-dock" aria-label="当前小节零件托盘">
          <div className="tray-header">
            <span className="tray-hint">
              点击画布虚影，或点按 / 长按下方零件连发拼装（空格键可连拼）
            </span>
            <div className="tray-header-actions">
              <span className="tray-remain">本节剩余 {currentSubRemaining} 块</span>
              <button
                type="button"
                className="icon-btn is-primary-soft"
                onClick={handleCompleteCurrentSubStep}
              >
                拼完本节
              </button>
            </div>
          </div>

          <div className="tray-list" role="list">
            {currentSubStep.trayGroups.map((group) => {
              const remaining = group.brickIds.filter((id) => !currentPlacedSet.has(id)).length;
              const attachableNow = group.brickIds.filter((id) =>
                currentAttachableSet.has(id),
              ).length;
              const isDone = remaining === 0;
              const isWaitingSupport = !isDone && attachableNow === 0;

              return (
                <button
                  key={group.key}
                  type="button"
                  role="listitem"
                  disabled={isDone || isWaitingSupport}
                  title={isWaitingSupport ? '请先拼放相邻支撑砖' : undefined}
                  className={`part-card ${isDone ? 'is-done' : ''} ${
                    isWaitingSupport ? 'is-waiting' : ''
                  }`}
                  onPointerDown={() => !isDone && !isWaitingSupport && handleTrayPointerDown(group)}
                  onPointerUp={stopAutoTimers}
                  onPointerLeave={() => {
                    stopAutoTimers();
                    stageRef.current?.setHighlightedTrayColor(null);
                  }}
                  onPointerCancel={stopAutoTimers}
                  onPointerEnter={() =>
                    !isDone &&
                    !isWaitingSupport &&
                    stageRef.current?.setHighlightedTrayColor(group.color)
                  }
                >
                  <BrickSwatch
                    color={group.color}
                    w={group.w}
                    d={group.d}
                    isTile={group.isTile}
                  />
                  <span className="part-meta">
                    <span className="part-size">
                      {group.w}×{group.d}
                      {group.isTile ? ' 平' : ''}
                    </span>
                    <span className="part-color-name">{BRICK_PALETTE[group.color].label}</span>
                  </span>
                  <span className="part-count">{isDone ? '✓' : `×${remaining}`}</span>
                </button>
              );
            })}
          </div>
        </section>
      )}

      {reviewStepId === null &&
        progress.mode === 'showcase' &&
        !knollingMode &&
        physicsMode === 'idle' && (
          <section className="bottom-dock showcase-dock" aria-label="完工赏玩控制台">
            <label className="slider-field showcase-slider">
              <div className="slider-label-row">
                <span>爆炸拆解视图</span>
                <span>{Math.round(explodeFactor * 100)}%</span>
              </div>
              <input
                type="range"
                min={0}
                max={1}
                step={0.02}
                value={explodeFactor}
                onChange={(e) => setExplodeFactor(Number(e.target.value))}
              />
            </label>

            <div className="dock-actions">
              <button type="button" className="icon-btn" onClick={handleToggleKnolling}>
                零件盘点
              </button>
              <button type="button" className="icon-btn" onClick={handleTriggerPhysicsCollapse}>
                推倒拆玩
              </button>
              <button
                type="button"
                className="icon-btn"
                onClick={() => void openCommemorativeCard()}
              >
                纪念卡
              </button>
              <button
                type="button"
                className="icon-btn is-primary-soft"
                disabled={isTransitioning}
                onClick={handleStartFreshBuild}
              >
                重新拼搭
              </button>
            </div>
          </section>
        )}

      {reviewStepId === null && progress.mode === 'showcase' && physicsMode !== 'idle' && (
        <section className="bottom-dock physics-dock" aria-label="自由拆玩物理推倒控制台">
          <span className="knolling-dock-hint">
            {physicsMode === 'rewinding'
              ? '正在时光倒流，将全部散落积木吸回原位…'
              : '点击画面任意散落积木可拨动推开 · 也可随时一键时光倒流复原'}
          </span>
          <div className="dock-actions">
            <button
              type="button"
              className="icon-btn"
              disabled={physicsMode === 'rewinding'}
              onClick={() => stageRef.current?.pokePhysicsPile()}
            >
              再推一把
            </button>
            <button
              type="button"
              className="primary-cta knolling-restore-btn"
              disabled={physicsMode === 'rewinding'}
              onClick={handleTriggerPhysicsRewind}
            >
              {physicsMode === 'rewinding' ? '时光倒流中…' : '时光倒流复原'}
            </button>
          </div>
        </section>
      )}

      {reviewStepId === null && progress.mode === 'showcase' && knollingMode && (
        <section className="bottom-dock knolling-dock" aria-label="零件盘点控制台">
          <span className="knolling-dock-hint">
            已将 {knollingLayout.totalBricks.toLocaleString()} 块积木分类堆叠 · 点击任意 3D
            积木堆或清单条目即可高亮定位
          </span>
          <div className="dock-actions">
            <button type="button" className="icon-btn" onClick={handleExportSnapshot}>
              保存盘点图
            </button>
            <button
              type="button"
              className="primary-cta knolling-restore-btn"
              onClick={handleToggleKnolling}
            >
              还原尼莫
            </button>
          </div>
        </section>
      )}

      {/* 原生 <dialog> 纪念卡与透明背景导出浮层（支持 closedby="any" 与回退） */}
      <dialog
        ref={victoryDialogRef}
        className="victory-dialog"
        aria-label="保存纪念卡"
        {...({ closedby: 'any' } as Record<string, string>)}
        onClose={() => {
          if (victoryDialogRef.current) {
            victoryDialogRef.current.returnValue = '';
          }
          setShowVictoryCard(false);
        }}
      >
        <div className="victory-card-modal">
          <div className="victory-card-head">
            <div className="export-mode-tabs" role="tablist" aria-label="图片样式选择">
              <button
                type="button"
                role="tab"
                aria-selected={exportMode === 'card'}
                className={`export-mode-tab ${exportMode === 'card' ? 'is-active' : ''}`}
                onClick={() => setExportMode('card')}
              >
                纪念卡
              </button>
              <button
                type="button"
                role="tab"
                aria-selected={exportMode === 'transparent'}
                className={`export-mode-tab ${exportMode === 'transparent' ? 'is-active' : ''}`}
                onClick={() => setExportMode('transparent')}
              >
                透明背景
              </button>
            </div>
            <button
              type="button"
              className="knolling-clear-btn"
              onClick={() => setShowVictoryCard(false)}
            >
              关闭
            </button>
          </div>

          <div
            className={`victory-card-preview ${
              exportMode === 'transparent' ? 'is-transparent-bg' : ''
            }`}
          >
            {isRenderingCard || !activeExportUrl ? (
              <div className="victory-card-loading">正在生成高清预览…</div>
            ) : (
              <img
                src={activeExportUrl}
                alt={
                  exportMode === 'card'
                    ? `${GIFT_CARD_CONFIG.title} 纪念卡`
                    : `${GIFT_CARD_CONFIG.title} 透明背景图`
                }
              />
            )}
          </div>

          <div className="victory-card-footer">
            <span className="victory-card-tip">
              可随时旋转角度、爆炸拆解或切换视角后再来重拍
            </span>
            <div className="victory-card-actions">
              <button
                type="button"
                className="icon-btn"
                onClick={() => setShowVictoryCard(false)}
              >
                继续赏玩
              </button>
              <button
                type="button"
                className="primary-cta knolling-restore-btn"
                autoFocus
                disabled={isRenderingCard || !activeExportUrl}
                onClick={handleDownloadVictoryCard}
              >
                {exportMode === 'card' ? '保存纪念卡' : '保存透明图'}
              </button>
            </div>
          </div>
        </div>
      </dialog>
    </main>
  );
}

export default App;
