import { useEffect, useMemo, useRef, useState } from 'react';
import { PreviewStage, type PreviewCameraAngle } from './engine/PreviewStage.ts';
import { getNemoBlueprint } from './model/blueprint.ts';

declare global {
  interface Window {
    __nemoPreview?: {
      setAngle: (angle: PreviewCameraAngle) => void;
      setCutaway: (cutaway: boolean) => void;
      setExplode: (val: number) => void;
      setStep: (step: number) => void;
    };
  }
}

export function App() {
  const blueprint = useMemo(() => getNemoBlueprint(), []);
  const containerRef = useRef<HTMLDivElement | null>(null);
  const stageRef = useRef<PreviewStage | null>(null);

  const [angle, setAngle] = useState<PreviewCameraAngle>('hero');
  const [cutawayShell, setCutawayShell] = useState(false);
  const [explode, setExplode] = useState(0);
  const [maxStep, setMaxStep] = useState(10);

  useEffect(() => {
    if (!containerRef.current) return;
    const stage = new PreviewStage(containerRef.current, blueprint);
    stageRef.current = stage;

    window.__nemoPreview = {
      setAngle: (a) => {
        setAngle(a);
        stage.setCameraAngle(a);
      },
      setCutaway: (v) => setCutawayShell(v),
      setExplode: (v) => setExplode(v),
      setStep: (s) => setMaxStep(s),
    };

    return () => {
      delete window.__nemoPreview;
      stage.dispose();
      stageRef.current = null;
    };
  }, [blueprint]);

  useEffect(() => {
    stageRef.current?.setState({
      maxVisibleStep: maxStep,
      cutawayShell,
      explodeFactor: explode,
    });
  }, [maxStep, cutawayShell, explode]);

  const handleAngle = (next: PreviewCameraAngle) => {
    setAngle(next);
    stageRef.current?.setCameraAngle(next);
  };

  const currentStepMeta = blueprint.steps[maxStep - 1];

  return (
    <main className="preview-shell">
      <div className="canvas-viewport" ref={containerRef} />

      <header className="top-hud">
        <div className="brand-pill">
          <span className="brand-dot" />
          <h1>尼莫 · 典藏积木审定台</h1>
          <span className="brand-meta">
            {blueprint.validation.totalBricks.toLocaleString()} 块实体咬合积木 · 10 步
          </span>
        </div>

        <nav className="angle-bar" aria-label="相机视角切换">
          {(
            [
              ['hero', '3/4 主视角'],
              ['front', '正视图'],
              ['closeup', '耳眼特写'],
              ['left', '左侧面'],
              ['back', '背面'],
              ['top', '俯视'],
            ] as Array<[PreviewCameraAngle, string]>
          ).map(([key, label]) => (
            <button
              key={key}
              type="button"
              className={`hud-btn ${angle === key ? 'is-active' : ''}`}
              onClick={() => handleAngle(key)}
            >
              {label}
            </button>
          ))}
        </nav>
      </header>

      <section className="bottom-hud" aria-label="造型审定控制">
        <div className="control-row">
          <button
            type="button"
            className={`hud-btn ${cutawayShell ? 'is-accent' : ''}`}
            onClick={() => setCutawayShell((v) => !v)}
          >
            {cutawayShell ? '恢复外壳' : '剖视骨架（看小骨头）'}
          </button>

          <label className="slider-chip">
            <span>步骤 {maxStep}/10 · {currentStepMeta?.title}</span>
            <input
              type="range"
              min={1}
              max={10}
              step={1}
              value={maxStep}
              onChange={(e) => setMaxStep(Number(e.target.value))}
            />
          </label>

          <label className="slider-chip">
            <span>爆炸视图</span>
            <input
              type="range"
              min={0}
              max={1}
              step={0.02}
              value={explode}
              onChange={(e) => setExplode(Number(e.target.value))}
            />
          </label>
        </div>
      </section>
    </main>
  );
}
