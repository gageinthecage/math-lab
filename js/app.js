/* ============================================================
   Math Lab — single-page app
   Loads data/problems.json, renders Home / Problems /
   Categories / Problem detail views with hash routing.
   All math is rendered with KaTeX (vendored, no CDN).
   ============================================================ */

'use strict';

/* ---------- category taxonomy (display order) ---------- */

const CATEGORIES = [
  { name: 'Algebra',                 slug: 'algebra',              icon: 'x^2' },
  { name: 'Number Theory',           slug: 'number-theory',        icon: '\\mathbb{Z}' },
  { name: 'Combinatorics',           slug: 'combinatorics',        icon: '\\binom{n}{k}' },
  { name: 'Geometry',                slug: 'geometry',             icon: '\\triangle' },
  { name: 'Real Analysis / Calculus', slug: 'analysis',            icon: '\\int_a^b' },
  { name: 'Linear Algebra',          slug: 'linear-algebra',       icon: '\\begin{bmatrix} a & b \\\\ c & d \\end{bmatrix}' },
  { name: 'Probability',             slug: 'probability',          icon: '\\mathbb{P}(A)' },
  { name: 'Inequalities',            slug: 'inequalities',         icon: 'a \\leq b' },
  { name: 'Functional Equations',    slug: 'functional-equations', icon: 'f(x)' },
  { name: 'Polynomials',             slug: 'polynomials',          icon: 'p(x)' },
];

const CAT_BY_NAME = Object.fromEntries(CATEGORIES.map(c => [c.name, c]));

/* ---------- state ---------- */

let PROBLEMS = [];          // sorted: year desc, then A1..A6, B1..B6
let COMPETITIONS = [];
let YEARS = [];             // desc

const app = document.getElementById('app');

/* ---------- utilities ---------- */

function escapeHtml(s) {
  return String(s)
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;');
}

/* Split a string into alternating text / math segments so transforms
   never touch the inside of \( \), \[ \] or $$ $$ blocks. */
function splitMath(s) {
  const OPEN = [['\\(', '\\)'], ['\\[', '\\]'], ['$$', '$$']];
  const parts = [];
  let i = 0, textStart = 0;
  outer: while (i < s.length) {
    for (const [open, close] of OPEN) {
      if (s.startsWith(open, i)) {
        const end = s.indexOf(close, i + open.length);
        if (end === -1) break outer; // unclosed — treat the rest as text
        if (i > textStart) parts.push({ math: false, text: s.slice(textStart, i) });
        parts.push({ math: true, text: s.slice(i, end + close.length) });
        i = textStart = end + close.length;
        continue outer;
      }
    }
    i++;
  }
  if (textStart < s.length) parts.push({ math: false, text: s.slice(textStart) });
  return parts;
}

/* TeX-isms that read badly as plain HTML, fixed only in prose (never in math) */
function typographize(s) {
  return s
    .replace(/``/g, '“')
    .replace(/''/g, '”')
    .replace(/---/g, '—')
    .replace(/(\d)--(\d)/g, '$1–$2');
}

/* Data strings are trusted (our own JSON) but may contain math like a<b,
   so everything is escaped first and only <em>/<strong>/<br> are re-allowed
   (in prose segments only — math passes through for KaTeX to render). */
function richText(s) {
  let safe = '';
  for (const part of splitMath(String(s))) {
    if (part.math) {
      // newlines inside math become spaces: a later <br> substitution would split
      // the formula across DOM text nodes and KaTeX auto-render would miss it
      safe += escapeHtml(part.text).replace(/\s*\n\s*/g, ' ');
    } else {
      safe += typographize(escapeHtml(part.text))
        .replace(/&lt;(\/?)(em|strong|br)&gt;/g, '<$1$2>');
    }
  }
  return safe
    .split(/\n\s*\n/)
    .map(p => '<p>' + p.replace(/\n/g, '<br>') + '</p>')
    .join('');
}

