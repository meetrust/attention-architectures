import * as React from "react";
import { Input, Select } from "@cloudflare/kumo";
import { Checkbox } from "@cloudflare/kumo/primitives/checkbox";
import { Check, Copy } from "lucide-react";
import { AnimatePresence, motion, useIsPresent } from "motion/react";
import { Chip, ResourceButton, TsButton } from "../kumo-ts/adapters";
import {
  FAM, FAMILIES, GROUPS, REF_BY_NO, groupFamilies, groupHaystack, refLabel, stackCounts,
  type FamId, type Group,
} from "../data";
import { FamDots, RouteArrow, SectionHead, Tail, UnitBar, copyText, cvar, glue, useMedia } from "./common";
import { stageFams } from "./Routes";
import { MotionPause } from "./SceneStage";
import { motionTokens, reflow } from "../motion";

const routeText = (g: Group) => g.stages.map((s) => s.route).join(" → ");

/** 复制用的纯文本摘录：原文架构、技术路线与参考文献链接。 */
function groupExcerpt(g: Group) {
  const refs = [...new Set(g.versions.flatMap((v) => v.refs))].map((n) => {
    const r = REF_BY_NO[n];
    return `[${refLabel(n)}] ${r.title}｜${r.kind} · ${r.src} · ${r.url}`;
  });
  return [
    `${g.no} ${g.title}`,
    ...g.versions.map((v) => `${v.name}：${v.arch}`),
    `技术路线：${routeText(g)}`,
    "参考文献：",
    ...refs,
  ].join("\n");
}

type DetailProps = {
  g: Group;
  inCompare: boolean;
  onToggleCompare: (id: string, next: boolean) => void;
  onShowStack: (versionId: string) => void;
};

function GroupDetail({ g, inCompare, onToggleCompare, onShowStack }: DetailProps) {
  const present = useIsPresent();
  const [copied, setCopied] = React.useState<boolean>();
  return (
    <article inert={!present} className="exd" id={`exd-${g.id}`} aria-labelledby={`exd-h-${g.id}`}>
      <header className="exd-head">
        <span className="exd-no" aria-hidden="true">{g.no}</span>
        <div>
          <p className="eyebrow">{g.org}</p>
          <h3 id={`exd-h-${g.id}`}><Tail>{g.title}</Tail></h3>
        </div>
        <ol className="exd-route" aria-label="技术路线">
          {g.stages.map((s, i) => (
            <li key={s.route + i}>
              {i > 0 ? <RouteArrow /> : null}
              <span className="route-pill"><FamDots fams={stageFams(g, s)} />{s.route}</span>
            </li>
          ))}
        </ol>
      </header>
      <ol className="exd-body">
        {g.versions.map((v) => (
          <li className="ver" key={v.id}>
            <div className="ver-head">
              <h4>{glue(v.name)}</h4>
              <div className="ver-mech">
                {v.mech.map((m) => <Chip key={m} c={FAM[m].c}>{FAM[m].name}</Chip>)}
              </div>
            </div>
            <p className="ver-arch"><Tail>{v.arch}</Tail></p>
            {v.note ? <p className="ver-note"><b>更正</b><Tail>{v.note}</Tail></p> : null}
            {v.unit ? (
              <UnitBar unit={v.unit} />
            ) : v.stack ? (
              <div className="ver-stack">
                <span className="unit-key">
                  {v.stack.kinds.map((k, i) => (
                    <span key={k.label} style={{ display: "inline-flex", alignItems: "center", gap: 6 }}>
                      <i style={cvar(k.fam)} aria-hidden="true" />
                      {stackCounts(v.stack!)[i]} {k.label}
                    </span>
                  ))}
                </span>
                <TsButton size="sm" onClick={() => onShowStack(v.id)}>查看 {v.stack.seq.length} 层条码</TsButton>
              </div>
            ) : (
              <p className="unit-none">没有画重复单元：文中没有给出各类层的数量或比例。</p>
            )}
            <div className="ver-refs">
              {v.refs.map((n) => {
                const r = REF_BY_NO[n];
                return <ResourceButton key={n} title={`[${refLabel(n)}] ${r.title}｜${r.kind}`} note={r.src} href={r.url} />;
              })}
            </div>
          </li>
        ))}
      </ol>
      <footer className="exd-foot">
        <label className="compare-check">
          <Checkbox.Root checked={inCompare} onCheckedChange={(checked) => onToggleCompare(g.id, checked)}>
            <Checkbox.Indicator><Check aria-hidden="true" /></Checkbox.Indicator>
          </Checkbox.Root>
          加入对比
        </label>
        <div className="acts">
          <TsButton icon={copied ? <Check /> : <Copy />} onClick={async () => setCopied(await copyText(groupExcerpt(g)))}>复制本组摘录</TsButton>
        </div>
        <span role="status" className="copy-result">
          {copied === undefined ? null : copied
            ? `已复制本组摘录（${g.no} ${g.title}）：原文架构、技术路线与参考文献链接。`
            : "复制失败。浏览器拦截了剪贴板，请在第 04 节的原表中手动选取。"}
        </span>
      </footer>
    </article>
  );
}

