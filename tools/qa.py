"""Tight Surface QA for this page (checklist groups 1–6).

Usage:
  npm run build && npx vite preview --port 4173 &
  python3 tools/qa.py http://localhost:4173/            # needs: pip install playwright && playwright install chromium

Prints findings grouped like the checklist and exits 1 when anything fails.
"""
import asyncio, json, pathlib, sys
from playwright.async_api import async_playwright

URL = sys.argv[1] if len(sys.argv) > 1 else "http://localhost:4173/"
ONLY = sys.argv[2] if len(sys.argv) > 2 else "all"   # all | widths | overflow | interaction | states | modes | patterns | entry
ROOT = pathlib.Path(__file__).resolve().parent.parent
AXE = (ROOT / "node_modules/axe-core/axe.min.js").read_text()
OUT = ROOT / "qa-out"
OUT.mkdir(exist_ok=True)
FAIL = []

def fail(group, msg):
    FAIL.append(f"[{group}] {msg}")
    print(f"  FAIL {msg}")

# ---------- in-page probes ----------
TEXT_JS = r"""() => {
  const out = { text: [], small: [], orphans: [], cssGlyphs: [], attrs: [] };
  const rules = [
    [/[一-鿿][A-Za-z0-9$]|[A-Za-z0-9][一-鿿]/, 'CJK-Latin no space'],
    [/[一-鿿][,:;!?()]|[,:;!?(][一-鿿]/, 'half-width punct'],
    [/"/, 'ASCII quote'],
    [/  /, 'double space'],
    [/[一-鿿][  　]+[一-鿿]/, 'space between CJK'],
    [/[^\s，。、；：！？）」”》][  ]+[，。、；：！？）」”》]|[，。、；：！？）」”》][  ]+[^\s·（「“《]|[（「“《][  ]+\S/, 'space next to full-width punct'],
    [/　/, 'ideographic space'],
    [/[▶↗↑☰⇢✕✓▍◆★☆]/, 'glyph icon'],
  ];
  const check = (t, where) => { for (const [re, why] of rules) if (re.test(t)) out.text.push(why + ' :: ' + where + ' :: ' + t.slice(0, 80)); };
  // visible text: join the text of each block so split nodes (<b>11</b>组) are seen together
  const seen = new Set();
  for (const el of document.querySelectorAll('body *')) {
    if (el.closest('script,style,svg,.sr-only,noscript')) continue;
    const cs = getComputedStyle(el);
    if (!/block|list-item|table-cell|flex|grid/.test(cs.display)) continue;
    if (![...el.childNodes].some(k => k.nodeType === 3 && k.nodeValue.trim())) continue;
    if (!el.getBoundingClientRect().width) continue;
    const t = el.innerText.replace(/\s+/g, ' ').trim();
    if (!t || seen.has(t)) continue; seen.add(t);
    check(t, el.tagName.toLowerCase() + '.' + [...el.classList].slice(0, 2).join('.'));
  }
  for (const el of document.querySelectorAll('[aria-label],[title],[placeholder],[aria-valuetext]')) {
    for (const a of ['aria-label', 'title', 'placeholder', 'aria-valuetext']) { const v = el.getAttribute(a); if (v) check(v, '@' + a); }
  }
  // text below 12px (brand mark and nav numbers excepted)
  { const w = document.createTreeWalker(document.body, NodeFilter.SHOW_TEXT); let t;
    while ((t = w.nextNode())) {
      const p = t.parentElement; if (!p || !t.nodeValue.trim() || p.closest('script,style,.sr-only,.brand-mark,.n,noscript')) continue;
      const s = getComputedStyle(p); if (s.display === 'none' || s.visibility === 'hidden' || !p.getBoundingClientRect().width) continue;
      const fs = parseFloat(s.fontSize); if (fs < 11.95) out.small.push(fs.toFixed(1) + 'px :: ' + t.nodeValue.trim().slice(0, 30));
    } }
  // single CJK character on the last line
  for (const el of document.querySelectorAll('body *')) {
    const cs = getComputedStyle(el);
    if (!/block|list-item|table-cell|flex|grid/.test(cs.display) || cs.writingMode !== 'horizontal-tb' || !el.getBoundingClientRect().width) continue;
    if (![...el.childNodes].some(k => k.nodeType === 3 && k.nodeValue.trim())) continue;
    const lines = []; const w = document.createTreeWalker(el, NodeFilter.SHOW_TEXT); let t;
    while ((t = w.nextNode())) {
      let q = t.parentElement, nested = false;
      while (q && q !== el) { if (/block|list-item|table|flex|grid/.test(getComputedStyle(q).display)) { nested = true; break; } q = q.parentElement; }
      if (nested || t.parentElement.closest('.sr-only')) continue;
      for (let i = 0; i < t.nodeValue.length; i++) {
        const c = t.nodeValue[i]; if (/\s/.test(c)) continue;
        const r = document.createRange(); r.setStart(t, i); r.setEnd(t, i + 1); const b = r.getClientRects()[0]; if (!b || !b.width) continue;
        const y = Math.round(b.top + b.height / 2), L = lines[lines.length - 1];
        if (L && Math.abs(L.y - y) < 6) L.s += c; else lines.push({ y, s: c });
      }
    }
    if (lines.length < 2) continue;
    const core = lines[lines.length - 1].s.replace(/[，。、；：！？）」”》,.;:!?)\]]/g, '');
    if (core.length === 1 && /[一-鿿]/.test(core)) out.orphans.push(lines[lines.length - 2].s.slice(-10) + ' | ' + lines[lines.length - 1].s);
  }
  // glyph icons hidden in CSS
  const GLYPH = /[←-⇿⌀-⏿─-➿⟰-⟿⤀-⥿⬀-⯿️]|[\u{1F000}-\u{1FAFF}]/u;
  const walk = (rules, where) => { for (const rule of rules) {
    if (rule.cssRules) walk(rule.cssRules, where);
    if (!rule.style) continue;
    for (const prop of ['content', 'list-style-type', 'list-style']) {
      const v = rule.style.getPropertyValue(prop);
      if (v && GLYPH.test(v)) out.cssGlyphs.push(where + ' ' + (rule.selectorText || '') + ' { ' + prop + ': ' + v + ' }');
    } } };
  for (const sh of document.styleSheets) { try { walk(sh.cssRules, sh.href ? sh.href.split('/').pop() : '<style>'); } catch (e) { if (!/fonts\.googleapis\.com/.test(sh.href || '')) out.cssGlyphs.push('unreadable ' + sh.href); } }
  for (const el of document.querySelectorAll('body *')) for (const ps of ['::before', '::after', '::marker']) {
    const v = getComputedStyle(el, ps).content;
    if (v && v !== 'none' && v !== 'normal' && GLYPH.test(v)) out.cssGlyphs.push('rendered ' + el.className + ps + ' ' + v);
  }
  // numerals of one phrase set in two fonts (Chakra Petch has narrow proportional figures, Noto Sans SC tabular ones):
  // "11 / 11" with the first 11 in Chakra and the second in Noto looks condensed
  out.mixedNum = [];
  for (const el of document.querySelectorAll('body *')) {
    const cs = getComputedStyle(el);
    if (!/block|list-item|table-cell|flex|grid/.test(cs.display) || !el.getBoundingClientRect().width) continue;
    const fams = new Set(); const w = document.createTreeWalker(el, NodeFilter.SHOW_TEXT); let t;
    while ((t = w.nextNode())) {
      if (!/\d/.test(t.nodeValue)) continue;
      let q = t.parentElement, nested = false;
      while (q && q !== el) { if (/block|list-item|table|flex|grid/.test(getComputedStyle(q).display)) { nested = true; break; } q = q.parentElement; }
      if (nested || t.parentElement.closest('.sr-only, svg')) continue;
      fams.add(getComputedStyle(t.parentElement).fontFamily.split(',')[0].trim());
    }
    if (fams.size > 1) out.mixedNum.push([...fams].join(' + ') + ' :: ' + el.tagName.toLowerCase() + '.' + [...el.classList].slice(0, 2).join('.') + ' :: ' + el.textContent.trim().slice(0, 40));
  }
  return out;
}"""

