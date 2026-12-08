"""Build the fixed Formula Sheet PDFs shown in StudyFlow's "Formula Sheets" section.

The content is written by hand in sheets/<board>_<class>_<subject>.py (no AI at runtime).
This script is only needed when the content changes; the app just serves the finished PDFs
from static/formula-sheets/ and reads static/formula-sheets/index.json.

Needs (build machine only, not the app):
    pip install playwright        (Chromium)
    npm install katex@0.16.11     (set KATEX_DIR to node_modules/katex/dist)

Run:
    KATEX_DIR=/path/to/node_modules/katex/dist python build_formula_sheets.py
"""
import html
import importlib.util
import json
import os
import re
import shutil
import sys
import tempfile
from datetime import date
from pathlib import Path

HERE = Path(__file__).resolve().parent
ROOT = HERE.parent
SHEETS_DIR = HERE / "sheets"
OUT_DIR = ROOT / "static" / "formula-sheets"
KATEX_DIR = Path(os.environ.get("KATEX_DIR", HERE / "vendor" / "katex"))

SUBJECT_COLOURS = {
    "Physics": ("#1d4ed8", "#dbeafe"),
    "Chemistry": ("#047857", "#d1fae5"),
    "Mathematics": ("#7c3aed", "#ede9fe"),
}


def load_sheet(path):
    if str(SHEETS_DIR) not in sys.path:
        sys.path.insert(0, str(SHEETS_DIR))
    spec = importlib.util.spec_from_file_location(path.stem, path)
    mod = importlib.util.module_from_spec(spec)
    spec.loader.exec_module(mod)
    return mod.SHEET


def esc_text(s):
    """Escape plain text but keep $...$ math for KaTeX, and **bold**."""
    parts = re.split(r"(\$[^$]+\$)", s or "")
    out = []
    for p in parts:
        if p.startswith("$") and p.endswith("$") and len(p) > 1:
            out.append(html.escape(p, quote=False))
        else:
            t = html.escape(p, quote=False)
            t = re.sub(r"\*\*(.+?)\*\*", r"<b>\1</b>", t)
            out.append(t)
    return "".join(out)


def render_rows(rows):
    out = []
    for r in rows:
        if r.get("sub"):
            out.append(f'<tr class="sub"><td colspan="3">{esc_text(r["sub"])}</td></tr>')
            continue
        cls = "key" if r.get("key") else ""
        star = '<span class="star">★</span>' if r.get("key") else ""
        f = r.get("f", "")
        if f.startswith("TEXT:"):
            fcell = f'<span class="ftext">{esc_text(f[5:])}</span>'
        else:
            fcell = "".join(f'<div class="fpart">{html.escape(chr(92) + "(" + part.strip() + chr(92) + ")", quote=False)}</div>'
                            for part in f.split("||"))
        out.append(
            f'<tr class="{cls}"><td class="name">{star}{esc_text(r["name"])}</td>'
            f'<td class="formula">{fcell}</td><td class="note">{esc_text(r.get("note", ""))}</td></tr>'
        )
    return "\n".join(out)


