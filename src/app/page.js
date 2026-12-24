'use client';
import { useState, useEffect, useRef, useCallback, useMemo } from 'react';
import { tests, getTestsBySubject } from '../data/questions';

// ── Palette state constants ───────────────────────────────────
const S = { NOT_VISITED: 0, NOT_ANSWERED: 1, ANSWERED: 2, MARKED: 3, MARKED_ANSWERED: 4 };

// ── Storage helpers ───────────────────────────────────────────
function saveResult(testId, result, parentTestId = null) {
  try {
    const attemptId = Date.now();
    const entry = { ...result, attemptId };
    const existing = loadAttempts(testId);
    existing.unshift(entry);
    localStorage.setItem(`jee_attempts_${testId}`, JSON.stringify(existing));
    localStorage.setItem(`jee_result_${testId}`, JSON.stringify(entry));
    if (parentTestId && parentTestId !== testId) {
      const parentExisting = loadAttempts(parentTestId);
      parentExisting.unshift({ ...entry, scopedTestId: testId });
      localStorage.setItem(`jee_attempts_${parentTestId}`, JSON.stringify(parentExisting));
      localStorage.setItem(`jee_result_${parentTestId}`, JSON.stringify({ ...entry, scopedTestId: testId }));
    }
  } catch { }
}
function loadResult(testId) {
  try { const r = localStorage.getItem(`jee_result_${testId}`); return r ? JSON.parse(r) : null; } catch { return null; }
}
function loadAttempts(testId) {
  try { const r = localStorage.getItem(`jee_attempts_${testId}`); return r ? JSON.parse(r) : []; } catch { return []; }
}
function savePracticeState(testId, data) {
  try { localStorage.setItem(`jee_practice_${testId}`, JSON.stringify(data)); } catch { }
}
function loadPracticeState(testId) {
  try { const r = localStorage.getItem(`jee_practice_${testId}`); return r ? JSON.parse(r) : null; } catch { return null; }
}

// ── Chapter & randomization helpers ───────────────────────────
function getTestSections(test) {
  if (!test) return [];
  if (Array.isArray(test.subjects) && test.subjects.length > 0) return test.subjects;
  return [...new Set((test.questions || []).map(q => q.section).filter(Boolean))];
}
function hasMultiChapters(test) {
  return Boolean(test && (test.supportsChapterFilter || getTestSections(test).length >= 2));
}
function shuffleArray(items) {
  const arr = [...items];
  for (let i = arr.length - 1; i > 0; i--) {
    const j = Math.floor(Math.random() * (i + 1));
    [arr[i], arr[j]] = [arr[j], arr[i]];
  }
  return arr;
}
function makeChapterComboKey(chapters) {
  const slug = chapters
    .map(c => c.toLowerCase().replace(/[^a-z0-9]+/g, '_'))
    .sort()
    .join('__');
  // Compact deterministic hash for long combos so localStorage keys stay short
  let h = 2166136261;
  for (let i = 0; i < slug.length; i++) {
    h ^= slug.charCodeAt(i);
    h = Math.imul(h, 16777619);
  }
  return `multi_${chapters.length}_${(h >>> 0).toString(36)}`;
}

// ── Subject color helper (restrained muted accents) ───────────
function getSubjectColor(sec) {
  const s = (sec || '').toLowerCase();
  if (s.includes('phys')) return 'var(--phys)';
  if (s.includes('chem')) return 'var(--chem)';
  if (s.includes('math')) return 'var(--math)';
  return 'var(--text2)';
}
function getSubjectBg(sec) {
  const s = (sec || '').toLowerCase();
  if (s.includes('phys')) return 'rgba(56,189,248,0.09)';
  if (s.includes('chem')) return 'rgba(52,211,153,0.09)';
  if (s.includes('math')) return 'rgba(251,191,36,0.09)';
  return 'var(--bg3)';
}
function getSubjectBorder(sec) {
  const s = (sec || '').toLowerCase();
  if (s.includes('phys')) return 'rgba(56,189,248,0.24)';
  if (s.includes('chem')) return 'rgba(52,211,153,0.24)';
  if (s.includes('math')) return 'rgba(251,191,36,0.24)';
  return 'var(--border)';
}

// ── Minimal inline SVG icons ──────────────────────────────────
const IconSun = () => (
  <svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round">
    <circle cx="12" cy="12" r="4"/><path d="M12 2v2M12 20v2M4.93 4.93l1.41 1.41M17.66 17.66l1.41 1.41M2 12h2M20 12h2M6.34 17.66l-1.41 1.41M19.07 4.93l-1.41 1.41"/>
  </svg>
);
const IconMoon = () => (
  <svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round">
    <path d="M12 3a6 6 0 0 0 9 9 9 9 0 1 1-9-9Z"/>
  </svg>
);
const IconSearch = () => (
  <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round">
    <circle cx="11" cy="11" r="8"/><path d="m21 21-4.3-4.3"/>
  </svg>
);
const IconClock = () => (
  <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round">
    <circle cx="12" cy="12" r="10"/><polyline points="12 6 12 12 16 14"/>
  </svg>
);
const IconMenu = () => (
  <svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round">
    <line x1="4" y1="7" x2="20" y2="7"/><line x1="4" y1="12" x2="20" y2="12"/><line x1="4" y1="17" x2="20" y2="17"/>
  </svg>
);

// ── Option label helper ───────────────────────────────────────
const OPTION_LABELS_ALPHA = ['Option A', 'Option B', 'Option C', 'Option D'];
const OPTION_LABELS_NUMERIC = ['Option (1)', 'Option (2)', 'Option (3)', 'Option (4)'];

function getOptionLabel(test, optNum, q) {
  if (q && Array.isArray(q.options) && q.options[optNum - 1] && !/^(\(?[1-4]\)?|[A-D])$/.test(String(q.options[optNum - 1]).trim())) {
    return `${test?.optionStyle === 'numeric' ? `(${optNum})` : String.fromCharCode(64 + optNum)}  ${q.options[optNum - 1]}`;
  }
  const labels = test?.optionStyle === 'numeric' ? OPTION_LABELS_NUMERIC : OPTION_LABELS_ALPHA;
  return labels[optNum - 1] || `Option ${optNum}`;
}
function getShortOptionBadge(test, optNum) {
  if (test?.optionStyle === 'numeric') return `(${optNum})`;
  return String.fromCharCode(64 + optNum);
}

// ── Numerical comparison helper (handles negatives & decimals) ─
function isNumericalMatch(inputVal, correctVal) {
  if (inputVal === null || inputVal === undefined || inputVal === '') return false;
  const a = Number(inputVal);
  const b = Number(correctVal);
  if (Number.isNaN(a) || Number.isNaN(b)) {
    return String(inputVal).trim() === String(correctVal).trim();
  }
  return Math.abs(a - b) <= 1e-6;
}

// ── Global CSS (Hand-drawn Minimalist Monochrome) ─────────────
const globalCSS = `
  @import url('https://fonts.googleapis.com/css2?family=Architects+Daughter&family=Inter:wght@400;500;600;700&family=JetBrains+Mono:wght@400;500;600&display=swap');
  *, *::before, *::after { box-sizing: border-box; margin: 0; padding: 0; }
  :root {
    --bg: #0c0c0c; --bg2: #121212; --bg3: #1a1a1a; --bg4: #262626;
    --border: #2e2e2e; --border2: #525252;
    --text: #f5f5f5; --text2: #b5b5b5; --text3: #9a9a9a;
    --btn-primary: #f5f5f5; --btn-primary-text: #0c0c0c;
    --accent: #f5f5f5; --accent2: #d4d4d4;
    --green: #22c55e; --red: #ef4444; --purple: #a855f7; --orange: #f59e0b;
    --green-text: #4ade80; --red-text: #f87171; --orange-text: #fbbf24;
    --grey: #3f3f46;
    --phys: #e5e5e5; --chem: #d4d4d4; --math: #fafafa;
    --radius: 12px; --radius2: 8px;
    --shadow: 3px 3px 0px #2e2e2e;
    --sketch-radius: 14px 4px 12px 6px / 5px 12px 4px 14px;
  }
  .light {
    --bg: #faf9f6; --bg2: #ffffff; --bg3: #f3f1ec; --bg4: #e7e5de;
    --border: #d6d3cb; --border2: #1c1917;
    --text: #1c1917; --text2: #44403c; --text3: #57534e;
    --btn-primary: #1c1917; --btn-primary-text: #faf9f6;
    --accent: #1c1917; --accent2: #44403c;
    --green-text: #15803d; --red-text: #b91c1c; --orange-text: #b45309;
    --phys: #1c1917; --chem: #292524; --math: #44403c;
    --shadow: 3px 3px 0px #1c1917;
  }
  body {
    font-family: 'Inter', -apple-system, BlinkMacSystemFont, sans-serif;
    background: var(--bg);
    background-image: radial-gradient(var(--border) 0.75px, transparent 0.75px);
    background-size: 22px 22px;
    color: var(--text); min-height: 100vh;
    -webkit-font-smoothing: antialiased; letter-spacing: -0.011em;
  }
  h1, h2 {
    font-family: 'Architects Daughter', 'Inter', sans-serif;
    letter-spacing: 0.01em;
  }
  button {
    font-family: inherit; cursor: pointer; border: 1.5px solid transparent; outline: none;
    transition: transform 0.12s ease, box-shadow 0.12s ease, background 0.12s ease, border-color 0.12s ease;
  }
  button:hover:not(:disabled) { transform: translate(-1px, -1px); }
  button:active:not(:disabled) { transform: translate(1px, 1px); }
  input, select {
    font-family: inherit; outline: none;
    border-radius: var(--sketch-radius);
    transition: border-color 0.14s ease, box-shadow 0.14s ease;
  }
  input:focus, select:focus { border-color: var(--text) !important; box-shadow: 2px 2px 0 var(--border2); }
  ::-webkit-scrollbar { width: 5px; height: 5px; }
  ::-webkit-scrollbar-track { background: transparent; }
  ::-webkit-scrollbar-thumb { background: var(--border2); border-radius: 999px; }
  .mono { font-family: 'JetBrains Mono', monospace; font-variant-numeric: tabular-nums; }
  .chapter-strip {
    display: flex; gap: 6px; overflow-x: auto; padding: 4px 0;
    scrollbar-width: none; align-items: center;
  }
  .chapter-strip::-webkit-scrollbar { display: none; }
  .pulse-red { animation: pulseRed 1.2s ease-in-out infinite; }
  @keyframes pulseRed { 0%,100%{box-shadow:0 0 0 0 rgba(220,38,38,0.35)} 50%{box-shadow:0 0 0 6px rgba(220,38,38,0)} }
  .fade-in { animation: fadeIn 0.2s ease; }
  @keyframes fadeIn { from{opacity:0;transform:translateY(4px)} to{opacity:1;transform:translateY(0)} }
  .slide-up { animation: slideUp 0.28s cubic-bezier(0.16,1,0.3,1); }
  @keyframes slideUp { from{opacity:0;transform:translateY(16px)} to{opacity:1;transform:translateY(0)} }
  .q-image { max-width: 100%; height: auto; border-radius: 4px; display: block; }
  .q-image-invert { transition: filter 0.18s ease; }
  .light .q-image-invert { filter: invert(1); }
  .q-image-zoom { cursor: zoom-in; }
  .zoom-overlay {
    position: fixed; inset: 0; background: rgba(12,12,12,0.95);
    display: flex; align-items: center; justify-content: center;
    z-index: 2000; cursor: zoom-out; padding: 24px;
  }
  .zoom-overlay img { max-width: 95vw; max-height: 95vh; object-fit: contain; border-radius: 8px; filter: none !important; }
  .cbt-table { width: 100%; border-collapse: collapse; margin: 12px 0; font-size: 0.9rem; }
  .cbt-table th, .cbt-table td { border: 1.5px solid var(--border2); padding: 8px 12px; text-align: left; }
  .cbt-table th { background: var(--bg3); font-weight: 600; }
  @media (max-width: 820px) {
    .cbt-sidebar {
      position: fixed !important; right: 0; top: 56px; bottom: 0;
      z-index: 150; box-shadow: -6px 0 0 var(--border2);
    }
    .mobile-palette-btn { display: inline-flex !important; }
  }
`;

// ── Palette bubble colors (authentic NTA JEE Main shapes) ──────
function bubbleStyle(state, selected) {
  const base = {
    width: 36, height: 34, display: 'flex', alignItems: 'center', justifyContent: 'center',
    fontSize: '0.74rem', fontWeight: 700, cursor: 'pointer', border: '1px solid transparent',
    transition: 'all 0.12s', position: 'relative', flexShrink: 0, userSelect: 'none'
  };
  if (selected) {
    base.outline = '2.5px solid var(--accent2)';
    base.outlineOffset = '2px';
  }
  switch (state) {
    case S.NOT_VISITED:
      return { ...base, borderRadius: '6px', background: 'var(--bg4)', color: 'var(--text2)', borderColor: 'var(--border2)' };
    case S.NOT_ANSWERED:
      return { ...base, borderRadius: '4px 4px 14px 14px', background: '#dc2626', color: '#fff' };
    case S.ANSWERED:
      return { ...base, borderRadius: '14px 14px 4px 4px', background: '#16a34a', color: '#fff' };
    case S.MARKED:
      return { ...base, borderRadius: '50%', background: '#7c3aed', color: '#fff' };
    case S.MARKED_ANSWERED:
      return { ...base, borderRadius: '50%', background: '#7c3aed', color: '#fff', boxShadow: 'inset 0 -3px 0 #22c55e' };
    default:
      return base;
  }
}

// ── Safe KaTeX Math Renderer ──────────────────────────────────
function renderMathSafe(text) {
  if (!text) return '';
  const hasKatex = typeof window !== 'undefined' && window.katex;
  const segments = String(text).split(/(\$\$[\s\S]*?\$\$|\$[^$\n]+\$)/g);
  return segments.map(seg => {
    if (seg.startsWith('$$') && seg.endsWith('$$') && seg.length > 4) {
      const expr = seg.slice(2, -2);
      if (hasKatex) {
        try { return window.katex.renderToString(expr, { displayMode: true, throwOnError: false }); } catch { }
      }
      return expr;
    }
    if (seg.startsWith('$') && seg.endsWith('$') && seg.length > 2) {
      const expr = seg.slice(1, -1);
      if (hasKatex) {
        try { return window.katex.renderToString(expr, { displayMode: false, throwOnError: false }); } catch { }
      }
      return expr;
    }
    return seg;
  }).join('');
}

function LatexText({ text, style }) {
  const [ready, setReady] = useState(() => typeof window !== 'undefined' && Boolean(window.katex));
  useEffect(() => {
    if (typeof window === 'undefined') return;
    if (window.katex) { setReady(true); return; }
    const onReady = () => setReady(true);
    window.addEventListener('katex-ready', onReady);
    const t = setInterval(() => {
      if (window.katex) { setReady(true); clearInterval(t); }
    }, 200);
    return () => { window.removeEventListener('katex-ready', onReady); clearInterval(t); };
  }, []);

  const html = useMemo(() => renderMathSafe(text), [text, ready]);
  if (!text) return null;
  return (
    <span
      style={{ lineHeight: 1.75, fontSize: '0.96rem', ...style }}
      dangerouslySetInnerHTML={{ __html: html }}
    />
  );
}

// ── Format time ───────────────────────────────────────────────
function fmtTime(s) {
  const h = Math.floor(s / 3600), m = Math.floor((s % 3600) / 60), sec = s % 60;
  if (h > 0) return `${h}:${String(m).padStart(2, '0')}:${String(sec).padStart(2, '0')}`;
  return `${String(m).padStart(2, '0')}:${String(sec).padStart(2, '0')}`;
}

// ── Bounded image preload cache (rolling per-chapter window) ──
const _preloadedImages = new Map();
const MAX_PRELOAD_CACHE = 60;

function preloadImageUrl(url) {
  if (!url || typeof window === 'undefined') return;
  if (_preloadedImages.has(url)) return;
  if (_preloadedImages.size >= MAX_PRELOAD_CACHE) {
    const oldestKey = _preloadedImages.keys().next().value;
    _preloadedImages.delete(oldestKey);
  }
  const img = new window.Image();
  img.decoding = 'async';
  img.src = url;
  _preloadedImages.set(url, img);
}

/**
 * Preload up to `count` upcoming question images starting at `currentIdx`,
 * strictly bounded to the current chapter/section segment.
 */
