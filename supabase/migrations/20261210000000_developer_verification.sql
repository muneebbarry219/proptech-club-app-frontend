-- ═════════════════════════════════════════════════════════════════════════════
-- Developer self-registration and verification
--
-- Run AFTER 20261209000000_distribution_platform.sql.
--
-- • A signed-in user registers their own developer company. It starts as
--   'pending' and the user becomes its owner.
-- • A LandTrack admin checks the documents and then approves, rejects or
--   suspends the company, the same way brokers are approved.
-- • Until the company is approved, its members cannot create projects, upload
--   inventory, see brokers or approve reservations. The database enforces this,
--   not only the app.
-- • Companies that already exist are marked approved, so nothing breaks.
-- • Runs as one transaction: if any statement fails, nothing changes.
-- ═════════════════════════════════════════════════════════════════════════════

begin;

-- ─── 1. Verification columns on the company ─────────────────────────────────
-- Existing companies were created by an admin, so they start approved.
alter table public.dist_developers
  add column status text not null default 'approved'
    check (status in ('pending','approved','rejected','suspended')),
  add column documents_verified boolean not null default true,
  add column website     text not null default '',
  add column created_by  uuid unique references auth.users(id) on delete set null,
  add column applied_at  timestamptz not null default now(),
  add column approved_at timestamptz,
  add column approved_by uuid references auth.users(id) on delete set null;

update public.dist_developers set approved_at = created_at, applied_at = created_at;

-- From now on new companies start pending and unverified.
alter table public.dist_developers
  alter column status set default 'pending',
  alter column documents_verified set default false;

create index dist_developers_status_idx on public.dist_developers(status);

-- ─── 2. Private verification details (only the company and admins see them) ─
create table public.dist_developer_kyc (
  developer_id  uuid primary key references public.dist_developers(id) on delete cascade,
  contact_name  text not null default '',
  designation   text not null default '',
  phone         text not null default '',
  email         text not null default '',
  license_no    text not null default '',
  address       text not null default '',
  documents_url text not null default '' check (documents_url = '' or documents_url ~* '^https://'),
  review_note   text not null default '',
  updated_at    timestamptz not null default now()
);

insert into public.dist_developer_kyc (developer_id)
select id from public.dist_developers
on conflict do nothing;

-- Activity feed gets a 'developer' kind.
alter table public.dist_activity drop constraint dist_activity_kind_check;
alter table public.dist_activity add constraint dist_activity_kind_check
  check (kind in ('project','inventory','broker','access','lead','reservation','sale','commission','developer'));

-- ─── 3. Permission helpers ──────────────────────────────────────────────────
-- Membership in any status: lets a pending company see its own application.
create function public.dist_is_developer_member_any(p_developer_id uuid)
returns boolean language sql stable security definer set search_path = public as $$
  select exists (select 1 from dist_developer_members where developer_id = p_developer_id and user_id = auth.uid())
$$;

-- The helpers below keep their names, so every existing policy and function
-- now requires an APPROVED company.
create or replace function public.dist_is_developer_member(p_developer_id uuid)
returns boolean language sql stable security definer set search_path = public as $$
  select exists (
    select 1 from dist_developer_members m join dist_developers d on d.id = m.developer_id
    where m.developer_id = p_developer_id and m.user_id = auth.uid() and d.status = 'approved'
  )
$$;

create or replace function public.dist_is_any_developer_member()
returns boolean language sql stable security definer set search_path = public as $$
  select exists (
    select 1 from dist_developer_members m join dist_developers d on d.id = m.developer_id
    where m.user_id = auth.uid() and d.status = 'approved'
  )
$$;

create or replace function public.dist_can_manage_project(p_project_id uuid)
returns boolean language sql stable security definer set search_path = public as $$
  select dist_is_admin() or exists (
    select 1 from dist_projects p
    join dist_developer_members m on m.developer_id = p.developer_id
    join dist_developers d on d.id = p.developer_id
    where p.id = p_project_id and m.user_id = auth.uid() and d.status = 'approved'
  )
$$;

-- Brokers only see projects of approved companies.
create or replace function public.dist_broker_can_see_project(p_project_id uuid)
returns boolean language sql stable security definer set search_path = public as $$
  select exists (
    select 1 from dist_project_access a
    join dist_projects p on p.id = a.project_id
    join dist_developers d on d.id = p.developer_id
    where a.project_id = p_project_id and p.status = 'active' and d.status = 'approved'
      and a.broker_id = dist_my_broker_id()
  )
