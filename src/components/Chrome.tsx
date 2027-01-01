import * as React from "react";
import { Dialog, Tooltip } from "@cloudflare/kumo";
import { AnimatePresence, motion } from "motion/react";
import { TsButton } from "../kumo-ts/adapters";
import { DATA_DATE, GROUPS, SOURCE_TITLE, VERSIONS } from "../data";
import { ArrowUp, Moon, Sun } from "lucide-react";
import { Tail, scrollToId } from "./common";
import { applyTheme, initialTheme } from "../kumo-ts/theme";
import { motionTokens } from "../motion";

import type { PGroup, PItem } from "./QuickFind";

const SECTIONS = [
  { id: "routes", no: "01", title: "路线", full: "技术路线迁移" },
  { id: "explorer", no: "02", title: "图鉴", full: "架构图鉴" },
  { id: "layers", no: "03", title: "层序", full: "层序对照" },
  { id: "table", no: "04", title: "原表", full: "原表对照" },
  { id: "sources", no: "05", title: "来源", full: "参考资料" },
];

/* ---------- 顶部导航 + 滚动定位 ---------- */
export function Nav({ children }: { children?: React.ReactNode }) {
  const nav = React.useRef<HTMLElement>(null);
  const [active, setActive] = React.useState<string | null>(null);
  React.useEffect(() => {
    const els = SECTIONS.map((s) => document.getElementById(s.id)).filter(Boolean) as HTMLElement[];
    // 以吸顶栏下沿为准，定位到一节末行时仍标记该节。
    const update = () => {
      const line = nav.current!.getBoundingClientRect().bottom + 24;
      setActive(els.findLast((el) => el.getBoundingClientRect().top <= line)?.id ?? null);
    };
    update();
    window.addEventListener("scroll", update, { passive: true });
    window.addEventListener("resize", update);
    return () => {
      window.removeEventListener("scroll", update);
      window.removeEventListener("resize", update);
    };
  }, []);

  return (
    <header ref={nav} className="nav">
      <div className="nav-in">
        {/* 可访问名称取自可见文字再加“回到顶部”（原则 5：名称包含可见文字） */}
        <a className="brand" href="#top">
          <span className="brand-mark">ATTENTION ARCHITECTURES</span>{" "}
          <span className="brand-name">Attention 架构对照</span>
          <span className="sr-only">：回到顶部</span>
        </a>
        <nav aria-label="页内导航" className="nav-links">
          <ol>
            {SECTIONS.map((s) => (
              <li key={s.id}>
                <a href={`#${s.id}`} className={active === s.id ? "active" : undefined} aria-current={active === s.id ? "location" : undefined}>
                  <span className="n">{s.no}</span>
                  {s.title}
                </a>
              </li>
            ))}
          </ol>
        </nav>
        {children}
      </div>
    </header>
  );
}

/* ---------- 快速定位（Kumo CommandPalette） ---------- */
function ThemeSwitch() {
  const [theme, setTheme] = React.useState(initialTheme);
  const night = theme === "night";
  React.useLayoutEffect(() => {
    document.querySelector('meta[name="theme-color"]')?.setAttribute("content", getComputedStyle(document.body).getPropertyValue("--void").trim());
  }, [theme]);
  const toggle = () => {
    const next = night ? "day" : "night";
    applyTheme(next, document.body);
    setTheme(next);
  };
  return (
    <Tooltip content="暗夜模式" render={
      <TsButton className="rounded-md" shape="square" tone="ghost" aria-label="暗夜模式" aria-pressed={night}
        icon={night ? <Sun aria-hidden="true" /> : <Moon aria-hidden="true" />} onClick={toggle} />
    } />
  );
}

function PaletteStatus({ failed = false }) {
  return (
    <div className="cmp-head" data-ts-surface="none">
      <div>
        <Dialog.Title>{failed ? "快速定位未加载" : (
          <span role="status"><span className="palette-loader" data-loop aria-hidden="true" />正在加载快速定位…</span>
        )}</Dialog.Title>
        {failed && <Dialog.Description>仍可使用章节链接，也可<a className="nw" href="?retry">重新加载页面</a></Dialog.Description>}
      </div>
      <Dialog.Close render={<TsButton autoFocus={failed} tone="ghost" />}>取消</Dialog.Close>
    </div>
  );
}

