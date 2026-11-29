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

/**
 * 筛选重排（Tight Surface Reflow）：退出 → 移动（FLIP）→ 进入，进入的元素离触发的控件近的先进入。
 * items 的显示与隐藏只由这里写 hidden，keep 决定留下哪些。打断时从当前布局重新开始；这一轮仍要离开、
 * 正在淡出的元素不打断，接着淡出（搜索框逐字输入时不会闪回）；上一轮淡出到一半又留下的，从当前不透明度淡回。
 * 减弱动效（每次现查）或 instant 时直接换成结果。
 */
const exiting = new WeakMap<HTMLElement, Animation>();

export function reflow(items: HTMLElement[], keep: (el: HTMLElement) => boolean, origin: Element | null, run: { id: number }, instant = false) {
  const id = ++run.id;
  const T = motionTokens();
  const easing = `cubic-bezier(${T.ease.join(", ")})`;
  const opacity = new Map(items.map((el) => [el, el.hidden ? 1 : parseFloat(getComputedStyle(el).opacity)]));
  const stillLeaving = (el: HTMLElement) => !el.hidden && !keep(el) && ["running", "finished"].includes(exiting.get(el)?.playState ?? "idle");
  items.forEach((el) => {
    const keepExit = stillLeaving(el) ? exiting.get(el) : undefined;
    el.getAnimations().forEach((a) => { if (a !== keepExit) a.cancel(); });
    if (!keepExit) exiting.delete(el);
    el.style.visibility = "";
  });
  const leaving = items.filter((el) => !el.hidden && !keep(el));
  const staying = items.filter((el) => !el.hidden && keep(el));
  const entering = items.filter((el) => el.hidden && keep(el));
  const swap = () => {
    leaving.forEach((el) => { el.hidden = true; el.getAnimations().forEach((a) => a.cancel()); exiting.delete(el); });
    entering.forEach((el) => { el.hidden = false; });
  };
  if (instant || !origin || window.matchMedia("(prefers-reduced-motion: reduce)").matches) { swap(); return; }
  const wait = (t: number) => new Promise((r) => setTimeout(r, t));

  // 1. 退出；上一轮淡出到一半、这一轮又留下的元素淡回原样
  staying.forEach((el) => {
    const o = opacity.get(el)!;
    if (o < 0.99) el.animate([{ opacity: o }, { opacity: 1 }], { duration: T.dur, easing });
  });
  const exits = leaving.map((el) => {
    let a = exiting.get(el);
    if (!a) {
      a = el.animate([{ opacity: opacity.get(el)! }, { opacity: 0 }], { duration: T.dur, easing, fill: "forwards" });
      exiting.set(el, a);
    }
    return a.finished.catch(() => {});
  });
  void Promise.all(exits).then(async () => {
    if (id !== run.id) return;
    // 2. 移动：记下旧位置 → 换布局 → 反向位移 → 过渡到零
    const before = staying.map((el) => el.getBoundingClientRect());
    swap();
    entering.forEach((el) => { el.style.visibility = "hidden"; });
    let moved = false;
    staying.forEach((el, i) => {
      const a = before[i], b = el.getBoundingClientRect(), dx = a.left - b.left, dy = a.top - b.top;
      if (Math.abs(dx) + Math.abs(dy) < 1) return;
      moved = true;
      el.animate([{ transform: `translate(${dx}px, ${dy}px)` }, { transform: "none" }], { duration: T.dur, easing });
    });
    if (moved) { await wait(T.dur); if (id !== run.id) return; }
    // 3. 进入：按与触发控件的距离错峰，一组总延迟不超过 stagger-max
    const o = origin.getBoundingClientRect(), ox = o.left + o.width / 2, oy = o.top + o.height / 2;
    const dist = (el: HTMLElement) => { const r = el.getBoundingClientRect(); return Math.hypot(r.left + r.width / 2 - ox, r.top + r.height / 2 - oy); };
    entering.sort((p, q) => dist(p) - dist(q));
    const step = entering.length > 1 ? Math.min(T.stagger, T.staggerMax / (entering.length - 1)) : 0;
    entering.forEach((el, i) => {
      el.style.visibility = "";
      el.animate(
        [{ opacity: T.enterOpacity, transform: `translateY(${T.enterShift}px)` }, { opacity: 1, transform: "none" }],
        { duration: T.dur, easing, delay: i * step, fill: "backwards" },
      );
    });
  });
}
