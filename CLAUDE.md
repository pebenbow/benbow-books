# CLAUDE.md

This file provides guidance to Claude Code (claude.ai/code) when working with code in this repository.

## Project

A catalog of the books at the owner's parents' house, built from bookshelf photos. v1 is a **browse-only** web catalog. A system for family members to claim or reserve books is planned for later, so leave room for it in the schema, but don't build it until asked.

## Layout

- `img/` and `book_catalog_prototype.xlsx` are **local only and git-ignored**: the repo is public, and these hold photos of a private home and valuation data. Their contents reach Supabase through the import script.
- `img/`: shelf photos (`IMG_*.jpg`), the source material. The file stem is the photo ID used everywhere else.
- `book_catalog_prototype.xlsx`: the catalog as the source of truth for now. It was built by reading the photos, and it holds identification, condition, and valuation data (sheets: Catalog, Summary, Assumptions, Notes). Its formulas depend on the Assumptions sheet, so recalculate in Excel after editing. openpyxl drops Excel's cross-sheet data-validation extension when it saves.
- `supabase/migrations/`: SQL schema. There's no Supabase CLI here; migrations are applied by pasting them into the dashboard SQL Editor.
- `web/`: Next.js app (App Router, TypeScript, Tailwind v4) plus the import script.
- `.github/workflows/deploy.yml`: builds `web/` as a static export and deploys it to GitHub Pages (on push to `main`, twice weekly, and on manual runs). Supabase URL and publishable key come from repository secrets.

## Commands (run in `web/`)

```bash
npm run dev                      # dev server
npm run build                    # static export to out/; needs NEXT_PUBLIC_SUPABASE_* env, since pages are rendered from the DB
npm run preview                  # serve out/ locally
npm run lint
npm run typecheck                # next typegen && tsc --noEmit (PageProps/LayoutProps come from typegen)
npm run import -- --dry-run      # parse the xlsx and photos, no network
npm run import                   # resize and upload photos, upsert photos, books, book_valuations (needs SUPABASE_SECRET_KEY)
```

There's no test suite yet.

## Architecture

- **Data flow:** xlsx + `img/` → `web/scripts/import-catalog.ts` → Supabase (`photos`, `books`, `book_valuations` tables; `shelf-photos` public bucket) → `next build` (static export) → GitHub Pages.
- **Import:** columns are matched by **header text** on the `Catalog` sheet, not by position. Formula cells are read from Excel's cached results, so the workbook must have been saved by Excel. `books.id` is the spreadsheet `ID` column and is the upsert key. Rows removed from the spreadsheet are **not** deleted from the DB.
- **Privacy split:** `books` and `photos` are readable by everyone through row-level security. `book_valuations` (prices, sell/keep suggestions, research notes) has RLS enabled with no policies, so only the secret key can read it. Keep dollar values and notes out of anything the site reads with the publishable key.
- **Static export (GitHub Pages):** `output: "export"`, so there's no server at runtime. This rules out server actions, route handlers, cookies, middleware/proxy, ISR, and `next/image` optimization (`images.unoptimized`; the import script resizes photos to at most 2000px instead). `cacheComponents` is off because static export doesn't support it. Book pages come from `generateStaticParams` with `dynamicParams = false`. `basePath` comes from `NEXT_PUBLIC_BASE_PATH`, which the workflow sets to `/<repo>`; `trailingSlash: true`.
- **Future interactive features** (sign-in, claims) must run in the browser: supabase-js with the publishable key, with row-level security enforcing the rules. Don't plan on a Next.js server.
- **Next.js version:** this is a newer Next.js. Read `web/node_modules/next/dist/docs/` before using framework APIs (see `web/AGENTS.md`).
- **Windows build quirks:** in Git Bash, set `MSYS_NO_PATHCONV=1` when passing `NEXT_PUBLIC_BASE_PATH=/...`, or the path gets rewritten into a Windows path. A Windows `next build` also writes client-prefetch files into nested folders (`__next.books/$d$id/...` instead of `__next.books.$d$id....txt`), so client navigation falls back to full page loads. Linux CI builds are correct.
- **Free-tier pausing:** Supabase pauses free projects when they go unused. Browsing never touches the database at runtime, and the scheduled deploy's database reads keep the project awake.
- **Client filtering:** search, filters, and sort run in the browser (`web/src/components/catalog-browser.tsx`) over the full book list, which is fine at hundreds of books.
- `web/src/lib/catalog.ts` is `server-only`; helpers needed in client components go in `web/src/lib/format.ts`.

## Domain notes

- Most books are **Easton Press** (gilt-tooled leather, publisher logo at the base of the spine). The owner plans to keep most of them and sell a few. Unread copies are marked "Fine (unread)" and get a condition multiplier on the Assumptions sheet.
- Books that aren't Easton Press are mostly giveaways; the valuation flags exceptions worth researching.
- Photos overlap (for example, IMG_4980 and IMG_4981 show the same shelf), so deduplicate when cataloging new photos.