function useImagePreloader(qs, currentIdx, count = 5) {
  useEffect(() => {
    if (!qs || qs.length === 0 || currentIdx < 0 || currentIdx >= qs.length) return;
    const activeSection = qs[currentIdx]?.section;
    let loaded = 0;
    for (let i = currentIdx; i < qs.length && loaded < count + 1; i++) {
      const q = qs[i];
      if (!q) break;
      if (i > currentIdx && activeSection && q.section !== activeSection) break;
      if (q.questionImage) {
        preloadImageUrl(q.questionImage);
        loaded++;
      }
    }
    // In practice mode, also warm up the current question's solution image (if any)
    const curSol = qs[currentIdx]?.solutionImage;
    if (curSol) preloadImageUrl(curSol);
  }, [qs, currentIdx, count]);
}

// ── Zoom-able question image (adaptive dark/light inversion) ──
function QuestionImage({ src, alt, invertForLight = false }) {
  const [zoomed, setZoomed] = useState(false);
  const [failed, setFailed] = useState(false);
  const [loaded, setLoaded] = useState(() => {
    if (!src) return false;
    const cached = _preloadedImages.get(src);
    return Boolean(cached && cached.complete && cached.naturalWidth > 0);
  });
  const imgRef = useRef(null);

  useEffect(() => {
    setFailed(false);
    const cached = src ? _preloadedImages.get(src) : null;
    if (cached && cached.complete && cached.naturalWidth > 0) {
      setLoaded(true);
    } else if (imgRef.current && imgRef.current.complete && imgRef.current.naturalWidth > 0) {
      setLoaded(true);
    } else {
      setLoaded(false);
    }
  }, [src]);

  useEffect(() => {
    if (!zoomed) return;
    const onKey = (e) => { if (e.key === 'Escape') setZoomed(false); };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [zoomed]);

  if (!src || failed) return null;
  const cls = `q-image q-image-zoom${invertForLight ? ' q-image-invert' : ''}`;
  return (
    <>
      {!loaded && (
        <div style={{
          minHeight: 110, width: '100%', maxWidth: 640, borderRadius: 8,
          background: 'var(--bg3)', border: '1px solid var(--border)',
          display: 'flex', alignItems: 'center', justifyContent: 'center',
          fontSize: '0.8rem', color: 'var(--text2)', fontWeight: 500
        }}>
          Loading question image…
        </div>
      )}
      <img
        ref={imgRef}
        src={src} alt={alt || 'Question'}
        className={cls}
        decoding="async"
        fetchPriority="high"
        style={loaded ? undefined : { position: 'absolute', width: 1, height: 1, opacity: 0, pointerEvents: 'none' }}
        onLoad={() => { setLoaded(true); preloadImageUrl(src); }}
        onClick={() => setZoomed(true)}
        onError={() => { setFailed(true); setLoaded(true); }}
      />
      {zoomed && (
        <div className="zoom-overlay" onClick={() => setZoomed(false)}>
          <img src={src} alt={alt || 'Question'} onClick={e => e.stopPropagation()} />
        </div>
      )}
    </>
  );
}

// ── Question Body (Hybrid: Text/LaTeX + SVG + Image) ──────────
function QuestionBody({ q, invertForLight = false }) {
  const imgSrc = q.questionImage || '';
  const hasText = Boolean(q.questionText && String(q.questionText).trim());
  const hasSvg = Boolean(q.questionSvg && String(q.questionSvg).trim());
  const hasImg = Boolean(imgSrc);
  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: 14 }}>
      {hasText && (
        <div><LatexText text={q.questionText} /></div>
      )}
      {hasSvg && (
        <div
          style={{ color: 'var(--text)', overflowX: 'auto' }}
          dangerouslySetInnerHTML={{ __html: q.questionSvg }}
        />
      )}
      {hasImg && (
        <QuestionImage src={imgSrc} alt={`Question ${q.id}`} invertForLight={invertForLight} />
      )}
      {q.sourceNote && (
        <div style={{
          fontSize: '0.76rem', color: 'var(--orange)', background: '#f59e0b18',
          border: '1px solid #f59e0b44', borderRadius: 8, padding: '8px 12px'
        }}>
          Note: {q.sourceNote}
        </div>
      )}
    </div>
  );
}

// ── Scalable Chapter Navigation (for >4 sections) ─────────────
function ChapterNav({ sections, activeSection, statsBySection, onJump }) {
  if (sections.length <= 4) {
    return (
      <div style={{ background: 'var(--bg2)', borderBottom: '1px solid var(--border)', display: 'flex', flexShrink: 0 }}>
        {sections.map(sec => {
          const st = statsBySection[sec] || { done: 0, total: 0 };
          const isActive = sec === activeSection;
          const col = getSubjectColor(sec);
          return (
            <button key={sec} onClick={() => onJump(sec)} style={{
              flex: 1, padding: '10px 8px', borderRadius: 0,
              background: isActive ? 'var(--bg)' : 'transparent',
              color: isActive ? col : 'var(--text3)',
              borderBottom: isActive ? `2px solid ${col}` : '2px solid transparent',
              fontWeight: isActive ? 700 : 500, fontSize: '0.85rem'
            }}>
              {sec} <span style={{ fontSize: '0.72rem', opacity: 0.8 }}>({st.done}/{st.total})</span>
            </button>
          );
        })}
      </div>
    );
  }

  return (
    <div style={{
      background: 'var(--bg2)', borderBottom: '1px solid var(--border)',
      padding: '6px 16px', display: 'flex', alignItems: 'center', gap: 10, flexShrink: 0
    }}>
      <select
        value={activeSection}
        onChange={e => onJump(e.target.value)}
        aria-label="Jump to chapter"
        style={{
          background: 'var(--bg3)', color: 'var(--text)', border: '1px solid var(--border2)',
          borderRadius: 8, padding: '6px 10px', fontSize: '0.8rem', fontWeight: 600,
          maxWidth: 260, flexShrink: 0, cursor: 'pointer'
        }}
      >
        {sections.map((sec, idx) => {
          const st = statsBySection[sec] || { done: 0, total: 0 };
          return (
            <option key={sec} value={sec}>
              {idx + 1}. {sec} ({st.done}/{st.total})
            </option>
          );
        })}
      </select>
      <div className="chapter-strip" style={{ flex: 1 }}>
        {sections.map((sec, idx) => {
          const st = statsBySection[sec] || { done: 0, total: 0 };
          const isActive = sec === activeSection;
          return (
            <button key={sec} onClick={() => onJump(sec)} style={{
              whiteSpace: 'nowrap', padding: '5px 10px', borderRadius: 20, fontSize: '0.74rem',
              fontWeight: isActive ? 700 : 500, flexShrink: 0,
              background: isActive ? 'var(--btn-primary)' : 'var(--bg3)',
              color: isActive ? 'var(--btn-primary-text)' : 'var(--text2)',
              border: `1.5px solid ${isActive ? 'var(--btn-primary)' : 'var(--border)'}`
            }}>
              {idx + 1}. {sec.length > 18 ? sec.slice(0, 17) + '…' : sec} <span style={{ opacity: 0.78 }}>{st.done}/{st.total}</span>
            </button>
          );
        })}
      </div>
    </div>
  );
}

// ═══════════════════════════════════════════════════════════════
//  MODAL: PAST ATTEMPTS
// ═══════════════════════════════════════════════════════════════
function AttemptsModal({ test, onClose, onReview }) {
  const attempts = loadAttempts(test.id);
  return (
    <div style={{
      position: 'fixed', inset: 0, background: 'rgba(0,0,0,0.75)',
      display: 'flex', alignItems: 'center', justifyContent: 'center',
      zIndex: 200, padding: 16
    }} onClick={onClose}>
      <div className="slide-up" style={{
        background: 'var(--bg2)', border: '1px solid var(--border)',
        borderRadius: 16, padding: 28, width: '100%', maxWidth: 540,
        maxHeight: '80vh', display: 'flex', flexDirection: 'column'
      }} onClick={e => e.stopPropagation()}>
        <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', marginBottom: 20 }}>
          <div>
            <div style={{ fontWeight: 800, fontSize: '1.1rem' }}>Past Attempts</div>
            <div style={{ fontSize: '0.75rem', color: 'var(--text3)', marginTop: 2 }}>{test.name}</div>
          </div>
          <button onClick={onClose} style={{
            background: 'var(--bg3)', border: '1px solid var(--border)', borderRadius: 8,
            padding: '6px 12px', color: 'var(--text2)', fontSize: '0.85rem'
          }}>✕ Close</button>
        </div>
        {attempts.length === 0 ? (
          <div style={{ textAlign: 'center', color: 'var(--text3)', padding: '32px 0', fontSize: '0.9rem' }}>
            No attempts yet. Take the test to see your history here.
          </div>
        ) : (
          <div style={{ overflowY: 'auto', display: 'flex', flexDirection: 'column', gap: 10 }}>
            {attempts.map((attempt, i) => {
              const denom = attempt.maxMarks || test.maxMarks || 1;
              const pct = Math.round((attempt.score / denom) * 100);
              const scoreColor = pct >= 60 ? 'var(--green-text)' : pct >= 35 ? 'var(--orange-text)' : 'var(--red-text)';
              const date = new Date(attempt.date || attempt.attemptId);
              const dateStr = date.toLocaleDateString('en-IN', { day: '2-digit', month: 'short', year: 'numeric' });
              const timeStr = date.toLocaleTimeString('en-IN', { hour: '2-digit', minute: '2-digit' });
              return (
                <div key={attempt.attemptId || i} style={{
                  background: 'var(--bg3)', border: '1px solid var(--border)',
                  borderRadius: 12, padding: '14px 16px',
                  display: 'flex', alignItems: 'center', gap: 14
                }}>
                  <div style={{
                    width: 36, height: 36, borderRadius: '50%', flexShrink: 0,
                    background: 'var(--bg4)', border: '1px solid var(--border2)',
                    display: 'flex', alignItems: 'center', justifyContent: 'center',
                    fontSize: '0.75rem', fontWeight: 700, color: 'var(--text2)'
                  }}>#{attempts.length - i}</div>
                  <div style={{ flex: 1, minWidth: 0 }}>
                    <div style={{ fontSize: '0.82rem', fontWeight: 600, color: 'var(--text)', display: 'flex', alignItems: 'center', gap: 6, flexWrap: 'wrap' }}>
                      <span>{dateStr} · {timeStr}</span>
                      {attempt.chapterName && (
                        <span
                          title={Array.isArray(attempt.selectedChapters) ? attempt.selectedChapters.join(', ') : attempt.chapterName}
                          style={{
                            fontSize: '0.68rem', fontWeight: 600, color: 'var(--text2)',
                            background: 'var(--bg4)', border: '1px solid var(--border2)',
                            borderRadius: 5, padding: '1px 6px'
                          }}
                        >{attempt.chapterName}</span>
                      )}
                      {attempt.isRandomized && (
                        <span style={{
                          fontSize: '0.64rem', fontWeight: 600, color: 'var(--orange-text)',
                          background: 'rgba(245,158,11,0.12)', border: '1px solid rgba(245,158,11,0.35)',
                          borderRadius: 5, padding: '1px 5px'
                        }}>Mixed</span>
                      )}
                    </div>
                    <div style={{ display: 'flex', gap: 10, marginTop: 5, flexWrap: 'wrap' }}>
                      <span style={{ fontSize: '0.72rem', fontWeight: 600, color: 'var(--green-text)' }}>✓ {attempt.correct} correct</span>
                      <span style={{ fontSize: '0.72rem', fontWeight: 600, color: 'var(--red-text)' }}>✗ {attempt.wrong + (attempt.wrongInt || 0)} wrong</span>
                      <span style={{ fontSize: '0.72rem', color: 'var(--text2)' }}>— {attempt.skipped} skipped</span>
                    </div>
                  </div>
                  <div style={{ textAlign: 'right', flexShrink: 0 }}>
                    <div style={{ fontSize: '1.3rem', fontWeight: 800, color: scoreColor, lineHeight: 1 }}>
                      {attempt.score}
                    </div>
                    <div style={{ fontSize: '0.65rem', color: 'var(--text3)', marginTop: 2 }}>
                      /{denom} · {pct}%
                    </div>
                  </div>
                  <button onClick={() => onReview(attempt)} style={{
                    background: 'var(--btn-primary)', borderRadius: 8, padding: '7px 14px',
                    color: 'var(--btn-primary-text)', fontWeight: 700, fontSize: '0.78rem', flexShrink: 0
                  }}>Review</button>
                </div>
              );
            })}
          </div>
        )}
      </div>
    </div>
  );
}

// ═══════════════════════════════════════════════════════════════
//  SCREEN: HOME / STRUCTURED LANDING PAGE
// ═══════════════════════════════════════════════════════════════
function HomeScreen({ dark, setDark, onSelect, onReviewAttempt }) {
  const [historyTest, setHistoryTest] = useState(null);
  const [categoryFilter, setCategoryFilter] = useState('All');
  const [search, setSearch] = useState('');

  const categories = useMemo(() => {
    const examTests = tests.filter(t => t.mode !== 'practice' && !t.supportsChapterFilter);
    const pyqBanks = tests.filter(t => Boolean(t.supportsChapterFilter || (t.subjects && t.subjects.length > 4)));
    const practiceSets = tests.filter(t => t.mode === 'practice' && !t.supportsChapterFilter);
    return [
      { key: 'Tests', title: 'Mock & Chapter Tests', items: examTests },
      { key: 'PYQ Banks', title: 'PYQ Question Banks', items: pyqBanks },
      { key: 'Practice Sets', title: 'Selected Practice Sets', items: practiceSets },
    ].filter(c => c.items.length > 0);
  }, []);

  const filteredCategories = useMemo(() => {
    const q = search.trim().toLowerCase();
    return categories
      .filter(c => categoryFilter === 'All' || c.key === categoryFilter)
      .map(c => ({
        ...c,
        items: c.items.filter(t => {
          if (!q) return true;
          return (
            t.name.toLowerCase().includes(q) ||
            (t.subject || '').toLowerCase().includes(q) ||
            (t.chapter || '').toLowerCase().includes(q) ||
            (t.subjects || []).some(s => s.toLowerCase().includes(q))
          );
        })
      }))
      .filter(c => c.items.length > 0);
  }, [categories, categoryFilter, search]);

  return (
    <div style={{ minHeight: '100vh', padding: '0 0 64px' }}>
      {/* Minimal Header */}
      <header style={{
        background: 'var(--bg)', borderBottom: '1px solid var(--border)',
        padding: '0 28px', display: 'flex', alignItems: 'center', justifyContent: 'space-between',
        height: 58, position: 'sticky', top: 0, zIndex: 100
      }}>
        <div style={{ display: 'flex', alignItems: 'center', gap: 10 }}>
          <div style={{
            width: 26, height: 26, borderRadius: 6,
            background: 'var(--btn-primary)', color: 'var(--btn-primary-text)',
            display: 'flex', alignItems: 'center', justifyContent: 'center',
            fontSize: '0.72rem', fontWeight: 700, letterSpacing: '-0.02em'
          }}>J</div>
          <span style={{ fontWeight: 600, fontSize: '0.92rem', letterSpacing: '-0.02em' }}>JEE CBT</span>
        </div>
        <button onClick={() => setDark(!dark)} aria-label="Toggle theme" style={{
          background: 'transparent', border: '1px solid var(--border)',
          borderRadius: 7, padding: '6px 11px', color: 'var(--text2)', fontSize: '0.78rem', fontWeight: 500,
          display: 'inline-flex', alignItems: 'center', gap: 6
        }}>{dark ? <><IconSun /> Light</> : <><IconMoon /> Dark</>}</button>
      </header>

      {/* Category Filter + Search */}
      <div style={{
        maxWidth: 1080, margin: '0 auto', padding: '28px 28px 24px',
        display: 'flex', gap: 12, flexWrap: 'wrap', alignItems: 'center', justifyContent: 'space-between'
      }}>
        <div style={{ display: 'flex', gap: 2, padding: 3, background: 'var(--bg2)', border: '1px solid var(--border)', borderRadius: 9 }}>
          {['All', ...categories.map(c => c.key)].map(opt => {
            const active = categoryFilter === opt;
            return (
              <button key={opt} onClick={() => setCategoryFilter(opt)} style={{
                padding: '6px 13px', borderRadius: 6, fontSize: '0.79rem', fontWeight: 500,
                background: active ? 'var(--bg4)' : 'transparent',
                color: active ? 'var(--text)' : 'var(--text3)',
              }}>{opt}</button>
            );
          })}
        </div>
        <div style={{ position: 'relative', flex: '0 1 260px', minWidth: 210 }}>
          <span style={{ position: 'absolute', left: 11, top: '50%', transform: 'translateY(-50%)', color: 'var(--text3)', display: 'flex' }}>
            <IconSearch />
          </span>
          <input
            type="text" value={search} onChange={e => setSearch(e.target.value)}
            placeholder="Search tests or chapters..."
            style={{
              width: '100%', background: 'var(--bg2)', border: '1px solid var(--border)', color: 'var(--text)',
              borderRadius: 8, padding: '8px 12px 8px 34px', fontSize: '0.82rem'
            }}
          />
        </div>
      </div>

      {/* Structured Sections */}
      <div style={{ maxWidth: 1080, margin: '0 auto', padding: '4px 28px 0' }}>
        {filteredCategories.map(cat => (
          <section key={cat.key} style={{ marginBottom: 42 }}>
            <div style={{
              display: 'flex', alignItems: 'baseline', justifyContent: 'space-between',
              marginBottom: 14, paddingBottom: 8, borderBottom: '1px solid var(--border)'
            }}>
              <h2 style={{ fontWeight: 600, fontSize: '0.95rem', letterSpacing: '-0.015em', color: 'var(--text)' }}>{cat.title}</h2>
              <span className="mono" style={{ fontSize: '0.72rem', color: 'var(--text3)' }}>{cat.items.length}</span>
            </div>
            <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fill, minmax(305px, 1fr))', gap: 12 }}>
              {cat.items.map(test => (
                <TestCard
                  key={test.id}
                  test={test}
                  result={loadResult(test.id)}
                  onSelect={onSelect}
                  onHistory={t => setHistoryTest(t)}
                />
              ))}
            </div>
          </section>
        ))}
        {filteredCategories.length === 0 && (
          <div style={{ textAlign: 'center', color: 'var(--text3)', padding: '56px 0' }}>
            No tests or banks match your filter.
          </div>
        )}
      </div>

      {historyTest && (
        <AttemptsModal
          test={historyTest}
          onClose={() => setHistoryTest(null)}
          onReview={attempt => { setHistoryTest(null); onReviewAttempt(historyTest, attempt); }}
        />
      )}
    </div>
  );
}

