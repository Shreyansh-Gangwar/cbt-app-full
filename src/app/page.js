'use client';
import { useState, useEffect, useRef, useCallback, useMemo } from 'react';
import { tests, getTestsBySubject } from '../data/questions';

// ── Palette state constants ───────────────────────────────────
const S = { NOT_VISITED: 0, NOT_ANSWERED: 1, ANSWERED: 2, MARKED: 3, MARKED_ANSWERED: 4 };

// ── Storage helpers ───────────────────────────────────────────
function saveResult(testId, result) {
  try {
    const existing = loadAttempts(testId);
    existing.unshift({ ...result, attemptId: Date.now() });
    localStorage.setItem(`jee_attempts_${testId}`, JSON.stringify(existing));
    localStorage.setItem(`jee_result_${testId}`, JSON.stringify(result));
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

// ── Subject color helper ──────────────────────────────────────
function getSubjectColor(sec) {
  const s = (sec || '').toLowerCase();
  if (s.includes('phys')) return 'var(--phys)';
  if (s.includes('chem')) return 'var(--chem)';
  if (s.includes('math')) return 'var(--math)';
  return 'var(--accent2)';
}
function getSubjectBg(sec) {
  const s = (sec || '').toLowerCase();
  if (s.includes('phys')) return '#06b6d422';
  if (s.includes('chem')) return '#10b98122';
  if (s.includes('math')) return '#f59e0b22';
  return '#3b82f622';
}
function getSubjectBorder(sec) {
  const s = (sec || '').toLowerCase();
  if (s.includes('phys')) return '#06b6d444';
  if (s.includes('chem')) return '#10b98144';
  if (s.includes('math')) return '#f59e0b44';
  return '#3b82f644';
}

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

// ── Global CSS ────────────────────────────────────────────────
const globalCSS = `
  @import url('https://fonts.googleapis.com/css2?family=Space+Grotesk:wght@300;400;500;600;700&family=JetBrains+Mono:wght@400;500;700&display=swap');
  *, *::before, *::after { box-sizing: border-box; margin: 0; padding: 0; }
  :root {
    --bg: #0f1117; --bg2: #161b27; --bg3: #1e2535; --bg4: #252d40;
    --border: #2a3350; --border2: #3a4560;
    --text: #e2e8f0; --text2: #94a3b8; --text3: #64748b;
    --accent: #3b82f6; --accent2: #60a5fa;
    --green: #22c55e; --red: #ef4444; --purple: #a855f7; --orange: #f59e0b;
    --grey: #475569;
    --phys: #06b6d4; --chem: #10b981; --math: #f59e0b;
    --radius: 10px; --radius2: 6px;
    --shadow: 0 4px 24px rgba(0,0,0,0.4);
  }
  .light {
    --bg: #f8fafc; --bg2: #f1f5f9; --bg3: #e2e8f0; --bg4: #cbd5e1;
    --border: #e2e8f0; --border2: #cbd5e1;
    --text: #0f172a; --text2: #475569; --text3: #64748b;
    --shadow: 0 4px 24px rgba(0,0,0,0.08);
  }
  body { font-family: 'Space Grotesk', sans-serif; background: var(--bg); color: var(--text); min-height: 100vh; }
  button { font-family: inherit; cursor: pointer; border: none; outline: none; transition: all 0.15s; }
  button:active { transform: scale(0.98); }
  input, select { font-family: inherit; }
  ::-webkit-scrollbar { width: 6px; height: 6px; }
  ::-webkit-scrollbar-track { background: var(--bg2); }
  ::-webkit-scrollbar-thumb { background: var(--border2); border-radius: 3px; }
  .chapter-strip {
    display: flex; gap: 6px; overflow-x: auto; padding: 6px 0;
    scrollbar-width: thin; align-items: center;
  }
  .pulse-red { animation: pulseRed 1.2s ease-in-out infinite; }
  @keyframes pulseRed { 0%,100%{box-shadow:0 0 0 0 rgba(239,68,68,0.4)} 50%{box-shadow:0 0 0 8px rgba(239,68,68,0)} }
  .fade-in { animation: fadeIn 0.25s ease; }
  @keyframes fadeIn { from{opacity:0;transform:translateY(6px)} to{opacity:1;transform:translateY(0)} }
  .slide-up { animation: slideUp 0.35s cubic-bezier(0.16,1,0.3,1); }
  @keyframes slideUp { from{opacity:0;transform:translateY(24px)} to{opacity:1;transform:translateY(0)} }
  .q-image { max-width: 100%; height: auto; border-radius: 8px; display: block; }
  .q-image-invert { transition: filter 0.2s ease; }
  .light .q-image-invert { filter: invert(1); }
  .q-image-zoom { cursor: zoom-in; }
  .zoom-overlay {
    position: fixed; inset: 0; background: rgba(0,0,0,0.92);
    display: flex; align-items: center; justify-content: center;
    z-index: 2000; cursor: zoom-out; padding: 24px;
  }
  .zoom-overlay img { max-width: 95vw; max-height: 95vh; object-fit: contain; border-radius: 8px; filter: none !important; }
  .cbt-table { width: 100%; border-collapse: collapse; margin: 12px 0; font-size: 0.9rem; }
  .cbt-table th, .cbt-table td { border: 1px solid var(--border2); padding: 8px 12px; text-align: left; }
  .cbt-table th { background: var(--bg3); font-weight: 700; }
  @media (max-width: 820px) {
    .cbt-sidebar {
      position: fixed !important; right: 0; top: 56px; bottom: 0;
      z-index: 150; box-shadow: -8px 0 32px rgba(0,0,0,0.5);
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

// ── Zoom-able question image (adaptive dark/light inversion) ──
function QuestionImage({ src, alt, invertForLight = false }) {
  const [zoomed, setZoomed] = useState(false);
  const [failed, setFailed] = useState(false);
  useEffect(() => { setFailed(false); }, [src]);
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
      <img
        src={src} alt={alt || 'Question'}
        className={cls}
        onClick={() => setZoomed(true)}
        onError={() => setFailed(true)}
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
              background: isActive ? 'var(--accent)' : 'var(--bg3)',
              color: isActive ? '#fff' : 'var(--text2)',
              border: `1px solid ${isActive ? 'var(--accent)' : 'var(--border)'}`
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
              const scoreColor = pct >= 60 ? 'var(--green)' : pct >= 35 ? 'var(--orange)' : 'var(--red)';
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
                    fontSize: '0.75rem', fontWeight: 700, color: 'var(--text3)'
                  }}>#{attempts.length - i}</div>
                  <div style={{ flex: 1, minWidth: 0 }}>
                    <div style={{ fontSize: '0.82rem', fontWeight: 600, color: 'var(--text2)' }}>
                      {dateStr} · {timeStr}
                    </div>
                    <div style={{ display: 'flex', gap: 10, marginTop: 5, flexWrap: 'wrap' }}>
                      <span style={{ fontSize: '0.72rem', color: 'var(--green)' }}>✓ {attempt.correct} correct</span>
                      <span style={{ fontSize: '0.72rem', color: 'var(--red)' }}>✗ {attempt.wrong + (attempt.wrongInt || 0)} wrong</span>
                      <span style={{ fontSize: '0.72rem', color: 'var(--text3)' }}>— {attempt.skipped} skipped</span>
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
                    background: 'var(--accent)', borderRadius: 8, padding: '7px 14px',
                    color: '#fff', fontWeight: 700, fontSize: '0.78rem', flexShrink: 0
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

  const totalQs = useMemo(() => tests.reduce((acc, t) => acc + (t.totalQuestions || t.questions.length), 0), []);
  const categories = useMemo(() => {
    const examTests = tests.filter(t => t.mode !== 'practice' && !t.supportsChapterFilter);
    const pyqBanks = tests.filter(t => Boolean(t.supportsChapterFilter || (t.subjects && t.subjects.length > 4)));
    const practiceSets = tests.filter(t => t.mode === 'practice' && !t.supportsChapterFilter);
    return [
      { key: 'Tests', title: 'Mock & Chapter Tests', subtitle: 'Timed NTA JEE Main CBT simulations', icon: '⏱️', color: '--accent', items: examTests },
      { key: 'PYQ Banks', title: 'PYQ Question Banks', subtitle: 'Chapter-wise Top 500 archives · Exam or Practice', icon: '📚', color: '--chem', items: pyqBanks },
      { key: 'Practice Sets', title: 'Selected Practice Sets', subtitle: 'Untimed problem sets with solution images', icon: '⚡', color: '--phys', items: practiceSets },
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
      {/* Header */}
      <div style={{
        background: 'var(--bg2)', borderBottom: '1px solid var(--border)',
        padding: '0 24px', display: 'flex', alignItems: 'center', justifyContent: 'space-between',
        height: 62, position: 'sticky', top: 0, zIndex: 100
      }}>
        <div style={{ display: 'flex', alignItems: 'center', gap: 12 }}>
          <div style={{
            width: 34, height: 34, borderRadius: 9,
            background: 'linear-gradient(135deg, #2563eb, #7c3aed)',
            display: 'flex', alignItems: 'center', justifyContent: 'center',
            fontSize: '0.95rem', fontWeight: 800, color: '#fff'
          }}>JEE</div>
          <div>
            <div style={{ fontWeight: 700, fontSize: '0.98rem', letterSpacing: '-0.02em' }}>JEE Main CBT Platform</div>
            <div style={{ fontSize: '0.68rem', color: 'var(--text3)' }}>Lakshya JEE 2026 · NTA Exam Interface</div>
          </div>
        </div>
        <button onClick={() => setDark(!dark)} style={{
          background: 'var(--bg3)', border: '1px solid var(--border)',
          borderRadius: 8, padding: '7px 14px', color: 'var(--text2)', fontSize: '0.82rem', fontWeight: 600
        }}>{dark ? '☀️ Light' : '🌙 Dark'}</button>
      </div>

      {/* Hero */}
      <div style={{
        background: 'linear-gradient(135deg, var(--bg2) 0%, var(--bg3) 100%)',
        borderBottom: '1px solid var(--border)', padding: '36px 24px 30px'
      }}>
        <div style={{ maxWidth: 1120, margin: '0 auto', display: 'flex', flexWrap: 'wrap', gap: 24, alignItems: 'center', justifyContent: 'space-between' }}>
          <div style={{ maxWidth: 600 }}>
            <div style={{
              display: 'inline-block', fontSize: '0.7rem', fontWeight: 700, textTransform: 'uppercase',
              letterSpacing: '0.08em', color: 'var(--accent2)', background: '#3b82f618',
              border: '1px solid #3b82f644', borderRadius: 20, padding: '4px 12px', marginBottom: 12
            }}>Authentic NTA JEE Main Layout</div>
            <h1 style={{ fontSize: '2.15rem', fontWeight: 800, letterSpacing: '-0.035em', lineHeight: 1.15 }}>
              Practice, Test &amp; Review in Real CBT Format
            </h1>
            <p style={{ color: 'var(--text2)', marginTop: 10, fontSize: '0.94rem', lineHeight: 1.55 }}>
              Organized into timed mock exams, full chapter-wise PYQ banks, and curated practice sets—complete with the official NTA palette, numeric keypad, and marking scheme.
            </p>
          </div>
          <div style={{ display: 'grid', gridTemplateColumns: 'repeat(2, minmax(128px, 1fr))', gap: 10 }}>
            {[
              { val: tests.length, label: 'Modules', color: 'var(--accent2)' },
              { val: totalQs.toLocaleString(), label: 'Questions', color: 'var(--chem)' },
              { val: '+4 / −1', label: 'MCQ Scheme', color: 'var(--math)' },
              { val: '+4 / 0', label: 'Numerical', color: 'var(--phys)' },
            ].map(stat => (
              <div key={stat.label} style={{
                background: 'var(--bg)', border: '1px solid var(--border)',
                borderRadius: 12, padding: '14px 16px', textAlign: 'center'
              }}>
                <div style={{ fontSize: '1.35rem', fontWeight: 800, color: stat.color, fontFamily: 'JetBrains Mono, monospace' }}>{stat.val}</div>
                <div style={{ fontSize: '0.72rem', color: 'var(--text3)', marginTop: 2 }}>{stat.label}</div>
              </div>
            ))}
          </div>
        </div>
      </div>

      {/* Category Filter + Search */}
      <div style={{
        maxWidth: 1120, margin: '22px auto 0', padding: '0 24px',
        display: 'flex', gap: 12, flexWrap: 'wrap', alignItems: 'center', justifyContent: 'space-between'
      }}>
        <div style={{ display: 'flex', gap: 6, flexWrap: 'wrap' }}>
          {['All', ...categories.map(c => c.key)].map(opt => (
            <button key={opt} onClick={() => setCategoryFilter(opt)} style={{
              padding: '7px 14px', borderRadius: 20, fontSize: '0.8rem', fontWeight: 600,
              background: categoryFilter === opt ? 'var(--accent)' : 'var(--bg2)',
              color: categoryFilter === opt ? '#fff' : 'var(--text2)',
              border: `1px solid ${categoryFilter === opt ? 'var(--accent)' : 'var(--border)'}`
            }}>{opt}</button>
          ))}
        </div>
        <input
          type="text" value={search} onChange={e => setSearch(e.target.value)}
          placeholder="Search subject, test, or chapter..."
          style={{
            background: 'var(--bg2)', border: '1px solid var(--border2)', color: 'var(--text)',
            borderRadius: 8, padding: '8px 14px', fontSize: '0.84rem', minWidth: 220, flex: '0 1 290px'
          }}
        />
      </div>

      {/* Structured Sections */}
      <div style={{ maxWidth: 1120, margin: '0 auto', padding: '26px 24px 0' }}>
        {filteredCategories.map(cat => (
          <section key={cat.key} style={{ marginBottom: 38 }}>
            <div style={{
              display: 'flex', alignItems: 'center', justifyContent: 'space-between',
              marginBottom: 14, paddingBottom: 10, borderBottom: '1px solid var(--border)'
            }}>
              <div style={{ display: 'flex', alignItems: 'center', gap: 10 }}>
                <div style={{
                  width: 36, height: 36, borderRadius: 10,
                  background: `var(${cat.color})22`, border: `1px solid var(${cat.color})44`,
                  display: 'flex', alignItems: 'center', justifyContent: 'center', fontSize: '1.08rem'
                }}>{cat.icon}</div>
                <div>
                  <div style={{ fontWeight: 700, fontSize: '1.05rem' }}>{cat.title}</div>
                  <div style={{ fontSize: '0.73rem', color: 'var(--text3)' }}>{cat.subtitle}</div>
                </div>
              </div>
              <span style={{
                fontSize: '0.72rem', fontWeight: 600, color: 'var(--text3)',
                background: 'var(--bg2)', border: '1px solid var(--border)',
                borderRadius: 20, padding: '3px 10px'
              }}>{cat.items.length}</span>
            </div>
            <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fill, minmax(310px, 1fr))', gap: 16 }}>
              {cat.items.map(test => (
                <TestCard
                  key={test.id}
                  test={test}
                  result={loadResult(test.id)}
                  color={test.subject === 'Physics' ? '--phys' : test.subject === 'Chemistry' ? '--chem' : test.subject === 'Mathematics' ? '--math' : '--accent'}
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

function TestCard({ test, result, color, onSelect, onHistory }) {
  const attemptCount = loadAttempts(test.id).length;
  const practiceSaved = test.mode === 'practice' ? loadPracticeState(test.id) : null;
  const sections = test.subjects || [];
  const isChapterBank = test.supportsChapterFilter || sections.length > 4;

  return (
    <div className="fade-in" style={{
      background: 'var(--bg2)', border: '1px solid var(--border)',
      borderRadius: 14, padding: 20, cursor: 'pointer',
      transition: 'all 0.2s', position: 'relative', overflow: 'hidden'
    }}
      onClick={() => onSelect(test)}
      onMouseEnter={e => { e.currentTarget.style.borderColor = `var(${color})`; e.currentTarget.style.transform = 'translateY(-2px)'; e.currentTarget.style.boxShadow = 'var(--shadow)'; }}
      onMouseLeave={e => { e.currentTarget.style.borderColor = 'var(--border)'; e.currentTarget.style.transform = 'none'; e.currentTarget.style.boxShadow = 'none'; }}
    >
      <div style={{ position: 'absolute', top: 0, left: 0, right: 0, height: 3, background: `var(${color})`, borderRadius: '14px 14px 0 0' }} />
      <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'flex-start', gap: 8, marginBottom: 6 }}>
        <div style={{ fontWeight: 700, fontSize: '1rem' }}>{test.name}</div>
        <span style={{
          fontSize: '0.65rem', fontWeight: 700, textTransform: 'uppercase', letterSpacing: '0.04em',
          padding: '2px 7px', borderRadius: 12, flexShrink: 0,
          background: isChapterBank ? '#a855f722' : test.mode === 'practice' ? '#10b98122' : '#3b82f622',
          color: isChapterBank ? 'var(--purple)' : test.mode === 'practice' ? 'var(--chem)' : 'var(--accent2)',
          border: `1px solid ${isChapterBank ? '#a855f744' : test.mode === 'practice' ? '#10b98144' : '#3b82f644'}`
        }}>
          {isChapterBank ? 'PYQ Bank' : test.mode === 'practice' ? 'Practice' : 'Exam'}
        </span>
      </div>
      <div style={{ fontSize: '0.78rem', color: 'var(--text3)', marginBottom: 12, lineHeight: 1.5 }}>{test.chapter}</div>
      <div style={{ display: 'flex', gap: 6, flexWrap: 'wrap', marginBottom: 14 }}>
        {isChapterBank ? (
          <>
            <span style={{
              fontSize: '0.68rem', padding: '2px 8px', borderRadius: 20,
              background: getSubjectBg(test.subject), color: getSubjectColor(test.subject),
              border: `1px solid ${getSubjectBorder(test.subject)}`
            }}>{test.subject}</span>
            <span style={{
              fontSize: '0.68rem', padding: '2px 8px', borderRadius: 20,
              background: 'var(--bg3)', color: 'var(--text2)', border: '1px solid var(--border)'
            }}>{sections.length} Chapters</span>
            <span style={{
              fontSize: '0.68rem', padding: '2px 8px', borderRadius: 20,
              background: 'var(--bg3)', color: 'var(--text2)', border: '1px solid var(--border)'
            }}>Exam + Practice</span>
          </>
        ) : (
          sections.map(s => (
            <span key={s} style={{
              fontSize: '0.68rem', padding: '2px 8px', borderRadius: 20,
              background: getSubjectBg(s), color: getSubjectColor(s),
              border: `1px solid ${getSubjectBorder(s)}`
            }}>{s}</span>
          ))
        )}
      </div>

      <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: 8, flexWrap: 'wrap' }}>
        <div style={{ fontSize: '0.78rem', color: 'var(--text3)' }}>
          {test.totalQuestions}Q{test.duration > 0 ? ` · ${Math.round(test.duration / 60)} min` : ''}{test.maxMarks > 0 ? ` · ${test.maxMarks} marks` : ''}
        </div>
        <div style={{ display: 'flex', alignItems: 'center', gap: 6 }}>
          {practiceSaved && practiceSaved.attempted && practiceSaved.attempted.length > 0 && (
            <div style={{
              fontSize: '0.72rem', fontWeight: 700, color: 'var(--chem)',
              background: '#10b98122', padding: '3px 8px', borderRadius: 6
            }}>
              {practiceSaved.attempted.length}/{test.totalQuestions} done
            </div>
          )}
          {result && (
            <div style={{
              fontSize: '0.74rem', fontWeight: 700,
              color: result.score >= 0 ? 'var(--green)' : 'var(--red)',
              background: result.score >= 0 ? '#22c55e22' : '#ef444422',
              padding: '3px 8px', borderRadius: 6
            }}>
              {result.score}/{result.maxMarks || test.maxMarks}
            </div>
          )}
          {attemptCount > 0 && (
            <button
              onClick={e => { e.stopPropagation(); onHistory(test); }}
              style={{
                fontSize: '0.72rem', fontWeight: 600, color: 'var(--accent2)',
                background: '#3b82f622', border: '1px solid #3b82f644',
                borderRadius: 6, padding: '3px 8px'
              }}
            >🕑 {attemptCount}</button>
          )}
        </div>
      </div>
    </div>
  );
}

// ═══════════════════════════════════════════════════════════════
//  SCREEN: INSTRUCTIONS & LAUNCH PICKER (Full / Chapter, Exam / Practice)
// ═══════════════════════════════════════════════════════════════
function InstructionsScreen({ test, dark, setDark, onStartExam, onStartPractice, onBack }) {
  const isChapterBank = Boolean(test.supportsChapterFilter || (test.subjects && test.subjects.length > 4));
  const [selectedChapter, setSelectedChapter] = useState('ALL');
  const [launchMode, setLaunchMode] = useState(test.mode === 'practice' ? 'practice' : 'exam');

  const scopedQuestions = useMemo(() => {
    if (selectedChapter === 'ALL') return test.questions;
    return test.questions.filter(q => q.section === selectedChapter);
  }, [test.questions, selectedChapter]);

  const suggestedMinutes = useMemo(() => {
    if (selectedChapter === 'ALL') {
      return Math.max(10, Math.round((test.duration || 10800) / 60));
    }
    const perQ = test.subject === 'Mathematics' ? 2.5 : 1.5;
    return Math.max(10, Math.round(scopedQuestions.length * perQ));
  }, [selectedChapter, scopedQuestions.length, test.duration, test.subject]);

  const [duration, setDuration] = useState(suggestedMinutes);
  useEffect(() => { setDuration(suggestedMinutes); }, [suggestedMinutes]);

  const buildScopedTest = () => {
    if (selectedChapter === 'ALL') return test;
    return {
      ...test,
      id: `${test.id}__${selectedChapter.toLowerCase().replace(/[^a-z0-9]+/g, '_')}`,
      name: `${test.subject} — ${selectedChapter}`,
      subjects: [selectedChapter],
      totalQuestions: scopedQuestions.length,
      maxMarks: scopedQuestions.length * 4,
      questions: scopedQuestions,
    };
  };

  const mcqCount = scopedQuestions.filter(q => q.type !== 'integer').length;
  const intCount = scopedQuestions.filter(q => q.type === 'integer').length;

  return (
    <div style={{ minHeight: '100vh', display: 'flex', flexDirection: 'column' }}>
      <div style={{
        background: 'var(--bg2)', borderBottom: '1px solid var(--border)',
        padding: '0 24px', display: 'flex', alignItems: 'center', justifyContent: 'space-between',
        height: 60, flexShrink: 0
      }}>
        <button onClick={onBack} style={{ background: 'var(--bg3)', border: '1px solid var(--border)', borderRadius: 8, padding: '7px 14px', color: 'var(--text2)', fontSize: '0.85rem' }}>← Back</button>
        <div style={{ fontWeight: 700 }}>{test.name}</div>
        <button onClick={() => setDark(!dark)} style={{ background: 'var(--bg3)', border: '1px solid var(--border)', borderRadius: 8, padding: '7px 14px', color: 'var(--text2)', fontSize: '0.85rem' }}>{dark ? '☀️' : '🌙'}</button>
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
                      background: active ? '#3b82f622' : 'var(--bg3)',
                      border: `2px solid ${active ? 'var(--accent)' : 'var(--border)'}`,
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

          {/* Chapter scope picker */}
          {isChapterBank && (
            <div style={{ background: 'var(--bg2)', border: '1px solid var(--border)', borderRadius: 12, padding: 20, marginBottom: 18 }}>
              <div style={{ fontWeight: 600, marginBottom: 12 }}>Select Chapter Scope</div>
              <select
                value={selectedChapter}
                onChange={e => setSelectedChapter(e.target.value)}
                style={{
                  width: '100%', background: 'var(--bg3)', color: 'var(--text)',
                  border: '1px solid var(--border2)', borderRadius: 8, padding: '11px 14px',
                  fontSize: '0.9rem', fontWeight: 600, cursor: 'pointer'
                }}
              >
                <option value="ALL">All {test.subjects.length} Chapters ({test.totalQuestions} Questions)</option>
                {test.subjects.map((sec, idx) => {
                  const count = test.questions.filter(q => q.section === sec).length;
                  return (
                    <option key={sec} value={sec}>{idx + 1}. {sec} ({count} Questions)</option>
                  );
                })}
              </select>
            </div>
          )}

          {/* Timer setting (Exam Mode only) */}
          {launchMode === 'exam' && (
            <div style={{ background: 'var(--bg2)', border: '1px solid var(--accent)44', borderRadius: 12, padding: 20, marginBottom: 18 }}>
              <div style={{ fontWeight: 600, marginBottom: 12, color: 'var(--accent2)' }}>⏱️ Set Test Duration</div>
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
            <div style={{ fontWeight: 600, marginBottom: 14 }}>📊 Marking Scheme</div>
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
            <div style={{ fontWeight: 600, marginBottom: 12 }}>⌨️ Shortcuts &amp; Palette Legend</div>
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
            onClick={() => {
              const target = buildScopedTest();
              if (launchMode === 'practice') onStartPractice(target);
              else onStartExam(target, duration * 60);
            }}
            style={{
              width: '100%', padding: '16px', borderRadius: 12,
              background: 'linear-gradient(135deg, var(--accent), var(--purple))',
              color: '#fff', fontWeight: 700, fontSize: '1.08rem'
            }}
          >
            {launchMode === 'practice' ? `Start Practice (${scopedQuestions.length}Q) →` : `Start Exam (${scopedQuestions.length}Q · ${duration} min) →`}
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
    const details = qs.map((q, i) => {
      const ans = answers[i];
      if (ans === null) { skipped++; return { qid: q.id, ans: null, correct: q.correctAnswer, result: 'skipped' }; }
      if (q.type === 'integer') {
        if (isNumericalMatch(ans, q.correctAnswer)) {
          score += 4; correct++;
          return { qid: q.id, ans, correct: q.correctAnswer, result: 'correct' };
        } else {
          wrongInt++;
          return { qid: q.id, ans, correct: q.correctAnswer, result: 'wrong_int' };
        }
      } else {
        if (ans === q.correctAnswer) {
          score += 4; correct++;
          return { qid: q.id, ans, correct: q.correctAnswer, result: 'correct' };
        } else {
          score -= 1; wrong++;
          return { qid: q.id, ans, correct: q.correctAnswer, result: 'wrong' };
        }
      }
    });
    const result = {
      score, correct, wrong, wrongInt, skipped,
      maxMarks: test.maxMarks || qs.length * 4,
      details, answers: [...answers], date: new Date().toISOString()
    };
    saveResult(test.id, result);
    onSubmit(result);
  }, [answers, qs, test.id, test.maxMarks, onSubmit]);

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
          <span>⏱️</span>
          <span style={{
            fontFamily: 'JetBrains Mono, monospace', fontWeight: 700, fontSize: '1.05rem',
            color: isLastFive ? 'var(--red)' : 'var(--text)'
          }}>{fmtTime(timeLeft)}</span>
        </div>
        <div style={{ display: 'flex', gap: 8, flexShrink: 0 }}>
          <button
            className="mobile-palette-btn"
            onClick={() => setPaletteOpen(o => !o)}
            style={{
              display: 'none', background: 'var(--bg3)', border: '1px solid var(--border)',
              borderRadius: 8, padding: '7px 10px', color: 'var(--text2)', fontSize: '0.8rem'
            }}
          >☰</button>
          <button onClick={() => setDark(!dark)} style={{
            background: 'var(--bg3)', border: '1px solid var(--border)',
            borderRadius: 8, padding: '7px 12px', color: 'var(--text2)', fontSize: '0.8rem'
          }}>{dark ? '☀️' : '🌙'}</button>
          <button onClick={() => setShowConfirm(true)} style={{
            background: 'var(--red)', borderRadius: 8, padding: '7px 14px',
            color: '#fff', fontWeight: 700, fontSize: '0.84rem'
          }}>Submit</button>
        </div>
      </div>

      {/* Chapter / Section Navigation */}
      <ChapterNav
        sections={sections}
        activeSection={activeSection}
        statsBySection={statsBySection}
        onJump={jumpToSection}
      />

      {/* Main content */}
      <div style={{ flex: 1, display: 'flex', overflow: 'hidden', position: 'relative' }}>
        {/* Question area */}
        <div style={{ flex: 1, overflowY: 'auto', padding: '20px 24px 36px' }}>
          <div key={currentIdx} className="fade-in" style={{ maxWidth: 920, margin: '0 auto' }}>
            {/* Q header */}
            <div style={{ display: 'flex', alignItems: 'center', gap: 8, marginBottom: 14, flexWrap: 'wrap' }}>
              <div style={{
                background: getSubjectBg(currentQ.section),
                border: `1px solid ${getSubjectBorder(currentQ.section)}`,
                borderRadius: 6, padding: '3px 10px', fontSize: '0.73rem', fontWeight: 600,
                color: getSubjectColor(currentQ.section)
              }}>{currentQ.section}</div>
              <div style={{
                fontSize: '0.72rem', color: 'var(--text3)',
                background: 'var(--bg3)', borderRadius: 6, padding: '3px 8px'
              }}>{currentQ.type === 'integer' ? 'Numerical Type' : 'Single Correct'}</div>
              {currentQ.tag && (
                <div style={{
                  fontSize: '0.72rem', color: 'var(--accent2)',
                  background: '#3b82f618', border: '1px solid #3b82f633',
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
                Q{currentQ.id}{currentQ.questionImage ? ' · Click image to zoom' : ''}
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
                        minHeight: 52, borderRadius: 10,
                        background: isSelected ? 'var(--accent)' : 'var(--bg2)',
                        border: `2px solid ${isSelected ? 'var(--accent)' : 'var(--border2)'}`,
                        color: isSelected ? '#fff' : 'var(--text)',
                        fontSize: '0.94rem', fontWeight: 700,
                        display: 'flex', alignItems: 'center', gap: 10,
                        padding: '12px 14px', textAlign: 'left',
                        boxShadow: isSelected ? '0 4px 16px rgba(59,130,246,0.32)' : 'none',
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
  const qs = test.questions;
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
          background: 'var(--bg3)', border: '1px solid var(--border)', borderRadius: 8,
          padding: '7px 14px', color: 'var(--text2)', fontSize: '0.85rem'
        }}>← Home</button>
        <div style={{ fontWeight: 700, fontSize: '0.94rem' }}>Results — {test.name}</div>
        <button onClick={() => setDark(!dark)} style={{
          background: 'var(--bg3)', border: '1px solid var(--border)', borderRadius: 8,
          padding: '7px 12px', color: 'var(--text2)', fontSize: '0.85rem'
        }}>{dark ? '☀️' : '🌙'}</button>
      </div>

      <div style={{ maxWidth: 960, margin: '0 auto', padding: '28px 20px 48px' }}>
        <div className="slide-up" style={{
          background: 'linear-gradient(135deg, var(--bg2), var(--bg3))',
          border: '1px solid var(--border)', borderRadius: 20, padding: 28,
          marginBottom: 24, textAlign: 'center'
        }}>
          <div style={{ fontSize: '0.82rem', color: 'var(--text3)', marginBottom: 6 }}>Your Score</div>
          <div style={{
            fontSize: '3.6rem', fontWeight: 900, letterSpacing: '-0.04em',
            color: pct >= 60 ? 'var(--green)' : pct >= 35 ? 'var(--orange)' : 'var(--red)',
            lineHeight: 1
          }}>{result.score}</div>
          <div style={{ fontSize: '1.1rem', color: 'var(--text2)', marginBottom: 20 }}>
            out of {maxMarks} ({pct}%)
          </div>
          <div style={{ display: 'flex', gap: 12, justifyContent: 'center', flexWrap: 'wrap' }}>
            {[
              { label: 'Correct', val: result.correct, color: 'var(--green)', bg: '#22c55e22' },
              { label: 'Wrong', val: wrongTotal, color: 'var(--red)', bg: '#ef444422' },
              { label: 'Skipped', val: result.skipped, color: 'var(--text3)', bg: '#64748b22' },
            ].map(item => (
              <div key={item.label} style={{ background: item.bg, borderRadius: 12, padding: '14px 24px', minWidth: 96 }}>
                <div style={{ fontSize: '1.8rem', fontWeight: 800, color: item.color }}>{item.val}</div>
                <div style={{ fontSize: '0.78rem', color: 'var(--text2)', marginTop: 2 }}>{item.label}</div>
              </div>
            ))}
          </div>
          {reviewMode && (
            <div style={{
              background: '#3b82f611', border: '1px solid #3b82f644',
              borderRadius: 10, padding: '9px 16px', marginTop: 14,
              fontSize: '0.8rem', color: 'var(--accent2)'
            }}>
              📋 Reviewing a past attempt
            </div>
          )}
          <div style={{ display: 'flex', gap: 10, marginTop: 16, justifyContent: 'center' }}>
            {!reviewMode && (
              <button onClick={onRetry} style={{
                padding: '10px 22px', borderRadius: 10, fontWeight: 600,
                background: 'var(--accent)', color: '#fff', fontSize: '0.88rem'
              }}>Retry Test</button>
            )}
            <button onClick={onHome} style={{
              padding: '10px 22px', borderRadius: 10, fontWeight: 600,
              background: reviewMode ? 'var(--accent)' : 'var(--bg4)',
              border: reviewMode ? 'none' : '1px solid var(--border2)',
              color: reviewMode ? '#fff' : 'var(--text2)', fontSize: '0.88rem'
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
                background: 'var(--bg2)', border: '1px solid var(--border)',
                borderRadius: 10, padding: '12px 14px', textAlign: 'center', cursor: 'pointer'
              }} onClick={() => setFilterSection(sec === filterSection ? 'All' : sec)}>
                <div style={{ fontSize: '0.7rem', fontWeight: 700, color: getSubjectColor(sec), marginBottom: 4, whiteSpace: 'nowrap', overflow: 'hidden', textOverflow: 'ellipsis' }}>
                  {sec}
                </div>
                <div style={{ fontSize: '1.35rem', fontWeight: 800 }}>{secScore}</div>
                <div style={{ fontSize: '0.7rem', color: 'var(--text3)' }}>{secCorrect}/{secDetails.length} correct</div>
              </div>
            );
          })}
        </div>

        {/* Filters */}
        <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 10, flexWrap: 'wrap', marginBottom: 14 }}>
          <div style={{ fontWeight: 700, fontSize: '1.05rem' }}>
            Question Analysis ({filteredQs.length})
          </div>
          <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap', alignItems: 'center' }}>
            {['All', 'Correct', 'Wrong', 'Skipped'].map(s => (
              <button key={s} onClick={() => setStatusFilter(s)} style={{
                padding: '6px 12px', borderRadius: 6, fontSize: '0.76rem', fontWeight: 600,
                background: statusFilter === s ? 'var(--accent)' : 'var(--bg3)',
                color: statusFilter === s ? '#fff' : 'var(--text2)',
                border: '1px solid var(--border)'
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
            <div key={q.id} className="fade-in" style={{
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
                  <div style={{ fontWeight: 700, fontSize: '0.94rem' }}>Q{q.id}</div>
                  <div style={{
                    fontSize: '0.7rem', padding: '2px 8px', borderRadius: 12,
                    background: isCorrect ? '#22c55e22' : det.result === 'wrong' ? '#ef444422' : '#64748b22',
                    color: isCorrect ? 'var(--green)' : det.result === 'wrong' ? 'var(--red)' : 'var(--text3)'
                  }}>{isCorrect ? '+4' : det.result === 'wrong' ? '−1' : '0'}</div>
                  {q.tag && <span style={{ fontSize: '0.7rem', color: 'var(--accent2)' }}>{q.tag}</span>}
                  <div style={{ marginLeft: 'auto', fontSize: '0.72rem', color: 'var(--text3)' }}>
                    {q.type === 'integer' ? 'Numerical' : 'MCQ'} · {q.section}
                  </div>
                </div>

                <div style={{ marginBottom: 12 }}>
                  <QuestionBody q={q} invertForLight={invertImgs} />
                </div>

                <div style={{ display: 'flex', gap: 10, flexWrap: 'wrap', fontSize: '0.85rem' }}>
                  <div style={{
                    background: '#22c55e22', border: '1px solid var(--green)',
                    borderRadius: 8, padding: '6px 14px', color: 'var(--green)'
                  }}>
                    Correct: <strong>{q.type === 'integer' ? q.correctAnswer : getOptionLabel(test, q.correctAnswer, q)}</strong>
                  </div>
                  {det.ans !== null ? (
                    <div style={{
                      background: isCorrect ? '#22c55e22' : '#ef444422',
                      border: `1px solid ${isCorrect ? 'var(--green)' : 'var(--red)'}`,
                      borderRadius: 8, padding: '6px 14px',
                      color: isCorrect ? 'var(--green)' : 'var(--red)'
                    }}>
                      Your answer: <strong>{q.type === 'integer' ? det.ans : getOptionLabel(test, det.ans, q)}</strong>
                    </div>
                  ) : (
                    <div style={{
                      background: '#64748b22', border: '1px solid var(--border2)',
                      borderRadius: 8, padding: '6px 14px', color: 'var(--text3)'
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
function PracticeScreen({ test, dark, setDark, onBack }) {
  const qs = test.questions;
  const sections = useMemo(
    () => test.subjects && test.subjects.length ? test.subjects : [...new Set(qs.map(q => q.section))],
    [test.subjects, qs]
  );

  const saved = useMemo(() => loadPracticeState(test.id), [test.id]);
  const [currentIdx, setCurrentIdx] = useState(() => {
    const idx = saved?.lastIdx || 0;
    return idx >= 0 && idx < qs.length ? idx : 0;
  });
  const [attempted, setAttempted] = useState(() => new Set(saved?.attempted || []));
  const [selectedOpts, setSelectedOpts] = useState(() => saved?.selectedOpts || {});
  const [revealed, setRevealed] = useState(() => new Set());
  const [intInputs, setIntInputs] = useState(() => saved?.intInputs || {});
  const [activeSection, setActiveSection] = useState(qs[currentIdx]?.section || sections[0]);
  const [paletteOpen, setPaletteOpen] = useState(true);
  const [expandAll, setExpandAll] = useState(sections.length <= 4);

  const currentQ = qs[currentIdx];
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
    savePracticeState(test.id, {
      lastIdx: currentIdx,
      attempted: Array.from(attempted),
      selectedOpts,
      intInputs,
    });
  }, [test.id, currentIdx, attempted, selectedOpts, intInputs]);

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
      if (e.target.tagName === 'INPUT' || e.target.tagName === 'SELECT' || e.target.tagName === 'TEXTAREA') return;
      if (e.key === 'ArrowRight') goTo(currentIdx + 1);
      else if (e.key === 'ArrowLeft') goTo(currentIdx - 1);
      else if (['1', '2', '3', '4'].includes(e.key) && currentQ.type !== 'integer' && !currentQ.answerText) handlePickOpt(Number(e.key));
      else if (e.key === 'Enter') handleReveal();
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [currentIdx, currentQ, goTo, handleReveal]);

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
        <div style={{ display: 'flex', gap: 8, flexShrink: 0 }}>
          <button
            className="mobile-palette-btn"
            onClick={() => setPaletteOpen(o => !o)}
            style={{
              display: 'none', background: 'var(--bg3)', border: '1px solid var(--border)',
              borderRadius: 8, padding: '7px 10px', color: 'var(--text2)', fontSize: '0.8rem'
            }}
          >☰</button>
          <button onClick={() => setDark(!dark)} style={{
            background: 'var(--bg3)', border: '1px solid var(--border)', borderRadius: 8,
            padding: '7px 12px', color: 'var(--text2)', fontSize: '0.8rem'
          }}>{dark ? '☀️' : '🌙'}</button>
        </div>
      </div>

      {/* Progress bar */}
      <div style={{ height: 4, background: 'var(--bg3)', flexShrink: 0 }}>
        <div style={{ height: '100%', width: `${pct}%`, background: 'var(--accent)', transition: 'width 0.3s' }} />
      </div>

      {/* Chapter nav */}
      <ChapterNav
        sections={sections}
        activeSection={activeSection}
        statsBySection={statsBySection}
        onJump={jumpToSection}
      />

      {/* Main layout */}
      <div style={{ flex: 1, display: 'flex', overflow: 'hidden', position: 'relative' }}>
        <div style={{ flex: 1, overflowY: 'auto', padding: '20px 24px 36px' }}>
          <div key={currentIdx} className="fade-in" style={{ maxWidth: 920, margin: '0 auto' }}>
            {/* Header */}
            <div style={{ display: 'flex', alignItems: 'center', gap: 8, marginBottom: 14, flexWrap: 'wrap' }}>
              <div style={{
                background: getSubjectBg(currentQ.section),
                border: `1px solid ${getSubjectBorder(currentQ.section)}`,
                borderRadius: 6, padding: '3px 10px', fontSize: '0.73rem', fontWeight: 600,
                color: getSubjectColor(currentQ.section)
              }}>{currentQ.section}</div>
              <div style={{ fontSize: '0.72rem', color: 'var(--text3)', background: 'var(--bg3)', borderRadius: 6, padding: '3px 8px' }}>
                {currentQ.type === 'integer' ? 'Numerical Type' : 'Single Correct'}
              </div>
              {currentQ.tag && (
                <div style={{
                  fontSize: '0.72rem', color: 'var(--accent2)',
                  background: '#3b82f618', border: '1px solid #3b82f633',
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
                Q{currentQ.id}{currentQ.questionImage ? ' · Click image to zoom' : ''}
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
                  const bg = isRight ? '#22c55e22' : isWrongSel ? '#ef444422' : isSel ? 'var(--accent)' : 'var(--bg2)';
                  const border = isRight ? 'var(--green)' : isWrongSel ? 'var(--red)' : isSel ? 'var(--accent)' : 'var(--border2)';
                  const color = isRight ? 'var(--green)' : isWrongSel ? 'var(--red)' : isSel ? '#fff' : 'var(--text)';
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
                padding: '12px 26px', borderRadius: 10, fontWeight: 700, fontSize: '0.92rem',
                background: 'linear-gradient(135deg, var(--accent), var(--purple))',
                color: '#fff', marginBottom: 18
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
                background: 'var(--accent)', borderRadius: 8, padding: '10px 22px',
                color: '#fff', fontWeight: 700, fontSize: '0.85rem',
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
                          const isCurrent = globalIdx === currentIdx;
                          return (
                            <div
                              key={globalIdx}
                              style={{
                                width: 34, height: 34, borderRadius: '50%',
                                display: 'flex', alignItems: 'center', justifyContent: 'center',
                                fontSize: '0.73rem', fontWeight: 600, cursor: 'pointer',
                                background: isAttempted ? 'var(--green)' : 'var(--grey)',
                                color: '#fff',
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
            </div>
          </div>
        )}
      </div>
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
    if (test.mode === 'practice' && !test.supportsChapterFilter) {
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
            setSelectedTest(test);
            setActiveTest(test);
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
        />
      )}
    </>
  );
}