SIZES_JS = r"""() => {
  const groups = {
    'chip 26': '.hero-sub [data-kumo-component="Badge"], .ver-mech [data-kumo-component="Badge"], .cmp-chips [data-kumo-component="Badge"], .lvl',
    'route pill 26': '.route-pill',
    'tray chip': '.tray-chip',
    'filter 36': '[data-ts-variant="filter"]',
    'action 36': '[data-kumo-component="Button"]:not([data-ts-variant="filter"]):not([data-size="sm"])',
    'stage 36': '.stage',
    'resource 48': '[data-ts-variant="resource"]',
    'nav link 40': '.nav ol a',
    'back-to-top 44': '.totop',
    'input 36': 'input[data-kumo-component="Input"]',
    'select 36': 'button[data-kumo-component="Select"], [data-kumo-component="Select"] button',
    'tablist': '[role="tablist"]',
    'tab button': '[role="tab"]',
  };
  const out = {};
  for (const [k, sel] of Object.entries(groups)) {
    const hs = [...document.querySelectorAll(sel)].filter(e => e.getClientRects().length).map(e => Math.round(e.getBoundingClientRect().height * 10) / 10);
    if (hs.length) out[k] = [...new Set(hs)].sort((a, b) => a - b).join(',') + '  (n=' + hs.length + ')';
  }
  const sm = [...document.querySelectorAll('[data-kumo-component="Button"]')].filter(e => e.getClientRects().length).map(e => [e.textContent.trim().slice(0, 12), Math.round(e.getBoundingClientRect().height)]);
  out.buttons = JSON.stringify(sm);
  return out;
}"""

LAYOUT_JS = r"""() => {
  const out = { sw: document.documentElement.scrollWidth, vw: innerWidth, trunc: [], overflowEls: [] };
  const sel = '.stage .rt, .stage .vn, .ex-item .rt, .ls-label b, .fig-key span, .tray-chip .tx, [data-ts-variant="resource"] span, .route-pill, .brand-name, .hero .datastrip span, .bars .nm';
  for (const e of document.querySelectorAll(sel)) {
    if (!e.getClientRects().length) continue;
    if (e.scrollWidth > e.clientWidth + 1 && getComputedStyle(e).textOverflow === 'ellipsis') out.trunc.push(e.className + ' :: ' + e.textContent.trim().slice(0, 40));
  }
  for (const e of document.querySelectorAll('body *')) {
    const r = e.getBoundingClientRect();
    if (r.right > innerWidth + 1 && !e.closest('.tbl, .nav ol, [role=region][tabindex]') && getComputedStyle(e).position !== 'fixed') out.overflowEls.push(e.tagName + '.' + e.className.toString().slice(0, 40) + ' right=' + Math.round(r.right));
  }
  out.overflowEls = out.overflowEls.slice(0, 8);
  // fixed layers (compare tray, back-to-top, toasts) must sit fully inside the viewport
  out.fixedOut = [];
  for (const e of document.querySelectorAll('body *')) {
    const cs = getComputedStyle(e);
    if (cs.position !== 'fixed' || cs.display === 'none' || cs.visibility === 'hidden' || +cs.opacity === 0) continue;
    const r = e.getBoundingClientRect();
    if (!r.width || !r.height) continue;
    if (r.left < -0.5 || r.right > innerWidth + 0.5) out.fixedOut.push(e.tagName + '.' + e.className.toString().slice(0, 30) + ' left=' + Math.round(r.left) + ' right=' + Math.round(r.right));
  }
  return out;
}"""

LINKS_JS = r"""() => {
  const out = {};
  out.broken = [...document.querySelectorAll('a[href^="#"]')].filter(a => a.getAttribute('href') !== '#' && !document.getElementById(decodeURIComponent(a.getAttribute('href').slice(1)))).map(a => a.getAttribute('href'));
  out.extBad = [...document.querySelectorAll('a[href^="http"]')].filter(a => a.target !== '_blank' || a.rel !== 'noopener').map(a => a.href);
  out.figs = [...document.querySelectorAll('figcaption b')].map(x => (x.textContent.match(/FIG\.(\d+)/) || [])[1]).join(' ');
  out.secs = [...document.querySelectorAll('.sh-idx')].map(x => x.textContent).join(' ');
  out.libs = /mermaid|chart\.js|echarts/i.test(document.documentElement.outerHTML);
  // cross-checks: stats vs data on page
  const stat = Object.fromEntries([...document.querySelectorAll('.hero .datastrip div')].map(d => [d.querySelector('span').textContent, +d.querySelector('b').textContent]));
  out.stat = stat;
  out.rowsRoutes = document.querySelectorAll('.routes > li').length;
  out.rowsTable = document.querySelectorAll('.src-tbl tbody tr').length;
  out.refs = document.querySelectorAll('.refs > li').length;
  out.listItems = document.querySelectorAll('.ex-list > li').length;
  out.layerCells = [...document.querySelectorAll('.ls-cells')].map(e => e.children.length).join(',');
  out.layerText = [...document.querySelectorAll('.ls-comp')].map(e => e.textContent).join(' | ');
  return out;
}"""

async def settle(pg):
    await pg.wait_for_load_state("networkidle")
    await pg.evaluate("document.fonts.ready")
    h = await pg.evaluate("document.documentElement.scrollHeight")
    for y in range(0, h, 400):
        await pg.evaluate(f"window.scrollTo(0,{y})"); await pg.wait_for_timeout(40)
    await pg.evaluate("window.scrollTo(0,0)"); await pg.wait_for_timeout(700)

