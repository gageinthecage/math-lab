/**
 * validate_problems.mjs — sanity-check data/problems.json
 *
 * Checks, for every problem:
 *   1. Required fields are present with the right types.
 *   2. id is unique and well-formed.
 *   3. categories only use the supported taxonomy.
 *   4. Every math segment ( \(...\), \[...\], $$...$$ ) actually compiles
 *      with KaTeX — the same engine the site uses — so nothing renders
 *      as an error box in the UI.
 *   5. Math delimiters are balanced (no unclosed \( or \[ ).
 *
 * Usage:  node scripts/validate_problems.mjs [path/to/problems.json]
 * Exits non-zero if any error is found. Run this after every import.
 */

import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import katex from 'katex';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const file = process.argv[2] || path.join(__dirname, '..', 'data', 'problems.json');

const TAXONOMY = new Set([
  'Algebra', 'Number Theory', 'Combinatorics', 'Geometry',
  'Real Analysis / Calculus', 'Linear Algebra', 'Probability',
  'Inequalities', 'Functional Equations', 'Polynomials',
]);

const REQUIRED = {
  id: 'string',
  competition: 'string',
  year: 'number',
  problem_number: 'string',
  statement: 'string',
  solution: 'string',
  categories: 'array',
  source_url: 'string',
  verified: 'boolean',
};

// optional fields: when present and non-null they must have these types
const OPTIONAL = {
  percent_solved: 'number',
  solution_source_url: 'string',
  solution_credit: 'string',
  notes: 'string',
};

// every string field the site typesets — the UI runs KaTeX auto-render over the
// whole page, so math anywhere in these must compile, not just statement/solution
const MATH_FIELDS = ['statement', 'solution', 'notes', 'solution_credit'];

const errors = [];
const warnings = [];

function extractMathSegments(text) {
  // returns [{tex, display}] — scans for \( \), \[ \], $$ $$
  const segments = [];
  let i = 0;
  while (i < text.length) {
    if (text.startsWith('\\(', i)) {
      const end = text.indexOf('\\)', i + 2);
      if (end === -1) { segments.push({ tex: null, err: 'unclosed \\( at index ' + i }); break; }
      segments.push({ tex: text.slice(i + 2, end), display: false });
      i = end + 2;
    } else if (text.startsWith('\\[', i)) {
      const end = text.indexOf('\\]', i + 2);
      if (end === -1) { segments.push({ tex: null, err: 'unclosed \\[ at index ' + i }); break; }
      segments.push({ tex: text.slice(i + 2, end), display: true });
      i = end + 2;
    } else if (text.startsWith('$$', i)) {
      const end = text.indexOf('$$', i + 2);
      if (end === -1) { segments.push({ tex: null, err: 'unclosed $$ at index ' + i }); break; }
      segments.push({ tex: text.slice(i + 2, end), display: true });
      i = end + 2;
    } else {
      i++;
    }
  }
  return segments;
}

let raw;
try {
  raw = fs.readFileSync(file, 'utf8');
} catch (e) {
  console.error(`Cannot read ${file}: ${e.message}`);
  process.exit(1);
}

let data;
try {
  data = JSON.parse(raw);
} catch (e) {
  console.error(`${file} is not valid JSON: ${e.message}`);
  process.exit(1);
}

const problems = data.problems;
if (!Array.isArray(problems)) {
  console.error('Top-level shape must be { "problems": [ ... ] }');
  process.exit(1);
}

const seenIds = new Set();

for (const p of problems) {
  const label = p && p.id ? p.id : '<missing id>';

  for (const [field, type] of Object.entries(REQUIRED)) {
    const v = p[field];
    const ok = type === 'array' ? Array.isArray(v) : typeof v === type;
    if (v === undefined || v === null || !ok) {
      errors.push(`${label}: field "${field}" missing or not a ${type}`);
    }
  }

  if (p.id) {
    if (seenIds.has(p.id)) errors.push(`${label}: duplicate id`);
    seenIds.add(p.id);
    if (!/^[a-z0-9]+-\d{4}-[A-Za-z0-9]+$/.test(p.id)) {
      warnings.push(`${label}: id does not match the <competition>-<year>-<number> convention`);
    }
  }

  for (const [field, type] of Object.entries(OPTIONAL)) {
    const v = p[field];
    if (v !== undefined && v !== null && typeof v !== type) {
      errors.push(`${label}: optional field "${field}" must be ${type} or null`);
    }
  }

  if (Array.isArray(p.categories)) {
    if (p.categories.length === 0) errors.push(`${label}: categories is empty`);
    if (p.categories.length > 3) warnings.push(`${label}: ${p.categories.length} categories (convention is at most 3)`);
    for (const c of p.categories) {
      if (!TAXONOMY.has(c)) errors.push(`${label}: unknown category "${c}"`);
    }
  }

  for (const field of MATH_FIELDS) {
    const text = p[field];
    if (typeof text !== 'string') continue;

    // stray single dollars are usually an unconverted source delimiter
    const outsideMath = text
      .replace(/\\\[[\s\S]*?\\\]/g, '')
      .replace(/\\\([\s\S]*?\\\)/g, '')
      .replace(/\$\$[\s\S]*?\$\$/g, '');
    if (/(?<!\\)\$/.test(outsideMath)) {
      warnings.push(`${label}: ${field} contains a stray "$" outside math delimiters`);
    }
    if (/\\begin\{(align\*?|eqnarray\*?|equation\*?)\}/.test(outsideMath)) {
      errors.push(`${label}: ${field} has a bare \\begin{align}-style block outside \\[ \\] (won't render)`);
    }

    for (const seg of extractMathSegments(text)) {
      if (seg.err) { errors.push(`${label}: ${field}: ${seg.err}`); continue; }
      try {
        katex.renderToString(seg.tex, {
          displayMode: seg.display,
          throwOnError: true,
          strict: 'ignore',
        });
      } catch (e) {
        errors.push(`${label}: ${field}: KaTeX cannot render "${seg.tex.slice(0, 60)}…" — ${e.message.split('\n')[0]}`);
      }
    }
  }
}

console.log(`Checked ${problems.length} problems from ${path.relative(process.cwd(), file)}`);
if (warnings.length) {
  console.log(`\n${warnings.length} warning(s):`);
  for (const w of warnings) console.log('  ~ ' + w);
}
if (errors.length) {
  console.log(`\n${errors.length} error(s):`);
  for (const e of errors) console.log('  ✗ ' + e);
  process.exit(1);
}
console.log('All checks passed ✓');
