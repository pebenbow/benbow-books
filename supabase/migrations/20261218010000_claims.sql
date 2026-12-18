-- Benbow Books: book claims by email (no sign-in).
-- Browsing stays public. Family members type their email to claim; only emails on the family
-- list can claim, and each book can be claimed once. Emails are never readable by visitors:
-- all access goes through the security-definer functions below.
--
-- Idempotent: safe to re-run, and safe whether or not the earlier sign-in-based draft was applied.

-- Clean up the earlier sign-in-based draft, if present (its claims table had a user_id column).
-- The old table goes first: its policies depend on is_family().
do $$
begin
  if exists (
    select 1 from information_schema.columns
    where table_schema = 'public' and table_name = 'claims' and column_name = 'user_id'
  ) then
    drop table public.claims;
  end if;
end $$;
drop function if exists public.hook_family_only_signup(jsonb);
drop function if exists public.is_family();

-- Who may claim books. Managed with `npm run family` (service role).
create table if not exists public.family_members (
  email      text primary key check (email = lower(email)),
  name       text not null,
  created_at timestamptz not null default now()
);

-- One row per claimed book; the primary key makes a second claim on the same book fail.
create table if not exists public.claims (
  book_id    bigint primary key references public.books (id) on delete cascade,
  email      text not null check (email = lower(email)),
  claimed_at timestamptz not null default now()
);

create index if not exists claims_email_idx on public.claims (email);

-- No direct table access for visitors; only the functions below.
alter table public.family_members enable row level security;
alter table public.claims         enable row level security;
drop policy if exists "Members can read their own family entry" on public.family_members;
revoke all on public.family_members, public.claims from anon, authenticated;
grant all on public.family_members, public.claims to service_role;

-- Name for a family-list email, or null if not on the list.
create or replace function public.family_name(p_email text)
returns text
language sql stable security definer set search_path = ''
as $$
  select name from public.family_members where email = lower(trim(p_email));
$$;

-- IDs of all claimed books (public: shows availability, not who).
create or replace function public.claimed_book_ids()
returns setof bigint
language sql stable security definer set search_path = ''
as $$
  select book_id from public.claims;
$$;

-- IDs of books claimed by this email.
create or replace function public.my_claimed_book_ids(p_email text)
returns setof bigint
language sql stable security definer set search_path = ''
as $$
  select book_id from public.claims where email = lower(trim(p_email));
$$;

-- Claim a book. Returns 'claimed', 'already_yours', 'taken', 'not_family', or 'no_such_book'.
create or replace function public.claim_book(p_book_id bigint, p_email text)
returns text
language plpgsql security definer set search_path = ''
as $$
declare
  v_email    text := lower(trim(p_email));
  v_inserted integer;
  v_owner    text;
begin
  if not exists (select 1 from public.family_members where email = v_email) then
    return 'not_family';
  end if;
  if not exists (select 1 from public.books where id = p_book_id) then
    return 'no_such_book';
  end if;

  insert into public.claims (book_id, email) values (p_book_id, v_email)
  on conflict (book_id) do nothing;
  get diagnostics v_inserted = row_count;
  if v_inserted = 1 then
    return 'claimed';
  end if;

  select email into v_owner from public.claims where book_id = p_book_id;
  return case when v_owner = v_email then 'already_yours' else 'taken' end;
end;
$$;

-- Release a book claimed by this email. Returns true if a claim was removed.
create or replace function public.release_book(p_book_id bigint, p_email text)
returns boolean
language plpgsql security definer set search_path = ''
as $$
begin
  delete from public.claims where book_id = p_book_id and email = lower(trim(p_email));
  return found;
end;
$$;

revoke execute on function
  public.family_name(text), public.claimed_book_ids(), public.my_claimed_book_ids(text),
  public.claim_book(bigint, text), public.release_book(bigint, text)
from public;
grant execute on function
  public.family_name(text), public.claimed_book_ids(), public.my_claimed_book_ids(text),
  public.claim_book(bigint, text), public.release_book(bigint, text)
to anon, authenticated, service_role;