function typeset(el) {
  if (window.renderMathInElement) {
    renderMathInElement(el, {
      delimiters: [
        { left: '\\[', right: '\\]', display: true },
        { left: '$$', right: '$$', display: true },
        { left: '\\(', right: '\\)', display: false },
      ],
      throwOnError: false,
      strict: 'ignore',
    });
  }
  el.querySelectorAll('[data-katex]').forEach(node => {
    if (window.katex && !node.dataset.rendered) {
      katex.render(node.dataset.katex, node, { throwOnError: false });
      node.dataset.rendered = '1';
    }
  });
}

function stripLatex(s) {
  return String(s)
    .replace(/\\[a-zA-Z]+/g, ' ')
    .replace(/[\\{}\[\]$()^_&~]/g, ' ')
    .replace(/\s+/g, ' ')
    .toLowerCase();
}

function catChip(name, linked = true) {
  const cat = CAT_BY_NAME[name];
  const style = cat ? `style="--cat-color: var(--cat-${cat.slug})"` : '';
  const attr = cat ? `data-cat="${cat.slug}"` : '';
  const inner = escapeHtml(name);
  if (!linked) return `<span class="chip" ${attr} ${style}>${inner}</span>`;
  return `<a class="chip" ${attr} ${style} href="#/problems?cat=${encodeURIComponent(name)}">${inner}</a>`;
}

function sessionOrder(pn) {
  // A1..A6 -> 1..6, B1..B6 -> 11..16 so sorting is stable and natural
  const m = /^([A-Z])(\d+)$/.exec(pn || '');
  if (!m) return 99;
  return (m[1].charCodeAt(0) - 65) * 10 + Number(m[2]);
}

function problemTitle(p) {
  return `${p.competition} ${p.year} ${p.problem_number}`;
}

/* ---------- data loading ---------- */

async function loadData() {
  if (location.protocol === 'file:') {
    throw new Error('file-protocol');
  }
  const res = await fetch('data/problems.json');
  if (!res.ok) throw new Error('HTTP ' + res.status);
  const data = await res.json();
  const problems = data.problems || [];
  problems.forEach(p => {
    p._search = (
      stripLatex(p.statement) + ' ' +
      (p.categories || []).join(' ').toLowerCase() + ' ' +
      String(p.id).toLowerCase() + ' ' +
      String(p.competition).toLowerCase() + ' ' +
      p.year + ' ' + String(p.problem_number).toLowerCase()
    );
  });
  problems.sort((a, b) =>
    (b.year - a.year) ||
    String(a.competition).localeCompare(String(b.competition)) ||
    (sessionOrder(a.problem_number) - sessionOrder(b.problem_number))
  );
  PROBLEMS = problems;
  COMPETITIONS = [...new Set(problems.map(p => p.competition))].sort();
  YEARS = [...new Set(problems.map(p => p.year))].sort((a, b) => b - a);
}

/* ---------- routing ---------- */

function parseHash() {
  const raw = (location.hash || '#/').slice(1);
  const [path, query] = raw.split('?');
  return { path: path || '/', params: new URLSearchParams(query || '') };
}

function setNav(active) {
  document.querySelectorAll('.site-nav a').forEach(a => {
    a.classList.toggle('active', a.dataset.nav === active);
  });
}

function route() {
  const { path, params } = parseHash();
  window.scrollTo({ top: 0, left: 0, behavior: 'instant' });
  if (path === '/' || path === '') {
    renderHome();
  } else if (path === '/problems') {
    renderProblems(params);
  } else if (path === '/categories') {
    renderCategories();
  } else if (path.startsWith('/problem/')) {
    let id;
    try {
      id = decodeURIComponent(path.slice('/problem/'.length));
    } catch {
      renderNotFound();
      return;
    }
    renderProblemDetail(id);
  } else {
    renderNotFound();
  }
}

/* ---------- shared renderers ---------- */

function problemCard(p) {
  return `
    <article class="problem-card">
      <div class="card-top">
        <a class="problem-title" href="#/problem/${encodeURIComponent(p.id)}">${escapeHtml(problemTitle(p))}</a>
        <div class="chips">${(p.categories || []).map(c => catChip(c)).join('')}</div>
      </div>
      <div class="card-statement">${richText(p.statement)}</div>
      <div class="card-foot">
        <a href="#/problem/${encodeURIComponent(p.id)}">View problem &amp; solution &rarr;</a>
      </div>
    </article>`;
}

