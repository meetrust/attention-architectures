import * as React from "react";
import { flushSync } from "react-dom";
import { createRoot } from "react-dom/client";
import { LucideProvider } from "lucide-react";
import "./app.css";
import { App } from "./App";

// 字体样式表单独成块，与脚本并行加载；加载前先用 PingFang SC 等系统字体。
// Artifact 版本（--mode artifact）改用 Google Fonts 样式表：claude.ai 的页面只允许从那里加载字体。
const fonts = import.meta.env.MODE === "artifact" ? Promise.resolve() : import("./fonts.css").catch(() => undefined);

// 保留预渲染内容到首次提交，原生锚点定位前一次换入交互页。
const root = createRoot(document.getElementById("root")!);
flushSync(() => root.render(
  <React.StrictMode>
    <LucideProvider className="i">
      <App />
    </LucideProvider>
  </React.StrictMode>,
));

// 部分引擎先定位静态章节。字体和交互图就绪后校准一次，用户已接手则保留当前位置。
const hash = location.hash;
const target = document.getElementById(hash.slice(1));
if (target) {
  const input = new AbortController();
  const cancel = () => input.abort();
  for (const event of ["pointerdown", "keydown", "wheel"]) {
    window.addEventListener(event, cancel, { signal: input.signal, passive: true });
  }
  void fonts.then(() => document.fonts.ready).then(() => {
    if (input.signal.aborted || hash !== location.hash) return;
    target.focus({ preventScroll: true });
    target.scrollIntoView({ behavior: "instant" });
  }).finally(cancel);
}
