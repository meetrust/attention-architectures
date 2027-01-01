import { LucideProvider } from "lucide-react";
import { DATA_DATE, GROUPS } from "./data";
import { Nav, Footer } from "./components/Chrome";
import { Hero } from "./components/Hero";
import { Routes } from "./components/Routes";
import { Layers } from "./components/Layers";
import { SourceTable, Sources } from "./components/Reference";
import { SectionHead } from "./components/common";

// 只在构建时渲染。交互入口不可用时，路线和索引仍能直接定位到原表。
export function StaticAtlas() {
  return (
    <LucideProvider className="i">
      <div className="ts-dot-bg">
        <Nav />
        <main>
          <p className="noscript wrap">
            交互图表未加载。<noscript>请启用 JavaScript 后</noscript><a href="?retry">重新加载交互图表</a>，或直接阅读<a href="#table">原表</a>与<a href="#sources">参考资料</a>。数据核对于 {DATA_DATE}。
          </p>
          <Hero interactive={false} />
          <Routes />
          <section className="sec wrap" id="explorer" aria-labelledby="explorer-h">
            <SectionHead idx="02" title="架构图鉴" meta="Model index" id="explorer-h" />
            <div className="model-index">
              {GROUPS.map((g) => <a key={g.id} href={`#g-${g.id}`}>{g.no} {g.title}</a>)}
            </div>
          </section>
          <Layers focus={null} interactive={false} />
          <div className="noscript"><SourceTable indexed /><Sources /></div>
        </main>
        <Footer />
      </div>
    </LucideProvider>
  );
}