async def audit_width(b, w, h=900):
    print(f"\n=== {w}px ===")
    ctx = await b.new_context(viewport={"width": w, "height": h})
    pg = await ctx.new_page()
    errs = []
    pg.on("pageerror", lambda e: errs.append(str(e)))
    # axe-core fetches cross-origin stylesheets to inspect them; under the artifact CSP that fetch of the
    # Google Fonts sheet is refused. It comes from the checker, not the page, so it is not counted.
    pg.on("console", lambda m: errs.append(m.text) if m.type == "error" and not ("fonts.googleapis.com" in m.text and "connect-src" in m.text) else None)
    await pg.goto(URL); await settle(pg)
    if not await pg.locator(".nav").evaluate("nav => getComputedStyle(nav).backgroundColor === getComputedStyle(document.body).backgroundColor"):
        fail("nav", f"{w}px · sticky header must use the opaque page background")
    t = await pg.evaluate(TEXT_JS)
    print("1 text"); [fail("text", x) for x in t["text"]]; [fail("small", x) for x in t["small"]]; [fail("orphan", x) for x in t["orphans"]]; [fail("css glyph", x) for x in t["cssGlyphs"]]; [fail("mixed-font numerals", x) for x in t["mixedNum"]]
    s = await pg.evaluate(SIZES_JS)
    print("2 sizes"); [print("   ", k.ljust(16), v) for k, v in s.items() if k != "buttons"]; print("    buttons", s["buttons"][:600])
    l = await pg.evaluate(LAYOUT_JS)
    print("3 layout", "scrollWidth", l["sw"], "viewport", l["vw"])
    if l["sw"] > l["vw"]: fail("layout", f"horizontal overflow {l['sw']} > {l['vw']}: {l['overflowEls']}")
    [fail("truncation", x) for x in l["trunc"]]
    [fail("fixed layer outside viewport", x) for x in l["fixedOut"]]
    k = await pg.evaluate(LINKS_JS)
    print("4 links/data", json.dumps(k, ensure_ascii=False))
    if k["broken"]: fail("links", f"broken anchors {k['broken']}")
    if k["extBad"]: fail("links", f"external links without target/rel {k['extBad'][:3]}")
    if k["figs"] != "01 02 03 04": fail("fig", f"FIG sequence {k['figs']}")
    if k["libs"]: fail("libs", "mermaid / chart.js / echarts found in page source")
    await pg.add_script_tag(content=AXE)
    ax = await pg.evaluate("""async () => { const r = await axe.run(document, { runOnly: { type: 'tag', values: ['wcag2a','wcag2aa','wcag21aa','wcag22aa','best-practice'] } });
       return { v: r.violations.map(v => v.id + ' (' + v.nodes.length + '): ' + v.nodes.slice(0,3).map(n => n.target.join(' ')).join(' | ')), inc: r.incomplete.map(v => v.id + ' ' + v.nodes.length) } }""")
    print("4 axe violations", len(ax["v"]), "incomplete", ax["inc"])
    [fail("axe", x) for x in ax["v"]]
    if errs: fail("console", "; ".join(errs[:5]))
    await pg.screenshot(path=str(OUT / f"qa-{w}.png"), full_page=True)
    await ctx.close()

async def overflow_widths(b):
    print("\n=== overflow at extra widths (incl. foldables) ===")
    for w, h, label in [(1180, 820, ""), (1024, 768, ""), (890, 626, "iPhone Duo open, landscape"), (760, 900, ""), (626, 890, "iPhone Duo open, portrait"),
                        (466, 678, "iPhone Duo cover"), (360, 780, ""), (344, 882, "Galaxy Z Fold cover"), (320, 640, ""), (844, 390, "phone landscape")]:
        ctx = await b.new_context(viewport={"width": w, "height": h}); pg = await ctx.new_page()
        await pg.goto(URL); await settle(pg)
        l = await pg.evaluate(LAYOUT_JS)
        o = await pg.evaluate(TEXT_JS)
        status = "ok" if l["sw"] <= l["vw"] and not l["trunc"] and not o["orphans"] else "FAIL"
        print(f"  {w}x{h} {label:28} scrollWidth={l['sw']} trunc={len(l['trunc'])} orphans={len(o['orphans'])} {status}")
        if l["sw"] > l["vw"]: fail("layout", f"{w}px overflow {l['overflowEls']}")
        [fail("truncation", f"{w}px {x}") for x in l["trunc"]]
        [fail("orphan", f"{w}px {x}") for x in o["orphans"]]
        if label: await pg.screenshot(path=str(OUT / f"fold-{w}x{h}.png"), full_page=False)
        await ctx.close()

STATE_JS = """() => ({
  pressed: [...document.querySelectorAll('[data-ts-variant=filter][aria-pressed=true]')].map(b => b.textContent.trim()),
  dim: [...document.querySelectorAll('.routes > li')].filter(li => +getComputedStyle(li).opacity < 0.99).length,
  sel: document.querySelector('.ex-item[aria-current=true] .tt')?.textContent || null,
  tray: document.querySelectorAll('.tray-chip').length,
})"""

