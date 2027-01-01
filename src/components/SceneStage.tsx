import * as React from "react";
import { Pause, Play } from "lucide-react";
import { SceneEngine, type Scene } from "../scene/engine";
import { TsButton } from "../kumo-ts/adapters";

/**
 * 全页暂停（Tight Surface PauseMotion，WCAG 2.2.2）：一个按钮停住全页的循环，也就是三张图里持续流动的数据包。
 * 状态同时写到 html[data-motion="paused"] 并派发 ts:motion：样式表里带 data-loop 的循环和监听这个事件的脚本一起停下。
 * 按钮放在第一张会动的图（首屏 FIG.01）上方；减少动效时没有循环，按钮不显示。
 */
export const MotionPause = React.createContext({ reduce: false, paused: false, setPaused: (_: boolean) => {} });

export function MotionPauseProvider({ children, reduce }: { children: React.ReactNode; reduce: boolean }) {
  const [paused, setPaused] = React.useState(false);
  React.useEffect(() => {
    const html = document.documentElement;
    if (paused) html.dataset.motion = "paused";
    else delete html.dataset.motion;
    window.dispatchEvent(new CustomEvent("ts:motion", { detail: { paused } }));
    return () => { delete html.dataset.motion; };
  }, [paused]);
  const value = React.useMemo(() => ({ reduce, paused, setPaused }), [reduce, paused]);
  return <MotionPause.Provider value={value}>{children}</MotionPause.Provider>;
}

export function MotionPauseButton() {
  const { reduce, paused, setPaused } = React.useContext(MotionPause);
  if (reduce) return null;
  return (
    <TsButton className="motion-pause" data-motion-pause onClick={() => setPaused(!paused)} icon={paused ? <Play /> : <Pause />}>
      {paused ? "继续动画" : "暂停动画"}
    </TsButton>
  );
}

/**
 * 场景舞台：React 只负责把“画面描述”交给引擎（src/scene/engine.ts）；
 * 每帧的位置更新由引擎直接写 SVG 属性，不经过 React 渲染。
 *
 * build(width) 按容器实测宽度生成画面；sceneKey 变化时播放切换动画，宽度变化时直接跳到终态。
 */
export function SceneStage({ build, sceneKey, height, label, onPick, className = "", style }: {
  build: (width: number) => Scene;
  sceneKey: string;
  height: number;
  label: string;
  onPick?: (id: string) => void;
  className?: string;
  style?: React.CSSProperties;
}) {
  const host = React.useRef<HTMLDivElement>(null);
  const engine = React.useRef<SceneEngine | null>(null);
  const pick = React.useRef(onPick);
  pick.current = onPick;
  const buildRef = React.useRef(build);
  buildRef.current = build;
  const [width, setWidth] = React.useState(0);
  const lastWidth = React.useRef(0);
  const { reduce, paused } = React.useContext(MotionPause);

  React.useLayoutEffect(() => {
    const el = host.current!;
    const e = new SceneEngine(el);
    e.onPick = (id) => pick.current?.(id);
    engine.current = e;
    lastWidth.current = 0;
    setWidth(el.clientWidth);
    const ro = new ResizeObserver(([entry]) => setWidth(Math.round(entry.contentRect.width)));
    ro.observe(el);
    return () => {
      ro.disconnect();
      e.destroy();
      engine.current = null;
    };
  }, []);

  React.useLayoutEffect(() => {
    engine.current?.setReduced(reduce);
  }, [reduce]);

  React.useLayoutEffect(() => {
    engine.current?.setPaused(paused);
  }, [paused]);

  React.useLayoutEffect(() => {
    const e = engine.current;
    if (!e || !width) return;
    // 首帧和旋转屏幕时直接呈现整张图，只有切换数据才播过渡。
    const resized = lastWidth.current !== width;
    lastWidth.current = width;
    e.goTo(buildRef.current(width), { instant: resized });
  }, [sceneKey, width]);

  return (
    <div
      ref={host}
      className={`scene-stage ${className}`.trim()}
      data-pickable={onPick ? "true" : undefined}
      role="img"
      aria-label={label}
      style={{ ...style, height }}
    />
  );
}
