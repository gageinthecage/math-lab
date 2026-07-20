# Math Lab

A searchable, categorized database of competition mathematics — currently seeded with the
**1995–2025 William Lowell Putnam Competitions** (372 problems, statements and full solutions
transcribed verbatim from [Kiran Kedlaya's Putnam Archive](https://kskedlaya.org/putnam-archive/)).

It is a static single-page app: plain HTML/CSS/JS, no build step, no backend. All content
lives in one JSON file (`data/problems.json`), so growing the database to hundreds of
problems means appending to that file — **no code changes needed**. Math renders with a
vendored copy of [KaTeX](https://katex.org/) (works offline; no CDN).

## Running locally

The app loads `data/problems.json` with `fetch()`, which browsers block on `file://` pages,
so serve the folder over HTTP:

```bash
cd math-lab
npm start                     # runs: py -m http.server 8000
# or directly:  py -m http.server 8000   (python -m http.server on Mac/Linux)
# or:           npx serve
```

then open <http://localhost:8000>. (Stop the server with Ctrl-C when done.)

## Project layout

```
math-lab/
├── index.html                  # shell: header/nav/footer, loads KaTeX + app
├── css/styles.css              # all styling
├── js/app.js                   # SPA: router, views, search/filter logic
├── data/problems.json          # THE database — every problem lives here
├── scripts/
│   ├── import_problems.py      # bulk-import new problems (validates + merges)
│   └── validate_problems.mjs   # schema check + "does every formula KaTeX-render"
└── vendor/katex/               # vendored KaTeX (css, js, fonts, contrib/auto-render.min.js)
```

## The data schema

`data/problems.json` has the shape `{ "problems": [ ... ] }`. Each problem:

| Field                 | Type            | Required | Meaning                                                                 |
|-----------------------|-----------------|----------|-------------------------------------------------------------------------|
| `id`                  | string          | yes      | Unique, `<competition>-<year>-<number>`, e.g. `putnam-2025-A1`          |
| `competition`         | string          | yes      | `"Putnam"`, `"IMO"`, …                                                  |
| `year`                | integer         | yes      | Competition year                                                        |
| `problem_number`      | string          | yes      | `"A1"`…`"B6"` for Putnam; `"1"`…`"6"` for IMO                           |
| `statement`           | string          | yes      | Problem text; LaTeX math in `\( … \)` (inline) and `\[ … \]` (display)  |
| `solution`            | string          | yes      | Full solution(s) — keep every alternate solution and remark             |
| `categories`          | string[]        | yes      | Tags from the taxonomy below, primary topic first (at most 3 by convention) |
| `difficulty`          | any \| null     | no       | Free-form; unused by the UI so far                                      |
| `percent_solved`      | number \| null  | no       | % of contestants who solved it, shown on the problem page when present  |
| `source_url`          | string          | yes      | Where the verified statement came from                                  |
| `solution_source_url` | string \| null  | no       | Where the solution came from                                            |
| `solution_credit`     | string \| null  | no       | Solution authors, shown under the solution                              |
| `verified`            | boolean         | yes      | `true` **only** if checked verbatim against the source                  |
| `notes`               | string \| null  | no       | Caveats (e.g. "figure omitted"), shown on the problem page              |

### Content conventions

- **Math delimiters:** inline `\(...\)`, display `\[...\]` (in JSON these appear as `\\(` etc.
  because JSON escapes backslashes). Multi-line derivations: `\[ \begin{aligned} ... \end{aligned} \]`.
- **Paragraphs:** blank line (`\n\n`) between paragraphs; single `\n` becomes a line break.
- **Text formatting:** only `<em>`, `<strong>`, `<br>` are honored; everything else is escaped.
- **KaTeX-compatible LaTeX only** — no TikZ, no `\label`/`\ref`, no custom macros.
  Run `npm run validate` to prove every formula compiles.

### Category taxonomy (exact strings)

`Algebra` · `Number Theory` · `Combinatorics` · `Geometry` · `Real Analysis / Calculus` ·
`Linear Algebra` · `Probability` · `Inequalities` · `Functional Equations` · `Polynomials`

A problem can (and often should) carry several tags — tag by the mathematics of the
*solution*, not just the statement's surface. To add a new category, add it to the
taxonomy lists in `js/app.js` (`CATEGORIES`), `scripts/validate_problems.mjs`, and
`scripts/import_problems.py`, plus a `--cat-*` color in `css/styles.css`.

## Importing more problems

1. Build a JSON file of new problems in the schema above — transcribed **verbatim from a
   real source** (official archives, [Kedlaya's Putnam archive](https://kskedlaya.org/putnam-archive/),
   [AoPS wiki](https://artofproblemsolving.com/wiki/)). Never reconstruct a problem from
   memory; set `verified: false` for anything not yet checked against its source.
2. Merge it in (validates schema, rejects duplicate ids, sorts):
   ```bash
   python scripts/import_problems.py my_new_problems.json
   ```
3. Prove every formula renders (needs `npm install` once, for the KaTeX dev dependency):
   ```bash
   npm run validate
   ```

That's the whole pipeline — refresh the browser and the new problems are live in every
view (search, categories, year filters, counts).

### How the seed data was produced

The 1995–2025 sets were extracted from the archive's LaTeX sources (`1995.tex`/`1995.tex`, …),
normalized to KaTeX-compatible LaTeX (custom macros expanded, `align*` → `aligned`, delimiters
standardized), then cross-checked against the sources sentence-by-sentence and finally
machine-checked so that every formula compiles in KaTeX. Entries are marked `"verified": true`;
any caveat (e.g. an omitted figure) is recorded in `notes`.

## Deploying

Everything is static and paths are relative — push the folder (minus `node_modules/`) to any
static host. For GitHub Pages: push to a repo, enable Pages on the branch root, done.

> **Copyright note:** Putnam problems are copyrighted by the MAA; Kedlaya's archive hosts them
> with permission, and the solutions there are unofficial (Bhargava–Kedlaya–Ng). For a private
> study tool this is fine; before deploying publicly, keep the attribution in the footer and
> consider the archive's request to link back rather than mass-redistribute.