async def interactions(b):
    print("\n=== 5 interaction ===")
    # mouse + keyboard on desktop
    ctx = await b.new_context(viewport={"width": 1440, "height": 900}); pg = await ctx.new_page()
    await pg.goto(URL); await settle(pg)
    flt = pg.locator('[data-ts-variant=filter]', has_text="稀疏")
    await flt.click(); await pg.wait_for_timeout(500)
    s1 = await pg.evaluate(STATE_JS)
    await flt.click(); await pg.wait_for_timeout(500)
    s2 = await pg.evaluate(STATE_JS)
    print("  filter pin:", s1["pressed"], "dimmed rows", s1["dim"], "-> release:", s2["pressed"], "dimmed", s2["dim"])
    if not (s1["dim"] == 4 and s2["dim"] == 0 and s2["pressed"] == ["全部"]): fail("interaction", "family pin toggle did not dim 4 rows / release")
    # hover lift on a stage (mouse only)
    st = pg.locator(".stage").nth(4)
    await st.hover(); await pg.wait_for_timeout(400)
    tr = await st.evaluate("e => getComputedStyle(e).transform")
    print("  stage hover transform:", tr)
    # click stage -> explorer selection
    await pg.locator(".stage", has_text="Token Sparse").click(); await pg.wait_for_timeout(900)
    s3 = await pg.evaluate(STATE_JS)
    print("  stage click -> explorer selected:", s3["sel"])
    if s3["sel"] != "DeepSeek V3.2 → V4": fail("interaction", "stage click did not select DeepSeek in explorer")
    # barcode: mouse move + keyboard
    bar = pg.locator(".ls-bar").first
    await bar.scroll_into_view_if_needed(); bb = await bar.bounding_box()
    await pg.mouse.move(bb["x"] + bb["width"] * 0.5, bb["y"] + bb["height"] / 2); await pg.wait_for_timeout(300)
    v1 = await bar.get_attribute("aria-valuetext")
    await bar.focus(); await pg.keyboard.press("End"); await pg.wait_for_timeout(200)
    v2 = await bar.get_attribute("aria-valuetext")
    await pg.keyboard.press("ArrowLeft"); v3 = await bar.get_attribute("aria-valuetext")
    print("  barcode mouse:", v1, "| End:", v2, "| Left:", v3)
    if not (v2.startswith("第 93 / 93 层") and v3.startswith("第 92 / 93 层") and "Gated MLA" in v2 and "Gated MLA" in v3): fail("interaction", "barcode keyboard values wrong")
    # tabs: proportional mode width change
    w_abs = await pg.evaluate("document.querySelectorAll('.ls-bar')[1].getBoundingClientRect().width")
    await pg.get_by_role("tab", name="按比例拉伸").click(); await pg.wait_for_timeout(700)
    w_fit = await pg.evaluate("document.querySelectorAll('.ls-bar')[1].getBoundingClientRect().width")
    print("  GLM-5.3-Flash bar width abs/fit:", round(w_abs), round(w_fit))
    if not w_fit > w_abs * 1.9: fail("interaction", "proportional mode did not widen the 45-layer bar")
    # compare: add 4 -> inline limit + 3 kept, open dialog
    for gid in ["qwen", "kimi", "minimax", "deepseek"]:
        await pg.locator(f"#g-{gid} .ex-item").click(); await pg.wait_for_timeout(450)
        await pg.locator("#ex-pane").get_by_text("加入对比").click(); await pg.wait_for_timeout(300)
    s4 = await pg.evaluate(STATE_JS)
    limit = await pg.locator(".tray [role=status]").inner_text()
    print("  compare tray chips:", s4["tray"], "| status:", limit.replace("\n", " ")[:60])
    l = await pg.evaluate(LAYOUT_JS)
    if l["fixedOut"]: fail("layout", f"desktop tray outside viewport {l['fixedOut']}")
    if s4["tray"] != 3 or "最多" not in limit: fail("interaction", "compare limit not enforced")
    await pg.get_by_role("button", name="开始对比").click(); await pg.wait_for_timeout(700)
    dlg = await pg.locator("[role=dialog]").count()
    cols = await pg.locator(".cmp-col").count()
    print("  compare dialog open:", dlg, "columns:", cols)
    if cols != 3: fail("interaction", "compare dialog did not show 3 columns")
    await pg.add_script_tag(content=AXE)
    ax = await pg.evaluate("async () => (await axe.run(document, { runOnly: { type: 'tag', values: ['wcag2a','wcag2aa','wcag21aa','wcag22aa','best-practice'] } })).violations.map(v => v.id + ' ' + v.nodes.length + ' ' + v.nodes[0].target.join(' '))")
    print("  axe with dialog open:", ax); [fail("axe", "dialog: " + x) for x in ax]
    await pg.screenshot(path=str(OUT / "dialog-1440.png"))
    await pg.keyboard.press("Escape"); await pg.wait_for_timeout(400)
    # palette
    await pg.keyboard.press("Control+k"); await pg.wait_for_timeout(500)
    await pg.keyboard.type("MiMo"); await pg.wait_for_timeout(300)
    await pg.screenshot(path=str(OUT / "palette-1440.png"))
    ax = await pg.evaluate("async () => (await axe.run(document, { runOnly: { type: 'tag', values: ['wcag2a','wcag2aa','wcag21aa','wcag22aa','best-practice'] } })).violations.map(v => v.id + ' ' + v.nodes.length + ' ' + v.nodes[0].target.join(' '))")
    print("  axe with palette open:", ax); [fail("axe", "palette: " + x) for x in ax]
    await pg.keyboard.press("Enter"); await pg.wait_for_timeout(1200)
    s5 = await pg.evaluate(STATE_JS)
    print("  palette -> selected:", s5["sel"])
    if s5["sel"] != "小米 MiMo-V2-Flash": fail("interaction", "palette did not open MiMo")
    # a selection from the palette must stay visible even when the explorer search hides that group
    await pg.locator(".ex-q input").fill("KDA"); await pg.wait_for_timeout(900)
    await pg.keyboard.press("Control+k"); await pg.wait_for_timeout(400); await pg.keyboard.type("LongCat"); await pg.wait_for_timeout(300)
    await pg.keyboard.press("Enter"); await pg.wait_for_timeout(1200)
    s6 = await pg.evaluate(STATE_JS); q = await pg.locator(".ex-q input").input_value()
    print("  palette over a filtered list -> selected:", s6["sel"], "| search now:", repr(q))
    if s6["sel"] != "美团 LongCat-2.0" or q: fail("interaction", "palette selection hidden by explorer search")
    # keyboard focus ring
    await pg.keyboard.press("Tab"); fr = await pg.evaluate("(() => { const e = document.activeElement; const s = getComputedStyle(e); return e.tagName + ' ' + s.outlineStyle + ' ' + s.outlineWidth + ' ' + s.outlineColor + ' off ' + s.outlineOffset })()")
    print("  focus ring:", fr)
    await ctx.close()

    # touch: taps must not leave hover lift or dims behind
    ctx = await b.new_context(viewport={"width": 390, "height": 844}, has_touch=True, is_mobile=True, device_scale_factor=2)
    pg = await ctx.new_page(); await pg.goto(URL); await settle(pg)
    flt = pg.locator('[data-ts-variant=filter]', has_text="窗口")
    await flt.scroll_into_view_if_needed(); bb = await flt.bounding_box()
    await pg.touchscreen.tap(bb["x"] + bb["width"] / 2, bb["y"] + bb["height"] / 2); await pg.wait_for_timeout(500)
    a = await pg.evaluate(STATE_JS)
    await pg.touchscreen.tap(bb["x"] + bb["width"] / 2, bb["y"] + bb["height"] / 2); await pg.wait_for_timeout(500)
    c = await pg.evaluate(STATE_JS)
    lift = await flt.evaluate("e => getComputedStyle(e).transform")
    print("  touch pin:", a["pressed"], a["dim"], "-> second tap:", c["pressed"], c["dim"], "| transform after tap:", lift)
    if not (a["dim"] == 7 and c["dim"] == 0): fail("interaction", "touch pin toggle")
    bar = pg.locator(".ls-bar").nth(3); await bar.scroll_into_view_if_needed(); bb = await bar.bounding_box()
    await pg.touchscreen.tap(bb["x"] + 2, bb["y"] + bb["height"] / 2); await pg.wait_for_timeout(300)
    v = await bar.get_attribute("aria-valuetext"); print("  touch tap barcode (MiMo first layer):", v)
    if not v.startswith("第 1 / 48 层：SWA"): fail("interaction", "MiMo first layer should be SWA (8 blocks of 5 SWA + 1 Global)")
    st = pg.locator(".stage", has_text="SSM Hybrid"); await st.scroll_into_view_if_needed(); bb = await st.bounding_box()
    await pg.touchscreen.tap(bb["x"] + bb["width"] / 2, bb["y"] + bb["height"] / 2); await pg.wait_for_timeout(1200)
    d = await pg.evaluate(STATE_JS)
    exp = await pg.locator("#g-hunyuan .ex-item").get_attribute("aria-expanded")
    print("  touch stage -> explorer:", d["sel"], "expanded", exp)
    if exp != "true": fail("interaction", "mobile stage tap did not expand Hunyuan")
    # touch: add to compare, the tray must be fully on screen and its buttons tappable
    await pg.locator("#exd-hunyuan").get_by_text("加入对比").tap(); await pg.wait_for_timeout(600)
    l = await pg.evaluate(LAYOUT_JS)
    tray = await pg.locator(".tray").bounding_box()
    print("  touch tray box:", {k: round(v) for k, v in tray.items()}, "fixed outside:", l["fixedOut"])
    if l["fixedOut"] or tray["x"] < 0 or tray["x"] + tray["width"] > 390: fail("layout", "mobile compare tray outside viewport")
    await pg.locator(".tray").get_by_role("button", name="清空").tap(); await pg.wait_for_timeout(600)
    if await pg.locator(".tray").count(): fail("interaction", "tray clear button not tappable")
    await pg.screenshot(path=str(OUT / "touch-390.png"))
    await ctx.close()

