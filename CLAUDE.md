# CLAUDE.md

This file provides guidance to Claude Code (claude.ai/code) when working with code in this repository.

## Project

A catalog of the books at the owner's parents' house, built from bookshelf photos. Anyone can browse; family members on an allowlist can claim books by entering their email.

**Browsing is public by the owner's decision**, shelf photos included: never put the catalog behind a login. **Claiming deliberately has no sign-in**: the owner rejected Supabase Auth and email codes because they need custom SMTP. A family member types an email, and it must be on the family list. Don't reintroduce auth unless asked.

## Layout

- `img/` and `book_catalog_prototype.xlsx` are **local only and git-ignored**: the repo is public, and these hold photos of a private home and valuation data. Their contents reach Supabase through the import script.
- `img/`: shelf photos (`IMG_*.jpg` / `.png`), the source material. The file stem is the photo ID used everywhere else. iPhone photos arrive as HEIC, which neither sharp nor the import reads: convert them first (Pillow + `pillow-heif`, pixels only, so no EXIF/GPS is kept). The HEIC originals can stay; the import ignores them.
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
- **Import:** columns are matched by **header text** on the `Catalog` sheet, not by position. Formula cells are read from Excel's cached results, so the workbook must have been saved by Excel. `books.id` is the spreadsheet `ID` column and is the upsert key; claims reference it, so never renumber existing rows. Rows removed from the spreadsheet are **not** deleted from the DB. Only photos that some book references are uploaded (the bucket is public), so an outtake in `img/` stays local.
- **Cataloging new photos:** neighbouring photos overlap, and new shots often re-show shelves already cataloged. A book already in the catalog keeps its ID; point its `Photo` / `Shelf / Location` at the clearer new photo instead of adding a row. Separate physical copies (side by side, or in different places) are separate rows. Append rows by copying the last row in Excel (COM) so formulas and both data validations extend, then widen the `Summary` ranges.
- **Privacy split:** `books` and `photos` are readable by everyone through row-level security. `book_valuations` (prices, sell/keep suggestions, research notes) has RLS enabled with no policies, so only the secret key can read it. Keep dollar values and notes out of anything the site reads with the publishable key.
- **Static export (GitHub Pages):** `output: "export"`, so there's no server at runtime. This rules out server actions, route handlers, cookies, middleware/proxy, ISR, and `next/image` optimization (`images.unoptimized`; the import script resizes photos to at most 2000px instead). `cacheComponents` is off because static export doesn't support it. Book pages come from `generateStaticParams` with `dynamicParams = false`. `basePath` comes from `NEXT_PUBLIC_BASE_PATH`, which the workflow sets to `/<repo>`; `trailingSlash: true`.
- **Claims (all client-side, no auth):** the browser calls security-definer SQL functions through supabase-js with the publishable key (`web/src/lib/supabase-browser.ts`). Every rule lives in SQL (`supabase/migrations/20261218010000_claims.sql`), never only in UI code.
  - `family_members` (the allowlist, keyed by lowercase email) and `claims` (`book_id` primary key, so one claim per book) have RLS on with **no** policies and no grants to anon. Visitors never read emails directly.
  - Public functions: `family_name(email)`, `claimed_book_ids()`, `my_claimed_book_ids(email)`, `claim_book(book_id, email)` (returns `claimed` / `already_yours` / `taken` / `not_family` / `no_such_book`), and `release_book(book_id, email)`.
  - Known trade-off the owner accepted: nothing verifies that someone owns the email they type, so anyone who knows a family member's email could claim or release as them.
  - `web/src/components/family-provider.tsx` remembers the member in localStorage, holds the live claim sets, and refreshes them on window focus. If claims can't load (paused database, missing tables), the claim UI is hidden and the site still works as a plain catalog.
- **Next.js version:** this is a newer Next.js. Read `web/node_modules/next/dist/docs/` before using framework APIs (see `web/AGENTS.md`).
- **Windows build quirks:** in Git Bash, set `MSYS_NO_PATHCONV=1` when passing `NEXT_PUBLIC_BASE_PATH=/...`, or the path gets rewritten into a Windows path. A Windows `next build` also writes client-prefetch files into nested folders (`__next.books/$d$id/...` instead of `__next.books.$d$id....txt`), so client navigation falls back to full page loads. Linux CI builds are correct.
- **Network restrictions:** direct Postgres and pooler connections are limited to the owner's IP; nothing in this project uses them. They don't affect the HTTPS Data API, Storage, supabase-js scripts, the dashboard SQL Editor, or CI. To change them, use the Supabase CLI via `npx supabase` (`supabase login` first) and `network-restrictions get|update --remote=<project-ref> --db-allow-cidr <cidr>/32 --experimental --yes`. `update` replaces the list unless you pass `--append`.
- **Free-tier pausing:** Supabase pauses free projects when they go unused. Browsing never touches the database at runtime, and the scheduled deploy's database reads keep the project awake.
- **Client filtering:** search, filters, and sort run in the browser (`web/src/components/catalog-browser.tsx`) over the full book list, with normalized search and sort keys precomputed once per book. Only rendering is limited: the table and cards show 100 rows at a time ("Show 100 more" / "Show all"), because rendering all ~1000 rows made search lag on phones. Changing a filter or the sort starts again at 100. How far the list was expanded lives in module scope, so Back from a book page keeps it, and a reload (and hydration) starts at 100.
- **Theme:** `<html data-theme="light|dark">` drives the CSS variables in `globals.css` and Tailwind's `dark:` variant (`@custom-variant`). An inline script in the root layout (`themeScript` in `web/src/lib/theme.ts`) sets it before first paint from `localStorage` (`benbow-books:theme`), otherwise from the device setting. `ThemeToggle` writes both. The script must stay in a non-`"use client"` module, because the server layout imports it as a string.
- **1000-row cap:** Supabase's Data API returns at most 1000 rows per request and truncates silently. `getBooks()` pages with `.range()` and checks the total against an exact count; any new list query (including RPCs returning sets) must do the same once it can exceed 1000.
- `web/src/lib/catalog.ts` is `server-only`; helpers needed in client components go in `web/src/lib/format.ts`.

## Domain notes

- Most books are **Easton Press** (gilt-tooled leather, publisher logo at the base of the spine). The owner plans to keep most of them and sell a few. Unread copies are marked "Fine (unread)" and get a condition multiplier on the Assumptions sheet.
- Books that aren't Easton Press are mostly giveaways; the valuation flags exceptions worth researching.
- Photos overlap (for example, IMG_4980 and IMG_4981 show the same shelf), so deduplicate when cataloging new photos.
