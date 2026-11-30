-- ============================================================
-- Flera användare per konto (Redaktör och Admin)
-- Kör en gång i Supabase, SQL Editor. Går att köra om.
--
-- Ett konto har en ägare (profiles.id = sites.owner_id). Ägaren kan bjuda in
-- fler personer som medlemmar med roll 'editor' (redigerar sajten) eller
-- 'admin' (kan dessutom bjuda in, publicera, hantera domän och ta bort sajt).
-- Fakturering och kontoborttagning är fortfarande bara ägarens.
-- ============================================================

create table if not exists account_members (
  id uuid primary key default gen_random_uuid(),
  owner_id uuid not null references profiles (id) on delete cascade,
  user_id uuid not null references profiles (id) on delete cascade,
  role text not null check (role in ('admin', 'editor')),
  created_at timestamptz not null default now(),
  unique (owner_id, user_id)
);
create index if not exists account_members_user_idx on account_members (user_id);
alter table account_members enable row level security;
drop policy if exists "Ägare och medlem kan läsa medlemmar" on account_members;
create policy "Ägare och medlem kan läsa medlemmar" on account_members for select
  using (owner_id = auth.uid() or user_id = auth.uid() or public.is_staff());
-- Skrivs bara av servern (service role), inga skrivpolicyer för klienten.

create table if not exists account_invites (
  id uuid primary key default gen_random_uuid(),
  owner_id uuid not null references profiles (id) on delete cascade,
  email text not null,
  role text not null check (role in ('admin', 'editor')),
  token uuid not null default gen_random_uuid() unique,
  invited_by uuid references profiles (id) on delete set null,
  created_at timestamptz not null default now(),
  expires_at timestamptz not null default (now() + interval '14 days'),
  accepted_at timestamptz
);
create index if not exists account_invites_owner_idx on account_invites (owner_id);
alter table account_invites enable row level security;
-- Inga policyer: bara servern (service role) når inbjudningarna.

-- Hjälpfunktioner för behörighet. SECURITY DEFINER så att de kan läsa
-- account_members oavsett radnivåpolicyer.
create or replace function public.can_act_for(o uuid)
returns boolean language sql stable security definer set search_path = public as $$
  select auth.uid() = o
      or exists (select 1 from public.account_members m where m.owner_id = o and m.user_id = auth.uid());
$$;

create or replace function public.can_admin_for(o uuid)
returns boolean language sql stable security definer set search_path = public as $$
  select auth.uid() = o
      or exists (select 1 from public.account_members m where m.owner_id = o and m.user_id = auth.uid() and m.role = 'admin');
$$;

-- Skriv om de befintliga radnivåpolicyerna så att även medlemmar släpps in.
-- Bara texten "ägaren = inloggad" byts ut mot can_act_for(...). Att ta bort en
-- sajt kräver can_admin_for. Staff-policyer och allt annat rörs inte.
do $$
declare
  r record;
  fn text;
  q text;
  w text;
  tabs text[] := array[
    'sites','site_pages','site_pageviews','site_form_submissions','site_news_articles',
    'site_assets','share_links','booking_settings','booking_packages','booking_rules',
    'booking_slots','booking_blocks','bookings','site_changes','change_addons','site_versions'
  ];
begin
  for r in
    select tablename, policyname, cmd, qual, with_check
    from pg_policies
    where schemaname = 'public' and tablename = any(tabs)
      and (coalesce(qual,'') like '%owner_id%' or coalesce(with_check,'') like '%owner_id%')
  loop
    fn := case when r.tablename = 'sites' and r.cmd = 'DELETE' then 'can_admin_for' else 'can_act_for' end;
    q := replace(replace(replace(replace(coalesce(r.qual, ''),
          's.owner_id = auth.uid()', 'public.' || fn || '(s.owner_id)'),
          'auth.uid() = s.owner_id', 'public.' || fn || '(s.owner_id)'),
          'owner_id = auth.uid()',   'public.' || fn || '(owner_id)'),
          'auth.uid() = owner_id',   'public.' || fn || '(owner_id)');
    w := replace(replace(replace(replace(coalesce(r.with_check, ''),
          's.owner_id = auth.uid()', 'public.' || fn || '(s.owner_id)'),
          'auth.uid() = s.owner_id', 'public.' || fn || '(s.owner_id)'),
          'owner_id = auth.uid()',   'public.' || fn || '(owner_id)'),
          'auth.uid() = owner_id',   'public.' || fn || '(owner_id)');
    -- redan omskriven (körd tidigare)? hoppa över
    if q = coalesce(r.qual, '') and w = coalesce(r.with_check, '') then
      continue;
    end if;
    if r.qual is not null and r.with_check is not null then
      execute format('alter policy %I on public.%I using (%s) with check (%s)', r.policyname, r.tablename, q, w);
    elsif r.qual is not null then
      execute format('alter policy %I on public.%I using (%s)', r.policyname, r.tablename, q);
    else
      execute format('alter policy %I on public.%I with check (%s)', r.policyname, r.tablename, w);
    end if;
    raise notice 'Skrev om policy % på %', r.policyname, r.tablename;
  end loop;
end $$;

-- Kontroll: ska inte returnera några rader. Rader här betyder att en policy
-- fortfarande bara släpper in ägaren.
select tablename, policyname, qual, with_check
from pg_policies
where schemaname = 'public'
  and tablename in ('sites','site_pages','site_pageviews','site_form_submissions','site_news_articles',
    'site_assets','share_links','booking_settings','booking_packages','booking_rules',
    'booking_slots','booking_blocks','bookings','site_changes','change_addons','site_versions')
  and (coalesce(qual,'') like '%auth.uid()%' or coalesce(with_check,'') like '%auth.uid()%')
  and coalesce(qual,'') not like '%can_%for(%' and coalesce(with_check,'') not like '%can_%for(%'
  and coalesce(qual,'') not like '%is_staff()%';