# 场景舞台（FIG.01 / FIG.02 / FIG.04）：标签 >= 12px、不出画面、互不重叠；形状不出画面
FLOW_JS = r"""() => {
  const stages = [...document.querySelectorAll('.scene-stage')]; if (!stages.length) return ['no .scene-stage'];
  const out = [];
  for (const st of stages) {
    const tag = st.closest('figure')?.querySelector('figcaption b')?.textContent?.slice(0, 6) || 'stage';
    const sb = st.getBoundingClientRect();
    const ls = [...st.querySelectorAll('.lbl')].filter((l) => +getComputedStyle(l).opacity > 0.5).map((l) => [l.textContent, l.getBoundingClientRect(), parseFloat(getComputedStyle(l).fontSize)]);
    for (const [t, r, fs] of ls) {
      if (fs < 12) out.push(`${tag} ${t} font ${fs}px`);
      if (r.left < sb.left - 1 || r.right > sb.right + 1 || r.top < sb.top - 1 || r.bottom > sb.bottom + 1) out.push(`${tag} ${t} outside the stage`);
    }
    for (let i = 0; i < ls.length; i++) for (let j = i + 1; j < ls.length; j++) {
      const a = ls[i][1], b = ls[j][1];
      if (a.left < b.right - 1 && b.left < a.right - 1 && a.top < b.bottom - 1 && b.top < a.bottom - 1) out.push(`${tag} ${ls[i][0]} overlaps ${ls[j][0]}`);
    }
    for (const r of st.querySelectorAll('svg rect')) {
      const b = r.getBoundingClientRect();
      if (b.width && (b.left < sb.left - 1 || b.right > sb.right + 1 || b.top < sb.top - 1 || b.bottom > sb.bottom + 1)) out.push(`${tag} shape outside the stage`);
    }
  }
  return out;
}"""

async def states(b):
    """Every reachable view, not just the default one: all 11 explorer details, all FIG.01 modes and
    query positions, every mechanism pin, the proportional barcode mode, the compare dialog, and the
    palette's empty state. Each state is checked with the text, numeral and layout probes."""
    print("\n=== 5b state sweep ===")
    def report(tag, t, l):
        for x in t["text"]: fail("state text", f"{tag}: {x}")
        for x in t["orphans"]: fail("state orphan", f"{tag}: {x}")
        for x in t["mixedNum"]: fail("state numerals", f"{tag}: {x}")
        for x in l["trunc"]: fail("state truncation", f"{tag}: {x}")
        for x in l["fixedOut"]: fail("state fixed layer", f"{tag}: {x}")
        if l["sw"] > l["vw"]: fail("state overflow", f"{tag}: {l['sw']} > {l['vw']}")
    n = 0
    for w, h, touch in [(1440, 900, False), (390, 844, True)]:
        ctx = await b.new_context(viewport={"width": w, "height": h}, has_touch=touch, is_mobile=touch)
        pg = await ctx.new_page(); await pg.goto(URL); await settle(pg)
        click = (lambda loc: loc.tap()) if touch else (lambda loc: loc.click())
        heights = await pg.get_by_role("tab").evaluate_all("tabs => tabs.map(b => b.getBoundingClientRect().height)")
        if len(heights) != 8 or any(h != (48 if touch else 36) for h in heights):
            fail("tabs", f"{w}px actual tab buttons {heights}")
        for gid in ["qwen", "kimi", "minimax", "ring", "deepseek", "glm", "step", "mimo", "hunyuan", "longcat", "hysparse"]:
            item = pg.locator(f"#g-{gid} .ex-item")
            if await item.get_attribute("aria-current") != "true": await click(item)
            await pg.wait_for_timeout(450)
            report(f"{w}px explorer {gid}", await pg.evaluate(TEXT_JS), await pg.evaluate(LAYOUT_JS)); n += 1
        # FIG.01 两种视图：流动（默认，点 token）与掩码（点网格行）
        for view in ["流动", "掩码"]:
            await click(pg.get_by_role("tab", name=view)); await pg.wait_for_timeout(300)
            for mode in ["全局", "窗口", "稀疏", "线性"]:
                await click(pg.get_by_role("tab", name=mode)); await pg.wait_for_timeout(200)
                for t in [1, 2, 4, 5, 15, 16]:
                    if view == "掩码":
                        await pg.evaluate(f"(() => {{ const r = document.querySelectorAll('.mask-grid i')[{(t - 1) * 16}]; r.click(); }})()"); await pg.wait_for_timeout(120)
                    else:
                        await pg.evaluate(f"document.querySelector(\".flow-stage rect[data-pick='{t}']\").dispatchEvent(new MouseEvent('click', {{ bubbles: true }}))")
                        await pg.wait_for_timeout(1400)
                        for x in await pg.evaluate(FLOW_JS): fail("flow labels", f"{w}px {mode} t={t}: {x}")
                    report(f"{w}px FIG.01 {view} {mode} t={t}", await pg.evaluate(TEXT_JS), await pg.evaluate(LAYOUT_JS)); n += 1
        # FIG.02 路线回放：每一组、每一个版本
        names = await pg.evaluate("[...document.querySelectorAll('.rp-sel select option')].map((o) => o.textContent)")
        combo = pg.get_by_role("combobox", name="回放")
        groups = names or []
        if not groups:
            await click(combo); await pg.wait_for_timeout(300)
            groups = [await o.inner_text() for o in await pg.get_by_role("option").all()]
            await pg.keyboard.press("Escape"); await pg.wait_for_timeout(200)
        for gname in groups:
            await click(combo); await pg.wait_for_timeout(250)
            await click(pg.get_by_role("option", name=gname, exact=True)); await pg.wait_for_timeout(400)
            vers = pg.locator(".rp-ver")
            for i in range(await vers.count()):
                await click(vers.nth(i)); await pg.wait_for_timeout(1300)
                cur = await vers.nth(i).get_attribute("aria-current")
                if cur != "step": fail("replay", f"{w}px {gname} v{i + 1}: aria-current {cur}")
                for x in await pg.evaluate(FLOW_JS): fail("scene labels", f"{w}px replay {gname} v{i + 1}: {x}")
                report(f"{w}px FIG.02 replay {gname} v{i + 1}", await pg.evaluate(TEXT_JS), await pg.evaluate(LAYOUT_JS)); n += 1
        # FIG.04 逐层读取：每个版本的首层、末层，以及播放 2.5 秒后
        for v in ["kimi-k3", "glm-5.3-flash", "step-3.5-flash", "mimo-v2-flash"]:
            for key in ["Home", "End"]:
                await pg.evaluate(f"document.getElementById('ls-{v}').querySelector('.ls-bar').focus()"); await pg.keyboard.press(key); await pg.wait_for_timeout(1300)
                for x in await pg.evaluate(FLOW_JS): fail("scene labels", f"{w}px FIG.04 {v} {key}: {x}")
                report(f"{w}px FIG.04 read {v} {key}", await pg.evaluate(TEXT_JS), await pg.evaluate(LAYOUT_JS)); n += 1
        await pg.evaluate("document.getElementById('ls-kimi-k3').querySelector('.ls-bar').focus()"); await pg.keyboard.press("Home"); await pg.wait_for_timeout(300)
        await click(pg.get_by_role("button", name="逐层播放 Kimi K3")); await pg.wait_for_timeout(2500)
        layer = await pg.evaluate("document.getElementById('ls-kimi-k3').querySelector('.ls-bar').getAttribute('aria-valuenow')")
        print(f"  {w}px FIG.04 playing 2.5 s -> layer {layer}")
        if not layer or int(layer) < 3: fail("playback", f"{w}px FIG.04 playback did not advance ({layer})")
        await click(pg.get_by_role("button", name="暂停播放")); await pg.wait_for_timeout(1200)
        layer2 = await pg.evaluate("document.getElementById('ls-kimi-k3').querySelector('.ls-bar').getAttribute('aria-valuenow')")
        await pg.wait_for_timeout(1000)
        layer3 = await pg.evaluate("document.getElementById('ls-kimi-k3').querySelector('.ls-bar').getAttribute('aria-valuenow')")
        if layer2 != layer3: fail("playback", f"{w}px FIG.04 pause did not stop ({layer2} -> {layer3})")
        report(f"{w}px FIG.04 paused", await pg.evaluate(TEXT_JS), await pg.evaluate(LAYOUT_JS)); n += 1
        for fam in ["线性", "窗口", "稀疏", "全局", "复用", "压缩", "SSM"]:
            btn = pg.locator("[data-ts-variant=filter]", has_text=fam); await click(btn); await pg.wait_for_timeout(300)
            report(f"{w}px pin {fam}", await pg.evaluate(TEXT_JS), await pg.evaluate(LAYOUT_JS)); n += 1
            await click(btn); await pg.wait_for_timeout(300)
        await click(pg.get_by_role("tab", name="按比例拉伸")); await pg.wait_for_timeout(500)
        for v in ["kimi-k3", "glm-5.3-flash", "step-3.5-flash", "mimo-v2-flash"]:
            await pg.evaluate(f"document.getElementById('ls-{v}').querySelector('.ls-bar').focus()"); await pg.keyboard.press("End"); await pg.wait_for_timeout(100)
            report(f"{w}px barcode {v}", await pg.evaluate(TEXT_JS), await pg.evaluate(LAYOUT_JS)); n += 1
        for gid in ["kimi", "minimax", "hysparse", "ring"]:
            item = pg.locator(f"#g-{gid} .ex-item")
            if await item.get_attribute("aria-current") != "true": await click(item); await pg.wait_for_timeout(450)
            await click(pg.locator(f"#exd-{gid}").get_by_text("加入对比")); await pg.wait_for_timeout(350)
        report(f"{w}px compare tray", await pg.evaluate(TEXT_JS), await pg.evaluate(LAYOUT_JS)); n += 1
        if await pg.locator(".tray-chip").count() != 3 or not await pg.locator(".tray-limit").is_visible():
            fail("interaction", f"{w}px missing full selection or limit message")
        for action in await pg.locator(".tray-acts button, .totop").all():
            if not await action.evaluate("""e => { const r = e.getBoundingClientRect();
              return e.contains(document.elementFromPoint(r.x + r.width / 2, r.y + r.height / 2)); }"""):
                fail("interaction", f"{w}px covered action {await action.evaluate('e => e.ariaLabel || e.innerText')}")
        await click(pg.get_by_role("button", name="开始对比")); await pg.wait_for_timeout(700)
        report(f"{w}px compare dialog", await pg.evaluate(TEXT_JS), await pg.evaluate(LAYOUT_JS)); n += 1
        if not await pg.get_by_role("dialog").evaluate("d => d.contains(document.activeElement) && document.querySelector('.app').inert"):
            fail("interaction", f"{w}px compare did not isolate the background")
        await pg.keyboard.press("Escape"); await pg.wait_for_timeout(400)
        if not await pg.get_by_role("button", name="开始对比").evaluate("e => e === document.activeElement"):
            fail("interaction", f"{w}px compare did not return focus")
        await pg.keyboard.press("Control+k"); await pg.wait_for_timeout(400); await pg.keyboard.type("不存在的模型"); await pg.wait_for_timeout(300)
        report(f"{w}px palette empty", await pg.evaluate(TEXT_JS), await pg.evaluate(LAYOUT_JS)); n += 1
        await pg.keyboard.press("Escape"); await pg.wait_for_timeout(300)
        await pg.locator(".ex-q input").fill("zzz"); await pg.wait_for_timeout(900)
        report(f"{w}px explorer empty", await pg.evaluate(TEXT_JS), await pg.evaluate(LAYOUT_JS)); n += 1
        await ctx.close()
    print(f"  {n} states checked")

