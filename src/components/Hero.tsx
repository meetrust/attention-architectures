import * as React from "react";
import { Slider, Tabs } from "@cloudflare/kumo";
import { Chip } from "../kumo-ts/adapters";
import { FAM, FAMILIES, GROUPS, MODEL_COUNT, REFS } from "../data";
import { Tail, cvar, figureTabs } from "./common";
import { FlowStage } from "./FlowStage";
import { MotionPauseButton } from "./SceneStage";
import { K, MODES, N, W, readSet, type Mode } from "../scene/attention";

/* ---------- FIG.01 注意力读取范围（示意） ---------- */
// 示意模型（N、W、K、readSet）与四种方式放在 scene/attention.ts，掩码网格、流动视图和 FIG.04 共用

type View = "flow" | "grid";
const VIEWS: { value: View; label: string }[] = [
  { value: "flow", label: "流动" },
  { value: "grid", label: "掩码" },
];

function cellState(mode: Mode, r: number, c: number, t: number, cur: Set<number>) {
  if (c > r) return "future";
  if (r === t) {
    if (mode === "linear") return c === t ? "read" : "state";
    return cur.has(c) ? "read" : "skip";
  }
  if (mode === "linear") return c === r ? "pat" : "patstate";
  return readSet(mode, r).has(c) ? "pat" : "";
}

function MaskFigure({ interactive }: { interactive: boolean }) {
  const [mode, setMode] = React.useState<Mode>("swa");
  const [t, setT] = React.useState(12);
  const [view, setView] = React.useState<View>("flow");
  const cur = React.useMemo(() => readSet(mode, t), [mode, t]);
  const n = { full: t, swa: Math.min(t, W), sparse: Math.min(t, K) };

  const say: Record<Mode, React.ReactNode> = {
    full: <>第 <b>{t}</b> 个 token 读取全部 <b>{t}</b> 个位置（含自身），历史越长<span className="nw">读得越多。</span></>,
    swa: t > W
      ? <>只读取最近 <b>{n.swa}</b> 个位置（窗口 w = {W}），更早的 <b>{t - n.swa}</b> 个位置<span className="nw">不参与这一层。</span></>
      : <>历史还没有超出窗口 w = {W}，<b>{t}</b> 个位置<span className="nw">全部读取。</span></>,
    sparse: t <= K
      ? <>历史还不到 k = {K} 个，<b>{t}</b> 个位置<span className="nw">全部读取。</span></>
      : <>索引器为前 <b>{t - 1}</b> 个位置打分，挑出 <b>{K - 1}</b> 个，加上自身<span className="nw">共读取 <b>{K}</b> 个。</span></>,
    linear: t > 1
      ? <>前 <b>{t - 1}</b> 个位置已折叠进一份固定大小的状态，这一步只读取<span className="nw">状态和自身。</span></>
      : <>第 1 个 token 还没有历史，状态为空，<span className="nw">只读取自身。</span></>,
  };
  const ariaGrid = `${N} × ${N} 注意力掩码示意，当前方式：${FAM[mode].name}，查询位置 t = ${t}。`;
  const ariaFlow = `${N} 个 token 的读取流向示意，当前方式：${FAM[mode].name}，查询位置 t = ${t}，` +
    (mode !== "linear" ? `读取 ${cur.size} 个位置（含自身）。` : t > 1 ? "读取 1 份固定大小的状态和自身。" : "只读取自身。");

  return (
    <figure className="fig" aria-labelledby="fig01-cap">
      <figcaption>
        <span id="fig01-cap">
          <b>FIG.01&nbsp;· 注意力读取范围</b>
          <span>{!interactive ? `示意 · 查询位置 t = ${t}` : view === "flow" ? "示意\u00a0· 拖动 t 或点选一个 token" : "示意\u00a0· 拖动 t 或点选网格中的一行"}</span>
        </span>
        {interactive && <MotionPauseButton />}
      </figcaption>
      <div className="fig-body">
        {interactive && <div className="mask-ctrl">
          <Tabs
            variant="segmented"
            value={mode}
            onValueChange={(v) => setMode(v as Mode)}
            {...figureTabs("注意力方式", "mask-panel", MODES.map((m) => ({ value: m, label: FAM[m].short })))}
          />
          <Tabs
            variant="segmented"
            value={view}
            onValueChange={(v) => setView(v as View)}
            {...figureTabs("读取视图", "mask-panel", VIEWS)}
          />
          {/* Kumo 2.18.1 的滑轨底板包在实际控件外，属于同一滑块。 */}
          <div className="mask-t" ref={el => el?.querySelector("[data-base-ui-slider-control]")?.parentElement?.setAttribute("data-ts-role", "control")}>
            <Slider label={`查询位置 t = ${t}`} min={1} max={N} step={1} value={t} onValueChange={(v) => setT(Array.isArray(v) ? v[0] : (v as number))} className="w-full" />
          </div>
        </div>}
        <div className="mask-wrap" data-view={view} id="mask-panel" role={interactive ? "tabpanel" : undefined} aria-labelledby={interactive ? `tab-${mode} tab-${view}` : undefined} tabIndex={interactive ? 0 : undefined}>
          {!interactive ? (
            <div className="read-strip" role="img" aria-label={ariaFlow} style={cvar(mode)}>
              {Array.from({ length: N }, (_, i) => <span key={i} data-read={cur.has(i + 1)}>{i + 1}</span>)}
            </div>
          ) : view === "flow" ? (
            <FlowStage mode={mode} t={t} label={ariaFlow} onPick={setT} />
          ) : (
          <div className="mask-axes">
            <span className="ax-x" aria-hidden="true">KEY 位置 j</span>
            <span className="ax-y" aria-hidden="true">QUERY t</span>
            <div className="mask-grid" role="img" aria-label={ariaGrid} style={cvar(mode)}>
              {Array.from({ length: N * N }, (_, k) => {
                const r = Math.floor(k / N) + 1;
                const c = (k % N) + 1;
                const s = cellState(mode, r, c, t, cur);
                return (
                  <i
                    key={k}
                    data-s={s || undefined}
                    data-row={r === t ? "cur" : undefined}
                    onClick={() => setT(r)}
                  />
                );
              })}
            </div>
          </div>
          )}
          <div className="mask-read">
            <p className="mask-say" aria-live="polite">{say[mode]}</p>
            <ul className="bars mask-bars" aria-label={`t = ${t} 时各方式读取的历史位置数`}>
              {(["full", "swa", "sparse"] as const).map((m) => (
                <li key={m} data-on={mode === m} aria-current={mode === m || undefined} style={cvar(m)}>
                  <span className="nm">{FAM[m].short}</span>
                  <span className="tr"><span style={{ "--v": (n[m] / N) * 100 } as React.CSSProperties} /></span>
                  <span className="vl">{n[m]}</span>
                </li>
              ))}
            </ul>
            <p className="mask-state" aria-current={mode === "linear" || undefined}><i aria-hidden="true" /><span>线性：读取 1 份固定大小的状态，<span className="nw">与 t 无关</span></span></p>
          </div>
        </div>
      </div>
      <div className="fig-foot">
        {/* 包一层 span：.fig-foot 是 flex 容器，否则 Tail 末尾不拆行的几个字会被当成单独一项换到下一行 */}
        <span>
          <Tail>{`示意：${N} 个 token，窗口 w = ${W}，Top-k 取 ${K}（含自身）。真实模型的窗口与 k 大得多，例如 MiMo-V2-Flash 的窗口为 128。`}</Tail>
        </span>
      </div>
    </figure>
  );
}

