"""Builds the Survey of India map extracts (toposheets) for ICSE Geography Question 1.

In the exam hall the toposheet is handed out as a separate sheet, so it is not in any board or specimen PDF.
Every ICSE paper since 2017 uses one of two Survey of India educational sheets, which Survey of India gives
away free:
    G43S7  (45D/7)   https://surveyofindia.gov.in/files/45D_7EDU_Final.pdf   (2013 edition)
    G43S10 (45D/10)  https://surveyofindia.gov.in/files/45D10_WM.pdf        (1961 edition)

CISCE cuts a 10 km x 10 km extract from the sheet and, in most years, renumbers the 1 km grid. Each paper in
past_papers/topo_maps/maps.json says which sheet it uses, how its grid numbers relate to the sheet's own
("de", "dn": paper number = sheet number + offset) and which window of the paper's grid it covers. The offsets
were worked out from the places the paper names (for example Dhaneri 3100 and Marwada 3197 in 2026).

For each paper this script crops the window, straightens it, and (when the grid is renumbered) removes the
sheet's own red grid and numbers and draws the paper's grid instead. The result is one page at true scale
(2 cm = 1 km at 200 dpi) with the grid numbers in the margins, a scale bar and the contour interval:
    past_papers/topo_maps/<paper id>.jpg
Some papers instead use CISCE's own extract ("official" in maps.json): the specimen answer keys of 2025 and
2026 begin with the exam's map extract, which covers the same sheet edition and grid numbers as nearby board
papers, so that page is used as it is.
Then --pdf appends that page to the end of the paper's PDF (once; a marker in the PDF stops a second copy).

Needs (build time only, not on the server): pip install pymupdf opencv-python-headless numpy pillow
Run:  python topo_maps/build_topo_maps.py --sources DIR_WITH_THE_TWO_SOI_PDFS [--pdf] [paper ids...]
"""
import argparse
import json
from pathlib import Path

import cv2
import fitz  # pymupdf
import numpy as np
from PIL import Image, ImageDraw, ImageFont

Image.MAX_IMAGE_PIXELS = None
ROOT = Path(__file__).resolve().parent.parent
PAPERS = ROOT / "past_papers"
OUT = PAPERS / "topo_maps"
CONFIG = OUT / "maps.json"
DPI = 200
PX_PER_KM = DPI / 2.54 * 2  # 2 cm to 1 km
MARKER = "studyflow-topo-map"

# Where the sheet's own 1 km grid lines sit on the scanned image (measured from the red lines). A line's
# position drifts slightly from top to bottom (and left to right) because the scan is turned by about half a
# degree, so each is given at two places.
SHEETS = {
    "G43S7": dict(file="SOI_G43S7_45D7_education.pdf", label="G43S7 (45D/7)",
                  e_ref=24, x_top=1620.6, x_bot=1663.3, y_top=760, y_bot=4940, sx=157.4,
                  n_ref=101, y_left=794.9, y_right=755.7, x_left=1560, x_right=5440, sy=157.5,
                  bounds=(22.7, 47.25, 72.3, 102.45), numbers="scattered"),
    "G43S10": dict(file="SOI_G43S10_45D10_education.pdf", label="G43S10 (45D/10)",
                   e_ref=3, x_top=459.9, x_bot=494.4, y_top=760, y_bot=4640, sx=156.9,
                   n_ref=26, y_left=846.9, y_right=823.8, x_left=460, x_right=4040, sy=158.5,
                   bounds=(1.25, 26.55, 0.7, 28.3), numbers="on_lines"),
}


class Sheet:
    def __init__(self, name, sources):
        self.__dict__.update(SHEETS[name])
        doc = fitz.open(str(Path(sources) / self.file))
        xref = doc[0].get_images()[0][0]
        raw = doc.extract_image(xref)["image"]
        self.image = np.asarray(Image.open(__import__("io").BytesIO(raw)).convert("RGB"))

    def vx(self, e, y):  # x of the sheet's easting line e at image row y
        t = (y - self.y_top) / (self.y_bot - self.y_top)
        return self.x_top + (self.x_bot - self.x_top) * t + (e - self.e_ref) * self.sx

    def hy(self, n, x):  # y of the sheet's northing line n at image column x (northings grow upwards)
        t = (x - self.x_left) / (self.x_right - self.x_left)
        return self.y_left + (self.y_right - self.y_left) * t - (n - self.n_ref) * self.sy

    def px(self, e, n):
        x = self.vx(e, 2000)
        for _ in range(4):
            x = self.vx(e, self.hy(n, x))
        return x, self.hy(n, x)


def _straighten(sheet, e0, e1, n0, n1):
    w, h = int(round((e1 - e0) * sheet.sx)), int(round((n1 - n0) * sheet.sy))
    src = np.float32([sheet.px(e0, n1), sheet.px(e1, n1), sheet.px(e0, n0)])
    dst = np.float32([[0, 0], [w, 0], [0, h]])
    m = cv2.getAffineTransform(dst, src)
    out = cv2.warpAffine(sheet.image, m, (w, h), flags=cv2.INTER_CUBIC | cv2.WARP_INVERSE_MAP,
                         borderMode=cv2.BORDER_CONSTANT, borderValue=(255, 255, 255))
    return out, w / (e1 - e0), h / (n1 - n0)


