#!/usr/bin/env python3
"""
Extract JEE Main 2019 Physics PYQ PDF (ques.pdf) into jee-cbt format.

Features:
- Uses exact 24-chapter table from Page 2 (406 questions total)
- Matches each question number label (1., 2., ...) to its unique native embedded image
- Converts each embedded image to a crisp white-on-transparent RGBA PNG (auto-inverted
  in light mode via CSS `.q-image-invert`)
- Parses & validates all 406/406 answer keys from each chapter's Answer Key page
- Handles bonus / no-option-match entries via `answerText` + `sourceNote`
- Sets `solutionImage: ""` on all questions (hides solution image area in UI)
- Writes `src/data/pyq_physics_2019.js` and `scripts/ques_extraction_report.json`

Usage:
  /opt/homebrew/bin/python3.13 scripts/extract_ques_pdf.py
"""

import io
import json
import os
import re
import sys
from pathlib import Path
import fitz  # PyMuPDF
from PIL import Image

ROOT = Path(__file__).resolve().parent.parent

# Exact chapter definitions from Page 2 index of ques.pdf:
# (chapter_name, total_questions, start_q_page, answer_page)
CHAPTERS = [
    ("Units Dimensions Errors & Vectors", 14, 3, 4),
    ("Kinematics", 22, 5, 7),
    ("Laws of Motion", 9, 8, 9),
    ("Work Energy Power", 8, 10, 11),
    ("COM & Collision", 13, 12, 14),
    ("Rotational Motion", 28, 15, 18),
    ("Gravitation", 15, 19, 21),
    ("Properties of Solids", 6, 22, 23),
    ("Fluid Mechanics", 12, 24, 25),
    ("SHM", 13, 26, 28),
    ("Thermal Properties & Heat Transfer", 16, 29, 31),
    ("Thermodynamics & KTG", 30, 32, 35),
    ("Wave Motion", 14, 36, 38),
    ("Electrostatics", 24, 39, 42),
    ("Capacitors", 17, 43, 45),
    ("Current Electricity", 41, 46, 50),
    ("Moving Charges & MEC", 24, 51, 54),
    ("EMI", 12, 55, 56),
    ("AC", 6, 57, 58),
    ("Wave Optics", 11, 59, 60),
    ("EM Waves", 13, 61, 62),
    ("Ray Optics", 23, 63, 66),
    ("Semiconductors", 11, 67, 69),
    ("Modern Physics", 24, 70, 72),
]

LETTER_TO_OPT = {"a": 1, "b": 2, "c": 3, "d": 4}

# Special non-standard answer keys verified directly from ques.pdf Answer Key pages
SPECIAL_ANSWERS = {
    ("Units Dimensions Errors & Vectors", 11): (
        "Bonus (3100 is correct answer)",
        "Bonus (3100 is correct answer)",
    ),
    ("Thermodynamics & KTG", 8): (
        "Bonus — Correct answer is 2 Pascals",
        "Correct answer is 2 Pascals (it was given bonus)",
    ),
    ("Ray Optics", 15): (
        "No Option Match",
        "No Option Match in source PDF answer key",
    ),
}


def make_white_transparent_png(gray_img, out_path, pad=16):
    """
    Convert a grayscale PIL Image (black ink on white background) into a crisp
    white-ink on transparent RGBA PNG, auto-trimmed with padding.
    """
    inv = gray_img.point(lambda p: max(0, min(255, int((255 - p) * 1.15))))
    bbox = inv.getbbox()
    if not bbox:
        return False
    x0 = max(0, bbox[0] - pad)
    y0 = max(0, bbox[1] - pad)
    x1 = min(inv.width, bbox[2] + pad)
    y1 = min(inv.height, bbox[3] + pad)
    alpha = inv.crop((x0, y0, x1, y1))

    # Keep thin lines, subscripts, and diagrams crisp
    alpha = alpha.point(lambda a: 0 if a < 18 else (255 if a > 210 else a))
    white = Image.new("L", alpha.size, 255)
    rgba = Image.merge("RGBA", (white, white, white, alpha))
    rgba.save(out_path, "PNG", optimize=True)
    return True


def parse_chapter_answers(doc, chapter_name, expected_count, answer_page):
    """Parse answer key for one chapter. Returns dict {local_q: ('mcq'|'special', val)}."""
    text = doc[answer_page - 1].get_text("text")
    # Remove header/footer lines
    lines = []
    for raw in text.splitlines():
        s = raw.strip()
        if not s or s in ("Answer Key", "INDEX", "Click for Solution"):
            continue
        if re.match(r"^\d+\.$", s):
            continue
        if "JEE Main 2019" in s:
            continue
        lines.append(s)

    joined = " ".join(lines)
    # Handle tight spacing like "11.d" as well as "1. c"
    matches = dict()
    for m in re.finditer(r"(?<!\d)(\d{1,2})\.\s*([a-dA-D])\b", joined):
        qnum = int(m.group(1))
        letter = m.group(2).lower()
        matches[qnum] = ("mcq", LETTER_TO_OPT[letter])

    # Apply verified special answers (bonus / no option match)
    result = {}
    for q in range(1, expected_count + 1):
        key = (chapter_name, q)
        if key in SPECIAL_ANSWERS:
            result[q] = ("special", SPECIAL_ANSWERS[key])
        elif q in matches:
            result[q] = matches[q]
        else:
            raise RuntimeError(
                f"Missing answer key for {chapter_name} Q{q} on page {answer_page}. Raw: {joined}"
            )
    return result