def build_html(sheet):
    main, light = SUBJECT_COLOURS.get(sheet["subject"], ("#334155", "#e2e8f0"))
    toc = "".join(
        f'<li><span class="n">{i}</span>{esc_text(ch["title"])}</li>' for i, ch in enumerate(sheet["chapters"], 1)
    )
    chapters = []
    for i, ch in enumerate(sheet["chapters"], 1):
        intro = f'<p class="intro">{esc_text(ch["intro"])}</p>' if ch.get("intro") else ""
        chapters.append(
            f'''<section class="chapter">
  <h2><span class="cn">{i}</span>{esc_text(ch["title"])}</h2>{intro}
  <table><colgroup><col class="c1"><col class="c2"><col class="c3"></colgroup>
  <thead><tr><th>{esc_text(sheet.get("col1", "Quantity / law"))}</th><th>{esc_text(sheet.get("col2", "Formula"))}</th><th>{esc_text(sheet.get("col3", "Symbols, units and notes"))}</th></tr></thead>
  <tbody>{render_rows(ch["rows"])}</tbody></table>
</section>'''
        )
    extra = ""
    for box in sheet.get("appendix", []):
        extra += f'''<section class="chapter appendix">
  <h2><span class="cn">+</span>{esc_text(box["title"])}</h2>
  <table><colgroup><col class="c1"><col class="c2"><col class="c3"></colgroup>
  <tbody>{render_rows(box["rows"])}</tbody></table></section>'''

    return f"""<!doctype html><html><head><meta charset="utf-8">
<title>{html.escape(sheet['title'])}</title>
<link rel="stylesheet" href="katex/katex.min.css">
<script src="katex/katex.min.js"></script>
<script src="katex/contrib/mhchem.min.js"></script>
<script src="katex/contrib/auto-render.min.js"></script>
<style>
@page {{ size: A4; margin: 14mm 11mm 15mm 11mm; }}
* {{ box-sizing: border-box; -webkit-print-color-adjust: exact; print-color-adjust: exact; }}
body {{ font-family: Inter, 'DejaVu Sans', sans-serif; color: #0f172a; font-size: 9.6pt; line-height: 1.35; margin: 0; }}
.cover {{ border: 2px solid {main}; border-radius: 10px; padding: 14px 18px; margin-bottom: 12px; background: {light}; }}
.cover .board {{ font-size: 9pt; font-weight: 700; letter-spacing: .08em; text-transform: uppercase; color: {main}; }}
.cover h1 {{ margin: 2px 0 4px; font-size: 22pt; color: #0f172a; }}
.cover .sub {{ font-size: 9.5pt; color: #334155; }}
.legend {{ display: flex; gap: 14px; flex-wrap: wrap; margin-top: 8px; font-size: 8.6pt; }}
.legend span.k {{ background: #fef08a; border-left: 4px solid #eab308; padding: 2px 8px; font-weight: 700; }}
.toc {{ columns: 2; column-gap: 18px; list-style: none; padding: 0; margin: 8px 0 0; font-size: 8.8pt; }}
.toc li {{ padding: 1px 0; break-inside: avoid; }}
.toc .n {{ display: inline-block; width: 20px; font-weight: 700; color: {main}; }}
.chapter {{ margin: 0 0 10px; }}
h2 {{ font-size: 12pt; margin: 12px 0 5px; padding: 5px 9px; background: {main}; color: #fff; border-radius: 6px; break-after: avoid; }}
h2 .cn {{ display: inline-block; min-width: 22px; margin-right: 6px; padding: 0 5px; background: #fff; color: {main}; border-radius: 4px; text-align: center; }}
.intro {{ margin: 2px 2px 5px; font-size: 8.8pt; color: #475569; font-style: italic; }}
table {{ width: 100%; border-collapse: collapse; table-layout: fixed; }}
col.c1 {{ width: 22%; }} col.c2 {{ width: 47%; }} col.c3 {{ width: 31%; }}
thead {{ display: table-header-group; }}
th {{ text-align: left; font-size: 8pt; text-transform: uppercase; letter-spacing: .05em; color: #475569; border-bottom: 1.5px solid {main}; padding: 3px 6px; }}
td {{ border-bottom: 1px solid #e2e8f0; padding: 4px 6px; vertical-align: middle; }}
tr {{ break-inside: avoid; }}
td.name {{ font-weight: 600; }}
td.formula {{ font-size: 10.5pt; }}
td.formula .katex {{ font-size: 1.08em; }}
td.note {{ font-size: 8.6pt; color: #334155; }}
.ftext {{ font-size: 9.4pt; }}
.fpart {{ white-space: nowrap; overflow: visible; padding: 1px 0; }}
tr.key td {{ background: #fef9c3; font-weight: 700; }}
tr.key td:first-child {{ border-left: 4px solid #eab308; }}
tr.key td.note {{ font-weight: 600; }}
.star {{ color: #ca8a04; margin-right: 4px; }}
tr.sub td {{ background: {light}; color: {main}; font-weight: 700; font-size: 9pt; padding: 3px 6px; border-bottom: 1px solid {main}55; }}
.appendix h2 {{ background: #475569; }}
.appendix h2 .cn {{ color: #475569; }}
.foot {{ margin-top: 10px; font-size: 8pt; color: #64748b; }}
</style></head><body>
<div class="cover">
  <div class="board">{html.escape(sheet['board'])} · Class {html.escape(str(sheet['class']))} · Formula Sheet</div>
  <h1>{html.escape(sheet['subject'])}</h1>
  <div class="sub">{esc_text(sheet['subtitle'])}</div>
  <div class="legend"><span class="k">★ Highlighted rows</span><span>{esc_text(sheet['legend'])}</span></div>
  <ol class="toc">{toc}</ol>
</div>
{''.join(chapters)}
{extra}
<p class="foot">{esc_text(sheet.get('footer', ''))}</p>
<script>
renderMathInElement(document.body, {{delimiters: [{{left: '\\\\(', right: '\\\\)', display: false}}, {{left: '$', right: '$', display: false}}], throwOnError: false, errorColor: '#ff00ff'}});
window.__done = true;
</script>
</body></html>"""