def _remove_sheet_grid(sheet, out, kx, ky, e0, e1, n0, n1):
    """Paints out the sheet's own red grid lines and grid numbers (the paper's grid is drawn afterwards)."""
    r, g, b = [out[:, :, i].astype(int) for i in range(3)]
    loose = (r - g > 35) & (r - b > 25) & (r > 110)
    strong = (r > 150) & (r - g > 80) & (r - b > 70)
    lines = np.zeros(loose.shape, bool)
    core = np.zeros(loose.shape, bool)
    for e in range(int(np.ceil(e0)), int(np.floor(e1)) + 1):
        x = int(round((e - e0) * kx))
        lines[:, max(0, x - 8):x + 9] = True
        core[:, max(0, x - 3):x + 4] = True
    for n in range(int(np.ceil(n0)), int(np.floor(n1)) + 1):
        y = int(round((n1 - n) * ky))
        lines[max(0, y - 8):y + 9, :] = True
        core[max(0, y - 3):y + 4, :] = True
    erase = lines & ((r - g > 22) & (r - b > 8) | loose)
    # the thin line itself: clear a narrow strip whatever its colour, except dark ink (names, symbols)
    erase |= core & ((r + g + b) > 330)
    if sheet.numbers == "scattered":  # G43S7: big red numbers in the middle of squares
        num, lab, stats, _ = cv2.connectedComponentsWithStats((strong & ~lines).astype(np.uint8), 8)
        digits = np.zeros(loose.shape, bool)
        for i in range(1, num):
            x, y, w, h, a = stats[i]
            if 7 <= h <= 40 and w <= max(h * 2.2, 12) and a / (w * h) < 0.6 and a >= 25:
                digits[y:y + h, x:x + w] |= lab[y:y + h, x:x + w] == i
        erase |= cv2.dilate(digits.astype(np.uint8), np.ones((7, 7), np.uint8)).astype(bool) & loose
    else:  # G43S10: numbers written beside the lines; find the tall digits and clear the word around them
        num, lab, stats, _ = cv2.connectedComponentsWithStats((loose & ~core).astype(np.uint8), 8)
        box = np.zeros(loose.shape, bool)
        for i in range(1, num):
            x, y, w, h, a = stats[i]
            if 17 <= h <= 32 and w <= 26:
                box[max(0, y - 3):y + h + 3, max(0, x - 22):x + w + 22] = True
        erase = (box & loose & ~core) | (lines & ((r - g > 22) & (r - b > 8) | loose))
        erase = cv2.dilate(erase.astype(np.uint8), np.ones((5, 5), np.uint8)).astype(bool) & loose
    erase = cv2.dilate(erase.astype(np.uint8), np.ones((3, 3), np.uint8))
    return cv2.inpaint(out[:, :, ::-1].copy(), erase, 4, cv2.INPAINT_TELEA)[:, :, ::-1]


def _font(size, bold=False):
    for name in (("DejaVuSans-Bold.ttf" if bold else "DejaVuSans.ttf"), ("arialbd.ttf" if bold else "arial.ttf")):
        for folder in ("/usr/share/fonts/truetype/dejavu/", "C:/Windows/Fonts/", ""):
            try:
                return ImageFont.truetype(folder + name, size)
            except OSError:
                pass
    return ImageFont.load_default()


