import * as React from "react";
import { Dialog } from "@cloudflare/kumo";
import { AnimatePresence, motion } from "motion/react";
import { Chip, TsButton } from "../kumo-ts/adapters";
import { FAM, GROUPS, groupFamilies } from "../data";
import { X } from "lucide-react";
import { FamDots, RouteArrow, Tail, glue } from "./common";
import { BackToTop } from "./Chrome";
import { stageFams } from "./Routes";
import { motionTokens } from "../motion";

export const COMPARE_MAX = 3;

export function CompareTray({ ids, limit, onRemove, onClear }: {
  ids: string[];
  limit: boolean;
  onRemove: (id: string) => void;
  onClear: () => void;
}) {
  const gs = ids.map((id) => GROUPS.find((g) => g.id === id)!);
  const tray = React.useRef<HTMLDivElement>(null);
  const visible = ids.length > 0;
  const remove = (id?: string) => {
    const el = tray.current!;
    if (el.contains(document.activeElement)) {
      const remaining = id && el.querySelector<HTMLElement>(".tray-chip:not(:focus)");
      const link = document.querySelector<HTMLElement>(".nav-links [aria-current]") ?? document.querySelector<HTMLElement>(".brand");
      (remaining || link)?.focus({ preventScroll: true });
    }
    if (id) onRemove(id);
    else onClear();
  };
  React.useLayoutEffect(() => {
    if (!visible) return;
    const el = tray.current!;
    el.inert = false;
    const root = document.documentElement;
    const measure = () => root.style.setProperty("--tray-height", `${el.offsetHeight}px`);
    const observer = new ResizeObserver(measure);
    observer.observe(el);
    measure();
    return () => {
      el.inert = true; // AnimatePresence 退场期间不能再打开已清空的对比。
      observer.disconnect();
      root.style.removeProperty("--tray-height");
    };
  }, [visible]);
  return (
    <AnimatePresence>
      {visible ? (
        <motion.div
          ref={tray}
          className="tray"
          role="region"
          aria-label="对比栏"
          initial={{ opacity: motionTokens().enterOpacity, y: motionTokens().enterShift }}
          animate={{ opacity: 1, y: 0 }}
          exit={{ opacity: 0, y: motionTokens().enterShift }}
        >
          <div className="tray-t" role="status">
            <span>对比 <b>{ids.length}</b> / {COMPARE_MAX}</span>
            {limit && <span className="tray-limit">最多同时对比 {COMPARE_MAX} 组，先移出一组</span>}
          </div>
          <ul className="tray-list" data-ts-role="control-list">
            {gs.map((g) => (
              <li key={g.id}>
                <button type="button" className="tray-chip" onClick={() => remove(g.id)} aria-label={`${g.no} ${g.title}：移出对比`}>
                  <span className="tx">{g.no} {g.title}</span>
                  <span className="tray-x" aria-hidden="true"><X /></span>
                </button>
              </li>
            ))}
          </ul>
          <div className="tray-acts">
            <BackToTop docked />
            <TsButton tone="ghost" onClick={() => remove()}>清空</TsButton>
            <Dialog.Trigger id="compare-start" render={<TsButton tone="primary" />} disabled={ids.length < 2}>
              {ids.length < 2 ? "再选 1 组" : "开始对比"}
            </Dialog.Trigger>
          </div>
        </motion.div>
      ) : null}
    </AnimatePresence>
  );
}

export function CompareDialog({ ids }: { ids: string[] }) {
  const gs = ids.map((id) => GROUPS.find((g) => g.id === id)!);
  return (
    <Dialog size="xl" className="w-[calc(100vw-32px)] sm:w-[min(1080px,calc(100vw-48px))] max-w-none max-h-[calc(100dvh-48px)] overflow-auto overscroll-contain p-0">
      <div className="cmp-head" data-ts-surface="none">
        <div>
          <Dialog.Title className="text-xl font-black">对比 {gs.length} 组模型</Dialog.Title>
          <Dialog.Description className="mt-1 text-sm text-kumo-subtle">架构描述取自原文，更正处单独标注；圆点与胶囊是机制分类。</Dialog.Description>
        </div>
        <Dialog.Close render={<TsButton tone="ghost" />}>关闭</Dialog.Close>
      </div>
      <div className="cmp-grid" data-ts-repeat-group="" style={{ "--k": Math.max(gs.length, 1) } as React.CSSProperties}>
        {gs.map((g) => (
          <section className="cmp-col" data-ts-surface="card" key={g.id} aria-labelledby={`cmp-${g.id}`}>
            <h3 id={`cmp-${g.id}`}><span className="no">{g.no}</span>{" "}<Tail>{g.title}</Tail></h3>
            <div className="cmp-sec">
              <span>ROUTE</span>
              <div className="cmp-chips">
                {g.stages.map((s, i) => (
                  <span key={s.route + i} style={{ display: "inline-flex", alignItems: "center", gap: 6 }}>
                    {i > 0 ? <RouteArrow /> : null}
                    <span className="route-pill"><FamDots fams={stageFams(g, s)} />{s.route}</span>
                  </span>
                ))}
              </div>
            </div>
            <div className="cmp-sec">
              <span>MECHANISMS</span>
              <div className="cmp-chips">
                {groupFamilies(g).map((m) => <Chip key={m} c={FAM[m].c}>{FAM[m].name}</Chip>)}
              </div>
            </div>
            <div className="cmp-sec">
              <span>ARCHITECTURE</span>
              {g.versions.map((v) => (
                <React.Fragment key={v.id}>
                  <p className="cmp-ver" style={{ margin: 0 }}><b>{glue(v.name)}</b><Tail>{v.arch}</Tail></p>
                  {v.note ? <p className="t-note" style={{ margin: 0 }}><Tail>{`更正：${v.note}`}</Tail></p> : null}
                </React.Fragment>
              ))}
            </div>
          </section>
        ))}
      </div>
    </Dialog>
  );
}