async def modes(b):
    print("\n=== 6 reduced motion / forced colors ===")
    ctx = await b.new_context(viewport={"width": 1440, "height": 900}, reduced_motion="reduce"); pg = await ctx.new_page()
    await pg.goto(URL); await pg.wait_for_timeout(300)
    op = await pg.evaluate("getComputedStyle(document.querySelector('.hero h1')).opacity")
    sb = await pg.evaluate("getComputedStyle(document.documentElement).scrollBehavior")
    print("  reduced motion: h1 opacity after 300ms", op, "scroll-behavior", sb)
    if float(op) < 0.99 or sb != "auto": fail("motion", "reduced motion still animates")
    await pg.get_by_role("tab", name="稀疏").click(); await pg.wait_for_timeout(100)
    for name in ["稀疏"]:
        await pg.get_by_role("tab", name=name).click()
    await pg.locator(".rp-ver").nth(1).click()
    await pg.evaluate("document.getElementById('ls-glm-5.3-flash').querySelector('.ls-bar').focus()"); await pg.keyboard.press("End")
    await pg.wait_for_timeout(150)
    fl = await pg.evaluate("({stages: document.querySelectorAll('.scene-stage').length, pkts: document.querySelectorAll('.scene-stage .pkt').length, links: [...document.querySelectorAll('.scene-stage .lk')].map((l) => +l.getAttribute('opacity')), dash: [...document.querySelectorAll('.scene-stage .lk')].some((l) => l.style.strokeDashoffset)})")
    fl["toggles"] = await pg.evaluate("[...document.querySelectorAll('[data-motion-pause]')].filter((x) => x.getClientRects().length).length")
    print("  reduced motion, scene stages", fl["stages"], ": packets", fl["pkts"], "link opacity", sorted(set(fl["links"])), "mid-draw", fl["dash"], "pause buttons", fl["toggles"])
    if fl["toggles"]: fail("motion", "pause buttons shown although nothing moves under reduced motion")
    if fl["stages"] < 3 or fl["pkts"] or fl["dash"] or any(o < 1 for o in fl["links"]): fail("motion", "a scene stage animates under reduced motion")
    await ctx.close()
    # claude.ai writes its own data-theme ("dark" / "light") on <html>: the page must stay in the Day theme
    ctx = await b.new_context(viewport={"width": 1440, "height": 900}); pg = await ctx.new_page()
    await pg.goto(URL); await settle(pg)
    for host in ["dark", "light"]:
        await pg.evaluate(f"document.documentElement.setAttribute('data-theme', '{host}')"); await pg.wait_for_timeout(200)
        bg = await pg.evaluate("getComputedStyle(document.body).backgroundColor")
        ink = await pg.evaluate("getComputedStyle(document.querySelector('.hero h1')).color")
        cs = await pg.evaluate("getComputedStyle(document.documentElement).colorScheme")
        print(f"  host data-theme={host}: body {bg}, h1 {ink}, html color-scheme {cs}")
        if bg != "rgb(244, 246, 249)" or ink != "rgb(18, 24, 38)" or cs != "light": fail("theme", f"page leaves the Day theme when the host sets data-theme={host}")
    switch = pg.get_by_role("button", name="暗夜模式")
    for mode, color in (("dark", "rgb(10, 13, 20)"), ("light", "rgb(244, 246, 249)")):
        await switch.click()
        await pg.wait_for_timeout(300)
        if await pg.locator("body").get_attribute("data-mode") != mode or await pg.evaluate("getComputedStyle(document.body).backgroundColor") != color:
            fail("theme", f"theme switch did not apply {mode}")
    await ctx.close()
    # 视口外的动画图直接画出终态：不滚动、刚加载完就整页截图时，FIG.02 / FIG.04 也不缺内容（打印、预览同理）
    for w, h in [(1440, 900), (320, 640)]:
        ctx = await b.new_context(viewport={"width": w, "height": h}); pg = await ctx.new_page()
        await pg.goto(URL); await pg.wait_for_timeout(1500)
        off = await pg.evaluate("""[...document.querySelectorAll('.scene-stage')].filter((s) => s.getBoundingClientRect().top > innerHeight)
          .map((s) => [s.closest('figure').querySelector('figcaption b').textContent.slice(0, 6), [...s.querySelectorAll('svg rect, svg path')].filter((r) => +r.getAttribute('opacity') < 1).length, s.querySelectorAll('svg rect').length])""")
        print(f"  {w}px off-screen stages right after load (figure, faded shapes, shapes):", off)
        if not off or any(f or not n for _, f, n in off): fail("motion", f"{w}px an off-screen scene stage is left mid-transition: {off}")
        for x in await pg.evaluate(FLOW_JS): fail("scene labels", f"{w}px after load: {x}")
        if w == 1440: await pg.screenshot(path=str(OUT / "offscreen-fullpage.png"), full_page=True)
        await ctx.close()
    # WCAG 2.2.2 · TS PauseMotion：全页一个“暂停动画”按钮（FIG.01 上方），三张图的数据包一起停在原地；
    # 状态写到 html[data-motion="paused"] 并派发 ts:motion；暂停只停循环，切换画面的入场照常播完
    PKTS = "[...document.querySelectorAll('.scene-stage .pkt')].map((c) => c.getAttribute('cx') + ',' + c.getAttribute('cy')).join(' ')"
    ctx = await b.new_context(viewport={"width": 1440, "height": 900}); pg = await ctx.new_page()
    await pg.goto(URL); await pg.wait_for_timeout(6000)
    await pg.evaluate("window.__tsm = []; addEventListener('ts:motion', (e) => window.__tsm.push(e.detail.paused))")
    running = await pg.evaluate("document.querySelectorAll('.scene-stage .pkt').length")
    btns = pg.locator("[data-motion-pause]")
    place = await pg.evaluate("""(() => { const b = document.querySelectorAll('[data-motion-pause]'); const st = document.querySelector('.scene-stage');
      return { n: b.length, first: !!b[0] && !!(b[0].compareDocumentPosition(st) & Node.DOCUMENT_POSITION_FOLLOWING), fig: b[0]?.closest('figure')?.querySelector('figcaption b')?.textContent.slice(0, 6) }; })()""")
    await btns.click(); await pg.wait_for_timeout(300)
    a = await pg.evaluate(PKTS); await pg.wait_for_timeout(1200); z = await pg.evaluate(PKTS)
    state = await pg.evaluate("({ motion: document.documentElement.dataset.motion, label: document.querySelector('[data-motion-pause]').textContent, events: window.__tsm })")
    await pg.get_by_role("tab", name="窗口").first.click(); await pg.wait_for_timeout(1500)
    faded = await pg.evaluate("[...[...document.querySelectorAll('.scene-stage')][0].querySelectorAll('svg rect, svg path')].filter((r) => r.hasAttribute('opacity') && +r.getAttribute('opacity') < 1).length")
    await btns.click(); await pg.wait_for_timeout(1200)
    moved = await pg.evaluate(PKTS)
    state2 = await pg.evaluate("({ motion: document.documentElement.dataset.motion || null, label: document.querySelector('[data-motion-pause]').textContent, events: window.__tsm })")
    print(f"  packets: {running} flowing at 6 s; one button {place}; paused frozen {a == z and bool(a)}, {state}; entrance while paused leaves {faded} faded shapes; resumed {state2}, moving again {moved != z}")
    if not running: fail("motion", "packets are not flowing 6 s after load")
    if place != {"n": 1, "first": True, "fig": "FIG.01"}: fail("motion", f"expected one page-wide pause button right above FIG.01: {place}")
    if a != z or not a: fail("motion", "pausing does not freeze the packets")
    if state != {"motion": "paused", "label": "继续动画", "events": [True]}: fail("motion", f"pause state not published: {state}")
    if faded: fail("motion", "pausing also froze an entrance (rule 6: pause stops loops only)")
    if state2 != {"motion": None, "label": "暂停动画", "events": [True, False]}: fail("motion", f"resume state not published: {state2}")
    if moved == z: fail("motion", "packets do not move again after resuming")
    await ctx.close()
    ctx = await b.new_context(viewport={"width": 1440, "height": 900}, forced_colors="active"); pg = await ctx.new_page()
    await pg.goto(URL); await settle(pg)
    await pg.screenshot(path=str(OUT / "forced-colors.png"), full_page=True)
    ol = await pg.evaluate("getComputedStyle(document.querySelector('.rp-ver[aria-current=step]')).outlineStyle")
    print("  forced colors: current FIG.02 version outline", ol)
    if ol == "none": fail("forced colors", "the current FIG.02 version is not marked in forced-colors mode")
    await ctx.close()