function TestCard({ test, result, onSelect, onHistory }) {
  const attemptCount = loadAttempts(test.id).length;
  const practiceSaved = test.mode === 'practice' ? loadPracticeState(test.id) : null;
  const sections = test.subjects || [];
  const isChapterBank = test.supportsChapterFilter || sections.length > 4;
  const dotColor = getSubjectColor(test.subject);

  return (
    <div className="fade-in" style={{
      background: 'var(--bg2)', border: '1.5px solid var(--border2)',
      borderRadius: 'var(--sketch-radius)', padding: '18px 20px', cursor: 'pointer',
      boxShadow: '2px 2px 0px var(--border)',
      transition: 'transform 0.14s ease, box-shadow 0.14s ease, border-color 0.14s ease',
      display: 'flex', flexDirection: 'column', gap: 12, justifyContent: 'space-between'
    }}
      onClick={() => onSelect(test)}
      onMouseEnter={e => { e.currentTarget.style.borderColor = 'var(--text)'; e.currentTarget.style.transform = 'translate(-2px, -2px)'; e.currentTarget.style.boxShadow = '4px 4px 0px var(--border2)'; }}
      onMouseLeave={e => { e.currentTarget.style.borderColor = 'var(--border2)'; e.currentTarget.style.transform = 'none'; e.currentTarget.style.boxShadow = '2px 2px 0px var(--border)'; }}
    >
      <div>
        <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: 8, marginBottom: 8 }}>
          <span style={{ display: 'inline-flex', alignItems: 'center', gap: 6, fontSize: '0.7rem', fontWeight: 500, color: 'var(--text3)' }}>
            <span style={{ width: 6, height: 6, borderRadius: '50%', background: dotColor }} />
            {test.subject}{isChapterBank ? ` · ${sections.length} chapters` : ''}
          </span>
          <span style={{ fontSize: '0.67rem', fontWeight: 500, color: 'var(--text3)', textTransform: 'uppercase', letterSpacing: '0.05em' }}>
            {isChapterBank ? 'Bank' : test.mode === 'practice' ? 'Practice' : 'Exam'}
          </span>
        </div>
        <div style={{ fontWeight: 600, fontSize: '0.98rem', letterSpacing: '-0.015em', color: 'var(--text)' }}>{test.name}</div>
      </div>

      <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: 8, paddingTop: 12, borderTop: '1px solid var(--border)' }}>
        <div className="mono" style={{ fontSize: '0.73rem', color: 'var(--text3)' }}>
          {test.totalQuestions}Q{test.duration > 0 ? ` · ${Math.round(test.duration / 60)}m` : ''}{test.maxMarks > 0 ? ` · ${test.maxMarks}pts` : ''}
        </div>
        <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
          {practiceSaved && practiceSaved.attempted && practiceSaved.attempted.length > 0 && (
            <span className="mono" style={{ fontSize: '0.72rem', fontWeight: 500, color: 'var(--chem)' }}>
              {practiceSaved.attempted.length}/{test.totalQuestions}
            </span>
          )}
          {result && (
            <span className="mono" style={{
              fontSize: '0.72rem', fontWeight: 600,
              color: result.score >= 0 ? 'var(--green)' : 'var(--red)',
            }}>
              {result.score}/{result.maxMarks || test.maxMarks}
            </span>
          )}
          {attemptCount > 0 && (
            <button
              onClick={e => { e.stopPropagation(); onHistory(test); }}
              style={{
                fontSize: '0.7rem', fontWeight: 500, color: 'var(--text2)',
                background: 'var(--bg4)', border: '1px solid var(--border2)',
                borderRadius: 6, padding: '2px 7px'
              }}
            >{attemptCount} past</button>
          )}
          <span style={{ color: 'var(--text3)', fontSize: '0.82rem' }}>→</span>
        </div>
      </div>
    </div>
  );
}

// ═══════════════════════════════════════════════════════════════
//  SCREEN: INSTRUCTIONS & LAUNCH PICKER (Full / Chapter, Exam / Practice)
// ═══════════════════════════════════════════════════════════════
function InstructionsScreen({ test, dark, setDark, onStartExam, onStartPractice, onBack }) {
  const allSections = useMemo(() => getTestSections(test), [test]);
  const isChapterBank = hasMultiChapters(test);
  const [selectedChapters, setSelectedChapters] = useState(() => new Set(allSections));
  const [chapterSearch, setChapterSearch] = useState('');
  const [launchMode, setLaunchMode] = useState(test.mode === 'practice' ? 'practice' : 'exam');

  // Keep selectedChapters synced if test changes
  useEffect(() => {
    setSelectedChapters(new Set(allSections));
    setChapterSearch('');
    setLaunchMode(test.mode === 'practice' ? 'practice' : 'exam');
  }, [test.id]); // eslint-disable-line react-hooks/exhaustive-deps

  // Selected chapters preserved in original PDF section order
  const orderedSelected = useMemo(
    () => allSections.filter(sec => selectedChapters.has(sec)),
    [allSections, selectedChapters]
  );
  const allSelected = allSections.length > 0 && orderedSelected.length === allSections.length;
  const isMultiRandom = orderedSelected.length >= 2 && !allSelected;

  const visibleSections = useMemo(() => {
    const q = chapterSearch.trim().toLowerCase();
    if (!q) return allSections;
    return allSections.filter(sec => sec.toLowerCase().includes(q));
  }, [allSections, chapterSearch]);

  const chapterCounts = useMemo(() => {
    const counts = {};
    allSections.forEach(s => { counts[s] = 0; });
    test.questions.forEach(q => {
      counts[q.section] = (counts[q.section] || 0) + 1;
    });
    return counts;
  }, [allSections, test.questions]);

  const scopedQuestions = useMemo(() => {
    if (!isChapterBank || allSelected) return test.questions;
    if (orderedSelected.length === 0) return [];
    const allowed = new Set(orderedSelected);
    return test.questions.filter(q => allowed.has(q.section));
  }, [test.questions, isChapterBank, allSelected, orderedSelected]);

  const suggestedMinutes = useMemo(() => {
    if (!isChapterBank || allSelected) {
      return Math.max(10, Math.round((test.duration || 10800) / 60));
    }
    const perQ = test.subject === 'Mathematics' ? 2.5 : 1.5;
    return Math.max(10, Math.round(scopedQuestions.length * perQ));
  }, [isChapterBank, allSelected, scopedQuestions.length, test.duration, test.subject]);

  const [duration, setDuration] = useState(suggestedMinutes);
  useEffect(() => { setDuration(suggestedMinutes); }, [suggestedMinutes]);

  const toggleChapter = (sec) => {
    setSelectedChapters(prev => {
      const next = new Set(prev);
      if (next.has(sec)) next.delete(sec);
      else next.add(sec);
      return next;
    });
  };

  const buildScopedTest = () => {
    if (!isChapterBank || allSelected) return test;
    if (orderedSelected.length === 1) {
      const single = orderedSelected[0];
      const chQs = test.questions
        .map((q, idx) => ({ ...q, _pdfIndex: idx }))
        .filter(q => q.section === single);
      return {
        ...test,
        id: `${test.id}__${single.toLowerCase().replace(/[^a-z0-9]+/g, '_')}`,
        parentTestId: test.id,
        chapterName: single,
        selectedChapters: [single],
        isRandomized: false,
        name: `${test.subject} — ${single}`,
        subjects: [single],
        totalQuestions: chQs.length,
        maxMarks: chQs.length * 4,
        questions: chQs,
      };
    }
    // Multi-chapter selection (2+ chapters, fewer than all) → shuffle questions
    const allowed = new Set(orderedSelected);
    const filteredWithIdx = test.questions
      .map((q, idx) => ({ ...q, _pdfIndex: idx }))
      .filter(q => allowed.has(q.section));
    const shuffledQs = shuffleArray(filteredWithIdx);
    const label = orderedSelected.length <= 2
      ? orderedSelected.join(' + ')
      : `${orderedSelected.length} Chapters`;
    return {
      ...test,
      id: `${test.id}__${makeChapterComboKey(orderedSelected)}`,
      parentTestId: test.id,
      chapterName: label,
      selectedChapters: orderedSelected,
      isRandomized: true,
      name: `${test.subject} — ${label} (Mixed)`,
      subjects: orderedSelected,
      totalQuestions: shuffledQs.length,
      maxMarks: shuffledQs.length * 4,
      questions: shuffledQs,
    };
  };

  const mcqCount = scopedQuestions.filter(q => q.type !== 'integer').length;
  const intCount = scopedQuestions.filter(q => q.type === 'integer').length;
  const canStart = scopedQuestions.length > 0;

  return (
    <div style={{ minHeight: '100vh', display: 'flex', flexDirection: 'column' }}>
      <div style={{
        background: 'var(--bg2)', borderBottom: '1px solid var(--border)',
        padding: '0 24px', display: 'flex', alignItems: 'center', justifyContent: 'space-between',
        height: 60, flexShrink: 0
      }}>
        <button onClick={onBack} style={{ background: 'var(--bg3)', border: '1px solid var(--border)', borderRadius: 8, padding: '7px 14px', color: 'var(--text2)', fontSize: '0.85rem' }}>← Back</button>
        <div style={{ fontWeight: 700 }}>{test.name}</div>
        <button onClick={() => setDark(!dark)} aria-label="Toggle theme" style={{ background: 'transparent', border: '1px solid var(--border)', borderRadius: 7, padding: '6px 10px', color: 'var(--text2)', display: 'inline-flex', alignItems: 'center' }}>{dark ? <IconSun /> : <IconMoon />}</button>
      </div>

      <div style={{ flex: 1, overflowY: 'auto', padding: '28px 20px 48px', maxWidth: 820, margin: '0 auto', width: '100%' }}>
        <div className="slide-up">
          <h1 style={{ fontWeight: 800, fontSize: '1.7rem', letterSpacing: '-0.03em', marginBottom: 6 }}>
            {isChapterBank ? 'Configure Session' : 'General Instructions'}
          </h1>
          <div style={{ color: 'var(--text3)', marginBottom: 22 }}>
            {scopedQuestions.length} questions selected ({mcqCount} MCQ · {intCount} Numerical)
          </div>

          {/* Mode picker for chapter banks */}
          {isChapterBank && (
            <div style={{ background: 'var(--bg2)', border: '1px solid var(--border)', borderRadius: 12, padding: 20, marginBottom: 18 }}>
              <div style={{ fontWeight: 600, marginBottom: 12 }}>Choose Mode</div>
              <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 10 }}>
                {[
                  { id: 'practice', title: 'Practice Mode', desc: 'No timer · instant answer check · progress saved' },
                  { id: 'exam', title: 'Exam Mode (CBT)', desc: 'Countdown timer · +4 / −1 marking · full analysis' },
                ].map(m => {
                  const active = launchMode === m.id;
                  return (
                    <button key={m.id} onClick={() => setLaunchMode(m.id)} style={{
                      textAlign: 'left', padding: '14px 16px', borderRadius: 10,
                      background: active ? 'var(--bg4)' : 'var(--bg3)',
                      border: `1.5px solid ${active ? 'var(--text)' : 'var(--border)'}`,
                      color: 'var(--text)'
                    }}>
                      <div style={{ fontWeight: 700, fontSize: '0.92rem', color: active ? 'var(--accent2)' : 'var(--text)' }}>{m.title}</div>
                      <div style={{ fontSize: '0.75rem', color: 'var(--text3)', marginTop: 4 }}>{m.desc}</div>
                    </button>
                  );
                })}
              </div>
            </div>
          )}

          {/* Chapter scope picker (multi-select checkboxes) */}
          {isChapterBank && (
            <div style={{ background: 'var(--bg2)', border: '1px solid var(--border)', borderRadius: 12, padding: 20, marginBottom: 18 }}>
              <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 10, flexWrap: 'wrap', marginBottom: 12 }}>
                <div style={{ fontWeight: 600 }}>
                  Select Chapters
                  <span style={{ fontSize: '0.78rem', fontWeight: 500, color: 'var(--text3)', marginLeft: 8 }}>
                    {orderedSelected.length}/{allSections.length} selected
                  </span>
                </div>
                <div style={{ display: 'flex', gap: 6, flexWrap: 'wrap' }}>
                  <button
                    type="button"
                    onClick={() => setSelectedChapters(new Set(allSections))}
                    style={{
                      background: allSelected ? 'var(--btn-primary)' : 'var(--bg3)',
                      color: allSelected ? 'var(--btn-primary-text)' : 'var(--text2)',
                      border: `1px solid ${allSelected ? 'var(--btn-primary)' : 'var(--border2)'}`,
                      borderRadius: 6, padding: '4px 10px', fontSize: '0.74rem', fontWeight: 600
                    }}
                  >Select All</button>
                  <button
                    type="button"
                    onClick={() => setSelectedChapters(new Set())}
                    style={{
                      background: 'var(--bg3)', color: 'var(--text2)',
                      border: '1px solid var(--border2)',
                      borderRadius: 6, padding: '4px 10px', fontSize: '0.74rem', fontWeight: 600
                    }}
                  >Clear</button>
                </div>
              </div>

              {/* Ordering mode indicator */}
              <div style={{
                marginBottom: 12, padding: '8px 12px', borderRadius: 8, fontSize: '0.78rem', fontWeight: 500,
                display: 'flex', alignItems: 'center', gap: 8,
                background: isMultiRandom ? 'rgba(245,158,11,0.12)' : 'var(--bg3)',
                border: `1px solid ${isMultiRandom ? 'rgba(245,158,11,0.4)' : 'var(--border)'}`,
                color: isMultiRandom ? 'var(--orange-text)' : 'var(--text2)',
              }}>
                <span>{isMultiRandom ? '⇄' : '↓'}</span>
                <span>
                  {orderedSelected.length === 0
                    ? 'Select at least one chapter to begin.'
                    : isMultiRandom
                      ? 'Multi-chapter mix: questions will be randomized (chapter tags hidden during test) · results shown in PDF order.'
                      : allSelected
                        ? 'All chapters selected: questions will stay in sequential PDF order.'
                        : 'Single chapter selected: questions will stay in sequential PDF order.'}
                </span>
              </div>

              {allSections.length > 6 && (
                <div style={{ position: 'relative', marginBottom: 10 }}>
                  <span style={{ position: 'absolute', left: 11, top: '50%', transform: 'translateY(-50%)', color: 'var(--text3)', display: 'flex' }}>
                    <IconSearch />
                  </span>
                  <input
                    type="text"
                    value={chapterSearch}
                    onChange={e => setChapterSearch(e.target.value)}
                    placeholder="Filter chapters..."
                    style={{
                      width: '100%', background: 'var(--bg3)', border: '1px solid var(--border)',
                      color: 'var(--text)', borderRadius: 8, padding: '8px 12px 8px 34px', fontSize: '0.82rem'
                    }}
                  />
                </div>
              )}

              <div style={{
                maxHeight: 280, overflowY: 'auto', display: 'grid',
                gridTemplateColumns: 'repeat(auto-fill, minmax(240px, 1fr))', gap: 8,
                paddingRight: 4
              }}>
                {visibleSections.map(sec => {
                  const idx = allSections.indexOf(sec);
                  const checked = selectedChapters.has(sec);
                  const count = chapterCounts[sec] || 0;
                  return (
                    <label
                      key={sec}
                      style={{
                        display: 'flex', alignItems: 'center', gap: 10, cursor: 'pointer',
                        padding: '9px 11px', borderRadius: 8,
                        background: checked ? 'var(--bg4)' : 'var(--bg3)',
                        border: `1.5px solid ${checked ? 'var(--text)' : 'var(--border)'}`,
                        userSelect: 'none', transition: 'all 0.12s ease'
                      }}
                    >
                      <input
                        type="checkbox"
                        checked={checked}
                        onChange={() => toggleChapter(sec)}
                        style={{ width: 15, height: 15, accentColor: 'var(--accent)', flexShrink: 0, cursor: 'pointer' }}
                      />
                      <span style={{ flex: 1, minWidth: 0, fontSize: '0.82rem', fontWeight: checked ? 600 : 500, color: 'var(--text)', overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>
                        {idx + 1}. {sec}
                      </span>
                      <span className="mono" style={{ fontSize: '0.72rem', color: 'var(--text3)', flexShrink: 0 }}>
                        {count}Q
                      </span>
                    </label>
                  );
                })}
                {visibleSections.length === 0 && (
                  <div style={{ gridColumn: '1 / -1', textAlign: 'center', color: 'var(--text3)', padding: '16px 0', fontSize: '0.82rem' }}>
                    No chapters match &ldquo;{chapterSearch}&rdquo;.
                  </div>
                )}
              </div>
            </div>
          )}

          {/* Timer setting (Exam Mode only) */}
          {launchMode === 'exam' && (
            <div style={{ background: 'var(--bg2)', border: '1.5px solid var(--border2)', borderRadius: 12, padding: 20, marginBottom: 18 }}>
              <div style={{ fontWeight: 600, marginBottom: 12, color: 'var(--text)' }}>Set Test Duration</div>
              <div style={{ display: 'flex', alignItems: 'center', gap: 14, flexWrap: 'wrap' }}>
                <input
                  type="number" value={duration} min={5} max={1200}
                  onChange={e => setDuration(Math.max(5, Number(e.target.value) || 5))}
                  style={{
                    background: 'var(--bg3)', border: '1px solid var(--border2)', borderRadius: 8,
                    padding: '10px 14px', color: 'var(--text)', fontSize: '1.15rem', width: 100, textAlign: 'center',
                    fontFamily: 'JetBrains Mono, monospace'
                  }}
                />
                <span style={{ color: 'var(--text2)' }}>minutes</span>
                <span style={{ color: 'var(--text3)', fontSize: '0.82rem' }}>(Suggested: {suggestedMinutes} min)</span>
              </div>
            </div>
          )}

          {/* Marking Scheme */}
          <div style={{ background: 'var(--bg2)', border: '1px solid var(--border)', borderRadius: 12, padding: 20, marginBottom: 18 }}>
            <div style={{ fontWeight: 600, marginBottom: 14 }}>Marking Scheme</div>
            <div style={{ display: 'grid', gridTemplateColumns: 'repeat(3, 1fr)', gap: 10 }}>
              {[
                { label: 'Correct', value: '+4', bg: '#22c55e22', color: 'var(--green)' },
                { label: 'MCQ Wrong', value: '−1', bg: '#ef444422', color: 'var(--red)' },
                { label: 'Num. Wrong / Skip', value: '0', bg: '#64748b22', color: 'var(--text3)' },
              ].map(item => (
                <div key={item.label} style={{ background: item.bg, borderRadius: 8, padding: '12px', textAlign: 'center' }}>
                  <div style={{ fontSize: '1.45rem', fontWeight: 800, color: item.color, fontFamily: 'JetBrains Mono, monospace' }}>{item.value}</div>
                  <div style={{ fontSize: '0.76rem', color: 'var(--text2)', marginTop: 4 }}>{item.label}</div>
                </div>
              ))}
            </div>
          </div>

          {/* Palette legend */}
          <div style={{ background: 'var(--bg2)', border: '1px solid var(--border)', borderRadius: 12, padding: 20, marginBottom: 24 }}>
            <div style={{ fontWeight: 600, marginBottom: 12 }}>Shortcuts &amp; Palette Legend</div>
            <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fill, minmax(220px, 1fr))', gap: 10, marginBottom: 12 }}>
              {[
                { state: S.NOT_VISITED, label: 'Not Visited' },
                { state: S.NOT_ANSWERED, label: 'Not Answered' },
                { state: S.ANSWERED, label: 'Answered' },
                { state: S.MARKED, label: 'Marked for Review' },
                { state: S.MARKED_ANSWERED, label: 'Marked + Answered' },
              ].map(item => (
                <div key={item.state} style={{ display: 'flex', alignItems: 'center', gap: 10 }}>
                  <div style={bubbleStyle(item.state, false)}>9</div>
                  <span style={{ fontSize: '0.84rem', color: 'var(--text2)' }}>{item.label}</span>
                </div>
              ))}
            </div>
            <div style={{ fontSize: '0.78rem', color: 'var(--text3)' }}>
              Keys: <strong>1–4</strong> pick MCQ option · <strong>← / →</strong> navigate · <strong>M</strong> mark for review · <strong>C</strong> clear · <strong>Esc</strong> close zoom
            </div>
          </div>

          <button
            disabled={!canStart}
            onClick={() => {
              if (!canStart) return;
              const target = buildScopedTest();
              if (launchMode === 'practice') onStartPractice(target);
              else onStartExam(target, duration * 60);
            }}
            style={{
              width: '100%', padding: '14px 18px', borderRadius: 9,
              background: 'var(--btn-primary)', color: 'var(--btn-primary-text)',
              fontWeight: 600, fontSize: '0.95rem', letterSpacing: '-0.01em',
              opacity: canStart ? 1 : 0.45, cursor: canStart ? 'pointer' : 'not-allowed'
            }}
          >
            {!canStart
              ? 'Select at least one chapter to start'
              : launchMode === 'practice'
                ? `Start Practice · ${scopedQuestions.length}Q${isMultiRandom ? ' (Mixed)' : ''} →`
                : `Start Exam · ${scopedQuestions.length}Q${isMultiRandom ? ' (Mixed)' : ''} · ${duration} min →`}
          </button>
        </div>
      </div>
    </div>
  );
}

