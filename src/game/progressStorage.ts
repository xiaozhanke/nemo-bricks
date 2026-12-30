import type { BuildPlan } from './buildPlan.ts';

export type AppMode = 'intro' | 'building' | 'showcase';

export interface PersistedProgress {
  version: 1;
  mode: AppMode;
  /** 已完全拼完的小节数量（0..subSteps.length） */
  completedSubSteps: number;
  /** 当前正在进行的小节内，已拼放好的砖块 ID 列表 */
  currentPlacedIds: string[];
  muted: boolean;
  /** 是否曾完整通关过 */
  hasCompletedOnce: boolean;
}

const STORAGE_KEY = 'nemo-bricks:progress:v2';

const DEFAULT_PROGRESS: PersistedProgress = {
  version: 1,
  mode: 'intro',
  completedSubSteps: 0,
  currentPlacedIds: [],
  muted: false,
  hasCompletedOnce: false,
};

/**
 * 安全读取本地拼搭进度：
 * - 校验版本号、小节范围与砖块 ID 合法性，防止版本迭代或损坏数据导致崩溃；
 * - 首次访问默认返回 `intro` 未拆封礼盒开场模式。
 */
export function loadProgress(plan: BuildPlan): PersistedProgress {
  try {
    const raw = window.localStorage.getItem(STORAGE_KEY);
    if (!raw) return { ...DEFAULT_PROGRESS };

    const parsed = JSON.parse(raw) as Partial<PersistedProgress>;
    if (parsed.version !== 1) return { ...DEFAULT_PROGRESS };

    const totalSubSteps = plan.subSteps.length;
    const completedSubSteps =
      typeof parsed.completedSubSteps === 'number' && Number.isInteger(parsed.completedSubSteps)
        ? Math.max(0, Math.min(totalSubSteps, parsed.completedSubSteps))
        : 0;

    let currentPlacedIds: string[] = [];
    if (completedSubSteps < totalSubSteps && Array.isArray(parsed.currentPlacedIds)) {
      const validIds = new Set(plan.subSteps[completedSubSteps].bricks.map((b) => b.id));
      currentPlacedIds = parsed.currentPlacedIds.filter(
        (id): id is string => typeof id === 'string' && validIds.has(id),
      );
    }

    const validModes: AppMode[] = ['intro', 'building', 'showcase'];
    let mode: AppMode =
      parsed.mode && validModes.includes(parsed.mode) ? parsed.mode : 'intro';

    if (completedSubSteps >= totalSubSteps && mode === 'building') {
      mode = 'showcase';
    }

    return {
      version: 1,
      mode,
      completedSubSteps,
      currentPlacedIds,
      muted: Boolean(parsed.muted),
      hasCompletedOnce: Boolean(parsed.hasCompletedOnce) || completedSubSteps >= totalSubSteps,
    };
  } catch {
    return { ...DEFAULT_PROGRESS };
  }
}

export function saveProgress(progress: PersistedProgress): void {
  try {
    window.localStorage.setItem(STORAGE_KEY, JSON.stringify(progress));
  } catch {
    // 隐私模式或存储配额受限时静默降级
  }
}

export function clearProgressKeepPrefs(
  muted: boolean,
  hasCompletedOnce = false,
): PersistedProgress {
  const next: PersistedProgress = {
    version: 1,
    mode: 'building',
    completedSubSteps: 0,
    currentPlacedIds: [],
    muted,
    hasCompletedOnce,
  };
  saveProgress(next);
  return next;
}

/** 彻底重置回最初始的未拆封礼盒状态 */
export function resetToInitialProgress(): PersistedProgress {
  try {
    window.localStorage.removeItem(STORAGE_KEY);
  } catch {
    // 忽略存储限制
  }
  return { ...DEFAULT_PROGRESS };
}