REFLOW_JS = """() => [...document.querySelectorAll('#explorer .ex-list > li, #explorer .empty')].filter((e) => !e.hidden)
  .map((e) => ({ id: e.id || 'empty', o: +(+getComputedStyle(e).opacity).toFixed(2), hid: getComputedStyle(e).visibility === 'hidden', moving: getComputedStyle(e).transform !== 'none' }))"""

async def patterns(b):
    print("\n=== 7 motion patterns: Reflow, ScrollFade, jumps ===")
    # Reflow: exit, then move, then enter from enter-opacity; typing never flashes a fading item back up
    ctx = await b.new_context(viewport={"width": 1440, "height": 900}); pg = await ctx.new_page()
    await pg.goto(URL); await settle(pg)
    inp = pg.locator("#explorer .ex-q input"); await inp.scroll_into_view_if_needed(); await inp.click()
    frames = []
    for ch in "KDA":
        await pg.keyboard.type(ch)
        for _ in range(3):
            await pg.wait_for_timeout(40); frames.append(await pg.evaluate(REFLOW_JS))
    ups = sum(1 for a, c in zip(frames, frames[1:]) for x in c
              for y in a if y["id"] == x["id"] and y["o"] < 0.9 and x["o"] > y["o"] + 0.15)
    await pg.wait_for_timeout(900)
    typed = [x["id"] for x in await pg.evaluate(REFLOW_JS)]
    await inp.fill(""); await pg.wait_for_timeout(100); move = await pg.evaluate(REFLOW_JS)
    await pg.wait_for_timeout(250); enter = await pg.evaluate(REFLOW_JS)
    await pg.wait_for_timeout(900); done = await pg.evaluate(REFLOW_JS)
    print(f"  typing KDA -> {typed}, fading items flashing back {ups}; clear: move {sum(x['moving'] for x in move)} moving / {sum(x['hid'] for x in move)} waiting,"
          f" enter min opacity {min(x['o'] for x in enter if not x['hid'])}, settled {len(done)} at {min(x['o'] for x in done)}")
    if typed != ["g-kimi", "g-glm"]: fail("reflow", f"search KDA shows {typed}")
    if ups: fail("reflow", "a fading item jumped back up while typing")
    if not any(x["moving"] for x in move) or not any(x["hid"] for x in move): fail("reflow", "staying items did not move before the others entered")
    if min(x["o"] for x in enter if not x["hid"]) < 0.24: fail("reflow", "an entering item started below enter-opacity")
    if len(done) != 11 or min(x["o"] for x in done) < 1: fail("reflow", "the list did not settle back to 11 fully visible groups")
    await ctx.close()
    # reduced motion: the result is immediate
    ctx = await b.new_context(viewport={"width": 1440, "height": 900}, reduced_motion="reduce"); pg = await ctx.new_page()
    await pg.goto(URL); await settle(pg)
    await pg.locator("#explorer .ex-q input").fill("KDA"); await pg.wait_for_timeout(50)
    n = len(await pg.evaluate(REFLOW_JS)); print("  reduced motion: visible 50 ms after typing", n)
    if n != 2: fail("reflow", "reduced motion still animates the filter")
    await ctx.close()
    # ScrollFade on the source table: fades follow the scroll; the left one starts at the sticky column;
    # the table is a focusable region only while it overflows
    for w in (390, 1440):
        ctx = await b.new_context(viewport={"width": w, "height": 900}); pg = await ctx.new_page()
        await pg.goto(URL); await settle(pg)
        r = await pg.evaluate("""async () => { const w = document.querySelector('#table .scroll-fade'), box = w.firstElementChild, s = [];
          const over = box.scrollWidth > box.clientWidth + 1; s.push(w.dataset.more);
          box.scrollLeft = 80; await new Promise((r) => setTimeout(r, 300)); s.push(w.dataset.more);
          box.scrollLeft = box.scrollWidth; await new Promise((r) => setTimeout(r, 300)); s.push(w.dataset.more);
          return { over, more: s, region: box.getAttribute('role') === 'region' && box.tabIndex === 0, start: parseFloat(getComputedStyle(w, '::before').left),
                   col: box.querySelector('tr > :first-child').offsetWidth }; }""")
        print(f"  {w}px source table:", r)
        if r["over"] and (r["more"] != ["end", "start end", "start"] or not r["region"] or abs(r["start"] - r["col"] - 1) > 1): fail("scroll-fade", f"{w}px fades or region wrong: {r}")
        if not r["over"] and (any(r["more"]) or r["region"]): fail("scroll-fade", f"{w}px table does not overflow but has fades or a tab stop: {r}")
        await ctx.close()
    # narrow jumps from FIG.02 land on the group, also when the search hides it
    ctx = await b.new_context(viewport={"width": 390, "height": 844}); pg = await ctx.new_page()
    await pg.goto(URL); await settle(pg)
    await pg.locator("#explorer .ex-q input").fill("KDA"); await pg.wait_for_timeout(900)
    for i in (0, 3, 10):
        btn = pg.locator("#routes .rr").nth(i).locator(".stage").first
        await btn.scroll_into_view_if_needed(); await btn.click(); await pg.wait_for_timeout(1600)
        top = await pg.evaluate("(() => { const e = document.querySelector('#explorer .ex-item[aria-expanded=true]'); return e ? Math.round(e.getBoundingClientRect().top) : null; })()")
        print(f"  390px route {i + 1} -> expanded group at y = {top}")
        if top is None or not 0 <= top <= 160: fail("interaction", f"route {i + 1} jump did not land on its group (y = {top})")
    await ctx.close()