SHRINK_JS = """() => {
  let shrunk = 0; const bad = [];
  document.querySelectorAll('.fpart').forEach(el => {
    let size = 100;
    const cell = el.parentElement;
    const avail = () => cell.getBoundingClientRect().width - 12;
    const need = () => { let w = 0; el.querySelectorAll('.katex').forEach(k => { w = Math.max(w, k.getBoundingClientRect().width); }); return w; };
    while (need() > avail() && size > 50) { size -= 3; el.style.fontSize = size + '%'; }
    if (size < 100) shrunk++;
    if (need() > avail()) bad.push(el.closest('tr').querySelector('td').textContent);
  });
  return {shrunk, bad};
}"""


def main():
    from playwright.sync_api import sync_playwright

    if not (KATEX_DIR / "katex.min.js").exists():
        sys.exit(f"KaTeX not found at {KATEX_DIR}; set KATEX_DIR")
    OUT_DIR.mkdir(parents=True, exist_ok=True)
    work = Path(tempfile.mkdtemp())
    shutil.copytree(KATEX_DIR, work / "katex")
    manifest = []
    only = set(sys.argv[1:])
    with sync_playwright() as p:
        exe = os.environ.get("CHROMIUM_PATH")
        browser = p.chromium.launch(executable_path=exe) if exe else p.chromium.launch()
        page = browser.new_page(viewport={'width': 710, 'height': 1000})  # A4 width minus margins
        page.emulate_media(media='print')
        for path in sorted(SHEETS_DIR.glob("*.py")):
            if path.name.startswith("_") or (only and path.stem not in only):
                continue
            sheet = load_sheet(path)
            html_path = work / f"{path.stem}.html"
            html_path.write_text(build_html(sheet), encoding="utf-8")
            page.goto(html_path.as_uri())
            page.wait_for_function("window.__done === true")
            page.evaluate("document.fonts.ready")
            fit = page.evaluate(SHRINK_JS)
            print(f"  {path.stem}: {fit['shrunk']} formulas shrunk to fit; still too wide: {fit['bad']}")
            errors = page.eval_on_selector_all(".katex-error", "els => els.map(e => e.title || e.textContent)")
            if errors:
                for e in errors:
                    print("  KaTeX error:", e)
                sys.exit(f"{path.stem}: {len(errors)} formula(s) failed to render")
            pdf_name = f"{path.stem.replace('_', '-')}.pdf"
            footer = (
                '<div style="width:100%;font-size:7.5pt;color:#64748b;padding:0 11mm;display:flex;justify-content:space-between;'
                'font-family:Inter,sans-serif"><span>' + html.escape(sheet["title"]) + '</span>'
                '<span>Page <span class="pageNumber"></span> of <span class="totalPages"></span></span></div>'
            )
            page.pdf(path=str(OUT_DIR / pdf_name), format="A4", print_background=True,
                     display_header_footer=True, header_template="<div></div>", footer_template=footer,
                     margin={"top": "12mm", "bottom": "15mm", "left": "11mm", "right": "11mm"})
            n_rows = sum(1 for ch in sheet["chapters"] for r in ch["rows"] if not r.get("sub"))
            n_key = sum(1 for ch in sheet["chapters"] for r in ch["rows"] if r.get("key"))
            manifest.append({
                "id": path.stem, "board": sheet["board"], "class": sheet["class"], "subject": sheet["subject"],
                "title": sheet["title"], "file": pdf_name, "order": sheet.get("order", 99), "chapters": [c["title"] for c in sheet["chapters"]],
                "formulas": n_rows, "highlighted": n_key, "updated": date.today().isoformat(),
            })
            print(f"built {pdf_name}: {len(sheet['chapters'])} chapters, {n_rows} rows, {n_key} highlighted")
        browser.close()
    manifest.sort(key=lambda m: (m["board"], m["class"], m["order"]))
    if not only:
        (OUT_DIR / "index.json").write_text(json.dumps({"sheets": manifest}, indent=1), encoding="utf-8")
    shutil.rmtree(work, ignore_errors=True)


if __name__ == "__main__":
    main()
