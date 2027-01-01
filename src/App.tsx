import * as React from "react";
import { Dialog } from "@cloudflare/kumo";
import { MotionConfig } from "motion/react";
import { GROUPS, VERSION_BY_ID } from "./data";
import { followScroll, scrollToId, useMedia } from "./components/common";
import { Hero } from "./components/Hero";
import { Routes } from "./components/Routes";
import { Explorer } from "./components/Explorer";
import { Layers } from "./components/Layers";
import { SourceTable, Sources } from "./components/Reference";
import { COMPARE_MAX, CompareDialog, CompareTray } from "./components/Compare";
import { BackToTop, Footer, Palette } from "./components/Chrome";
import { MotionPauseProvider } from "./components/SceneStage";
import { motionTokens } from "./motion";

function Shell() {
  const [sel, setSel] = React.useState(() =>
    (GROUPS.find((g) => location.hash === `#g-${g.id}`) ?? GROUPS[0]).id,
  );
  const [compare, setCompare] = React.useState<string[]>([]);
  const [limit, setLimit] = React.useState(false);
  const [cmpOpen, setCmpOpen] = React.useState(false);
  const [palOpen, setPalOpen] = React.useState(false);
  const [stackFocus, setStackFocus] = React.useState<string | null>(null);

  const jump = React.useRef(0);
  React.useEffect(() => {
    const cancel = () => window.clearTimeout(jump.current);
    const onKey = (e: KeyboardEvent) => {
      cancel();
      if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === "k") {
        e.preventDefault();
        if (!cmpOpen) setPalOpen((o) => !o);
      }
    };
    window.addEventListener("pointerdown", cancel);
    window.addEventListener("wheel", cancel, { passive: true });
    window.addEventListener("keydown", onKey);
    return () => {
      cancel();
      window.removeEventListener("pointerdown", cancel);
      window.removeEventListener("wheel", cancel);
      window.removeEventListener("keydown", onKey);
    };
  }, [cmpOpen]);
  const openGroup = React.useCallback((id: string) => {
    setSel(id);
    const narrow = window.matchMedia("(max-width: 759px)").matches;
    const reduce = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
    // 窄屏等上一组收起后再定位，期间有新操作就取消。
    window.clearTimeout(jump.current);
    jump.current = window.setTimeout(() => scrollToId(`g-${id}`), narrow && !reduce ? motionTokens().dur + 32 : 0);
  }, []);

  const toggleCompare = (id: string, next: boolean) => {
    if (compare.includes(id) === next) return;
    if (next && compare.length >= COMPARE_MAX) {
      setLimit(true);
      // 键盘超限后可直接打开对比，不必穿过余下的模型行。
      if (document.activeElement?.matches('[role="checkbox"]:focus-visible')) {
        document.getElementById("compare-start")?.focus({ preventScroll: true });
      }
      return;
    }
    setLimit(false);
    setCompare(next ? [...compare, id] : compare.filter((x) => x !== id));
  };

  const showStack = (versionId: string) => {
    setStackFocus(null);
    window.requestAnimationFrame(() => {
      setStackFocus(versionId);
      scrollToId(`ls-${versionId}`);
    });
  };

  return (
    <div
      className="app ts-dot-bg isolate"
      data-tray={compare.length ? "on" : undefined}
      inert={cmpOpen || palOpen}
      onClick={(e) => {
        if (e.defaultPrevented || e.metaKey || e.ctrlKey || e.shiftKey || e.altKey) return;
        const link = (e.target as Element).closest<HTMLAnchorElement>('a[href^="#"]');
        const target = link && document.getElementById(link.hash.slice(1));
        if (target) followScroll(target);
      }}
      onMouseDown={(e) => {
        // 保留弹窗焦点直到遮罩 click，否则 Firefox 触摸引起的失焦会让 Kumo 忽略这次关闭。
        const el = e.target;
        if (e.currentTarget.inert && el instanceof Element && el.matches('[role="presentation"]') && !el.closest('[role="dialog"]')) {
          e.preventDefault();
        }
      }}
    >
      <a className="skip" href="#routes">跳到正文</a>
      <Palette open={palOpen} setOpen={setPalOpen} openGroup={openGroup} />
      <main>
        <Hero />
        <Routes onOpen={openGroup} />
        <Explorer sel={sel} setSel={setSel} compare={compare} onToggleCompare={toggleCompare} onShowStack={showStack} />
        <Dialog.Root open={cmpOpen} onOpenChange={setCmpOpen}>
          <CompareTray
            ids={compare}
            limit={limit}
            onRemove={(id) => toggleCompare(id, false)}
            onClear={() => { setLimit(false); setCompare([]); }}
          />
          <CompareDialog ids={compare} />
        </Dialog.Root>
        <Layers focus={stackFocus && VERSION_BY_ID[stackFocus]?.stack ? stackFocus : null} />
        <SourceTable />
        <Sources />
      </main>
      <Footer />
      {!compare.length && <BackToTop />}
    </div>
  );
}

export function App() {
  const reduce = useMedia("(prefers-reduced-motion: reduce)");
  return (
    <MotionConfig reducedMotion={reduce ? "always" : "never"} transition={reduce ? { duration: 0 } : { duration: motionTokens().dur / 1000, ease: motionTokens().ease }}>
      <MotionPauseProvider reduce={reduce}>
        <Shell />
      </MotionPauseProvider>
    </MotionConfig>
  );
}