async def entry(b):
    # 仅检查本地生产构建。禁用脚本和入口加载失败是两条不同路径。
    page = await b.new_page(viewport={"width": 390, "height": 844})
    await page.goto(URL)
    await page.locator("#hero-h").wait_for()
    src = await page.locator('script[type="module"][src]').evaluate("e => e.src")
    if await page.locator(".noscript").count(): fail("entry", "fallback remains after mount")
    await page.close()
    for enabled in (False, True):
        page = await b.new_page(viewport={"width": 390, "height": 844}, java_script_enabled=enabled)
        if enabled: await page.route(src, lambda route: route.abort())
        await page.goto(URL)
        rows = await page.locator(".noscript tbody tr:visible").count()
        refs = await page.locator(".noscript li:visible").count()
        print("  entry blocked" if enabled else "  scripts disabled", rows, "groups", refs, "references")
        if (rows, refs) != (11, 22) or not await page.locator('.noscript a[href="?retry"]').is_visible():
            fail("entry", f"unreadable fallback with JavaScript enabled={enabled}")
        if await page.locator("figcaption:visible").count() != 4:
            fail("entry", "the static atlas lost a figure")
        if enabled:
            await page.unroute(src)
            await page.locator('.noscript a[href="?retry"]').click()
            await page.wait_for_url("**?retry", wait_until="load")
            await page.locator("#hero-h").wait_for()
            # 静态页也有标题，重试后须能操作真正的图示。
            tab = page.locator("#tab-sparse")
            if await page.locator(".noscript").count() or not await tab.is_visible():
                fail("entry", "retry did not mount the interactive atlas")
            else:
                await tab.click()
                if await tab.get_attribute("aria-selected") != "true":
                    fail("entry", "retry did not restore figure controls")
        await page.close()

async def main():
    async with async_playwright() as p:
        b = await p.chromium.launch()
        if ONLY in ("all", "widths"):
            await audit_width(b, 1440)
            await audit_width(b, 390, 844)
        if ONLY in ("all", "overflow"): await overflow_widths(b)
        if ONLY in ("all", "interaction"): await interactions(b)
        if ONLY in ("all", "states"): await states(b)
        if ONLY in ("all", "modes"): await modes(b)
        if ONLY in ("all", "patterns"): await patterns(b)
        if ONLY in ("all", "entry"): await entry(b)
        await b.close()
    print("\n" + ("ALL CHECKS PASSED" if not FAIL else f"{len(FAIL)} FAILURES:\n" + "\n".join(FAIL)))
    sys.exit(1 if FAIL else 0)

asyncio.run(main())