const QuickFind = React.lazy(() => import("./QuickFind").catch(() => ({ default: () => <PaletteStatus failed /> })));

export function Palette({ open, setOpen, openGroup }: { open: boolean; setOpen: (o: boolean) => void; openGroup: (id: string) => void }) {
  const all: PGroup[] = React.useMemo(() => [
    { id: "sec", label: "章节", items: SECTIONS.map((s) => ({ id: `s-${s.id}`, title: `${s.no} ${s.full}`, sub: "跳到章节", go: () => scrollToId(s.id) })) },
    { id: "grp", label: "模型族", items: GROUPS.map((g) => ({ id: `g-${g.id}`, title: g.title, sub: g.org, go: () => openGroup(g.id) })) },
    { id: "ver", label: "版本", items: VERSIONS.map((v) => ({ id: `v-${v.id}`, title: v.name, sub: `${v.group.no} ${v.group.title}`, go: () => openGroup(v.group.id) })) },
  ], [openGroup]);
  const pending = React.useRef<PItem | null>(null);
  const choose = (it: PItem) => { pending.current = it; setOpen(false); };
  return (
    <Dialog.Root
      open={open}
      onOpenChange={setOpen}
      onOpenChangeComplete={(shown) => {
        if (!shown) {
          pending.current?.go();
        }
        pending.current = null;
      }}
    >
      <Nav>
        <span className="nav-act">
          <ThemeSwitch />
          <Dialog.Trigger render={<TsButton className="rounded-md" aria-keyshortcuts="Control+K Meta+K" />}>快速定位</Dialog.Trigger>
        </span>
      </Nav>
      <Dialog className="quick-find w-[min(42rem,calc(100vw-32px))] max-w-none overflow-hidden p-0">
        <React.Suspense fallback={<PaletteStatus />}>
          <QuickFind all={all} choose={choose} close={() => setOpen(false)} />
        </React.Suspense>
      </Dialog>
    </Dialog.Root>
  );
}

/* ---------- 回到顶部 ---------- */
export function BackToTop({ docked = false }) {
  const [on, setOn] = React.useState(false);
  React.useEffect(() => {
    const f = () => setOn(window.scrollY > 900);
    f();
    window.addEventListener("scroll", f, { passive: true });
    return () => window.removeEventListener("scroll", f);
  }, []);
  return (
    <AnimatePresence>
      {on ? (
        <motion.button
          type="button"
          className={docked ? "totop" : "totop fixed"}
          aria-label="回到顶部"
          onClick={() => scrollToId("top")}
          initial={{ opacity: motionTokens().enterOpacity, y: motionTokens().enterShift }}
          animate={{ opacity: 1, y: 0 }}
          exit={{ opacity: 0, y: motionTokens().enterShift }}
        >
          <ArrowUp />
        </motion.button>
      ) : null}
    </AnimatePresence>
  );
}

/* ---------- 页脚 ---------- */
export function Footer() {
  return (
    <footer className="foot wrap">
      <p>
        {`数据来源：《${SOURCE_TITLE}》，核对于 `}
        <span className="nw">{DATA_DATE}</span>
        <Tail>{"。架构描述、技术路线与参考文献取自原文，其中 MiMo-V2-Flash 的层数已按官方 README 更正；机制分类与层序条码按原文整理，绘制规则写在 FIG.04 下方；FIG.01 只是示意，不代表任何模型的真实参数。"}</Tail>
      </p>
      <p>
        与
        <a href="https://meetrust.github.io/llm-visual-guide/" target="_blank" rel="noopener">《大模型可视化学习指南》</a>
        、
        <a href="https://meetrust.github.io/stanford-ai-courses/" target="_blank" rel="noopener">《斯坦福 AI 课程地图》</a>
        {/* 各段不拆行，分隔符粘在前一段上：换行只落在“· ”之后（原则 8） */}
        <span className="nw">同一设计系列</span>&nbsp;· <span className="nw">Tight Surface 3.0.0</span>&nbsp;·{" "}
        <span className="nw">
          源码见 <a href="https://github.com/meetrust/attention-architectures" target="_blank" rel="noopener">GitHub</a>
        </span>
      </p>
    </footer>
  );
}