$$;

-- ─── 4. Guard: only admins change verification ──────────────────────────────
create function public.dist_developers_guard()
returns trigger language plpgsql security definer set search_path = public as $$
declare
  v_rpc boolean := coalesce(current_setting('dist.rpc', true), '') = 'on';
  v_becomes_approved boolean;
begin
  if tg_op = 'UPDATE' then
    if not dist_is_admin() and not v_rpc and (
         new.status is distinct from old.status
      or new.documents_verified is distinct from old.documents_verified
      or new.created_by is distinct from old.created_by
      or new.applied_at is distinct from old.applied_at
      or new.approved_at is distinct from old.approved_at
      or new.approved_by is distinct from old.approved_by) then
      raise exception 'Only LandTrack can change a company''s verification.';
    end if;
    v_becomes_approved := new.status = 'approved' and old.status <> 'approved';
  else
    v_becomes_approved := new.status = 'approved';
  end if;

  if v_becomes_approved then
    if not new.documents_verified then
      raise exception 'Verify the developer''s documents before approving.';
    end if;
    new.approved_at := coalesce(new.approved_at, now());
    new.approved_by := coalesce(auth.uid(), new.approved_by);
  end if;
  return new;
end $$;

create trigger dist_developers_guard before insert or update on public.dist_developers
for each row execute function public.dist_developers_guard();

-- Every company gets its (empty) private details row.
create function public.dist_developers_add_kyc()
returns trigger language plpgsql security definer set search_path = public as $$
begin
  insert into dist_developer_kyc (developer_id) values (new.id) on conflict do nothing;
  return new;
end $$;

create trigger dist_developers_add_kyc after insert on public.dist_developers
for each row execute function public.dist_developers_add_kyc();

create function public.dist_developer_kyc_guard()
returns trigger language plpgsql security definer set search_path = public as $$
begin
  if not dist_is_admin() and coalesce(current_setting('dist.rpc', true), '') <> 'on'
     and new.review_note is distinct from old.review_note then
    raise exception 'Only LandTrack can write the review note.';
  end if;
  new.updated_at := now();
  return new;
end $$;

create trigger dist_developer_kyc_guard before update on public.dist_developer_kyc
for each row execute function public.dist_developer_kyc_guard();

-- ─── 5. Row Level Security ──────────────────────────────────────────────────
-- Approved company names are public to signed-in users; pending, rejected and
-- suspended companies are visible only to their own members and admins.
drop policy dist_developers_select on public.dist_developers;
create policy dist_developers_select on public.dist_developers for select to authenticated
  using (status = 'approved' or public.dist_is_admin() or public.dist_is_developer_member_any(id));

alter table public.dist_developer_kyc enable row level security;
create policy dist_developer_kyc_select on public.dist_developer_kyc for select to authenticated
  using (public.dist_is_admin() or public.dist_is_developer_member_any(developer_id));
create policy dist_developer_kyc_admin on public.dist_developer_kyc for all to authenticated
  using (public.dist_is_admin()) with check (public.dist_is_admin());

revoke all on public.dist_developer_kyc from anon;
grant select, insert, update, delete on public.dist_developer_kyc to authenticated;

-- ─── 6. Register (or resubmit) a developer company ──────────────────────────
-- First call creates the company as 'pending' and makes the caller its owner.
-- After a rejection, calling it again updates the details and sends it back
-- to 'pending'. Returns the company id.
create function public.dist_register_developer(
  p_name text, p_country text, p_city text, p_tagline text, p_website text,
  p_contact_name text, p_designation text, p_phone text, p_email text,
  p_license_no text, p_address text, p_documents_url text
) returns uuid
language plpgsql security definer set search_path = public as $$
declare
  v_uid uuid := auth.uid();
  v_dev dist_developers;
  v_docs text := trim(coalesce(p_documents_url, ''));
