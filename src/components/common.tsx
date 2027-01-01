import * as React from "react";
import { FAM, type FamId, type Unit } from "../data";

/** Kumo 2.18.1 的 labels 只命名滚动按钮。通过首个标签的公开插槽给实际 tablist 命名。 */
export function figureTabs(name: string, panel: string, items: { value: string; label: string }[]) {
  return {
    labels: { scrollStart: "向左滚动标签", scrollEnd: "向右滚动标签" },
    tabs: items.map(({ value, label }, index) => ({
      value, label,
      render: <button id={`tab-${value}`} aria-controls={panel}
        ref={index === 0 ? node => node?.closest("[role=tablist]")?.setAttribute("aria-label", name) : undefined} />,
    })),
  };
}

/* ---------- 图标：Tight Surface 默认图标库 Lucide 1.71.0 ----------
   一般图标直接用 lucide-react（main.tsx 的 <LucideProvider className="i"> 统一套上 .i，尺寸由 CSS 决定）。
   路线里的箭头是 Tight Surface 的连线图例 i-move-right：lucide-react 没有对应组件（viewBox 裁成 24×16），
   symbol 放在 index.html 的内联 sprite 里，这里只负责引用。 */
export function RouteArrow() {
  return (
    <svg className="i rr-arrow" aria-hidden="true" focusable="false">
      <use href="#i-move-right" />
    </svg>
  );
}

/* ---------- 末尾几个字不拆行：避免单字成行（原则 8） ---------- */
export function Tail({ children, n = 4 }: { children: string; n?: number }) {
  const text = glue(children);
  const cut = Math.max(0, text.length - n);
  return (
    <>
      {text.slice(0, cut)}
      <span className="nw">{text.slice(cut)}</span>
    </>
  );
}

/** 原则 8：行首不能是“/”或“·”。把前后带空格的分隔符用不换行空格粘在前一个词上，换行只会落在分隔符之后。
 *  只用于显示；aria-label、复制内容和搜索仍用原文。 */
export const glue = (s: string) => s.replace(/(\S) ([/·]) /g, "$1\u00a0$2 ");

/** 拼接中英文片段：只在西文 / 数字与汉字相接处补一个空格（原则 8）。 */
export function cj(...parts: string[]) {
  const latin = /[A-Za-z0-9)\]]/;
  const han = /[一-鿿]/;
  return parts.reduce((a, b) => {
    if (!a) return b;
    const l = a[a.length - 1];
    const r = b[0];
    return a + ((latin.test(l) && han.test(r)) || (han.test(l) && latin.test(r)) ? " " : "") + b;
  }, "");
}

/* ---------- 颜色变量 ---------- */
export const cvar = (fam: FamId) => ({ "--c": `var(--${FAM[fam].c})` }) as React.CSSProperties;

export function FamDots({ fams, size = 8 }: { fams: FamId[]; size?: number }) {
  return (
    <span className="dots" aria-hidden="true">
      {fams.map((f) => (
        <i key={f} className="fam-dot" style={{ ...cvar(f), width: size, height: size }} />
      ))}
    </span>
  );
}

/* ---------- 节标题：索引条式（.sh） ---------- */
export function SectionHead({ idx, title, meta, id }: { idx: string; title: string; meta: string; id: string }) {
  return (
    <header className="sh">
      <span className="sh-idx" aria-hidden="true">{idx}</span>
      <h2 id={id}>{title}</h2>
      <span className="sh-meta" aria-hidden="true">{meta}</span>
    </header>
  );
}

/* ---------- 重复单元条 ---------- */
export function UnitBar({ unit }: { unit: Unit }) {
  const label = `重复单元（${unit.ratio}）：` + unit.segs.map((s) => cj(`${s.n} 层`, s.kind.label)).join("、");
  return (
    <div className="unit">
      <span className="unit-cells" role="img" aria-label={label}>
        {unit.segs.flatMap((s, si) =>
          Array.from({ length: s.n }, (_, i) => <i key={`${si}-${i}`} style={cvar(s.kind.fam)} />),
        )}
      </span>
      <ul className="unit-key">
        <li className="ratio">{unit.ratio}</li>
        {unit.segs.map((s, i) => (
          <li key={i}>
            <i style={cvar(s.kind.fam)} aria-hidden="true" />
            <span>{s.n} × {s.kind.label}</span>
          </li>
        ))}
      </ul>
    </div>
  );
}

/* ---------- hooks ---------- */
export function useMedia(query: string) {
  const get = () => (typeof window !== "undefined" && window.matchMedia ? window.matchMedia(query).matches : false);
  const [m, setM] = React.useState(get);
  React.useEffect(() => {
    const mq = window.matchMedia(query);
    const on = () => setM(mq.matches);
    on();
    mq.addEventListener("change", on);
    return () => mq.removeEventListener("change", on);
  }, [query]);
  return m;
}

/** 复制文本：先用异步剪贴板 API，被拦截时退回隐藏 textarea + execCommand。 */
export async function copyText(text: string): Promise<boolean> {
  try {
    if (navigator.clipboard && window.isSecureContext) {
      await navigator.clipboard.writeText(text);
      return true;
    }
  } catch {
    /* fall through */
  }
  const previous = document.activeElement;
  const ta = document.createElement("textarea");
  try {
    ta.value = text;
    ta.setAttribute("readonly", "");
    ta.style.position = "fixed";
    ta.style.top = "-1000px";
    document.body.appendChild(ta);
    ta.select();
    return document.execCommand("copy");
  } catch {
    return false;
  } finally {
    ta.remove();
    if (previous instanceof HTMLElement) previous.focus({ preventScroll: true });
  }
}

/** 让原生锚点和图鉴跳转都能交还滚动控制权。 */
export function followScroll(target: HTMLElement) {
  const reduce = matchMedia("(prefers-reduced-motion: reduce)");
  if (reduce.matches) return;
  const input = new AbortController();
  const options = { signal: input.signal };
  const cancel = () => {
    input.abort();
    // Firefox 会忽略零位移。沿用 IR-07，在同一帧中止再复位。
    const y = window.scrollY;
    window.scrollTo({ top: y > 0 ? y - 1 : 1, behavior: "instant" });
    window.scrollTo({ top: y, behavior: "instant" });
  };
  window.addEventListener("scrollend", () => input.abort(), options);
  window.addEventListener("wheel", cancel, { ...options, passive: false });
  window.addEventListener("pointerdown", cancel, options);
  window.addEventListener("keydown", cancel, options);
  reduce.addEventListener("change", () => {
    input.abort();
    target.scrollIntoView({ behavior: "instant" });
  }, options);
}

/** 平滑滚动到元素；减少动效时直接跳转。 */
export function scrollToId(id: string) {
  const el = document.getElementById(id);
  if (!el) return;
  const target = el.querySelector<HTMLElement>(".ex-item, .ls-bar, h1, h2");
  if (target) {
    if (target.matches("h1, h2")) target.tabIndex = -1;
    target.focus({ preventScroll: true });
  }
  const reduce = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
  followScroll(el);
  el.scrollIntoView({ behavior: reduce ? "instant" : "smooth", block: "start" });
}
