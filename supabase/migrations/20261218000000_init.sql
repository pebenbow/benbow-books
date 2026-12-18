-- Benbow Books: initial schema.
-- Public (anon) can read the catalog; valuations are private (service role only).

-- Shelf photos. Files live in the public `shelf-photos` storage bucket.
create table public.photos (
  id           text primary key,              -- file stem, e.g. 'IMG_4978'
  storage_path text not null,                 -- object path inside the shelf-photos bucket
  width        integer not null,
  height       integer not null,
  created_at   timestamptz not null default now()
);

-- One row per physical book (or per partial set, when cataloged as a unit).
-- `id` is the catalog ID from the spreadsheet and is the import/upsert key.
create table public.books (
  id            bigint primary key,
  title         text not null,
  author        text,
  publisher     text,
  easton_press  text not null check (easton_press in ('yes', 'likely', 'no')),
  category      text,
  shelf         text,
  photo_id      text references public.photos (id) on delete set null,
  id_confidence text check (id_confidence in ('high', 'medium', 'low')),
  condition     text,
  created_at    timestamptz not null default now(),
  updated_at    timestamptz not null default now()
);

create index books_photo_id_idx on public.books (photo_id);

-- Prices and keep/sell/give-away suggestions. Private on purpose: the owner
-- may not want family browsers to see dollar values.
create table public.book_valuations (
  book_id              bigint primary key references public.books (id) on delete cascade,
  base_low             numeric(10, 2),
  base_high            numeric(10, 2),
  condition_multiplier numeric(4, 2),
  est_low              numeric(10, 2),
  est_high             numeric(10, 2),
  est_mid              numeric(10, 2),
  suggested_action     text,
  notes                text,
  updated_at           timestamptz not null default now()
);

-- Row-level security
alter table public.photos          enable row level security;
alter table public.books           enable row level security;
alter table public.book_valuations enable row level security;

create policy "Catalog photos are publicly readable"
  on public.photos for select to anon, authenticated using (true);

create policy "Catalog books are publicly readable"
  on public.books for select to anon, authenticated using (true);

-- No policies on book_valuations: only the service role (import script) can access it.

grant select on public.photos, public.books to anon, authenticated;
revoke all on public.book_valuations from anon, authenticated;
grant all on public.photos, public.books, public.book_valuations to service_role;

-- Public bucket for shelf photos (readable by URL; writes require the service role).
insert into storage.buckets (id, name, public)
values ('shelf-photos', 'shelf-photos', true)
on conflict (id) do nothing;
