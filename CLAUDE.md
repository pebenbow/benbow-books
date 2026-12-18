# CLAUDE.md

This file provides guidance to Claude Code (claude.ai/code) when working with code in this repository.

## Project

A catalog of the books at the owner's parents' house, built from bookshelf photos. Anyone can browse; family members on an allowlist can claim books by entering their email.

**Browsing is public by the owner's decision**, shelf photos included: never put the catalog behind a login. **Claiming deliberately has no sign-in**: the owner rejected Supabase Auth and email codes because they need custom SMTP. A family member types an email, and it must be on the family list. Don't reintroduce auth unless asked.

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
npm run family [-- add "Name" email | remove email]   # manage the claim allowlist
npm run claims [-- release <bookId>]                  # who claimed what; release a claim
```

There's no test suite yet.

## Architecture

- **Data flow:** xlsx + `img/` → `web/scripts/import-catalog.ts` → Supabase (`photos`, `books`, `book_valuations` tables; `shelf-photos` public bucket) → `next build` (static export) → GitHub Pages.
- **Import:** columns are matched by **header text** on the `Catalog` sheet, not by position. Formula cells are read from Excel's cached results, so the workbook must have been saved by Excel. `books.id` is the spreadsheet `ID` column and is the upsert key. Rows removed from the spreadsheet are **not** deleted from the DB.
- **Privacy split:** `books` and `photos` are readable by everyone through row-level security. `book_valuations` (prices, sell/keep suggestions, research notes) has RLS enabled with no policies, so only the secret key can read it. Keep dollar values and notes out of anything the site reads with the publishable key.
- **Static export (GitHub Pages):** `output: "export"`, so there's no server at runtime. This rules out server actions, route handlers, cookies, middleware/proxy, ISR, and `next/image` optimization (`images.unoptimized`; the import script resizes photos to at most 2000px instead). `cacheComponents` is off because static export doesn't support it. Book pages come from `generateStaticParams` with `dynamicParams = false`. `basePath` comes from `NEXT_PUBLIC_BASE_PATH`, which the workflow sets to `/<repo>`; `trailingSlash: true`.
- **Claims (all client-side, no auth):** the browser calls security-definer SQL functions through supabase-js with the publishable key (`web/src/lib/supabase-browser.ts`). Every rule lives in SQL (`supabase/migrations/20261218010000_claims.sql`), never only in UI code.
  - `family_members` (the allowlist, keyed by lowercase email) and `claims` (`book_id` primary key, so one claim per book) have RLS on with **no** policies and no grants to anon. Visitors never read emails directly.
  - Public functions: `family_name(email)`, `claimed_book_ids()`, `my_claimed_book_ids(email)`, `claim_book(book_id, email)` (returns `claimed` / `already_yours` / `taken` / `not_family` / `no_such_book`), and `release_book(book_id, email)`.
  - Known trade-off the owner accepted: nothing verifies that someone owns the email they type, so anyone who knows a family member's email could claim or release as them.
  - `web/src/components/family-provider.tsx` remembers the member in localStorage, holds the live claim sets, and refreshes them on window focus. If claims can't load (paused database, missing tables), the claim UI is hidden and the site still works as a plain catalog.
- **Next.js version:** this is a newer Next.js. Read `web/node_modules/next/dist/docs/` before using framework APIs (see `web/AGENTS.md`).
- **Windows build quirks:** in Git Bash, set `MSYS_NO_PATHCONV=1` when passing `NEXT_PUBLIC_BASE_PATH=/...`, or the path gets rewritten into a Windows path. A Windows `next build` also writes client-prefetch files into nested folders (`__next.books/$d$id/...` instead of `__next.books.$d$id....txt`), so client navigation falls back to full page loads. Linux CI builds are correct.
- **Free-tier pausing:** Supabase pauses free projects when they go unused. Browsing never touches the database at runtime, and the scheduled deploy's database reads keep the project awake.
- **Client filtering:** search, filters, and sort run in the browser (`web/src/components/catalog-browser.tsx`) over the full book list, which is fine at hundreds of books.
- `web/src/lib/catalog.ts` is `server-only`; helpers needed in client components go in `web/src/lib/format.ts`.

## Domain notes

- Most books are **Easton Press** (gilt-tooled leather, publisher logo at the base of the spine). The owner plans to keep most of them and sell a few. Unread copies are marked "Fine (unread)" and get a condition multiplier on the Assumptions sheet.
- Books that aren't Easton Press are mostly giveaways; the valuation flags exceptions worth researching.
- Photos overlap (for example, IMG_4980 and IMG_4981 show the same shelf), so deduplicate when cataloging new photos.