begin
  if v_uid is null then raise exception 'Please sign in first.'; end if;
  if length(trim(coalesce(p_name, ''))) = 0 then raise exception 'Company name is required.'; end if;
  if length(trim(coalesce(p_country, ''))) = 0 then raise exception 'Country is required.'; end if;
  if length(trim(coalesce(p_contact_name, ''))) = 0 then raise exception 'Contact person is required.'; end if;
  if length(dist_normalize_phone(p_phone)) < 7 then raise exception 'Enter a valid phone number.'; end if;
  if trim(coalesce(p_email, '')) !~ '^\S+@\S+\.\S+$' then raise exception 'Enter a valid email address.'; end if;
  if length(trim(coalesce(p_license_no, ''))) = 0 then raise exception 'Company registration / license no. is required.'; end if;
  if v_docs <> '' and v_docs !~* '^https://' then raise exception 'The documents link must start with https://'; end if;

  perform set_config('dist.rpc', 'on', true);

  select * into v_dev from dist_developers where created_by = v_uid for update;

  if v_dev.id is null then
    if exists (select 1 from dist_developer_members where user_id = v_uid) then
      raise exception 'Your account is already linked to a developer company.';
    end if;
    insert into dist_developers (name, country, city, tagline, website, status, documents_verified, created_by)
    values (trim(p_name), trim(p_country), trim(coalesce(p_city, '')), trim(coalesce(p_tagline, '')),
            trim(coalesce(p_website, '')), 'pending', false, v_uid)
    returning * into v_dev;
    insert into dist_developer_members (developer_id, user_id) values (v_dev.id, v_uid);
    perform dist_log('developer', format('%s applied to join as a developer.', v_dev.name));
  elsif v_dev.status in ('pending', 'rejected') then
    update dist_developers set
      name = trim(p_name), country = trim(p_country), city = trim(coalesce(p_city, '')),
      tagline = trim(coalesce(p_tagline, '')), website = trim(coalesce(p_website, '')),
      status = 'pending', documents_verified = false,
      applied_at = case when v_dev.status = 'rejected' then now() else applied_at end
    where id = v_dev.id;
    if v_dev.status = 'rejected' then
      perform dist_log('developer', format('%s resubmitted its developer application.', trim(p_name)));
    end if;
  else
    raise exception 'Your company is already %. Contact LandTrack to change its details.', v_dev.status;
  end if;

  update dist_developer_kyc set
    contact_name = trim(p_contact_name), designation = trim(coalesce(p_designation, '')),
    phone = trim(p_phone), email = trim(p_email), license_no = trim(p_license_no),
    address = trim(coalesce(p_address, '')), documents_url = v_docs
  where developer_id = v_dev.id;

  return v_dev.id;
end $$;

-- ─── 7. Admin review (status change + optional note, logged) ────────────────
create function public.dist_review_developer(p_developer_id uuid, p_status text, p_note text default '')
returns void
language plpgsql security definer set search_path = public as $$
declare
  v_dev dist_developers;
begin
  if not dist_is_admin() then raise exception 'Only LandTrack admins can review developers.'; end if;
  if p_status not in ('pending','approved','rejected','suspended') then raise exception 'Unknown status.'; end if;
  select * into v_dev from dist_developers where id = p_developer_id for update;
  if v_dev.id is null then raise exception 'Developer not found.'; end if;
  if p_status = 'approved' and not v_dev.documents_verified then
    raise exception 'Verify the developer''s documents before approving.';
  end if;

  update dist_developers set status = p_status where id = p_developer_id;
  update dist_developer_kyc set review_note = trim(coalesce(p_note, '')) where developer_id = p_developer_id;

  perform dist_log('developer', format('%s was %s by LandTrack.', v_dev.name,
    case p_status when 'approved' then case when v_dev.status = 'suspended' then 'reinstated' else 'approved' end
                  when 'rejected' then 'rejected' when 'suspended' then 'suspended' else 'moved back to review' end));
end $$;

-- ─── 8. Function grants ─────────────────────────────────────────────────────
revoke execute on function
  public.dist_is_developer_member_any(uuid), public.dist_developers_guard(), public.dist_developer_kyc_guard(),
  public.dist_developers_add_kyc(),
  public.dist_register_developer(text, text, text, text, text, text, text, text, text, text, text, text),
  public.dist_review_developer(uuid, text, text)
from public, anon;

grant execute on function
  public.dist_is_developer_member_any(uuid),
  public.dist_register_developer(text, text, text, text, text, text, text, text, text, text, text, text),
  public.dist_review_developer(uuid, text, text)
to authenticated;

commit;
