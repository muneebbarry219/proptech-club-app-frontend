-- ═══════════════════════════════════════════════════════════════════
-- ONE-TIME SETUP: developer verification, one role per account,
-- remove applications, NTN/CNIC document upload.
-- Same as migrations 20261210…20261213, combined into one transaction.
-- Safe to run more than once in Supabase SQL Editor. If anything fails, nothing changes.
-- ═══════════════════════════════════════════════════════════════════

begin;

-- ─────────────── 20261210000000_developer_verification.sql ───────────────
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


-- ─── 1. Verification columns on the company ─────────────────────────────────
-- Existing companies were created by an admin, so they start approved.
alter table public.dist_developers
  add column if not exists status text not null default 'approved'
    check (status in ('pending','approved','rejected','suspended')),
  add column if not exists documents_verified boolean not null default true,
  add column if not exists website     text not null default '',
  add column if not exists created_by  uuid unique references auth.users(id) on delete set null,
  add column if not exists applied_at  timestamptz not null default now(),
  add column if not exists approved_at timestamptz,
  add column if not exists approved_by uuid references auth.users(id) on delete set null;

update public.dist_developers set approved_at = created_at, applied_at = created_at
where status = 'approved' and approved_at is null;

-- From now on new companies start pending and unverified.
alter table public.dist_developers
  alter column status set default 'pending',
  alter column documents_verified set default false;

create index if not exists dist_developers_status_idx on public.dist_developers(status);