function categoryTile(cat) {
  const count = PROBLEMS.filter(p => (p.categories || []).includes(cat.name)).length;
  return `
    <a class="category-tile" style="--cat-color: var(--cat-${cat.slug})" href="#/problems?cat=${encodeURIComponent(cat.name)}">
      <span class="tile-icon"><span data-katex="${escapeHtml(cat.icon)}"></span></span>
      <span class="tile-name">${escapeHtml(cat.name)}</span><br>
      <span class="tile-count">${count} problem${count === 1 ? '' : 's'}</span>
    </a>`;
}

/* ---------- views ---------- */

function renderHome() {
  setNav('home');
  document.title = 'Math Lab — Competition Mathematics Database';

  const putnam = PROBLEMS.filter(p => p.competition === 'Putnam');
  const latestYear = putnam.length ? putnam[0].year : null; // PROBLEMS is sorted year-desc
  const recent = putnam.filter(p => p.year === latestYear);
  const shown = recent.slice(0, 4);

  app.innerHTML = `
    <section class="hero">
      <h1>A library of beautiful problems.</h1>
      <p>
        Math Lab is a searchable, categorized database of competition mathematics —
        starting with the William Lowell Putnam Competition. Every problem is organized by
        the ideas behind its solution: number theory, analysis, combinatorics, and more.
        Read a problem, wrestle with it, and reveal a full solution only when you&rsquo;re ready.
      </p>
      <p class="epigraph">Great problems are little machines for producing insight —
      the best way to learn mathematics is to do mathematics.</p>
      <div class="hero-stats">
        <div class="stat"><b>${PROBLEMS.length}</b><span>problems</span></div>
        <div class="stat"><b>${CATEGORIES.length}</b><span>categories</span></div>
        <div class="stat"><b>${YEARS.length ? YEARS[YEARS.length - 1] + '–' + YEARS[0] : '—'}</b><span>years covered</span></div>
      </div>
    </section>

    ${recent.length ? `
    <section>
      <div class="section-head">
        <h2>Latest: Putnam ${latestYear}</h2>
        <span class="sub">Showing ${shown.length} of ${recent.length} problems from the most recent competition</span>
      </div>
      <div class="problem-list">
        ${shown.map(problemCard).join('')}
      </div>
      <div class="see-all-row">
        <a class="btn ghost" href="#/problems?comp=Putnam&year=${latestYear}">All ${recent.length} problems from ${latestYear}</a>
        <a class="btn" href="#/problems">See all ${PROBLEMS.length} problems &rarr;</a>
      </div>
    </section>` : ''}

    <section>
      <div class="section-head">
        <h2>Browse by topic</h2>
        <span class="sub">Problems are tagged by the mathematics in their solutions</span>
      </div>
      <div class="category-grid">
        ${CATEGORIES.map(categoryTile).join('')}
      </div>
    </section>`;
  typeset(app);
}

