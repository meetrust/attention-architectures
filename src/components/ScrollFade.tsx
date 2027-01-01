import * as React from "react";

/**
 * 滚动边缘渐隐（Tight Surface ScrollFade）：横向滚动的表格在还有内容的一侧显示 24px 渐隐，滚到头消失；
 * 左侧渐隐从固定首列的右边缘开始。滚动容器只在确实溢出时才可聚焦、带 region 和标签（原则 5）。
 */
export function ScrollFade({ label, className, children }: { label: string; className: string; children: React.ReactNode }) {
  const wrap = React.useRef<HTMLDivElement>(null);
  React.useEffect(() => {
    const w = wrap.current!;
    const box = w.firstElementChild as HTMLElement;
    const update = () => {
      const max = box.scrollWidth - box.clientWidth;
      const more: string[] = [];
      if (box.scrollLeft > 1) more.push("start");
      if (box.scrollLeft < max - 1) more.push("end");
      w.dataset.more = more.join(" ");
      if (max > 1) {
        box.tabIndex = 0;
        box.setAttribute("role", "region");
        box.setAttribute("aria-label", label);
      } else {
        box.removeAttribute("tabindex");
        box.removeAttribute("role");
        box.removeAttribute("aria-label");
      }
      const stuck = box.querySelector<HTMLElement>("tr > :first-child");
      if (stuck && getComputedStyle(stuck).position === "sticky") w.style.setProperty("--fade-start", `${stuck.offsetWidth + 1}px`);
    };
    box.addEventListener("scroll", update, { passive: true });
    // 表格本身也要观察：字体加载后它变宽，外框的尺寸不变
    const ro = new ResizeObserver(update);
    ro.observe(box);
    if (box.firstElementChild) ro.observe(box.firstElementChild);
    update();
    return () => { box.removeEventListener("scroll", update); ro.disconnect(); };
  }, [label]);
  return (
    <div className="scroll-fade" ref={wrap}>
      <div className={className} role="region" aria-label={label} tabIndex={0}>{children}</div>
    </div>
  );
}