-- ─── 2. Private verification details (only the company and admins see them) ─
create table if not exists public.dist_developer_kyc (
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
alter table public.dist_activity drop constraint if exists dist_activity_kind_check;
alter table public.dist_activity add constraint dist_activity_kind_check
  check (kind in ('project','inventory','broker','access','lead','reservation','sale','commission','developer'));

-- ─── 3. Permission helpers ──────────────────────────────────────────────────
-- Membership in any status: lets a pending company see its own application.
create or replace function public.dist_is_developer_member_any(p_developer_id uuid)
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
create or replace function public.dist_developers_guard()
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

drop trigger if exists dist_developers_guard on public.dist_developers;
create trigger dist_developers_guard before insert or update on public.dist_developers
for each row execute function public.dist_developers_guard();

-- Every company gets its (empty) private details row.
create or replace function public.dist_developers_add_kyc()
returns trigger language plpgsql security definer set search_path = public as $$
begin
  insert into dist_developer_kyc (developer_id) values (new.id) on conflict do nothing;
  return new;
end $$;

drop trigger if exists dist_developers_add_kyc on public.dist_developers;
create trigger dist_developers_add_kyc after insert on public.dist_developers
for each row execute function public.dist_developers_add_kyc();

create or replace function public.dist_developer_kyc_guard()
returns trigger language plpgsql security definer set search_path = public as $$
begin
  if not dist_is_admin() and coalesce(current_setting('dist.rpc', true), '') <> 'on'
     and new.review_note is distinct from old.review_note then
    raise exception 'Only LandTrack can write the review note.';
  end if;
  new.updated_at := now();
  return new;
end $$;

drop trigger if exists dist_developer_kyc_guard on public.dist_developer_kyc;
create trigger dist_developer_kyc_guard before update on public.dist_developer_kyc
for each row execute function public.dist_developer_kyc_guard();

-- ─── 5. Row Level Security ──────────────────────────────────────────────────
-- Approved company names are public to signed-in users; pending, rejected and
-- suspended companies are visible only to their own members and admins.
drop policy if exists dist_developers_select on public.dist_developers;
create policy dist_developers_select on public.dist_developers for select to authenticated
  using (status = 'approved' or public.dist_is_admin() or public.dist_is_developer_member_any(id));

alter table public.dist_developer_kyc enable row level security;
drop policy if exists dist_developer_kyc_select on public.dist_developer_kyc;
create policy dist_developer_kyc_select on public.dist_developer_kyc for select to authenticated
  using (public.dist_is_admin() or public.dist_is_developer_member_any(developer_id));
drop policy if exists dist_developer_kyc_admin on public.dist_developer_kyc;
create policy dist_developer_kyc_admin on public.dist_developer_kyc for all to authenticated
  using (public.dist_is_admin()) with check (public.dist_is_admin());

revoke all on public.dist_developer_kyc from anon;
grant select, insert, update, delete on public.dist_developer_kyc to authenticated;

-- ─── 6. Register (or resubmit) a developer company ──────────────────────────
-- First call creates the company as 'pending' and makes the caller its owner.
-- After a rejection, calling it again updates the details and sends it back
-- to 'pending'. Returns the company id.
create or replace function public.dist_register_developer(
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
create or replace function public.dist_review_developer(p_developer_id uuid, p_status text, p_note text default '')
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


-- ─────────────── 20261211000000_one_role_per_account.sql ───────────────
-- ═════════════════════════════════════════════════════════════════════════════
-- One distribution role per account: developer OR broker, never both.
--
-- Run AFTER 20261210000000_developer_verification.sql.
--
-- • An account linked to a developer company cannot apply as a broker.
-- • An account with a broker application (any status) cannot register or be
--   linked to a developer company.
-- • Enforced by triggers, so it holds for the app, the RPCs and admin actions.
-- • Existing data is not changed. The check at the end of this file lists any
--   account that already has both roles, so LandTrack can clean it up.
-- • Runs as one transaction: if any statement fails, nothing changes.
-- ═════════════════════════════════════════════════════════════════════════════


create or replace function public.dist_brokers_one_role()
returns trigger language plpgsql security definer set search_path = public as $$
begin
  if new.user_id is not null
     and (tg_op = 'INSERT' or new.user_id is distinct from old.user_id)
     and exists (select 1 from dist_developer_members where user_id = new.user_id) then
    raise exception 'This account is registered as a developer, so it cannot apply as a broker.';
  end if;
  return new;
end $$;

drop trigger if exists dist_brokers_one_role on public.dist_brokers;
create trigger dist_brokers_one_role before insert or update of user_id on public.dist_brokers
for each row execute function public.dist_brokers_one_role();

create or replace function public.dist_developer_members_one_role()
returns trigger language plpgsql security definer set search_path = public as $$
begin
  if exists (select 1 from dist_brokers where user_id = new.user_id) then
    raise exception 'This account is registered as a broker, so it cannot be a developer.';
  end if;
  return new;
end $$;

drop trigger if exists dist_developer_members_one_role on public.dist_developer_members;
create trigger dist_developer_members_one_role before insert or update of user_id on public.dist_developer_members
for each row execute function public.dist_developer_members_one_role();

-- Give dist_register_developer a clear message before it creates the company row.
create or replace function public.dist_developers_one_role()
returns trigger language plpgsql security definer set search_path = public as $$
begin
  if new.created_by is not null and exists (select 1 from dist_brokers where user_id = new.created_by) then
    raise exception 'This account is registered as a broker, so it cannot register a developer company.';
  end if;
  return new;
end $$;

drop trigger if exists dist_developers_one_role on public.dist_developers;
create trigger dist_developers_one_role before insert on public.dist_developers
for each row execute function public.dist_developers_one_role();

revoke execute on function
  public.dist_brokers_one_role(), public.dist_developer_members_one_role(), public.dist_developers_one_role()
from public, anon, authenticated;


-- After running, this should return no rows. Any row is an account that was
-- already both a broker and a developer before this rule existed.
-- select b.user_id, b.agency, d.name as developer
-- from dist_brokers b
-- join dist_developer_members m on m.user_id = b.user_id
-- join dist_developers d on d.id = m.developer_id;

-- ─────────────── 20261212000000_remove_applications.sql ───────────────
-- ═════════════════════════════════════════════════════════════════════════════
-- Admin: remove a broker or developer application
--
-- Run AFTER 20261211000000_one_role_per_account.sql.
--
-- Lets a LandTrack admin delete an application that was made by mistake (for
-- example a developer who applied as a broker), so that account can register
-- again in the right role.
--
-- Safety rules, checked in the database:
-- • Admins only.
-- • Only applications that are 'pending' or 'rejected'. Approved and suspended
--   accounts are suspended instead, never deleted.
-- • Never when business history exists (leads, reservations, sales,
--   commission for a broker; projects for a developer).
-- • Every removal is written to the activity feed.
-- ═════════════════════════════════════════════════════════════════════════════


create or replace function public.dist_remove_broker_application(p_broker_id uuid)
returns void
language plpgsql security definer set search_path = public as $$
declare
  v_broker dist_brokers;
begin
  if not dist_is_admin() then raise exception 'Only LandTrack admins can remove applications.'; end if;
  select * into v_broker from dist_brokers where id = p_broker_id for update;
  if v_broker.id is null then raise exception 'Broker application not found.'; end if;
  if v_broker.status not in ('pending', 'rejected') then
    raise exception 'Only pending or rejected applications can be removed. Suspend an approved broker instead.';
  end if;
  if exists (select 1 from dist_leads where broker_id = p_broker_id)
     or exists (select 1 from dist_reservations where broker_id = p_broker_id)
     or exists (select 1 from dist_sales where broker_id = p_broker_id)
     or exists (select 1 from dist_commissions where broker_id = p_broker_id) then
    raise exception 'This broker has leads or deals on record, so the application cannot be removed.';
  end if;

  delete from dist_brokers where id = p_broker_id;
  perform dist_log('broker', format('Broker application from %s was removed by LandTrack.', v_broker.agency));
end $$;

create or replace function public.dist_remove_developer_application(p_developer_id uuid)
returns void
language plpgsql security definer set search_path = public as $$
declare
  v_dev dist_developers;
begin
  if not dist_is_admin() then raise exception 'Only LandTrack admins can remove applications.'; end if;
  select * into v_dev from dist_developers where id = p_developer_id for update;
  if v_dev.id is null then raise exception 'Developer application not found.'; end if;
  if v_dev.status not in ('pending', 'rejected') then
    raise exception 'Only pending or rejected applications can be removed. Suspend an approved developer instead.';
  end if;
  if exists (select 1 from dist_projects where developer_id = p_developer_id) then
    raise exception 'This developer has projects on record, so the application cannot be removed.';
  end if;

  -- Members and private verification details are removed with the company (on delete cascade).
  delete from dist_developers where id = p_developer_id;
  perform dist_log('developer', format('Developer application from %s was removed by LandTrack.', v_dev.name));
end $$;

revoke execute on function
  public.dist_remove_broker_application(uuid), public.dist_remove_developer_application(uuid)
from public, anon;
grant execute on function
  public.dist_remove_broker_application(uuid), public.dist_remove_developer_application(uuid)
to authenticated;


-- ─────────────── 20261213000000_developer_documents.sql ───────────────
-- ═════════════════════════════════════════════════════════════════════════════
-- Developer verification documents: NTN and CNIC file upload
--
-- Run AFTER 20261212000000_remove_applications.sql.
--
-- • Private storage bucket "dist-kyc" (not public). Files: PDF, JPG, PNG, WEBP, max 10 MB.
-- • A user can upload only into their own folder: <user id>/…
-- • A file can be read only by the user who uploaded it and LandTrack admins.
-- • The company's NTN and CNIC file paths are saved on its private details row.
-- ═════════════════════════════════════════════════════════════════════════════


alter table public.dist_developer_kyc
  add column if not exists ntn_path  text not null default '',
  add column if not exists cnic_path text not null default '';

-- ─── Storage bucket and access rules ────────────────────────────────────────
insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values ('dist-kyc', 'dist-kyc', false, 10485760,
        array['application/pdf', 'image/jpeg', 'image/png', 'image/webp'])
on conflict (id) do update
  set public = false, file_size_limit = excluded.file_size_limit, allowed_mime_types = excluded.allowed_mime_types;

drop policy if exists dist_kyc_upload_own on storage.objects;
create policy dist_kyc_upload_own on storage.objects for insert to authenticated
  with check (bucket_id = 'dist-kyc' and (storage.foldername(name))[1] = auth.uid()::text);

drop policy if exists dist_kyc_read_own_or_admin on storage.objects;
create policy dist_kyc_read_own_or_admin on storage.objects for select to authenticated
  using (bucket_id = 'dist-kyc' and ((storage.foldername(name))[1] = auth.uid()::text or public.dist_is_admin()));

-- ─── Save the uploaded file paths on the caller's own application ───────────
create or replace function public.dist_set_developer_documents(p_ntn_path text, p_cnic_path text)
returns void
language plpgsql security definer set search_path = public as $$
declare
  v_uid uuid := auth.uid();
  v_dev dist_developers;
  v_prefix text := auth.uid()::text || '/';
begin
  if v_uid is null then raise exception 'Please sign in first.'; end if;
  select * into v_dev from dist_developers where created_by = v_uid;
  if v_dev.id is null then raise exception 'Register your company first.'; end if;
  if v_dev.status not in ('pending', 'rejected') then
    raise exception 'Your company is already %. Contact LandTrack to change its documents.', v_dev.status;
  end if;
  if coalesce(p_ntn_path, '') = '' or coalesce(p_cnic_path, '') = '' then
    raise exception 'Upload both the NTN certificate and the CNIC.';
  end if;
  if left(p_ntn_path, length(v_prefix)) <> v_prefix or left(p_cnic_path, length(v_prefix)) <> v_prefix then
    raise exception 'Invalid document.';
  end if;

  update dist_developer_kyc set ntn_path = p_ntn_path, cnic_path = p_cnic_path where developer_id = v_dev.id;
end $$;

revoke execute on function public.dist_set_developer_documents(text, text) from public, anon;
grant execute on function public.dist_set_developer_documents(text, text) to authenticated;



commit;

notify pgrst, 'reload schema';