function renderProblems(params) {
  setNav('problems');
  document.title = 'Problems — Math Lab';

  const state = {
    q: params.get('q') || '',
    cat: params.get('cat') || '',
    comp: params.get('comp') || '',
    year: params.get('year') || '',
  };

  app.innerHTML = `
    <section>
      <div class="section-head">
        <h2>All problems</h2>
        <span class="sub">Search, then narrow by topic, competition, and year</span>
      </div>
      <div class="filter-bar">
        <input type="search" id="f-q" placeholder="Search statements, topics, years… (e.g. “prime”, “matrix”, “2024 B3”)"
               value="${escapeHtml(state.q)}" autocomplete="off">
        <div class="filter-row">
          <select id="f-cat" aria-label="Filter by category">
            <option value="">All categories</option>
            ${CATEGORIES.map(c => `<option value="${escapeHtml(c.name)}" ${state.cat === c.name ? 'selected' : ''}>${escapeHtml(c.name)}</option>`).join('')}
          </select>
          <select id="f-comp" aria-label="Filter by competition">
            <option value="">All competitions</option>
            ${COMPETITIONS.map(c => `<option value="${escapeHtml(c)}" ${state.comp === c ? 'selected' : ''}>${escapeHtml(c)}</option>`).join('')}
          </select>
          <select id="f-year" aria-label="Filter by year">
            <option value="">All years</option>
            ${YEARS.map(y => `<option value="${y}" ${state.year === String(y) ? 'selected' : ''}>${y}</option>`).join('')}
          </select>
        </div>
      </div>
      <div class="filter-meta">
        <span id="f-count" aria-live="polite"></span>
        <button id="f-clear" type="button" hidden>Clear filters</button>
      </div>
      <div id="f-results" class="problem-list"></div>
    </section>`;

  const $q = document.getElementById('f-q');
  const $cat = document.getElementById('f-cat');
  const $comp = document.getElementById('f-comp');
  const $year = document.getElementById('f-year');
  const $results = document.getElementById('f-results');
  const $count = document.getElementById('f-count');
  const $clear = document.getElementById('f-clear');

  function applyFilters() {
    // a debounced call can fire after navigation replaced this view;
    // rendering a detached node or rewriting history would corrupt the new route
    if (!document.body.contains($results)) return;
    state.q = $q.value.trim();
    state.cat = $cat.value;
    state.comp = $comp.value;
    state.year = $year.value;

    const terms = state.q.toLowerCase().split(/\s+/).filter(Boolean);
    const matches = PROBLEMS.filter(p => {
      if (state.cat && !(p.categories || []).includes(state.cat)) return false;
      if (state.comp && p.competition !== state.comp) return false;
      if (state.year && String(p.year) !== state.year) return false;
      return terms.every(t => p._search.includes(t));
    });

    $count.textContent = `Showing ${matches.length} of ${PROBLEMS.length} problems`;
    const anyFilter = state.q || state.cat || state.comp || state.year;
    $clear.hidden = !anyFilter;

    $results.innerHTML = matches.length
      ? matches.map(problemCard).join('')
      : '<div class="empty-state">No problems match these filters. Try widening the search.</div>';
    typeset($results);

    // keep the URL shareable without triggering a re-route
    const qp = new URLSearchParams();
    if (state.q) qp.set('q', state.q);
    if (state.cat) qp.set('cat', state.cat);
    if (state.comp) qp.set('comp', state.comp);
    if (state.year) qp.set('year', state.year);
    const suffix = qp.toString() ? '?' + qp.toString() : '';
    history.replaceState(null, '', '#/problems' + suffix);
  }

  let debounce;
  $q.addEventListener('input', () => {
    clearTimeout(debounce);
    debounce = setTimeout(applyFilters, 200);
  });
  [$cat, $comp, $year].forEach(el => el.addEventListener('change', applyFilters));
  $clear.addEventListener('click', () => {
    $q.value = ''; $cat.value = ''; $comp.value = ''; $year.value = '';
    applyFilters();
  });

  applyFilters();
}

function renderCategories() {
  setNav('categories');
  document.title = 'Categories — Math Lab';
  app.innerHTML = `
    <section>
      <div class="section-head">
        <h2>Browse by category</h2>
        <span class="sub">A problem can live in several categories — tags reflect both the statement and the solution technique</span>
      </div>
      <div class="category-grid">
        ${CATEGORIES.map(categoryTile).join('')}
      </div>
    </section>`;
  typeset(app);
}