// ═══════════════════════════════════════════════════════════════
//  SCREEN: CBT TEST (EXAM MODE)
// ═══════════════════════════════════════════════════════════════
function TestScreen({ test, duration: initDuration, dark, setDark, onSubmit }) {
  const qs = test.questions;
  const sections = useMemo(
    () => test.subjects && test.subjects.length ? test.subjects : [...new Set(qs.map(q => q.section))],
    [test.subjects, qs]
  );

  const [currentIdx, setCurrentIdx] = useState(0);
  const [answers, setAnswers] = useState(() => new Array(qs.length).fill(null));
  const [states, setStates] = useState(() => new Array(qs.length).fill(S.NOT_VISITED));
  const [intInputs, setIntInputs] = useState(() => new Array(qs.length).fill(''));
  const [timeLeft, setTimeLeft] = useState(initDuration);
  const [showConfirm, setShowConfirm] = useState(false);
  const [activeSection, setActiveSection] = useState(sections[0] || 'Physics');
  const [paletteOpen, setPaletteOpen] = useState(true);
  const [expandAll, setExpandAll] = useState(sections.length <= 4);

  const timerRef = useRef(null);
  const submitRef = useRef(null);
  const currentQ = qs[currentIdx];
  useImagePreloader(qs, currentIdx, 5);

  useEffect(() => {
    if (currentQ && currentQ.section && currentQ.section !== activeSection) {
      setActiveSection(currentQ.section);
    }
  }, [currentQ]);

  useEffect(() => {
    timerRef.current = setInterval(() => {
      setTimeLeft(t => {
        if (t <= 1) { clearInterval(timerRef.current); submitRef.current(); return 0; }
        return t - 1;
      });
    }, 1000);
    return () => clearInterval(timerRef.current);
  }, []);

  useEffect(() => {
    setStates(prev => {
      if (prev[currentIdx] === S.NOT_VISITED) {
        const next = [...prev]; next[currentIdx] = S.NOT_ANSWERED; return next;
      }
      return prev;
    });
  }, [currentIdx]);

  const handleAnswer = useCallback((optNum) => {
    if (currentQ.type === 'integer') return;
    setAnswers(prev => { const a = [...prev]; a[currentIdx] = optNum; return a; });
    setStates(prev => {
      const s = [...prev];
      s[currentIdx] = (prev[currentIdx] === S.MARKED || prev[currentIdx] === S.MARKED_ANSWERED)
        ? S.MARKED_ANSWERED : S.ANSWERED;
      return s;
    });
  }, [currentIdx, currentQ]);

  const handleIntInput = (val) => {
    const cleaned = val.replace(/[^0-9.\-]/g, '');
    setIntInputs(prev => { const a = [...prev]; a[currentIdx] = cleaned; return a; });
    const isValidNum = cleaned !== '' && cleaned !== '-' && cleaned !== '.' && !Number.isNaN(Number(cleaned));
    if (isValidNum) {
      setAnswers(prev => { const a = [...prev]; a[currentIdx] = Number(cleaned); return a; });
      setStates(prev => {
        const s = [...prev];
        s[currentIdx] = (prev[currentIdx] === S.MARKED || prev[currentIdx] === S.MARKED_ANSWERED)
          ? S.MARKED_ANSWERED : S.ANSWERED;
        return s;
      });
    } else {
      setAnswers(prev => { const a = [...prev]; a[currentIdx] = null; return a; });
      if (states[currentIdx] !== S.MARKED && states[currentIdx] !== S.MARKED_ANSWERED) {
        setStates(prev => { const s = [...prev]; s[currentIdx] = S.NOT_ANSWERED; return s; });
      }
    }
  };

  const handleClear = useCallback(() => {
    setAnswers(prev => { const a = [...prev]; a[currentIdx] = null; return a; });
    setIntInputs(prev => { const a = [...prev]; a[currentIdx] = ''; return a; });
    setStates(prev => {
      const s = [...prev];
      s[currentIdx] = prev[currentIdx] === S.MARKED_ANSWERED ? S.MARKED : S.NOT_ANSWERED;
      return s;
    });
  }, [currentIdx]);

  const goNext = useCallback(() => { if (currentIdx < qs.length - 1) setCurrentIdx(i => i + 1); }, [currentIdx, qs.length]);
  const goPrev = useCallback(() => { if (currentIdx > 0) setCurrentIdx(i => i - 1); }, [currentIdx]);

  const handleMarkReview = useCallback(() => {
    setStates(prev => {
      const s = [...prev];
      s[currentIdx] = answers[currentIdx] !== null ? S.MARKED_ANSWERED : S.MARKED;
      return s;
    });
    goNext();
  }, [answers, currentIdx, goNext]);

  // Keyboard shortcuts
  useEffect(() => {
    const onKey = (e) => {
      if (e.target.tagName === 'INPUT' || e.target.tagName === 'SELECT' || e.target.tagName === 'TEXTAREA') return;
      if (showConfirm) { if (e.key === 'Escape') setShowConfirm(false); return; }
      if (e.key === 'ArrowRight') goNext();
      else if (e.key === 'ArrowLeft') goPrev();
      else if (['1', '2', '3', '4'].includes(e.key) && currentQ.type !== 'integer') handleAnswer(Number(e.key));
      else if (e.key.toLowerCase() === 'm') handleMarkReview();
      else if (e.key.toLowerCase() === 'c') handleClear();
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [showConfirm, currentQ, goNext, goPrev, handleAnswer, handleMarkReview, handleClear]);

  const handleFinalSubmit = useCallback(() => {
    clearInterval(timerRef.current);
    let score = 0, correct = 0, wrong = 0, wrongInt = 0, skipped = 0;
    const rawEntries = qs.map((q, i) => {
      const ans = answers[i];
      const pdfIndex = typeof q._pdfIndex === 'number' ? q._pdfIndex : i;
      if (ans === null) {
        skipped++;
        return { pdfIndex, ans, detail: { qid: q.id, pdfIndex, section: q.section, ans: null, correct: q.correctAnswer, result: 'skipped' } };
      }
      if (q.type === 'integer') {
        if (isNumericalMatch(ans, q.correctAnswer)) {
          score += 4; correct++;
          return { pdfIndex, ans, detail: { qid: q.id, pdfIndex, section: q.section, ans, correct: q.correctAnswer, result: 'correct' } };
        } else {
          wrongInt++;
          return { pdfIndex, ans, detail: { qid: q.id, pdfIndex, section: q.section, ans, correct: q.correctAnswer, result: 'wrong_int' } };
        }
      } else {
        if (ans === q.correctAnswer) {
          score += 4; correct++;
          return { pdfIndex, ans, detail: { qid: q.id, pdfIndex, section: q.section, ans, correct: q.correctAnswer, result: 'correct' } };
        } else {
          score -= 1; wrong++;
          return { pdfIndex, ans, detail: { qid: q.id, pdfIndex, section: q.section, ans, correct: q.correctAnswer, result: 'wrong' } };
        }
      }
    });
    const orderedEntries = test.isRandomized
      ? [...rawEntries].sort((a, b) => a.pdfIndex - b.pdfIndex)
      : rawEntries;
    const result = {
      score, correct, wrong, wrongInt, skipped,
      maxMarks: test.maxMarks || qs.length * 4,
      chapterName: test.chapterName || null,
      selectedChapters: test.selectedChapters || null,
      isRandomized: Boolean(test.isRandomized),
      testName: test.name,
      details: orderedEntries.map(e => e.detail),
      answers: orderedEntries.map(e => e.ans),
      date: new Date().toISOString()
    };
    saveResult(test.id, result, test.parentTestId || null);
    onSubmit(result);
  }, [answers, qs, test.id, test.parentTestId, test.chapterName, test.selectedChapters, test.isRandomized, test.name, test.maxMarks, onSubmit]);

  submitRef.current = handleFinalSubmit;

  const sectionIndices = useMemo(() => {
    const map = {};
    sections.forEach(s => { map[s] = []; });
    qs.forEach((q, i) => {
      if (!map[q.section]) map[q.section] = [];
      map[q.section].push(i);
    });
    return map;
  }, [qs, sections]);

  const statsBySection = useMemo(() => {
    const st = {};
    sections.forEach(sec => {
      const idxs = sectionIndices[sec] || [];
      st[sec] = {
        total: idxs.length,
        done: idxs.filter(i => answers[i] !== null).length,
      };
    });
    return st;
  }, [sections, sectionIndices, answers]);

  const jumpToSection = (sec) => {
    const idxs = sectionIndices[sec] || [];
    if (idxs.length > 0) {
      setActiveSection(sec);
      setCurrentIdx(idxs[0]);
    }
  };

  const answered = answers.filter(a => a !== null).length;
  const marked = states.filter(s => s === S.MARKED || s === S.MARKED_ANSWERED).length;
  const notAnswered = states.filter(s => s === S.NOT_ANSWERED).length;
  const notVisited = states.filter(s => s === S.NOT_VISITED).length;
  const isLastFive = timeLeft <= 300;
  const invertImgs = Boolean(test.supportsChapterFilter);

  return (
    <div style={{ display: 'flex', flexDirection: 'column', height: '100vh', overflow: 'hidden' }}>
      {/* Top bar */}
      <div style={{
        background: 'var(--bg2)', borderBottom: '1px solid var(--border)',
        padding: '0 16px', display: 'flex', alignItems: 'center', justifyContent: 'space-between',
        height: 56, flexShrink: 0, gap: 10
      }}>
        <div style={{ fontWeight: 700, fontSize: '0.92rem', whiteSpace: 'nowrap', overflow: 'hidden', textOverflow: 'ellipsis' }}>
          {test.name}
        </div>
        <div style={{
          display: 'flex', alignItems: 'center', gap: 8,
          background: isLastFive ? '#ef444422' : 'var(--bg3)',
          border: `1px solid ${isLastFive ? 'var(--red)' : 'var(--border)'}`,
          borderRadius: 8, padding: '6px 14px', flexShrink: 0
        }} className={isLastFive ? 'pulse-red' : ''}>
          <span style={{ display: 'inline-flex', color: isLastFive ? 'var(--red)' : 'var(--text3)' }}><IconClock /></span>
          <span className="mono" style={{
            fontWeight: 600, fontSize: '0.96rem',
            color: isLastFive ? 'var(--red)' : 'var(--text)'
          }}>{fmtTime(timeLeft)}</span>
        </div>
        <div style={{ display: 'flex', gap: 8, flexShrink: 0 }}>
          <button
            className="mobile-palette-btn"
            onClick={() => setPaletteOpen(o => !o)}
            aria-label="Toggle palette"
            style={{
              display: 'none', background: 'transparent', border: '1px solid var(--border)',
              borderRadius: 7, padding: '6px 9px', color: 'var(--text2)', alignItems: 'center'
            }}
          ><IconMenu /></button>
          <button onClick={() => setDark(!dark)} aria-label="Toggle theme" style={{
            background: 'transparent', border: '1px solid var(--border)',
            borderRadius: 7, padding: '6px 9px', color: 'var(--text2)', display: 'inline-flex', alignItems: 'center'
          }}>{dark ? <IconSun /> : <IconMoon />}</button>
          <button onClick={() => setShowConfirm(true)} style={{
            background: 'var(--red)', borderRadius: 8, padding: '7px 14px',
            color: '#fff', fontWeight: 700, fontSize: '0.84rem'
          }}>Submit</button>
        </div>
      </div>

      {/* Chapter / Section Navigation (hidden during randomized multi-chapter sessions) */}
      {!test.isRandomized && (
        <ChapterNav
          sections={sections}
          activeSection={activeSection}
          statsBySection={statsBySection}
          onJump={jumpToSection}
        />
      )}

      {/* Main content */}
      <div style={{ flex: 1, display: 'flex', overflow: 'hidden', position: 'relative' }}>
        {/* Question area */}
        <div style={{ flex: 1, overflowY: 'auto', padding: '20px 24px 36px' }}>
          <div key={currentIdx} className="fade-in" style={{ maxWidth: 920, margin: '0 auto' }}>
            {/* Q header */}
            <div style={{ display: 'flex', alignItems: 'center', gap: 8, marginBottom: 14, flexWrap: 'wrap' }}>
              {!test.isRandomized && (
                <div style={{
                  background: getSubjectBg(currentQ.section),
                  border: `1px solid ${getSubjectBorder(currentQ.section)}`,
                  borderRadius: 6, padding: '3px 10px', fontSize: '0.73rem', fontWeight: 600,
                  color: getSubjectColor(currentQ.section)
                }}>{currentQ.section}</div>
              )}
              {test.isRandomized && (
                <div style={{
                  fontSize: '0.72rem', color: 'var(--orange-text)',
                  background: 'rgba(245,158,11,0.12)', border: '1px solid rgba(245,158,11,0.35)',
                  borderRadius: 6, padding: '3px 8px', fontWeight: 600
                }}>Mixed Mode</div>
              )}
              <div style={{
                fontSize: '0.72rem', color: 'var(--text3)',
                background: 'var(--bg3)', borderRadius: 6, padding: '3px 8px'
              }}>{currentQ.type === 'integer' ? 'Numerical Type' : 'Single Correct'}</div>
              {currentQ.tag && (
                <div style={{
                  fontSize: '0.72rem', color: 'var(--text2)',
                  background: 'var(--bg3)', border: '1px solid var(--border2)',
                  borderRadius: 6, padding: '3px 8px'
                }}>{currentQ.tag}</div>
              )}
              <div style={{ fontSize: '0.82rem', color: 'var(--text2)', marginLeft: 'auto' }}>
                Q <strong>{currentIdx + 1}</strong> / {qs.length}
              </div>
            </div>

            {/* Question Card */}
            <div style={{
              background: 'var(--bg2)', border: '1px solid var(--border)',
              borderRadius: 12, padding: '18px 20px', marginBottom: 18
            }}>
              <div style={{ color: 'var(--text3)', fontSize: '0.7rem', marginBottom: 10, fontWeight: 600 }}>
                Q{test.isRandomized ? currentIdx + 1 : currentQ.id}{currentQ.questionImage ? ' · Click image to zoom' : ''}
              </div>
              <QuestionBody q={currentQ} invertForLight={invertImgs} />
            </div>

            {/* MCQ options */}
            {currentQ.type !== 'integer' && (
              <div style={{
                display: 'grid',
                gridTemplateColumns: 'repeat(auto-fit, minmax(220px, 1fr))',
                gap: 10, marginBottom: 20
              }}>
                {[1, 2, 3, 4].map(optNum => {
                  const isSelected = answers[currentIdx] === optNum;
                  const optImg = currentQ.optionImages && currentQ.optionImages[optNum - 1];
                  return (
                    <button
                      key={optNum}
                      onClick={() => handleAnswer(optNum)}
                      style={{
                        minHeight: 52, borderRadius: 'var(--sketch-radius)',
                        background: isSelected ? 'var(--btn-primary)' : 'var(--bg2)',
                        border: `1.5px solid ${isSelected ? 'var(--btn-primary)' : 'var(--border2)'}`,
                        color: isSelected ? 'var(--btn-primary-text)' : 'var(--text)',
                        fontSize: '0.94rem', fontWeight: 600,
                        display: 'flex', alignItems: 'center', gap: 10,
                        padding: '12px 14px', textAlign: 'left',
                        boxShadow: isSelected ? '3px 3px 0px var(--border2)' : '2px 2px 0px var(--border)',
                      }}
                    >
                      <span style={{
                        width: 28, height: 28, borderRadius: 7, flexShrink: 0,
                        background: isSelected ? 'rgba(255,255,255,0.2)' : 'var(--bg3)',
                        display: 'flex', alignItems: 'center', justifyContent: 'center',
                        fontSize: '0.82rem'
                      }}>{getShortOptionBadge(test, optNum)}</span>
                      <span style={{ flex: 1 }}>
                        <LatexText text={getOptionLabel(test, optNum, currentQ)} style={{ fontSize: '0.92rem' }} />
                        {optImg && <QuestionImage src={optImg} alt={`Option ${optNum}`} invertForLight={invertImgs} />}
                      </span>
                    </button>
                  );
                })}
              </div>
            )}

            {/* Numerical input + Authentic NTA On-Screen Numeric Keypad */}
            {currentQ.type === 'integer' && (
              <div style={{
                background: 'var(--bg2)', border: '1px solid var(--border)',
                borderRadius: 12, padding: 18, marginBottom: 20, maxWidth: 360
              }}>
                <div style={{ color: 'var(--text2)', fontSize: '0.84rem', marginBottom: 10, fontWeight: 600 }}>
                  Enter your numerical answer:
                </div>
                <input
                  type="text"
                  inputMode="decimal"
                  value={intInputs[currentIdx]}
                  onChange={e => handleIntInput(e.target.value)}
                  placeholder="Type or use keypad..."
                  style={{
                    background: 'var(--bg3)', border: '1px solid var(--border2)',
                    borderRadius: 8, padding: '11px 16px', color: 'var(--text)',
                    fontSize: '1.25rem', width: '100%', textAlign: 'center',
                    fontFamily: 'JetBrains Mono, monospace', marginBottom: 12
                  }}
                />
                <div style={{ display: 'grid', gridTemplateColumns: 'repeat(3, 1fr)', gap: 6 }}>
                  {['7', '8', '9', '4', '5', '6', '1', '2', '3', '-', '0', '.'].map(key => (
                    <button
                      key={key}
                      onClick={() => handleIntInput((intInputs[currentIdx] || '') + key)}
                      style={{
                        background: 'var(--bg3)', border: '1px solid var(--border2)',
                        borderRadius: 7, padding: '10px 0', color: 'var(--text)',
                        fontSize: '1rem', fontWeight: 700, fontFamily: 'JetBrains Mono, monospace'
                      }}
                    >{key}</button>
                  ))}
                  <button
                    onClick={() => handleIntInput((intInputs[currentIdx] || '').slice(0, -1))}
                    style={{
                      background: 'var(--bg4)', border: '1px solid var(--border2)',
                      borderRadius: 7, padding: '9px 0', color: 'var(--text2)', fontSize: '0.8rem', fontWeight: 600
                    }}
                  >⌫ Backspace</button>
                  <button
                    onClick={() => handleIntInput('')}
                    style={{
                      gridColumn: 'span 2', background: '#ef444422', border: '1px solid #ef444444',
                      borderRadius: 7, padding: '9px 0', color: 'var(--red)', fontSize: '0.8rem', fontWeight: 600
                    }}
                  >Clear All</button>
                </div>
              </div>
            )}

            {/* Authentic NTA JEE Main Action Bar */}
            <div style={{
              background: 'var(--bg2)', border: '1px solid var(--border)',
              borderRadius: 12, padding: '12px 14px',
              display: 'flex', gap: 8, flexWrap: 'wrap', alignItems: 'center'
            }}>
              <button onClick={goNext} disabled={currentIdx === qs.length - 1} style={{
                background: '#16a34a', borderRadius: 8, padding: '10px 18px',
                color: '#fff', fontWeight: 700, fontSize: '0.83rem',
                opacity: currentIdx === qs.length - 1 ? 0.55 : 1
              }}>Save &amp; Next</button>
              <button onClick={handleMarkReview} style={{
                background: answers[currentIdx] !== null ? '#d97706' : '#7c3aed',
                borderRadius: 8, padding: '10px 16px',
                color: '#fff', fontWeight: 700, fontSize: '0.83rem'
              }}>
                {answers[currentIdx] !== null ? 'Save & Mark for Review' : 'Mark for Review & Next'}
              </button>
              <button onClick={handleClear} style={{
                background: 'var(--bg3)', border: '1px solid var(--border2)',
                borderRadius: 8, padding: '10px 14px', color: 'var(--text2)', fontWeight: 600, fontSize: '0.83rem'
              }}>Clear Response</button>
              <div style={{ flex: 1 }} />
              <button onClick={goPrev} disabled={currentIdx === 0} style={{
                background: 'var(--bg3)', border: '1px solid var(--border2)',
                borderRadius: 8, padding: '10px 14px',
                color: currentIdx === 0 ? 'var(--text3)' : 'var(--text2)',
                fontWeight: 600, fontSize: '0.83rem', opacity: currentIdx === 0 ? 0.5 : 1
              }}>&lt;&lt; Back</button>
              <button onClick={goNext} disabled={currentIdx === qs.length - 1} style={{
                background: 'var(--bg3)', border: '1px solid var(--border2)',
                borderRadius: 8, padding: '10px 14px',
                color: currentIdx === qs.length - 1 ? 'var(--text3)' : 'var(--text2)',
                fontWeight: 600, fontSize: '0.83rem', opacity: currentIdx === qs.length - 1 ? 0.5 : 1
              }}>Next &gt;&gt;</button>
            </div>
          </div>
        </div>

        {/* Right palette (collapsible chapter accordion) */}
        {paletteOpen && (
          <div className="cbt-sidebar" style={{
            width: 260, borderLeft: '1px solid var(--border)',
            background: 'var(--bg2)', overflowY: 'auto', flexShrink: 0
          }}>
            <div style={{ padding: '14px' }}>
              <div style={{
                background: 'var(--bg3)', borderRadius: 10, padding: 10, marginBottom: 12,
                display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 8
              }}>
                {[
                  { state: S.NOT_VISITED, label: 'Not Visited', val: notVisited },
                  { state: S.NOT_ANSWERED, label: 'Not Ans.', val: notAnswered },
                  { state: S.ANSWERED, label: 'Answered', val: answered },
                  { state: S.MARKED, label: 'Marked', val: marked },
                ].map(item => (
                  <div key={item.label} style={{ display: 'flex', alignItems: 'center', gap: 7 }}>
                    <div style={{ ...bubbleStyle(item.state, false), width: 28, height: 26, fontSize: '0.7rem', cursor: 'default' }}>
                      {item.val}
                    </div>
                    <span style={{ fontSize: '0.64rem', color: 'var(--text2)', lineHeight: 1.2 }}>{item.label}</span>
                  </div>
                ))}
              </div>

              {test.isRandomized ? (
                <div style={{ display: 'flex', flexWrap: 'wrap', gap: 5, padding: '4px 2px' }}>
                  {qs.map((_, globalIdx) => (
                    <div
                      key={globalIdx}
                      style={bubbleStyle(states[globalIdx], globalIdx === currentIdx)}
                      onClick={() => setCurrentIdx(globalIdx)}
                    >
                      {globalIdx + 1}
                    </div>
                  ))}
                </div>
              ) : (
                <>
                  {sections.length > 4 && (
                    <button onClick={() => setExpandAll(e => !e)} style={{
                      width: '100%', padding: '6px 10px', marginBottom: 10, borderRadius: 6,
                      background: 'var(--bg3)', border: '1px solid var(--border)',
                      color: 'var(--text2)', fontSize: '0.72rem', fontWeight: 600
                    }}>
                      {expandAll ? 'Collapse Inactive Chapters' : 'Expand All Chapters'}
                    </button>
                  )}

                  {sections.map((sec, sIdx) => {
                    const idxs = sectionIndices[sec] || [];
                    const isOpen = expandAll || sec === activeSection;
                    const st = statsBySection[sec] || { done: 0, total: 0 };
                    const col = getSubjectColor(sec);
                    return (
                      <div key={sec} style={{ marginBottom: 10 }}>
                        <button
                          onClick={() => jumpToSection(sec)}
                          style={{
                            width: '100%', textAlign: 'left', padding: '6px 8px', borderRadius: 6,
                            background: sec === activeSection ? 'var(--bg3)' : 'transparent',
                            display: 'flex', justifyContent: 'space-between', alignItems: 'center',
                            fontSize: '0.72rem', fontWeight: 700, color: col
                          }}
                        >
                          <span style={{ overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>
                            {sections.length > 4 ? `${sIdx + 1}. ` : ''}{sec}
                          </span>
                          <span style={{ fontSize: '0.68rem', opacity: 0.85, flexShrink: 0, marginLeft: 6 }}>
                            {st.done}/{st.total}
                          </span>
                        </button>
                        {isOpen && (
                          <div style={{ display: 'flex', flexWrap: 'wrap', gap: 5, padding: '8px 2px 4px' }}>
                            {idxs.map(globalIdx => (
                              <div
                                key={globalIdx}
                                style={bubbleStyle(states[globalIdx], globalIdx === currentIdx)}
                                onClick={() => { setCurrentIdx(globalIdx); setActiveSection(sec); }}
                              >
                                {qs[globalIdx].id}
                              </div>
                            ))}
                          </div>
                        )}
                      </div>
                    );
                  })}
                </>
              )}
            </div>
          </div>
        )}
      </div>

      {/* Confirm dialog */}
      {showConfirm && (
        <div style={{
          position: 'fixed', inset: 0, background: 'rgba(0,0,0,0.7)',
          display: 'flex', alignItems: 'center', justifyContent: 'center', zIndex: 1000
        }} onClick={() => setShowConfirm(false)}>
          <div className="slide-up" style={{
            background: 'var(--bg2)', border: '1px solid var(--border)',
            borderRadius: 16, padding: 28, maxWidth: 440, width: '92%'
          }} onClick={e => e.stopPropagation()}>
            <div style={{ fontWeight: 800, fontSize: '1.25rem', marginBottom: 6 }}>Submit Test?</div>
            <div style={{ color: 'var(--text3)', marginBottom: 20, fontSize: '0.88rem' }}>
              Time remaining: <strong style={{ color: 'var(--orange)' }}>{fmtTime(timeLeft)}</strong>
            </div>
            <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 10, marginBottom: 22 }}>
              {[
                { label: 'Answered', val: answered, color: 'var(--green)', bg: '#22c55e22' },
                { label: 'Not Answered', val: notAnswered, color: 'var(--red)', bg: '#ef444422' },
                { label: 'Marked', val: marked, color: 'var(--purple)', bg: '#a855f722' },
                { label: 'Not Visited', val: notVisited, color: 'var(--grey)', bg: '#47556922' },
              ].map(item => (
                <div key={item.label} style={{ background: item.bg, borderRadius: 10, padding: '12px', textAlign: 'center' }}>
                  <div style={{ fontSize: '1.5rem', fontWeight: 800, color: item.color }}>{item.val}</div>
                  <div style={{ fontSize: '0.74rem', color: 'var(--text2)', marginTop: 2 }}>{item.label}</div>
                </div>
              ))}
            </div>
            <div style={{ display: 'flex', gap: 10 }}>
              <button onClick={() => setShowConfirm(false)} style={{
                flex: 1, padding: '12px', borderRadius: 10, fontWeight: 600,
                background: 'var(--bg3)', border: '1px solid var(--border2)', color: 'var(--text2)'
              }}>Continue Test</button>
              <button onClick={handleFinalSubmit} style={{
                flex: 1, padding: '12px', borderRadius: 10, fontWeight: 700,
                background: 'var(--red)', color: '#fff'
              }}>Submit Now</button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}

// ═══════════════════════════════════════════════════════════════
//  SCREEN: RESULTS
// ═══════════════════════════════════════════════════════════════
function ResultsScreen({ test, result, dark, setDark, onHome, onRetry, reviewMode }) {
  // Always display questions in original PDF order when the session was randomized
  const qs = useMemo(() => {
    if (test.isRandomized || result.isRandomized) {
      return [...test.questions].sort((a, b) => (a._pdfIndex ?? 0) - (b._pdfIndex ?? 0));
    }
    return test.questions;
  }, [test.questions, test.isRandomized, result.isRandomized]);
  const sections = useMemo(
    () => test.subjects && test.subjects.length ? test.subjects : [...new Set(qs.map(q => q.section))],
    [test.subjects, qs]
  );
  const [filterSection, setFilterSection] = useState('All');
  const [statusFilter, setStatusFilter] = useState('All');

  const maxMarks = result.maxMarks || test.maxMarks || qs.length * 4;
  const pct = maxMarks > 0 ? Math.round((result.score / maxMarks) * 100) : 0;
  const wrongTotal = (result.wrong || 0) + (result.wrongInt || 0);
  const invertImgs = Boolean(test.supportsChapterFilter);

  const filteredQs = useMemo(() => {
    return qs.map((q, idx) => ({ q, det: result.details[idx] })).filter(({ q, det }) => {
      if (!det) return false;
      if (filterSection !== 'All' && q.section !== filterSection) return false;
      if (statusFilter === 'Correct' && det.result !== 'correct') return false;
      if (statusFilter === 'Wrong' && det.result !== 'wrong' && det.result !== 'wrong_int') return false;
      if (statusFilter === 'Skipped' && det.result !== 'skipped') return false;
      return true;
    });
  }, [qs, result.details, filterSection, statusFilter]);

  return (
    <div style={{ minHeight: '100vh' }}>
      <div style={{
        background: 'var(--bg2)', borderBottom: '1px solid var(--border)',
        padding: '0 24px', display: 'flex', alignItems: 'center', justifyContent: 'space-between',
        height: 60, position: 'sticky', top: 0, zIndex: 50
      }}>
        <button onClick={onHome} style={{
          background: 'var(--bg3)', border: '1px solid var(--border2)', borderRadius: 8,
          padding: '7px 14px', color: 'var(--text)', fontSize: '0.85rem', fontWeight: 500
        }}>← Home</button>
        <div style={{ fontWeight: 700, fontSize: '0.94rem', color: 'var(--text)' }}>Results — {test.name}</div>
        <button onClick={() => setDark(!dark)} aria-label="Toggle theme" style={{
          background: 'transparent', border: '1px solid var(--border2)', borderRadius: 7,
          padding: '6px 10px', color: 'var(--text)', display: 'inline-flex', alignItems: 'center'
        }}>{dark ? <IconSun /> : <IconMoon />}</button>
      </div>

      <div style={{ maxWidth: 960, margin: '0 auto', padding: '28px 20px 48px' }}>
        <div className="slide-up" style={{
          background: 'linear-gradient(135deg, var(--bg2), var(--bg3))',
          border: '1px solid var(--border2)', borderRadius: 20, padding: 28,
          marginBottom: 24, textAlign: 'center'
        }}>
          <div style={{ fontSize: '0.84rem', fontWeight: 600, color: 'var(--text2)', marginBottom: 6 }}>Your Score</div>
          <div style={{
            fontSize: '3.6rem', fontWeight: 900, letterSpacing: '-0.04em',
            color: pct >= 60 ? 'var(--green-text)' : pct >= 35 ? 'var(--orange-text)' : 'var(--red-text)',
            lineHeight: 1
          }}>{result.score}</div>
          <div style={{ fontSize: '1.1rem', color: 'var(--text)', marginBottom: 20, fontWeight: 500 }}>
            out of {maxMarks} ({pct}%)
          </div>
          <div style={{ display: 'flex', gap: 12, justifyContent: 'center', flexWrap: 'wrap' }}>
            {[
              { label: 'Correct', val: result.correct, color: 'var(--green-text)', bg: 'rgba(34,197,94,0.14)', border: 'var(--green)' },
              { label: 'Wrong', val: wrongTotal, color: 'var(--red-text)', bg: 'rgba(239,68,68,0.14)', border: 'var(--red)' },
              { label: 'Skipped', val: result.skipped, color: 'var(--text)', bg: 'var(--bg4)', border: 'var(--border2)' },
            ].map(item => (
              <div key={item.label} style={{ background: item.bg, border: `1px solid ${item.border}`, borderRadius: 12, padding: '14px 24px', minWidth: 96 }}>
                <div style={{ fontSize: '1.8rem', fontWeight: 800, color: item.color }}>{item.val}</div>
                <div style={{ fontSize: '0.8rem', fontWeight: 600, color: 'var(--text2)', marginTop: 2 }}>{item.label}</div>
              </div>
            ))}
          </div>
          {reviewMode && (
            <div style={{
              background: 'var(--bg4)', border: '1px solid var(--border2)',
              borderRadius: 10, padding: '9px 16px', marginTop: 14,
              fontSize: '0.82rem', fontWeight: 500, color: 'var(--text)'
            }}>
              📋 Reviewing a past attempt
            </div>
          )}
          <div style={{ display: 'flex', gap: 10, marginTop: 16, justifyContent: 'center' }}>
            {!reviewMode && (
              <button onClick={onRetry} style={{
                padding: '10px 22px', borderRadius: 10, fontWeight: 600,
                background: 'var(--btn-primary)', color: 'var(--btn-primary-text)', fontSize: '0.88rem'
              }}>Retry Test</button>
            )}
            <button onClick={onHome} style={{
              padding: '10px 22px', borderRadius: 10, fontWeight: 600,
              background: reviewMode ? 'var(--btn-primary)' : 'var(--bg4)',
              border: reviewMode ? 'none' : '1px solid var(--border2)',
              color: reviewMode ? 'var(--btn-primary-text)' : 'var(--text)', fontSize: '0.88rem'
            }}>Back to Home</button>
          </div>
        </div>

        {/* Section-wise breakdown */}
        <div style={{
          display: 'grid',
          gridTemplateColumns: 'repeat(auto-fill, minmax(175px, 1fr))',
          gap: 10, marginBottom: 28
        }}>
          {sections.map(sec => {
            const secDetails = result.details.filter((_, i) => qs[i].section === sec);
            const secCorrect = secDetails.filter(d => d.result === 'correct').length;
            const secWrongMcq = secDetails.filter(d => d.result === 'wrong').length;
            const secScore = secCorrect * 4 - secWrongMcq;
            return (
              <div key={sec} style={{
                background: 'var(--bg2)', border: '1px solid var(--border2)',
                borderRadius: 10, padding: '12px 14px', textAlign: 'center', cursor: 'pointer'
              }} onClick={() => setFilterSection(sec === filterSection ? 'All' : sec)}>
                <div style={{ fontSize: '0.72rem', fontWeight: 700, color: 'var(--text)', marginBottom: 4, whiteSpace: 'nowrap', overflow: 'hidden', textOverflow: 'ellipsis' }}>
                  {sec}
                </div>
                <div style={{ fontSize: '1.35rem', fontWeight: 800, color: 'var(--text)' }}>{secScore}</div>
                <div style={{ fontSize: '0.72rem', color: 'var(--text2)' }}>{secCorrect}/{secDetails.length} correct</div>
              </div>
            );
          })}
        </div>

        {/* Filters */}
        <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 10, flexWrap: 'wrap', marginBottom: 14 }}>
          <div style={{ fontWeight: 700, fontSize: '1.05rem', color: 'var(--text)' }}>
            Question Analysis ({filteredQs.length})
            {(test.isRandomized || result.isRandomized) && (
              <span style={{
                marginLeft: 8, fontSize: '0.72rem', fontWeight: 600,
                color: 'var(--text3)', background: 'var(--bg3)', border: '1px solid var(--border)',
                borderRadius: 6, padding: '2px 8px', verticalAlign: 'middle'
              }}>Sorted in PDF order</span>
            )}
          </div>
          <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap', alignItems: 'center' }}>
            {['All', 'Correct', 'Wrong', 'Skipped'].map(s => (
              <button key={s} onClick={() => setStatusFilter(s)} style={{
                padding: '6px 12px', borderRadius: 6, fontSize: '0.78rem', fontWeight: 600,
                background: statusFilter === s ? 'var(--btn-primary)' : 'var(--bg3)',
                color: statusFilter === s ? 'var(--btn-primary-text)' : 'var(--text)',
                border: `1px solid ${statusFilter === s ? 'var(--btn-primary)' : 'var(--border2)'}`
              }}>{s}</button>
            ))}
            {sections.length > 1 && (
              <select
                value={filterSection}
                onChange={e => setFilterSection(e.target.value)}
                style={{
                  background: 'var(--bg3)', color: 'var(--text)', border: '1px solid var(--border2)',
                  borderRadius: 6, padding: '6px 10px', fontSize: '0.76rem', maxWidth: 220
                }}
              >
                <option value="All">All Chapters</option>
                {sections.map(s => <option key={s} value={s}>{s}</option>)}
              </select>
            )}
          </div>
        </div>

        {filteredQs.map(({ q, det }) => {
          const isCorrect = det.result === 'correct';
          const isWrong = det.result === 'wrong' || det.result === 'wrong_int';
          return (
            <div key={q._pdfIndex ?? `${q.section}-${q.id}`} className="fade-in" style={{
              background: 'var(--bg2)',
              border: `1px solid ${isCorrect ? 'var(--green)' : isWrong ? 'var(--red)' : 'var(--border)'}`,
              borderRadius: 12, marginBottom: 12, overflow: 'hidden'
            }}>
              <div style={{ padding: '14px 18px' }}>
                <div style={{ display: 'flex', alignItems: 'center', gap: 10, marginBottom: 12, flexWrap: 'wrap' }}>
                  <div style={{
                    width: 28, height: 28, borderRadius: '50%',
                    background: isCorrect ? 'var(--green)' : isWrong ? 'var(--red)' : 'var(--grey)',
                    display: 'flex', alignItems: 'center', justifyContent: 'center',
                    fontSize: '0.8rem', fontWeight: 700, color: '#fff', flexShrink: 0
                  }}>{isCorrect ? '✓' : isWrong ? '✗' : '−'}</div>
                  <div style={{ fontWeight: 700, fontSize: '0.94rem', color: 'var(--text)' }}>Q{q.id}</div>
                  <div style={{
                    fontSize: '0.72rem', fontWeight: 700, padding: '2px 8px', borderRadius: 12,
                    background: isCorrect ? 'rgba(34,197,94,0.16)' : det.result === 'wrong' ? 'rgba(239,68,68,0.16)' : 'var(--bg4)',
                    color: isCorrect ? 'var(--green-text)' : det.result === 'wrong' ? 'var(--red-text)' : 'var(--text2)'
                  }}>{isCorrect ? '+4' : det.result === 'wrong' ? '−1' : '0'}</div>
                  {q.tag && <span style={{ fontSize: '0.72rem', color: 'var(--text2)', fontWeight: 500 }}>{q.tag}</span>}
                  <div style={{ marginLeft: 'auto', fontSize: '0.74rem', color: 'var(--text2)' }}>
                    {q.type === 'integer' ? 'Numerical' : 'MCQ'} · {q.section}
                  </div>
                </div>

                <div style={{ marginBottom: 12 }}>
                  <QuestionBody q={q} invertForLight={invertImgs} />
                </div>

                <div style={{ display: 'flex', gap: 10, flexWrap: 'wrap', fontSize: '0.85rem' }}>
                  <div style={{
                    background: 'rgba(34,197,94,0.14)', border: '1px solid var(--green)',
                    borderRadius: 8, padding: '6px 14px', color: 'var(--green-text)'
                  }}>
                    Correct: <strong>{q.type === 'integer' ? q.correctAnswer : getOptionLabel(test, q.correctAnswer, q)}</strong>
                  </div>
                  {det.ans !== null ? (
                    <div style={{
                      background: isCorrect ? 'rgba(34,197,94,0.14)' : 'rgba(239,68,68,0.14)',
                      border: `1px solid ${isCorrect ? 'var(--green)' : 'var(--red)'}`,
                      borderRadius: 8, padding: '6px 14px',
                      color: isCorrect ? 'var(--green-text)' : 'var(--red-text)'
                    }}>
                      Your answer: <strong>{q.type === 'integer' ? det.ans : getOptionLabel(test, det.ans, q)}</strong>
                    </div>
                  ) : (
                    <div style={{
                      background: 'var(--bg4)', border: '1px solid var(--border2)',
                      borderRadius: 8, padding: '6px 14px', color: 'var(--text2)', fontWeight: 500
                    }}>Not attempted</div>
                  )}
                </div>

                {q.solutionImage ? (
                  <div style={{ marginTop: 12, paddingTop: 12, borderTop: '1px solid var(--border)' }}>
                    <QuestionImage src={q.solutionImage} alt={`Solution ${q.id}`} />
                  </div>
                ) : null}
              </div>
            </div>
          );
        })}
      </div>
    </div>
  );
}

// ═══════════════════════════════════════════════════════════════
//  SCREEN: PRACTICE MODE (with interactive check + persistence)
// ═══════════════════════════════════════════════════════════════
function PracticeScreen({ test, dark, setDark, onBack, onSubmit }) {
  const qs = test.questions;
  const sections = useMemo(
    () => test.subjects && test.subjects.length ? test.subjects : [...new Set(qs.map(q => q.section))],
    [test.subjects, qs]
  );

  const saved = useMemo(() => (test.isRandomized ? null : loadPracticeState(test.id)), [test.id, test.isRandomized]);
  const [currentIdx, setCurrentIdx] = useState(() => {
    const idx = saved?.lastIdx || 0;
    return idx >= 0 && idx < qs.length ? idx : 0;
  });
  const [attempted, setAttempted] = useState(() => new Set(saved?.attempted || []));
  const [selectedOpts, setSelectedOpts] = useState(() => saved?.selectedOpts || {});
  const [revealed, setRevealed] = useState(() => new Set(saved?.revealed || []));
  const [intInputs, setIntInputs] = useState(() => saved?.intInputs || {});
  const [activeSection, setActiveSection] = useState(qs[currentIdx]?.section || sections[0]);
  const [paletteOpen, setPaletteOpen] = useState(true);
  const [expandAll, setExpandAll] = useState(sections.length <= 4);
  const [showFinish, setShowFinish] = useState(false);

  const currentQ = qs[currentIdx];
  useImagePreloader(qs, currentIdx, 5);
  const isRevealed = revealed.has(currentIdx);
  const selectedOpt = selectedOpts[currentIdx] ?? null;
  const intVal = intInputs[currentIdx] ?? '';
  const invertImgs = Boolean(test.supportsChapterFilter);

  useEffect(() => {
    if (currentQ && currentQ.section && currentQ.section !== activeSection) {
      setActiveSection(currentQ.section);
    }
  }, [currentQ]);

  useEffect(() => {
    if (test.isRandomized) return;
    savePracticeState(test.id, {
      lastIdx: currentIdx,
      attempted: Array.from(attempted),
      selectedOpts,
      intInputs,
      revealed: Array.from(revealed),
    });
  }, [test.id, test.isRandomized, currentIdx, attempted, selectedOpts, intInputs, revealed]);

  const goTo = useCallback((idx) => {
    if (idx < 0 || idx >= qs.length) return;
    setCurrentIdx(idx);
  }, [qs.length]);

  const handleReveal = useCallback(() => {
    setAttempted(prev => { const s = new Set(prev); s.add(currentIdx); return s; });
    setRevealed(prev => { const s = new Set(prev); s.add(currentIdx); return s; });
  }, [currentIdx]);

  const handlePickOpt = (optNum) => {
    setSelectedOpts(prev => ({ ...prev, [currentIdx]: optNum }));
  };

  const handleIntChange = (val) => {
    const cleaned = val.replace(/[^0-9.\-]/g, '');
    setIntInputs(prev => ({ ...prev, [currentIdx]: cleaned }));
  };

  useEffect(() => {
    const onKey = (e) => {
      if (e.key === 'Escape' && showFinish) { setShowFinish(false); return; }
      if (showFinish) return;
      if (e.target.tagName === 'INPUT' || e.target.tagName === 'SELECT' || e.target.tagName === 'TEXTAREA') return;
      if (e.key === 'ArrowRight') goTo(currentIdx + 1);
      else if (e.key === 'ArrowLeft') goTo(currentIdx - 1);
      else if (['1', '2', '3', '4'].includes(e.key) && currentQ.type !== 'integer' && !currentQ.answerText) handlePickOpt(Number(e.key));
      else if (e.key === 'Enter') handleReveal();
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [currentIdx, currentQ, goTo, handleReveal, showFinish]);

  const computePracticeSummary = useCallback(() => {
    let score = 0, correct = 0, wrong = 0, wrongInt = 0, skipped = 0;
    const rawEntries = qs.map((q, i) => {
      const pdfIndex = typeof q._pdfIndex === 'number' ? q._pdfIndex : i;
      if (q.answerText) {
        skipped++;
        return { pdfIndex, ans: null, detail: { qid: q.id, pdfIndex, section: q.section, ans: null, result: 'skipped' } };
      }
      if (q.type === 'integer') {
        const raw = intInputs[i] ?? '';
        const trimmed = String(raw).trim();
        if (trimmed === '') {
          skipped++;
          return { pdfIndex, ans: null, detail: { qid: q.id, pdfIndex, section: q.section, ans: null, result: 'skipped' } };
        }
        if (isNumericalMatch(trimmed, q.correctAnswer)) {
          score += 4;
          correct++;
          return { pdfIndex, ans: trimmed, detail: { qid: q.id, pdfIndex, section: q.section, ans: trimmed, result: 'correct' } };
        }
        wrongInt++;
        return { pdfIndex, ans: trimmed, detail: { qid: q.id, pdfIndex, section: q.section, ans: trimmed, result: 'wrong_int' } };
      }
      const opt = selectedOpts[i] ?? null;
      if (opt === null || typeof q.correctAnswer !== 'number') {
        skipped++;
        return { pdfIndex, ans: opt, detail: { qid: q.id, pdfIndex, section: q.section, ans: opt, result: 'skipped' } };
      }
      if (opt === q.correctAnswer) {
        score += 4;
        correct++;
        return { pdfIndex, ans: opt, detail: { qid: q.id, pdfIndex, section: q.section, ans: opt, result: 'correct' } };
      }
      score -= 1;
      wrong++;
      return { pdfIndex, ans: opt, detail: { qid: q.id, pdfIndex, section: q.section, ans: opt, result: 'wrong' } };
    });
    const orderedEntries = test.isRandomized
      ? [...rawEntries].sort((a, b) => a.pdfIndex - b.pdfIndex)
      : rawEntries;
    return {
      score, correct, wrong, wrongInt, skipped,
      maxMarks: test.maxMarks || qs.length * 4,
      details: orderedEntries.map(e => e.detail),
      answers: orderedEntries.map(e => e.ans),
      mode: 'practice',
      chapterName: test.chapterName || null,
      selectedChapters: test.selectedChapters || null,
      isRandomized: Boolean(test.isRandomized),
      testName: test.name,
      date: new Date().toISOString()
    };
  }, [qs, intInputs, selectedOpts, test.maxMarks, test.chapterName, test.selectedChapters, test.isRandomized, test.name]);

  const practiceStats = useMemo(() => {
    let correct = 0, wrong = 0, wrongInt = 0, answered = 0;
    qs.forEach((q, i) => {
      if (q.answerText) return;
      if (q.type === 'integer') {
        const raw = String(intInputs[i] ?? '').trim();
        if (raw === '') return;
        answered++;
        if (isNumericalMatch(raw, q.correctAnswer)) correct++;
        else wrongInt++;
      } else {
        const opt = selectedOpts[i] ?? null;
        if (opt === null || typeof q.correctAnswer !== 'number') return;
        answered++;
        if (opt === q.correctAnswer) correct++;
        else wrong++;
      }
    });
    return {
      answered,
      correct,
      wrong: wrong + wrongInt,
      unanswered: Math.max(0, qs.length - answered),
    };
  }, [qs, intInputs, selectedOpts]);

  const handleSaveAndSubmit = () => {
    const result = computePracticeSummary();
    saveResult(test.id, result, test.parentTestId || null);
    setShowFinish(false);
    if (onSubmit) onSubmit(result);
  };

  const handleResetProgress = () => {
    try { localStorage.removeItem(`jee_practice_${test.id}`); } catch { }
    setCurrentIdx(0);
    setAttempted(new Set());
    setSelectedOpts({});
    setRevealed(new Set());
    setIntInputs({});
    setShowFinish(false);
  };

  const sectionIndices = useMemo(() => {
    const map = {};
    sections.forEach(s => { map[s] = []; });
    qs.forEach((q, i) => {
      if (!map[q.section]) map[q.section] = [];
      map[q.section].push(i);
    });
    return map;
  }, [qs, sections]);

  const statsBySection = useMemo(() => {
    const st = {};
    sections.forEach(sec => {
      const idxs = sectionIndices[sec] || [];
      st[sec] = {
        total: idxs.length,
        done: idxs.filter(i => attempted.has(i)).length,
      };
    });
    return st;
  }, [sections, sectionIndices, attempted]);

  const jumpToSection = (sec) => {
    const idxs = sectionIndices[sec] || [];
    if (idxs.length > 0) {
      setActiveSection(sec);
      setCurrentIdx(idxs[0]);
    }
  };

  const pct = qs.length > 0 ? Math.round((attempted.size / qs.length) * 100) : 0;

  const isAnswerCorrect = (() => {
    if (!isRevealed) return null;
    if (currentQ.type === 'integer') {
      if (intVal === '') return null;
      return isNumericalMatch(intVal, currentQ.correctAnswer);
    }
    if (typeof currentQ.correctAnswer === 'number' && selectedOpt !== null) {
      return selectedOpt === currentQ.correctAnswer;
    }
    return null;
  })();

  return (
    <div style={{ display: 'flex', flexDirection: 'column', height: '100vh', overflow: 'hidden' }}>
      {/* Header */}
      <div style={{
        background: 'var(--bg2)', borderBottom: '1px solid var(--border)',
        padding: '0 16px', display: 'flex', alignItems: 'center', justifyContent: 'space-between',
        height: 56, flexShrink: 0, gap: 10
      }}>
        <button onClick={onBack} style={{
          background: 'var(--bg3)', border: '1px solid var(--border)', borderRadius: 8,
          padding: '7px 14px', color: 'var(--text2)', fontSize: '0.84rem', flexShrink: 0
        }}>← Back</button>
        <div style={{ fontWeight: 700, fontSize: '0.92rem', whiteSpace: 'nowrap', overflow: 'hidden', textOverflow: 'ellipsis' }}>
          {test.name} — Practice
        </div>
        <div style={{ display: 'flex', gap: 8, flexShrink: 0, alignItems: 'center' }}>
          <button
            onClick={() => setShowFinish(true)}
            style={{
              background: 'var(--btn-primary)', color: 'var(--btn-primary-text)',
              borderRadius: 8, padding: '7px 14px', fontSize: '0.82rem', fontWeight: 600
            }}
          >Finish &amp; Save</button>
          <button
            className="mobile-palette-btn"
            aria-label="Toggle palette"
            onClick={() => setPaletteOpen(o => !o)}
            style={{
              display: 'none', background: 'var(--bg3)', border: '1px solid var(--border)',
              borderRadius: 8, padding: '7px 10px', color: 'var(--text2)',
              alignItems: 'center', justifyContent: 'center'
            }}
          ><IconMenu /></button>
          <button onClick={() => setDark(!dark)} aria-label="Toggle theme" style={{
            background: 'var(--bg3)', border: '1px solid var(--border)', borderRadius: 8,
            padding: '7px 10px', color: 'var(--text2)', display: 'inline-flex', alignItems: 'center'
          }}>{dark ? <IconSun /> : <IconMoon />}</button>
        </div>
      </div>

      {/* Progress bar */}
      <div style={{ height: 4, background: 'var(--bg3)', flexShrink: 0 }}>
        <div style={{ height: '100%', width: `${pct}%`, background: 'var(--accent)', transition: 'width 0.3s' }} />
      </div>

      {/* Chapter nav (hidden during randomized multi-chapter sessions) */}
      {!test.isRandomized && (
        <ChapterNav
          sections={sections}
          activeSection={activeSection}
          statsBySection={statsBySection}
          onJump={jumpToSection}
        />
      )}

      {/* Main layout */}
      <div style={{ flex: 1, display: 'flex', overflow: 'hidden', position: 'relative' }}>
        <div style={{ flex: 1, overflowY: 'auto', padding: '20px 24px 36px' }}>
          <div key={currentIdx} className="fade-in" style={{ maxWidth: 920, margin: '0 auto' }}>
            {/* Header */}
            <div style={{ display: 'flex', alignItems: 'center', gap: 8, marginBottom: 14, flexWrap: 'wrap' }}>
              {!test.isRandomized && (
                <div style={{
                  background: getSubjectBg(currentQ.section),
                  border: `1px solid ${getSubjectBorder(currentQ.section)}`,
                  borderRadius: 6, padding: '3px 10px', fontSize: '0.73rem', fontWeight: 600,
                  color: getSubjectColor(currentQ.section)
                }}>{currentQ.section}</div>
              )}
              {test.isRandomized && (
                <div style={{
                  fontSize: '0.72rem', color: 'var(--orange-text)',
                  background: 'rgba(245,158,11,0.12)', border: '1px solid rgba(245,158,11,0.35)',
                  borderRadius: 6, padding: '3px 8px', fontWeight: 600
                }}>Mixed Mode</div>
              )}
              <div style={{ fontSize: '0.72rem', color: 'var(--text3)', background: 'var(--bg3)', borderRadius: 6, padding: '3px 8px' }}>
                {currentQ.type === 'integer' ? 'Numerical Type' : 'Single Correct'}
              </div>
              {currentQ.tag && (
                <div style={{
                  fontSize: '0.72rem', color: 'var(--text2)',
                  background: 'var(--bg3)', border: '1px solid var(--border2)',
                  borderRadius: 6, padding: '3px 8px'
                }}>{currentQ.tag}</div>
              )}
              <div style={{ marginLeft: 'auto', fontSize: '0.82rem', color: 'var(--text2)' }}>
                Q <strong>{currentIdx + 1}</strong> / {qs.length}
              </div>
            </div>

            {/* Question Card */}
            <div style={{ background: 'var(--bg2)', border: '1px solid var(--border)', borderRadius: 12, padding: '18px 20px', marginBottom: 18 }}>
              <div style={{ color: 'var(--text3)', fontSize: '0.7rem', marginBottom: 10, fontWeight: 600 }}>
                Q{test.isRandomized ? currentIdx + 1 : currentQ.id}{currentQ.questionImage ? ' · Click image to zoom' : ''}
              </div>
              <QuestionBody q={currentQ} invertForLight={invertImgs} />
            </div>

            {/* Interactive attempt controls (when answer is numeric/1–4) */}
            {!currentQ.answerText && typeof currentQ.correctAnswer === 'number' && currentQ.type !== 'integer' && (
              <div style={{
                display: 'grid',
                gridTemplateColumns: 'repeat(auto-fit, minmax(220px, 1fr))',
                gap: 10, marginBottom: 18
              }}>
                {[1, 2, 3, 4].map(optNum => {
                  const isSel = selectedOpt === optNum;
                  const isRight = isRevealed && currentQ.correctAnswer === optNum;
                  const isWrongSel = isRevealed && isSel && currentQ.correctAnswer !== optNum;
                  const bg = isRight ? '#22c55e22' : isWrongSel ? '#ef444422' : isSel ? 'var(--btn-primary)' : 'var(--bg2)';
                  const border = isRight ? 'var(--green)' : isWrongSel ? 'var(--red)' : isSel ? 'var(--btn-primary)' : 'var(--border2)';
                  const color = isRight ? 'var(--green)' : isWrongSel ? 'var(--red)' : isSel ? 'var(--btn-primary-text)' : 'var(--text)';
                  return (
                    <button
                      key={optNum}
                      onClick={() => handlePickOpt(optNum)}
                      style={{
                        minHeight: 50, borderRadius: 10, background: bg,
                        border: `2px solid ${border}`, color,
                        fontSize: '0.93rem', fontWeight: 700,
                        display: 'flex', alignItems: 'center', gap: 10, padding: '10px 14px', textAlign: 'left'
                      }}
                    >
                      <span style={{
                        width: 28, height: 28, borderRadius: 7, flexShrink: 0,
                        background: isSel && !isRevealed ? 'rgba(255,255,255,0.2)' : 'var(--bg3)',
                        display: 'flex', alignItems: 'center', justifyContent: 'center', fontSize: '0.82rem'
                      }}>{getShortOptionBadge(test, optNum)}</span>
                      <span style={{ flex: 1 }}>
                        <LatexText text={getOptionLabel(test, optNum, currentQ)} style={{ fontSize: '0.9rem' }} />
                      </span>
                    </button>
                  );
                })}
              </div>
            )}

            {currentQ.type === 'integer' && (
              <div style={{
                background: 'var(--bg2)', border: '1px solid var(--border)',
                borderRadius: 12, padding: 16, marginBottom: 18, display: 'flex', alignItems: 'center', gap: 12, flexWrap: 'wrap'
              }}>
                <span style={{ color: 'var(--text2)', fontSize: '0.85rem' }}>Your answer:</span>
                <input
                  type="text" inputMode="decimal" value={intVal}
                  onChange={e => handleIntChange(e.target.value)}
                  placeholder="Enter value..."
                  style={{
                    background: 'var(--bg3)', border: '1px solid var(--border2)',
                    borderRadius: 8, padding: '10px 16px', color: 'var(--text)',
                    fontSize: '1.15rem', width: 180, textAlign: 'center',
                    fontFamily: 'JetBrains Mono, monospace'
                  }}
                />
              </div>
            )}

            {/* Show/Check Answer button */}
            {!isRevealed && (
              <button onClick={handleReveal} style={{
                padding: '11px 22px', borderRadius: 8, fontWeight: 600, fontSize: '0.88rem',
                background: 'var(--btn-primary)', color: 'var(--btn-primary-text)', marginBottom: 18
              }}>
                {selectedOpt !== null || intVal !== '' ? 'Check Answer →' : 'Show Answer →'}
              </button>
            )}

            {/* Answer & optional Solution Image panel (hides solution image area completely if empty!) */}
            {isRevealed && (
              <div className="fade-in" style={{
                background: 'var(--bg2)',
                border: `1px solid ${isAnswerCorrect === false ? 'var(--red)' : 'var(--green)'}`,
                borderRadius: 12, overflow: 'hidden', marginBottom: 18
              }}>
                <div style={{
                  padding: '14px 18px',
                  borderBottom: currentQ.solutionImage ? '1px solid var(--border)' : 'none',
                  display: 'flex', justifyContent: 'space-between', alignItems: 'center',
                  flexWrap: 'wrap', gap: 10
                }}>
                  <span style={{
                    fontWeight: 700, fontSize: '0.9rem',
                    color: isAnswerCorrect === false ? 'var(--red)' : 'var(--green)'
                  }}>
                    {isAnswerCorrect === true ? '✓ Correct!' : isAnswerCorrect === false ? '✗ Incorrect' : '✓ Answer Key'}
                  </span>
                  <div style={{ display: 'flex', gap: 6, flexWrap: 'wrap', alignItems: 'center' }}>
                    {(() => {
                      const ans = currentQ.correctAnswer;
                      if (currentQ.answerText) {
                        return (
                          <div style={{
                            background: '#22c55e22', border: '1px solid var(--green)',
                            borderRadius: 8, padding: '6px 14px', color: 'var(--green)',
                            fontWeight: 600, maxWidth: 480
                          }}>
                            <LatexText text={currentQ.answerText} />
                          </div>
                        );
                      }
                      if (ans === 'matrix') {
                        return (
                          <div style={{
                            background: '#f59e0b22', border: '1px solid #f59e0b',
                            borderRadius: 8, padding: '6px 12px', color: '#f59e0b',
                            fontWeight: 600, fontSize: '0.85rem'
                          }}>Matrix Match</div>
                        );
                      }
                      if (typeof ans === 'string') {
                        return ans.split('').map((opt, i) => (
                          <div key={i} style={{
                            background: '#22c55e22', border: '1px solid var(--green)',
                            borderRadius: 6, padding: '4px 10px', color: 'var(--green)', fontWeight: 700
                          }}>{opt}</div>
                        ));
                      }
                      return (
                        <div style={{
                          background: '#22c55e22', border: '1px solid var(--green)',
                          borderRadius: 8, padding: '6px 14px', color: 'var(--green)', fontWeight: 700
                        }}>
                          {currentQ.type === 'integer' ? ans : getOptionLabel(test, ans, currentQ)}
                        </div>
                      );
                    })()}
                  </div>
                </div>
                {currentQ.solutionImage ? (
                  <div style={{ padding: '16px 18px' }}>
                    <QuestionImage src={currentQ.solutionImage} alt={`Solution ${currentQ.id}`} />
                  </div>
                ) : null}
              </div>
            )}

            {/* Navigation */}
            <div style={{ display: 'flex', gap: 10 }}>
              <button onClick={() => goTo(currentIdx - 1)} disabled={currentIdx === 0} style={{
                background: 'var(--bg3)', border: '1px solid var(--border2)', borderRadius: 8,
                padding: '10px 18px', color: 'var(--text2)', fontWeight: 600, fontSize: '0.85rem',
                opacity: currentIdx === 0 ? 0.5 : 1
              }}>← Previous</button>
              <button onClick={() => goTo(currentIdx + 1)} disabled={currentIdx === qs.length - 1} style={{
                background: 'var(--btn-primary)', borderRadius: 8, padding: '10px 22px',
                color: 'var(--btn-primary-text)', fontWeight: 700, fontSize: '0.85rem',
                opacity: currentIdx === qs.length - 1 ? 0.5 : 1
              }}>Next →</button>
            </div>
          </div>
        </div>

        {/* Right palette (collapsible chapter accordion) */}
        {paletteOpen && (
          <div className="cbt-sidebar" style={{
            width: 260, borderLeft: '1px solid var(--border)',
            background: 'var(--bg2)', overflowY: 'auto', flexShrink: 0
          }}>
            <div style={{ padding: '14px' }}>
              <div style={{ background: 'var(--bg3)', borderRadius: 10, padding: 12, marginBottom: 12, textAlign: 'center' }}>
                <div style={{ fontWeight: 800, fontSize: '1.35rem', color: 'var(--accent)' }}>{attempted.size}</div>
                <div style={{ fontSize: '0.7rem', color: 'var(--text3)' }}>Attempted ({pct}%)</div>
              </div>

              {test.isRandomized ? (
                <div style={{ display: 'flex', flexWrap: 'wrap', gap: 5, padding: '4px 2px' }}>
                  {qs.map((pq, globalIdx) => {
                    const isAttempted = attempted.has(globalIdx);
                    const isRev = revealed.has(globalIdx);
                    const isCurrent = globalIdx === currentIdx;
                    const selOpt = selectedOpts[globalIdx] ?? null;
                    const rawInt = String(intInputs[globalIdx] ?? '').trim();
                    const hasAns = selOpt !== null || rawInt !== '';
                    let bg = 'var(--grey)';
                    let fg = '#fff';
                    if (isRev) {
                      if (pq.type === 'integer' && rawInt !== '') {
                        bg = isNumericalMatch(rawInt, pq.correctAnswer) ? 'var(--green)' : 'var(--red)';
                      } else if (typeof pq.correctAnswer === 'number' && pq.type !== 'integer' && selOpt !== null) {
                        bg = selOpt === pq.correctAnswer ? 'var(--green)' : 'var(--red)';
                      } else {
                        bg = 'var(--green)';
                      }
                    } else if (hasAns || isAttempted) {
                      bg = 'var(--btn-primary)';
                      fg = 'var(--btn-primary-text)';
                    }
                    return (
                      <div
                        key={globalIdx}
                        style={{
                          width: 34, height: 34, borderRadius: '50%',
                          display: 'flex', alignItems: 'center', justifyContent: 'center',
                          fontSize: '0.73rem', fontWeight: 600, cursor: 'pointer',
                          background: bg,
                          color: fg,
                          outline: isCurrent ? '3px solid var(--accent2)' : 'none',
                          transition: 'all 0.12s', flexShrink: 0
                        }}
                        onClick={() => goTo(globalIdx)}
                      >
                        {globalIdx + 1}
                      </div>
                    );
                  })}
                </div>
              ) : (
                <>
                  {sections.length > 4 && (
                    <button onClick={() => setExpandAll(e => !e)} style={{
                      width: '100%', padding: '6px 10px', marginBottom: 10, borderRadius: 6,
                      background: 'var(--bg3)', border: '1px solid var(--border)',
                      color: 'var(--text2)', fontSize: '0.72rem', fontWeight: 600
                    }}>
                      {expandAll ? 'Collapse Inactive Chapters' : 'Expand All Chapters'}
                    </button>
                  )}

                  {sections.map((sec, sIdx) => {
                    const idxs = sectionIndices[sec] || [];
                    const isOpen = expandAll || sec === activeSection;
                    const st = statsBySection[sec] || { done: 0, total: 0 };
                    const col = getSubjectColor(sec);
                    return (
                      <div key={sec} style={{ marginBottom: 10 }}>
                        <button
                          onClick={() => jumpToSection(sec)}
                          style={{
                            width: '100%', textAlign: 'left', padding: '6px 8px', borderRadius: 6,
                            background: sec === activeSection ? 'var(--bg3)' : 'transparent',
                            display: 'flex', justifyContent: 'space-between', alignItems: 'center',
                            fontSize: '0.72rem', fontWeight: 700, color: col
                          }}
                        >
                          <span style={{ overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>
                            {sections.length > 4 ? `${sIdx + 1}. ` : ''}{sec}
                          </span>
                          <span style={{ fontSize: '0.68rem', opacity: 0.85, flexShrink: 0, marginLeft: 6 }}>
                            {st.done}/{st.total}
                          </span>
                        </button>
                        {isOpen && (
                          <div style={{ display: 'flex', flexWrap: 'wrap', gap: 5, padding: '8px 2px 4px' }}>
                            {idxs.map(globalIdx => {
                              const isAttempted = attempted.has(globalIdx);
                              const isRev = revealed.has(globalIdx);
                              const isCurrent = globalIdx === currentIdx;
                              const pq = qs[globalIdx];
                              const selOpt = selectedOpts[globalIdx] ?? null;
                              const rawInt = String(intInputs[globalIdx] ?? '').trim();
                              const hasAns = selOpt !== null || rawInt !== '';
                              let bg = 'var(--grey)';
                              let fg = '#fff';
                              if (isRev) {
                                if (pq.type === 'integer' && rawInt !== '') {
                                  bg = isNumericalMatch(rawInt, pq.correctAnswer) ? 'var(--green)' : 'var(--red)';
                                } else if (typeof pq.correctAnswer === 'number' && pq.type !== 'integer' && selOpt !== null) {
                                  bg = selOpt === pq.correctAnswer ? 'var(--green)' : 'var(--red)';
                                } else {
                                  bg = 'var(--green)';
                                }
                              } else if (hasAns || isAttempted) {
                                bg = 'var(--btn-primary)';
                                fg = 'var(--btn-primary-text)';
                              }
                              return (
                                <div
                                  key={globalIdx}
                                  style={{
                                    width: 34, height: 34, borderRadius: '50%',
                                    display: 'flex', alignItems: 'center', justifyContent: 'center',
                                    fontSize: '0.73rem', fontWeight: 600, cursor: 'pointer',
                                    background: bg,
                                    color: fg,
                                    outline: isCurrent ? '3px solid var(--accent2)' : 'none',
                                    transition: 'all 0.12s', flexShrink: 0
                                  }}
                                  onClick={() => goTo(globalIdx)}
                                >
                                  {qs[globalIdx].id}
                                </div>
                              );
                            })}
                          </div>
                        )}
                      </div>
                    );
                  })}
                </>
              )}
            </div>
          </div>
        )}
      </div>

      {/* Finish & Save Practice Progress Modal */}
      {showFinish && (
        <div
          onClick={() => setShowFinish(false)}
          style={{
            position: 'fixed', inset: 0, background: 'rgba(0,0,0,0.6)',
            display: 'flex', alignItems: 'center', justifyContent: 'center',
            zIndex: 200, padding: 20, backdropFilter: 'blur(4px)'
          }}
        >
          <div
            className="slide-up"
            onClick={e => e.stopPropagation()}
            style={{
              background: 'var(--bg2)', border: '1.5px solid var(--border2)',
              borderRadius: 'var(--sketch-radius)', boxShadow: 'var(--shadow)',
              padding: 26, maxWidth: 440, width: '100%'
            }}
          >
            <h2 style={{ fontSize: '1.2rem', marginBottom: 6 }}>Save Practice Progress</h2>
            <p style={{ fontSize: '0.84rem', color: 'var(--text2)', marginBottom: 18, lineHeight: 1.5 }}>
              Saves a snapshot of your selected options, right/wrong questions, and score to <strong>Past Attempts</strong>. Your practice progress stays saved so you can resume anytime.
            </p>
            <div style={{
              display: 'grid', gridTemplateColumns: 'repeat(4, 1fr)', gap: 8, marginBottom: 20
            }}>
              {[
                { label: 'Answered', val: practiceStats.answered, color: 'var(--text)' },
                { label: 'Correct', val: practiceStats.correct, color: 'var(--green)' },
                { label: 'Wrong', val: practiceStats.wrong, color: 'var(--red)' },
                { label: 'Left', val: practiceStats.unanswered, color: 'var(--text3)' },
              ].map(s => (
                <div key={s.label} style={{
                  background: 'var(--bg3)', border: '1px solid var(--border)',
                  borderRadius: 8, padding: '10px 6px', textAlign: 'center'
                }}>
                  <div className="mono" style={{ fontSize: '1.25rem', fontWeight: 700, color: s.color }}>{s.val}</div>
                  <div style={{ fontSize: '0.68rem', color: 'var(--text3)', marginTop: 2 }}>{s.label}</div>
                </div>
              ))}
            </div>
            <div style={{ display: 'flex', flexDirection: 'column', gap: 8 }}>
              <button
                onClick={handleSaveAndSubmit}
                style={{
                  width: '100%', padding: '11px 16px', borderRadius: 8, fontWeight: 700,
                  background: 'var(--btn-primary)', color: 'var(--btn-primary-text)', fontSize: '0.88rem'
                }}
              >Save &amp; View Report</button>
              <div style={{ display: 'flex', gap: 8 }}>
                <button
                  onClick={() => setShowFinish(false)}
                  style={{
                    flex: 1, padding: '9px 14px', borderRadius: 8, fontWeight: 600,
                    background: 'var(--bg3)', border: '1px solid var(--border2)',
                    color: 'var(--text2)', fontSize: '0.82rem'
                  }}
                >Keep Practicing</button>
                <button
                  onClick={handleResetProgress}
                  style={{
                    padding: '9px 14px', borderRadius: 8, fontWeight: 600,
                    background: 'transparent', border: '1px solid var(--red)',
                    color: 'var(--red)', fontSize: '0.82rem'
                  }}
                >Reset Progress</button>
              </div>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}

// ═══════════════════════════════════════════════════════════════
//  APP ROOT
// ═══════════════════════════════════════════════════════════════
export default function App() {
  const [dark, setDark] = useState(true);
  const [screen, setScreen] = useState('home');
  const [selectedTest, setSelectedTest] = useState(null);
  const [activeTest, setActiveTest] = useState(null);
  const [testDuration, setTestDuration] = useState(null);
  const [testResult, setTestResult] = useState(null);
  const [reviewMode, setReviewMode] = useState(false);

  useEffect(() => {
    const root = document.documentElement;
    if (dark) root.classList.remove('light');
    else root.classList.add('light');
  }, [dark]);

  const handleSelectTest = (test) => {
    setSelectedTest(test);
    setActiveTest(test);
    if (test.mode === 'practice' && !hasMultiChapters(test)) {
      setScreen('practice');
    } else {
      setScreen('instructions');
    }
  };

  return (
    <>
      <style>{globalCSS}</style>
      {screen === 'home' && (
        <HomeScreen
          dark={dark} setDark={setDark}
          onSelect={handleSelectTest}
          onReviewAttempt={(test, attempt) => {
            let scoped = test;
            if (Array.isArray(attempt.selectedChapters) && attempt.selectedChapters.length > 0) {
              const allowed = new Set(attempt.selectedChapters);
              const chQs = test.questions
                .map((q, idx) => ({ ...q, _pdfIndex: idx }))
                .filter(q => allowed.has(q.section));
              if (chQs.length > 0) {
                scoped = {
                  ...test,
                  id: attempt.scopedTestId || `${test.id}__${makeChapterComboKey(attempt.selectedChapters)}`,
                  parentTestId: test.id,
                  chapterName: attempt.chapterName,
                  selectedChapters: attempt.selectedChapters,
                  isRandomized: Boolean(attempt.isRandomized),
                  name: attempt.testName || `${test.subject} — ${attempt.chapterName}`,
                  subjects: attempt.selectedChapters,
                  totalQuestions: chQs.length,
                  maxMarks: attempt.maxMarks || chQs.length * 4,
                  questions: chQs,
                };
              }
            } else if (attempt.chapterName) {
              const chQs = test.questions.filter(q => q.section === attempt.chapterName);
              if (chQs.length > 0) {
                scoped = {
                  ...test,
                  id: attempt.scopedTestId || `${test.id}__${attempt.chapterName.toLowerCase().replace(/[^a-z0-9]+/g, '_')}`,
                  parentTestId: test.id,
                  chapterName: attempt.chapterName,
                  name: attempt.testName || `${test.subject} — ${attempt.chapterName}`,
                  subjects: [attempt.chapterName],
                  totalQuestions: chQs.length,
                  maxMarks: attempt.maxMarks || chQs.length * 4,
                  questions: chQs,
                };
              }
            }
            setSelectedTest(test);
            setActiveTest(scoped);
            setTestResult(attempt);
            setReviewMode(true);
            setScreen('results');
          }}
        />
      )}
      {screen === 'instructions' && selectedTest && (
        <InstructionsScreen
          test={selectedTest} dark={dark} setDark={setDark}
          onBack={() => setScreen('home')}
          onStartExam={(scopedTest, dur) => {
            setActiveTest(scopedTest);
            setTestDuration(dur);
            setReviewMode(false);
            setScreen('test');
          }}
          onStartPractice={(scopedTest) => {
            setActiveTest(scopedTest);
            setScreen('practice');
          }}
        />
      )}
      {screen === 'test' && activeTest && (
        <TestScreen
          key={activeTest.id + Date.now()}
          test={activeTest} duration={testDuration}
          dark={dark} setDark={setDark}
          onSubmit={result => { setTestResult(result); setScreen('results'); }}
        />
      )}
      {screen === 'results' && activeTest && testResult && (
        <ResultsScreen
          test={activeTest} result={testResult}
          dark={dark} setDark={setDark}
          reviewMode={reviewMode}
          onHome={() => { setScreen('home'); setTestResult(null); setSelectedTest(null); setActiveTest(null); setReviewMode(false); }}
          onRetry={() => { setScreen('instructions'); setTestResult(null); setReviewMode(false); }}
        />
      )}
      {screen === 'practice' && activeTest && (
        <PracticeScreen
          test={activeTest} dark={dark} setDark={setDark}
          onBack={() => { setScreen('home'); setSelectedTest(null); setActiveTest(null); }}
          onSubmit={result => { setTestResult(result); setReviewMode(false); setScreen('results'); }}
        />
      )}
    </>
  );
}
