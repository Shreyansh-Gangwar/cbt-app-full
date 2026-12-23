# Guide: Adding New Questions & PDFs to JEE CBT

This guide explains how to add new JEE Main/Advanced question banks, chapter-wise tests, or PDFs into the `jee-cbt` platform cleanly and consistently.

---

## 1. Where Things Live

```text
src/
  app/
    page.js                     ← Single-file CBT UI (Exam + Practice + Chapter Picker + Results)
    layout.js                   ← Root layout with KaTeX CDN loader
  data/
    questions.js                ← Central registry exporting `tests`, `getTestsBySubject`, `getTestById`
    top500_chemistry.js         ← Chemistry Top 500 PYQs (550Q, 24 chapters)
    top500_mathematics.js       ← Mathematics Top 500 PYQs (550Q, 29 chapters)
public/
  q/{test-folder}/q{id}.png     ← Question images (white ink on transparent RGBA)
  a/{test-folder}/a{id}.png     ← Optional solution images (leave empty if unavailable)
scripts/
  extract_pdf_assets.py         ← Reusable PyMuPDF + Pillow extraction pipeline
```

---

## 2. Format Rules (Text + LaTeX vs Inverted Transparent PNG vs SVG)

Choose the cleanest format per question:

| Content Type | Recommended Format | Field |
|---|---|---|
| Plain text, simple math, equations, formulas | **Text + KaTeX LaTeX** (`$...$` inline, `$$...$$` display) | `questionText`, `options` |
| Simple tables (Match List, data tables) | **HTML `<table>` with class `cbt-table`** | `questionText` |
| Simple geometric grids / schematics | **Inline SVG** using `stroke="currentColor"` (adapts to dark/light automatically) | `questionSvg` |
| Organic structures, reaction schemes, Newman/Haworth projections, VSEPR diagrams, graphs, complex math layouts | **200–300 DPI inverted white-on-transparent RGBA PNG** (auto-flips to dark ink in light mode via `.q-image-invert`) | `questionImage` / `optionImages` |
| Solutions not available yet | **Empty string `""`** — UI hides the solution image area completely | `solutionImage: ""` |

---

## 3. Question & Test Schema

### Test object (`src/data/{slug}.js` or inside `src/data/questions.js`)

```js
export const myNewTest = {
  id: "my_new_test",                  // unique string (used in localStorage keys)
  name: "Physics — Top 500 PYQs",     // display title
  mode: "practice",                   // "exam" | "practice"
  subject: "Physics",                 // HomeScreen grouping
  subjects: ["Kinematics", "NLM"],    // exact section/chapter order
  chapter: "2 Chapters · PYQs",       // subtitle on HomeScreen card
  duration: 10800,                    // default Exam mode timer in seconds
  date: "DD/MM/YYYY",
  maxMarks: 200,                      // totalQuestions * 4
  totalQuestions: 50,
  supportsChapterFilter: true,        // enables Full / Single-Chapter launch picker
  solutionImagesEmpty: true,          // optional metadata flag
  optionStyle: "numeric",             // "numeric" → (1)(2)(3)(4); omit/"alpha" → A/B/C/D
  questions: [ /* ... */ ],
};
```

### Question object (supports Exam, Practice, and Hybrid!)

```js
{
  id: 1,                              // sequential 1..N matching PDF numbering
  section: "Kinematics",              // MUST match an entry in `test.subjects`
  type: "mcq",                        // "mcq" | "integer" (supports decimals & negatives!)
  tag: "JEE Main 2025 (8 April Shift 2)", // optional exam shift/year pill
  questionText: "",                   // optional text + KaTeX LaTeX
  questionSvg: "",                    // optional inline SVG (uses currentColor)
  questionImage: "/q/my-test/q1.png", // optional white-on-transparent RGBA PNG
  searchText: "...",                  // optional plain-text snippet for search/filtering
  options: ["(1)", "(2)", "(3)", "(4)"], // optional labels/LaTeX (falls back to Option A–D)
  optionImages: [],                   // optional per-option diagram images
  correctAnswer: 2,                   // MCQ: 1-indexed (1–4); numerical: number (int or float)
  solutionImage: "",                  // leave "" to hide solution image area completely
  sourceNote: "",                     // optional note if source PDF had a print typo
}
```

### Important Rules
- **MCQ `correctAnswer` is 1-indexed** (`1`, `2`, `3`, or `4`), never 0-indexed.
- **Numerical / Integer questions** have **0 negative marking**, accept **negative numbers and decimals** (e.g., `-5`, `2.18`, `17280`), and are evaluated with a tiny floating-point tolerance (`1e-6`).
- **Keep `src/app/page.js` as a single file.** Put large question banks (>100 questions) in sibling modules under `src/data/` and import them inside `src/data/questions.js`.
- **Registering a test:** Import it in `src/data/questions.js` and add it to the exported `tests` array. The UI auto-discovers it.

---

## 4. Extracting Questions from a New PDF

Use the reusable Python pipeline with `/opt/homebrew/bin/python3.13` (requires PyMuPDF `fitz` and Pillow `PIL`):

```bash
/opt/homebrew/bin/python3.13 scripts/extract_pdf_assets.py
```

### How the pipeline works
1. **Chapter index mapping:** Add a `(chapter_name, start_q, end_q)` list matching Page 1 of the PDF.
2. **Answer key parsing:** Extracts `Q. (1–4)` or `Q. <number>` pairs from the answer key pages and asserts **zero missing** and **zero duplicate** IDs.
3. **Header detection:** Locates `Q{n}.`, `Chapter:`, and page footers using PyMuPDF block bounding boxes so question crops cleanly exclude redundant headers and footers.
4. **White-on-transparent PNG inversion:** Renders each question body at 200 DPI grayscale, auto-trims margins with 18 px padding, maps light pixels to alpha `0` (transparent) and dark ink to crisp `#FFFFFF` RGBA. In light mode, `.q-image-invert` flips them cleanly back to dark-on-transparent via CSS `filter: invert(1)`.
5. **Output & verification report:** Writes `src/data/{slug}.js` and updates `scripts/extraction_report.json`.

### Quality-Check Checklist After Adding Questions
- [ ] Total question count matches PDF index (`missing = []`, `dups = []`).
- [ ] Answer key count matches question count (spot-check 10 random MCQ + 5 numerical answers).
- [ ] Visually inspect 3–5 cropped PNGs in **both Dark Mode and Light Mode** (no clipped top/bottom lines, no stray footer page numbers, sharp chemical bonds/fraction bars).
- [ ] Verify empty `solutionImage: ""` shows only the correct answer badge with no broken image box.
- [ ] Verify single-chapter launch works in both **Practice** and **Exam** mode.
- [ ] Run `npm run build` (requires `node_modules`) to confirm clean static export.

---

## 5. `localStorage` Keys

| Key | Purpose |
|---|---|
| `jee_result_{testId}` | Last submitted Exam mode result (used on HomeScreen card) |
| `jee_attempts_{testId}` | Full array of past Exam mode attempts (newest first) |
| `jee_practice_{testId}` | Saved Practice mode progress (attempted set, selected answers, last Q) |