function renderProblemDetail(id) {
  const idx = PROBLEMS.findIndex(p => p.id === id);
  if (idx === -1) { renderNotFound(); return; }
  const p = PROBLEMS[idx];
  const prev = PROBLEMS[idx - 1];
  const next = PROBLEMS[idx + 1];

  setNav('problems');
  document.title = `${problemTitle(p)} — Math Lab`;

  const statLine = (p.percent_solved !== null && p.percent_solved !== undefined)
    ? `<b>${p.percent_solved}%</b> of contestants solved this problem during the competition.`
    : `Solve statistics for this problem are not yet available.`;

  const unverified = p.verified === false
    ? `<div class="unverified-flag">⚠ This entry has not been fully verified against its original source${p.notes ? ' — ' + escapeHtml(p.notes) : ''}.</div>`
    : '';

  const note = (p.verified !== false && p.notes)
    ? `<div class="unverified-flag">Note: ${escapeHtml(p.notes)}</div>` : '';

  app.innerHTML = `
    <div class="crumbs">
      <a href="#/problems">Problems</a> &rsaquo;
      <a href="#/problems?comp=${encodeURIComponent(p.competition)}&year=${p.year}">${escapeHtml(p.competition)} ${p.year}</a> &rsaquo;
      ${escapeHtml(p.problem_number)}
    </div>

    <article class="detail-card">
      <header class="detail-head">
        <h1>${escapeHtml(problemTitle(p))}</h1>
        <div class="detail-meta">
          <span class="chip meta">${escapeHtml(p.competition)}</span>
          <span class="chip meta">${p.year}</span>
          <span class="chip meta">Problem ${escapeHtml(p.problem_number)}</span>
          ${(p.categories || []).map(c => catChip(c)).join('')}
        </div>
      </header>

      <div class="statement">${richText(p.statement)}</div>

      <div class="stat-line">${statLine}</div>
      ${unverified}${note}

      <div class="solution-wrap">
        <button class="solution-toggle" id="sol-toggle" aria-expanded="false" aria-controls="sol-body">
          <span class="arrow">&#9656;</span> Show solution
        </button>
        <div class="solution-body hidden" id="sol-body">
          ${richText(p.solution)}
          ${p.solution_credit ? `<div class="solution-credit">Solution: ${escapeHtml(p.solution_credit)} (unofficial)</div>` : ''}
        </div>
      </div>

      <div class="source-line">
        Source: <a href="${escapeHtml(p.source_url)}" target="_blank" rel="noopener">problem</a>
        ${p.solution_source_url ? ` &middot; <a href="${escapeHtml(p.solution_source_url)}" target="_blank" rel="noopener">solutions</a>` : ''}
        &middot; <a href="https://kskedlaya.org/putnam-archive/" target="_blank" rel="noopener">Putnam Archive</a>
        ${p.verified ? ' &middot; verified against source' : ''}
      </div>
    </article>

    <nav class="pager">
      <span>${prev ? `<a href="#/problem/${encodeURIComponent(prev.id)}">&larr; ${escapeHtml(problemTitle(prev))}</a>` : ''}</span>
      <span>${next ? `<a href="#/problem/${encodeURIComponent(next.id)}">${escapeHtml(problemTitle(next))} &rarr;</a>` : ''}</span>
    </nav>`;

  const toggle = document.getElementById('sol-toggle');
  const body = document.getElementById('sol-body');
  toggle.addEventListener('click', () => {
    const open = body.classList.toggle('hidden') === false;
    toggle.setAttribute('aria-expanded', String(open));
    toggle.innerHTML = `<span class="arrow">&#9656;</span> ${open ? 'Hide' : 'Show'} solution`;
  });

  typeset(app);
}

function renderNotFound() {
  setNav('');
  document.title = 'Not found — Math Lab';
  app.innerHTML = `
    <div class="error-box">
      <h2>Problem not found</h2>
      <p>That page doesn&rsquo;t exist. <a href="#/problems">Browse all problems &rarr;</a></p>
    </div>`;
}

function renderLoadError(err) {
  const fileMode = err && err.message === 'file-protocol';
  app.innerHTML = `
    <div class="error-box">
      <h2>Couldn&rsquo;t load the problem database</h2>
      ${fileMode
        ? `<p>This app loads <code>data/problems.json</code> with <code>fetch()</code>, which browsers block
           when a page is opened directly from disk. Serve the folder over HTTP instead:</p>
           <p><code>python -m http.server 8000</code> &nbsp;or&nbsp; <code>npx serve</code></p>
           <p>then open <code>http://localhost:8000</code>.</p>`
        : `<p><code>${escapeHtml(String(err))}</code></p>
           <p>Check that <code>data/problems.json</code> exists and is valid JSON.</p>`}
    </div>`;
}

/* ---------- boot ---------- */

async function boot() {
  const logo = document.getElementById('logo');
  if (window.katex && logo) katex.render('\\oint', logo, { throwOnError: false });

  try {
    await loadData();
  } catch (err) {
    // only data-loading problems reach here; render errors surface normally
    renderLoadError(err);
    return;
  }
  window.addEventListener('hashchange', route);
  route();
}

if (document.readyState === 'loading') {
  document.addEventListener('DOMContentLoaded', boot);
} else {
  boot();
}
