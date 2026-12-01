# Cerebrospinal Medicine Web Platform — Technical Specification

## 1. Purpose & Constraints
- **Audience:** First-year and senior postgraduates in psychiatry (MBBS baseline) using the 4-year *Learning Cerebrospinal Medicine* handbook.
- **Budget:** Zero ($0/month). Hosted as a free static site (GitHub Pages or Cloudflare Pages) with zero paid databases or subscriptions.
- **Portability:** Zero vendor lock-in. All clinical knowledge lives in plain JSON and Markdown files inside `/content`, completely separate from website design code in `/web`.

## 2. Core Architectural Rules
1. **Single Source of Truth:** Every book, paper, and database is stored once in `/content/references.json`. All other files link to it by permanent ID.
2. **Permanent IDs:** Curriculum units, readings, and tasks use meaning-based IDs (e.g., `unit_genome_immune`) rather than calendar positions so learner progress saved in the browser never breaks if quarters are reordered.
3. **Automated Quality Gate:** Before any edit goes live, `/schema/validate.mjs` checks for broken links, malformed DOIs, missing items, and prohibited clinical terminology.
4. **Local-First Progress:** Learner checkboxes, audit self-scores, and 1-hour vs. 2-hour track toggles save privately in the reader's own browser (`localStorage`), with a one-click export/import backup button—no user accounts or servers required.

## 3. Build Phases
- **Phase 1 (Complete):** Repository blueprint, generic data model, and risk audit.
- **Phase 2 (Complete):** Extracted handbook data into `/content` and built `/schema` automated checks.
- **Phase 3 (Complete):** Built the open-access static website in `/web` (interactive curriculum roadmap, searchable reference library, prerequisite self-audit, and code-to-curriculum explorer).
- **Phase 4 (Complete):** Added automated GitHub check and free GitHub Pages deployment guide.
