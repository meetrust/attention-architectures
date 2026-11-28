/**
 * 动效参数：全部取自 tokens.css（Tight Surface 原则 11，“动效”一节规则 7：脚本也从 CSS 读取，不写死数字）。
 * 第一次调用时读一次；tokens.css 在 main.tsx 里最先引入，组件渲染和场景引擎创建时都已就绪。
 */
export interface MotionTokens {
  /** 毫秒 */
  dur: number;
  stagger: number;
  staggerMax: number;
  /** cubic-bezier 的四个参数 */
  ease: [number, number, number, number];
  /** 入场上移的 px */
  enterShift: number;
  /** 入场的起始不透明度 */
  enterOpacity: number;
  /** 条形入场展开的起始比例 */
  growFrom: number;
}

let cache: MotionTokens | null = null;

export function motionTokens(): MotionTokens {
  if (cache) return cache;
  const css = getComputedStyle(document.documentElement);
  const raw = (name: string) => css.getPropertyValue(name).trim();
  const ms = (name: string) => (raw(name).endsWith("ms") ? parseFloat(raw(name)) : parseFloat(raw(name)) * 1000);
  const [x1, y1, x2, y2] = (raw("--ease").match(/-?\d*\.?\d+/g) ?? []).map(Number);
  cache = {
    dur: ms("--dur"),
    stagger: ms("--stagger"),
    staggerMax: ms("--stagger-max"),
    ease: [x1, y1, x2, y2],
    enterShift: parseFloat(raw("--enter-shift")),
    enterOpacity: parseFloat(raw("--enter-opacity")),
    growFrom: parseFloat(raw("--grow-from")),
  };
  return cache;
}

/** cubic-bezier 的 JS 版本，给逐帧补间用：二分求出 x 对应的参数，再算 y。 */
export function cubicBezier([x1, y1, x2, y2]: [number, number, number, number]) {
  const at = (t: number, p1: number, p2: number) => 3 * (1 - t) * (1 - t) * t * p1 + 3 * (1 - t) * t * t * p2 + t * t * t;
  return (x: number) => {
    if (x <= 0) return 0;
    if (x >= 1) return 1;
    let lo = 0, hi = 1, t = x;
    for (let i = 0; i < 20; i++) {
      if (at(t, x1, x2) < x) lo = t; else hi = t;
      t = (lo + hi) / 2;
    }
    return at(t, y1, y2);
  };
}