/* ---------- 首屏 ---------- */

export function Hero({ interactive = true }) {
  const stats: [number, string][] = [
    [GROUPS.length, "组模型"],
    [MODEL_COUNT, "个模型版本"],
    [FAMILIES.length, "类注意力机制"],
    [REFS.length, "篇参考资料"],
  ];
  return (
    <section tabIndex={-1} className="hero wrap" id="top" aria-labelledby="hero-h">
      <div className="hero-text">
        <p className="eyebrow">Technical atlas · Model architectures</p>
        <h1 id="hero-h">
          <span className="ln">大模型 <em>Attention</em></span>
          <span className="ln">架构与技术路线对照</span>
        </h1>
        <p className="hero-lead"><Tail>{`同一个 token，能读到多少历史？从读取范围看 ${GROUPS.length} 组国产大模型如何降低注意力的计算量。`}</Tail></p>
      </div>
      <MaskFigure interactive={interactive} />
      <div className="hero-guide">
        <dl className="hero-sub">
          {([FAM.linear, FAM.swa, FAM.sparse]).map((f) => (
            <div key={f.id}>
              <dt><Chip c={f.c}>{f.id === "linear" ? "混合线性注意力" : f.id === "swa" ? "滑动窗口注意力" : f.name}</Chip></dt>
              <dd><Tail>{f.desc}</Tail></dd>
            </div>
          ))}
        </dl>
        <dl className="datastrip" data-ts-surface="stat">
          {stats.map(([v, l]) => (
            <div key={l}>
              <dt><span>{l}</span></dt>
              <dd><b>{v}</b></dd>
            </div>
          ))}
        </dl>
      </div>
    </section>
  );
}