def match_page_labels_to_regions(page, page_num):
    """
    Return list of (local_qnum, kind, payload) matched on a question page.
    - For normal single-image questions: ('xref', xref) for exact native resolution.
    - When multiple images belong to the same question slot (overlaid circuit diagrams
      or stacked halves/continuations): ('clip', fitz.Rect) rendered at high DPI so
      nothing is dropped!
    """
    labels = []
    num_re = re.compile(r"^(\d+)\.$")
    for b in page.get_text("dict")["blocks"]:
        if b["type"] != 0:
            continue
        for l in b["lines"]:
            txt = "".join(s["text"] for s in l["spans"]).strip()
            m = num_re.match(txt)
            if not m:
                continue
            x0, y0, x1, y1 = l["bbox"]
            # Ignore centered bottom page number footer
            if y0 > page.rect.height - 40 and 230 <= x0 <= 310:
                continue
            labels.append((int(m.group(1)), fitz.Rect(x0, y0, x1, y1)))

    img_items = []
    for im in page.get_images(full=True):
        xref = im[0]
        for r in page.get_image_rects(xref):
            img_items.append((xref, r))

    mid_x = page.rect.width / 2.0
    col_labels = {
        0: sorted([(q, r) for q, r in labels if r.x0 < mid_x], key=lambda item: item[1].y0),
        1: sorted([(q, r) for q, r in labels if r.x0 >= mid_x], key=lambda item: item[1].y0),
    }

    # Assign each image to the column label slot it belongs to.
    # For each column, slot i covers y from (label[i].y0 - 6) down to (label[i+1].y0 - 4).
    # Any image at the very top of right column (above right label 0) is a continuation
    # of the last question in the left column!
    slot_imgs = {}
    for col in (0, 1):
        for i, (qnum, _) in enumerate(col_labels[col]):
            slot_imgs[(col, i)] = []

    for xref, ir in img_items:
        cx = (ir.x0 + ir.x1) / 2.0
        col = 0 if cx < mid_x else 1
        cl = col_labels[col]
        if not cl:
            continue
        # Check if image is above the first label in right column -> continuation of left col last Q
        if col == 1 and ir.y1 <= cl[0][1].y0 + 2 and col_labels[0]:
            slot_imgs[(0, len(col_labels[0]) - 1)].append((xref, ir))
            continue
        # Pick label whose y0 is <= ir.y0 + 12 (closest above), else first label
        chosen = 0
        for i, (_, lr) in enumerate(cl):
            if lr.y0 <= ir.y0 + 12:
                chosen = i
        slot_imgs[(col, chosen)].append((xref, ir))

    matched = []
    for col in (0, 1):
        for i, (qnum, lr) in enumerate(col_labels[col]):
            items = slot_imgs[(col, i)]
            if not items:
                raise RuntimeError(
                    f"Page {page_num}: no image matched to label Q{qnum} at {lr}"
                )
            if len(items) == 1:
                matched.append((qnum, "xref", items[0][0]))
            else:
                # Check if all items are in the same column
                same_col_items = [it for it in items if ((it[1].x0 + it[1].x1) / 2.0 < mid_x) == (col == 0)]
                cross_col_items = [it for it in items if ((it[1].x0 + it[1].x1) / 2.0 < mid_x) != (col == 0)]
                def union_rect(group):
                    return fitz.Rect(
                        min(r.x0 for _, r in group),
                        min(r.y0 for _, r in group),
                        max(r.x1 for _, r in group),
                        max(r.y1 for _, r in group),
                    )
                if not cross_col_items:
                    matched.append((qnum, "clip", [union_rect(same_col_items)]))
                else:
                    # Question wraps across bottom of left column to top of right column
                    matched.append((qnum, "clip", [union_rect(same_col_items), union_rect(cross_col_items)]))
                    print(f"  [merge] Page {page_num} Q{qnum}: wrapped across columns ({len(items)} images)")
                if not cross_col_items:
                    print(f"  [merge] Page {page_num} Q{qnum}: merged {len(items)} images in slot")
    return matched


def render_merged_clips(page, rects, dpi=220):
    """Render one or more clip rects from a PDF page and stack vertically into one grayscale PIL Image."""
    scale = dpi / 72.0
    mat = fitz.Matrix(scale, scale)
    parts = []
    for r in rects:
        clip = fitz.Rect(max(0, r.x0 - 2), max(0, r.y0 - 2), min(page.rect.width, r.x1 + 2), min(page.rect.height, r.y1 + 2))
        pix = page.get_pixmap(matrix=mat, clip=clip, colorspace=fitz.csGRAY, alpha=False)
        parts.append(Image.frombytes("L", [pix.width, pix.height], pix.samples))
    if len(parts) == 1:
        return parts[0]
    gap = 16
    w = max(im.width for im in parts)
    h = sum(im.height for im in parts) + gap * (len(parts) - 1)
    canvas = Image.new("L", (w, h), 255)
    y = 0
    for im in parts:
        canvas.paste(im, (0, y))
        y += im.height + gap
    return canvas