def build_map(sheet, entry):
    de, dn = entry["de"], entry["dn"]
    pe0, pe1, pn0, pn1 = entry["window"]
    b = sheet.bounds
    e0, e1 = max(pe0 - de, b[0]), min(pe1 - de, b[1])
    n0, n1 = max(pn0 - dn, b[2]), min(pn1 - dn, b[3])
    out, kx, ky = _straighten(sheet, e0, e1, n0, n1)
    renumbered = bool(de or dn)
    if renumbered:
        out = _remove_sheet_grid(sheet, out, kx, ky, e0, e1, n0, n1)
    k = PX_PER_KM
    w, h = int(round((e1 - e0) * k)), int(round((n1 - n0) * k))
    mapim = Image.fromarray(out).resize((w, h), Image.LANCZOS)
    eastings = range(int(np.ceil(e0 + de - 1e-6)), int(np.floor(e1 + de + 1e-6)) + 1)
    northings = range(int(np.ceil(n0 + dn - 1e-6)), int(np.floor(n1 + dn + 1e-6)) + 1)
    if renumbered:
        d = ImageDraw.Draw(mapim)
        for p in eastings:
            x = (p - de - e0) * k
            d.line([(x, 0), (x, h)], fill=(205, 35, 45), width=2)
        for p in northings:
            y = (n1 - (p - dn)) * k
            d.line([(0, y), (w, y)], fill=(205, 35, 45), width=2)

    margin, top, bottom = 110, 230, 330
    page = Image.new("RGB", (w + 2 * margin, h + top + bottom + margin), "white")
    pd = ImageDraw.Draw(page)
    page.paste(mapim, (margin, top))
    pd.rectangle([margin - 3, top - 3, margin + w + 2, top + h + 2], outline="black", width=3)
    red, lab = (200, 25, 35), _font(26)
    for p in eastings:
        x = margin + (p - de - e0) * k
        pd.text((x, top - 12), f"{p % 100:02d}", fill=red, font=lab, anchor="ms")
        pd.text((x, top + h + 14), f"{p % 100:02d}", fill=red, font=lab, anchor="mt")
    for p in northings:
        y = top + (n1 - (p - dn)) * k
        pd.text((margin - 14, y), f"{p % 100:02d}", fill=red, font=lab, anchor="rm")
        pd.text((margin + w + 14, y), f"{p % 100:02d}", fill=red, font=lab, anchor="lm")
    cx = page.width / 2
    pd.text((cx, 60), f"SURVEY OF INDIA   Map Sheet No. {sheet.label}", fill="black", font=_font(40, True), anchor="mm")
    pd.text((cx, 118), entry["title"], fill="black", font=_font(28), anchor="mm")
    pd.text((cx, 165), "Extract for Question 1  ·  Eastings along the top and bottom, Northings along the sides",
            fill=(90, 90, 90), font=_font(22), anchor="mm")
    y0 = top + h + 70
    pd.text((cx, y0), "Scale 1 : 50,000  (RF)      2 cm to 1 km", fill="black", font=_font(30, True), anchor="mt")
    bx, by = cx - 2.5 * k, y0 + 60
    for i in range(5):
        pd.rectangle([bx + i * k, by, bx + (i + 1) * k, by + 14], fill="black" if i % 2 == 0 else "white",
                     outline="black", width=2)
        pd.text((bx + i * k, by + 22), str(i), fill="black", font=_font(22), anchor="mt")
    pd.text((bx + 5 * k, by + 22), "5 km", fill="black", font=_font(22), anchor="mt")
    pd.text((cx, by + 70), "Contour interval 20 metres.  Arbitrary grid in red at 1 km.  North is at the top.",
            fill="black", font=_font(22), anchor="mt")
    note = entry.get("note") or ("Survey of India Open Series educational sheet (© Government of India), "
                                 "reproduced for exam practice.")
    pd.text((cx, by + 105), note, fill=(110, 110, 110), font=_font(18), anchor="mt")
    pd.text((cx, by + 130), "Printed at 100% (actual size) the scale is true: 2 cm on the map = 1 km. "
            "On screen, use the scale bar.", fill=(110, 110, 110), font=_font(18), anchor="mt")
    return page


def add_to_pdf(pdf_path: Path, jpg_path: Path, official: Path = None):
    doc = fitz.open(str(pdf_path))
    if MARKER in (doc.metadata.get("keywords") or ""):
        return False
    if official:  # CISCE's own extract: copy the page as it is (sharper and smaller than a picture of it)
        src = fitz.open(str(official))
        doc.insert_pdf(src, from_page=0, to_page=0)
    else:
        with Image.open(jpg_path) as im:
            w, h = im.size
        page = doc.new_page(width=w * 72 / DPI, height=h * 72 / DPI)
        page.insert_image(page.rect, filename=str(jpg_path))
    meta = doc.metadata
    meta["keywords"] = ((meta.get("keywords") or "") + " " + MARKER).strip()
    doc.set_metadata(meta)
    tmp = pdf_path.with_suffix(".tmp.pdf")
    doc.save(str(tmp), garbage=3, deflate=True)
    doc.close()
    tmp.replace(pdf_path)
    return True


def main():
    ap = argparse.ArgumentParser()
    ap.add_argument("--sources", required=True, help="folder with the two Survey of India PDFs")
    ap.add_argument("--pdf", action="store_true", help="also append the map page to each paper PDF")
    ap.add_argument("ids", nargs="*")
    args = ap.parse_args()
    cfg = json.loads(CONFIG.read_text(encoding="utf-8"))
    catalog = {p["id"]: p for p in json.loads((PAPERS / "catalog.json").read_text(encoding="utf-8"))["papers"]}
    sheets = {}
    for pid, entry in cfg["maps"].items():
        if args.ids and pid not in args.ids:
            continue
        jpg = OUT / f"{pid}.jpg"
        official = PAPERS / entry["official"] if entry.get("official") else None
        if official:  # page 1 of a CISCE specimen answer key is the exam's own map extract
            pix = fitz.open(str(official))[0].get_pixmap(dpi=170)
            Image.frombytes("RGB", (pix.width, pix.height), pix.samples).save(
                jpg, quality=84, dpi=(170, 170), optimize=True)
        else:
            sheet = sheets.setdefault(entry["sheet"], Sheet(entry["sheet"], args.sources))
            build_map(sheet, entry).save(jpg, quality=84, dpi=(DPI, DPI), optimize=True)
        line = f"{pid}: {jpg.name} {jpg.stat().st_size // 1024} KB"
        if args.pdf:
            added = add_to_pdf(PAPERS / catalog[pid]["file"], jpg, official)
            line += ", added to PDF" if added else ", PDF already has it"
        print(line)


if __name__ == "__main__":
    main()