type ExplorerProps = {
  sel: string;
  setSel: (id: string) => void;
  compare: string[];
  onToggleCompare: (id: string, next: boolean) => void;
  onShowStack: (versionId: string) => void;
};

const FAM_ITEMS: Record<string, string> = { all: "全部机制", ...Object.fromEntries(FAMILIES.map((f) => [f.id, f.name])) };

export function Explorer({ sel, setSel, compare, onToggleCompare, onShowStack }: ExplorerProps) {
  const [q, setQ] = React.useState("");
  const [fam, setFam] = React.useState<string>("all");
  const narrow = useMedia("(max-width: 759px)");
  const { reduce } = React.useContext(MotionPause);
  const needle = q.trim().toLowerCase();
  const list = GROUPS.filter(
    (g) => (!needle || groupHaystack(g).includes(needle)) && (fam === "all" || groupFamilies(g).includes(fam as FamId)),
  );
  const visible = list.find((g) => g.id === sel);
  const current = visible ?? (narrow ? undefined : list[0]);

  // 筛选重排（Reflow）：11 组始终渲染，显示与隐藏交给 reflow()；从改动的那个控件开始错峰进入
  const listRef = React.useRef<HTMLUListElement>(null);
  const emptyRef = React.useRef<HTMLDivElement>(null);
  const origin = React.useRef<Element | null>(null);
  const run = React.useRef({ id: 0 });
  const instant = React.useRef(true); // 首次渲染与“跳到某一组”时直接换成结果
  React.useLayoutEffect(() => {
    const items = [...(listRef.current!.children as HTMLCollectionOf<HTMLElement>), emptyRef.current!];
    reflow(items, (el) => el.dataset.match === "true", origin.current, run.current, instant.current || reduce);
    instant.current = false;
  }, [needle, fam, reduce]);

  // 从路线图或快速定位选中一组、而它被当前搜索或筛选挡住时，清掉筛选，让选中的组可见（不播重排，接着要滚动过去）。
  // 用 layout effect：要在 openGroup 下一帧滚动之前把它显示出来
  React.useLayoutEffect(() => {
    if (!sel) return;
    const g = GROUPS.find((x) => x.id === sel);
    const hidden = g && ((needle && !groupHaystack(g).includes(needle)) || (fam !== "all" && !groupFamilies(g).includes(fam as FamId)));
    if (hidden) { instant.current = true; setQ(""); setFam("all"); }
  }, [sel]); // 有意只跟随 sel：用户之后改搜索或筛选时不再触发

  // 当前项被筛掉时：宽屏的详情跟到列表第一项；窄屏（或筛得一项不剩）取消选中。
  // 选中的组不会停在被筛掉的状态，之后从路线图或快速定位再选它，上面的效果才会清掉筛选并跳过去
  React.useEffect(() => {
    if (!sel || visible) return;
    setSel(!narrow && list.length ? list[0].id : "");
  }, [narrow, needle, fam]); // 有意不跟随 sel 与 list：只在宽窄屏或筛选条件变化时校正

  const detail = (g: Group) => (
    <GroupDetail g={g} inCompare={compare.includes(g.id)} onToggleCompare={onToggleCompare} onShowStack={onShowStack} />
  );
  const clear = (e: React.MouseEvent) => {
    // 按钮随空状态一起离开：焦点移到搜索框，进入从那里开始
    const input = (e.currentTarget.closest("section") as HTMLElement).querySelector<HTMLInputElement>(".ex-q input");
    input?.focus({ preventScroll: true });
    input?.scrollIntoView({ block: "center", behavior: "instant" });
    origin.current = input?.closest(".ex-q") ?? null;
    setQ(""); setFam("all");
  };

  return (
    <section tabIndex={-1} className="sec wrap" id="explorer" aria-labelledby="explorer-h">
      <SectionHead idx="02" title="架构图鉴" meta="Explorer" id="explorer-h" />
      <p className="sec-lead">
        <Tail>按模型族查看每个版本的原文架构、机制分类、重复单元和参考文献。勾选“加入对比”，最多可以把 3 组放在一起看。</Tail>
      </p>
      <div className="ex-tools">
        <div className="ex-q">
          <Input label="搜索" placeholder="模型名、机制或关键词，如 KDA" value={q} onChange={(e) => { origin.current = e.currentTarget.closest(".ex-q"); setQ(e.target.value); }} className="w-full" />
        </div>
        <div className="ex-f">
          <Select label="机制" value={fam} onValueChange={(v) => { origin.current = document.querySelector("#explorer .ex-f"); setFam((v as string) ?? "all"); }} items={FAM_ITEMS} className="w-full" />
        </div>
        <p className="ex-count" role="status"><b>{list.length}</b> / {GROUPS.length} 组</p>
      </div>

      <div className="empty" role="status" ref={emptyRef} data-match={list.length === 0}>
        <p style={{ margin: "0 0 12px" }}>没有匹配的模型。换个关键词，或把机制改回“全部机制”。</p>
        <TsButton onClick={clear}>清除筛选</TsButton>
      </div>
      <div className="explorer">
          <ul className="ex-list" data-ts-role="control-list" aria-label="模型族" ref={listRef}>
            {GROUPS.map((g) => {
              const on = current?.id === g.id;
              return (
                <li key={g.id} tabIndex={-1} id={`g-${g.id}`} data-match={list.includes(g)}>
                  <button
                    type="button"
                    className="ex-item"
                    aria-current={on ? "true" : undefined}
                    aria-expanded={narrow ? on : undefined}
                    aria-controls={narrow ? (on ? `exd-${g.id}` : undefined) : "ex-pane"}
                    onClick={() => setSel(narrow && on ? "" : g.id)}
                  >
                    <span className="no">{g.no}</span>
                    <span className="tt"><Tail>{g.title}</Tail></span>
                    <span className="rt">{routeText(g)}</span>
                    <FamDots fams={groupFamilies(g)} />
                  </button>
                  {narrow ? (
                    <AnimatePresence initial={false}>
                      {on ? (
                        <motion.div className="ex-inline" key="d" initial={{ height: 0, opacity: motionTokens().enterOpacity }} animate={{ height: "auto", opacity: 1 }} exit={{ height: 0, opacity: 0 }}>
                          {detail(g)}
                        </motion.div>
                      ) : null}
                    </AnimatePresence>
                  ) : null}
                </li>
              );
            })}
          </ul>
          {!narrow && current ? (
            <div className="ex-pane" id="ex-pane" role="region" aria-label="模型族详情" tabIndex={-1}>
              <AnimatePresence mode="wait" initial={false}>
                <motion.div key={current.id} initial={{ opacity: motionTokens().enterOpacity, y: motionTokens().enterShift }} animate={{ opacity: 1, y: 0 }} exit={{ opacity: 0 }}>
                  {detail(current)}
                </motion.div>
              </AnimatePresence>
            </div>
          ) : null}
      </div>
    </section>
  );
}
