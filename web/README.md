# Benbow Books: web app

A browsable catalog of the family library. Next.js is exported as a static site and hosted on GitHub Pages; Supabase (Postgres and Storage) holds the data and photos.

## First-time setup

1. **Create the schema.** In the Supabase dashboard, open the SQL Editor, paste the contents of `../supabase/migrations/20261218000000_init.sql`, and run it. This creates the tables, the access rules, and the public `shelf-photos` storage bucket.
2. **Configure env.** Copy `.env.example` to `.env.local` and fill in the values from **Project Settings → API Keys**.
3. **Install and import.**
   ```bash
   npm install
   npm run import -- --dry-run   # parse the spreadsheet, write nothing
   npm run import                # resize and upload photos, upsert books and valuations
   ```
4. **Run.** `npm run dev` and open http://localhost:3000

## Commands

| Command | What it does |
|---|---|
| `npm run dev` | Start the dev server |
| `npm run build` | Static export to `out/` (needs Supabase env, since every page is rendered from the database at build time) |
| `npm run preview` | Serve `out/` locally |
| `npm run lint` | ESLint |
| `npm run typecheck` | Generate Next route types, then `tsc --noEmit` |
| `npm run import` | Load `../book_catalog_prototype.xlsx` and `../img/*` into Supabase (`--xlsx`, `--img`, `--dry-run`) |

## Deploying (GitHub Pages)

`.github/workflows/deploy.yml` builds and deploys on every push to `main`, twice a week on a schedule, and on demand from the Actions tab (run **Deploy to GitHub Pages** to publish catalog changes right away). One-time setup in the GitHub repo:

1. **Settings → Pages → Source:** GitHub Actions.
2. **Settings → Secrets and variables → Actions:** add the repository secrets `NEXT_PUBLIC_SUPABASE_URL` and `NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY`. Never add `SUPABASE_SECRET_KEY`; only the local import script uses it.

Because the site is static, data changes in Supabase show up on the next deploy, not right away.
