import * as React from "react";
import { CommandPalette, Dialog } from "@cloudflare/kumo";
import { Search } from "lucide-react";
import { TsButton } from "../kumo-ts/adapters";
import { glue } from "./common";

export type PItem = { id: string; title: string; sub: string; go: () => void };
export type PGroup = { id: string; label: string; items: PItem[] };

export default function QuickFind({ all, choose, close }: {
  all: PGroup[];
  choose: (item: PItem) => void;
  close: () => void;
}) {
  const [q, setQ] = React.useState("");
  const needle = q.trim().toLowerCase();
  const items = all
    .map((g) => ({ ...g, items: g.items.filter((i) => !needle || `${i.title} ${i.sub}`.toLowerCase().includes(needle)) }))
    .filter((g) => g.items.length);

  return (
    <CommandPalette.Panel
      items={items}
      value={q}
      onValueChange={setQ}
      itemToStringValue={(g: PGroup) => g.label}
      getSelectableItems={(gs: PGroup[]) => gs.flatMap((g) => g.items)}
      onSelect={(it: PItem) => choose(it)}
    >
      <Dialog.Title id="quick-find-title" className="px-4 py-3 text-sm font-medium">快速定位</Dialog.Title>
      <CommandPalette.Input
        autoFocus leading={<Search aria-hidden="true" />} placeholder="输入模型、版本或章节" aria-labelledby="quick-find-title" className="min-w-0"
        onKeyDown={(e) => { if (e.key === "Escape") { e.preventDefault(); close(); } }}
        trailing={<Dialog.Close render={<TsButton tone="ghost" />}>取消</Dialog.Close>}
      />
      <CommandPalette.List>
        <CommandPalette.Results>
          {(g: PGroup) => (
            <CommandPalette.Group key={g.id} items={g.items}>
              <CommandPalette.GroupLabel>{g.label}</CommandPalette.GroupLabel>
              <CommandPalette.Items>
                {(i: PItem) => (
                  <CommandPalette.Item key={i.id} value={i} onClick={() => choose(i)}>
                    <span>{glue(i.title)}</span>
                    <span className="pal-sub">{glue(i.sub)}</span>
                  </CommandPalette.Item>
                )}
              </CommandPalette.Items>
            </CommandPalette.Group>
          )}
        </CommandPalette.Results>
        <CommandPalette.Empty>没有匹配的结果，换个关键词试试。</CommandPalette.Empty>
      </CommandPalette.List>
    </CommandPalette.Panel>
  );
}