def main():
    pdf_path = ROOT / "ques.pdf"
    if not pdf_path.exists():
        print("Error: ques.pdf not found in workspace root.", file=sys.stderr)
        sys.exit(1)

    out_img_dir = ROOT / "public" / "q" / "pyq-physics-2019"
    os.makedirs(out_img_dir, exist_ok=True)
    web_img_prefix = "/q/pyq-physics-2019"

    doc = fitz.open(pdf_path)
    questions = []
    global_id = 1
    total_png_bytes = 0
    special_count = 0
    chapter_stats = []

    for ch_name, expected_count, start_page, answer_page in CHAPTERS:
        answers = parse_chapter_answers(doc, ch_name, expected_count, answer_page)
        ch_matched = {}
        for pno in range(start_page, answer_page):
            page = doc[pno - 1]
            for local_q, rkind, payload in match_page_labels_to_regions(page, pno):
                if local_q in ch_matched:
                    raise RuntimeError(
                        f"Duplicate question Q{local_q} in {ch_name} (page {pno})"
                    )
                ch_matched[local_q] = (pno, rkind, payload)

        missing = sorted(set(range(1, expected_count + 1)) - set(ch_matched.keys()))
        if missing:
            raise RuntimeError(
                f"{ch_name}: missing question images {missing} (found {len(ch_matched)}/{expected_count})"
            )

        for local_q in range(1, expected_count + 1):
            pno, rkind, payload = ch_matched[local_q]
            if rkind == "xref":
                raw = doc.extract_image(payload)
                gray = Image.open(io.BytesIO(raw["image"])).convert("L")
            else:
                gray = render_merged_clips(doc[pno - 1], payload, dpi=220)
            out_png = out_img_dir / f"q{global_id}.png"
            saved = make_white_transparent_png(gray, out_png, pad=16)
            if not saved:
                raise RuntimeError(f"Empty PNG generated for {ch_name} Q{local_q} (id={global_id})")
            total_png_bytes += out_png.stat().st_size

            kind, val = answers[local_q]
            q_obj = {
                "id": global_id,
                "section": ch_name,
                "type": "mcq",
                "tag": f"JEE Main 2019 · Q{local_q}",
                "questionImage": f"{web_img_prefix}/q{global_id}.png",
                "options": ["A", "B", "C", "D"],
                "solutionImage": "",
            }
            if kind == "mcq":
                q_obj["correctAnswer"] = val
            else:
                ans_text, source_note = val
                q_obj["correctAnswer"] = 1
                q_obj["answerText"] = ans_text
                q_obj["sourceNote"] = source_note
                special_count += 1

            questions.append(q_obj)
            global_id += 1

        chapter_stats.append({
            "chapter": ch_name,
            "count": expected_count,
            "start_page": start_page,
            "answer_page": answer_page,
        })
        print(f"  OK  {ch_name}: {expected_count} questions")

    total_q = len(questions)
    assert total_q == sum(c[1] for c in CHAPTERS), "Total question count mismatch!"

    data_obj = {
        "id": "pyq_physics_2019",
        "name": "Physics — JEE Main 2019 PYQs",
        "mode": "practice",
        "subject": "Physics",
        "subjects": [c[0] for c in CHAPTERS],
        "chapter": f"{len(CHAPTERS)} Chapters · Jan & April 2019 PYQs",
        "duration": 10800,
        "date": "23/12/2026",
        "maxMarks": total_q * 4,
        "totalQuestions": total_q,
        "supportsChapterFilter": True,
        "solutionImagesEmpty": True,
        "questions": questions,
    }

    out_js = ROOT / "src" / "data" / "pyq_physics_2019.js"
    header = (
        "// Auto-generated by scripts/extract_ques_pdf.py\n"
        "// Do not hand-edit bulk entries — re-run the script to regenerate.\n\n"
    )
    out_js.write_text(
        header + f"export const pyqPhysics2019 = {json.dumps(data_obj, ensure_ascii=False, indent=2)};\n",
        encoding="utf-8",
    )

    report = {
        "source_pdf": "ques.pdf",
        "total_questions": total_q,
        "chapters": len(CHAPTERS),
        "special_answers": special_count,
        "total_png_bytes": total_png_bytes,
        "total_png_mb": round(total_png_bytes / 1e6, 2),
        "chapter_breakdown": chapter_stats,
    }
    report_path = ROOT / "scripts" / "ques_extraction_report.json"
    report_path.write_text(json.dumps(report, indent=2), encoding="utf-8")

    print(
        f"\nDONE! {total_q} questions across {len(CHAPTERS)} chapters "
        f"({special_count} bonus/no-match noted). PNGs: {total_png_bytes/1e6:.2f} MB"
    )
    print(f"Data module: {out_js}")
    print(f"Report: {report_path}")


if __name__ == "__main__":
    main()
