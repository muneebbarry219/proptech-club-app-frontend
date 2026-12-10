-- ═════════════════════════════════════════════════════════════════════════════
-- International Real Estate Distribution platform
--
-- • Creates NEW objects only, all prefixed dist_. No existing table is changed.
-- • Runs as one transaction: if any statement fails, nothing is created.
-- • Running it a second time fails on its first CREATE ("already exists") and changes nothing.
-- • Business rules mirror features/distribution/logic.ts. Anything that changes
--   more than one row (reservations, sales, commission, lead protection,
--   inventory import) is a SECURITY DEFINER function, so the app cannot bypass it.
-- ═════════════════════════════════════════════════════════════════════════════

begin;

-- ─── 1. Helpers that tables depend on ────────────────────────────────────────

-- 03xx-xxxxxxx, +92 3xx… and 0092 3xx… all become 923xxxxxxxxx
create function public.dist_normalize_phone(p text)
returns text
language sql
immutable
set search_path = ''
as $$
  select case
    when d like '0092%' then substr(d, 3)
    when d like '03%' and length(d) = 11 then '92' || substr(d, 2)
    else d
  end
  from (select regexp_replace(coalesce(p, ''), '\D', '', 'g') as d) s
$$;

-- ─── 2. Tables ───────────────────────────────────────────────────────────────

create table public.dist_admins (
  user_id    uuid primary key references auth.users(id) on delete cascade,
  created_at timestamptz not null default now()
);

create table public.dist_developers (
  id         uuid primary key default gen_random_uuid(),
  name       text not null check (length(trim(name)) > 0),
  country    text not null default '',
  city       text not null default '',
  tagline    text not null default '',
  created_at timestamptz not null default now()
);

-- Which app users can manage which developer company
create table public.dist_developer_members (
  developer_id uuid not null references public.dist_developers(id) on delete cascade,
  user_id      uuid not null references auth.users(id) on delete cascade,
  created_at   timestamptz not null default now(),
  primary key (developer_id, user_id)
);
create index dist_developer_members_user_idx on public.dist_developer_members(user_id);

create table public.dist_projects (
  id              uuid primary key default gen_random_uuid(),
  developer_id    uuid not null references public.dist_developers(id) on delete cascade,
  name            text not null check (length(trim(name)) > 0),
  city            text not null default '',
  country         text not null default '',
  district        text not null default '',
  description     text not null default '',
  handover        text not null default '',
  commission_rate numeric(5,2) not null default 0 check (commission_rate between 0 and 100),
  status          text not null default 'draft' check (status in ('draft','active','archived')),
  accent_color    text not null default '#312FB8',
  amenities       text[] not null default '{}',
  created_at      timestamptz not null default now(),
  updated_at      timestamptz not null default now()
);
create index dist_projects_developer_idx on public.dist_projects(developer_id);

create table public.dist_payment_plans (
  id                    uuid primary key default gen_random_uuid(),
  project_id            uuid not null references public.dist_projects(id) on delete cascade,
  name                  text not null check (length(trim(name)) > 0),
  down_payment_pct      numeric(5,2) not null check (down_payment_pct between 0 and 100),
  installment_pct       numeric(5,2) not null check (installment_pct between 0 and 100),
  installment_count     integer not null default 0 check (installment_count between 0 and 240),
  installment_frequency text not null default 'monthly' check (installment_frequency in ('monthly','quarterly')),
  handover_pct          numeric(5,2) not null check (handover_pct between 0 and 100),
  created_at            timestamptz not null default now(),
  check (down_payment_pct + installment_pct + handover_pct = 100)
);
create index dist_payment_plans_project_idx on public.dist_payment_plans(project_id);

create table public.dist_collateral (
  id         uuid primary key default gen_random_uuid(),
  project_id uuid not null references public.dist_projects(id) on delete cascade,
  title      text not null check (length(trim(title)) > 0),
  kind       text not null default 'other' check (kind in ('brochure','floor_plans','price_list','video','other')),
  url        text not null check (url ~* '^https://'),
  created_at timestamptz not null default now()
);
create index dist_collateral_project_idx on public.dist_collateral(project_id);

create table public.dist_brokers (
  id                 uuid primary key default gen_random_uuid(),
  user_id            uuid unique references auth.users(id) on delete set null,
  agency             text not null check (length(trim(agency)) > 0),
  contact_name       text not null default '',
  phone              text not null default '',
  email              text not null default '',
  city               text not null default '',
  license_no         text not null default '',
  status             text not null default 'pending' check (status in ('pending','approved','rejected','suspended')),
  documents_verified boolean not null default false,
  applied_at         timestamptz not null default now(),
  approved_at        timestamptz,
  approved_by        uuid references auth.users(id) on delete set null
);
create index dist_brokers_status_idx on public.dist_brokers(status);

create table public.dist_units (
  id                  uuid primary key default gen_random_uuid(),
  project_id          uuid not null references public.dist_projects(id) on delete cascade,
  code                text not null check (length(trim(code)) > 0),
  tower               text not null default '',
  floor               integer not null default 0,
  unit_type           text not null default '',
  bedrooms            integer not null default 0 check (bedrooms >= 0),
  area_sqm            numeric(10,2) not null default 0 check (area_sqm >= 0),
  price_usd           numeric(14,2) not null check (price_usd > 0),
  view                text not null default '',
  status              text not null default 'available' check (status in ('available','blocked','reserved','sold')),
  allocated_broker_id uuid references public.dist_brokers(id) on delete set null,
  hold_expires_at     timestamptz,
  external_ref        text,
  updated_at          timestamptz not null default now(),
  unique (project_id, code)
);
create index dist_units_project_status_idx on public.dist_units(project_id, status);

create table public.dist_project_access (
  project_id uuid not null references public.dist_projects(id) on delete cascade,
  broker_id  uuid not null references public.dist_brokers(id) on delete cascade,
  granted_at timestamptz not null default now(),
  granted_by uuid references auth.users(id) on delete set null,
  primary key (project_id, broker_id)
);
create index dist_project_access_broker_idx on public.dist_project_access(broker_id);

create table public.dist_leads (
  id                  uuid primary key default gen_random_uuid(),
  broker_id           uuid references public.dist_brokers(id) on delete set null,
  full_name           text not null check (length(trim(full_name)) > 0),
  phone               text not null,
  phone_normalized    text generated always as (public.dist_normalize_phone(phone)) stored,
  email               text not null default '',
  email_normalized    text generated always as (lower(trim(email))) stored,
  city                text not null default '',
  budget_usd          numeric(14,2) check (budget_usd is null or budget_usd >= 0),
  interest_project_id uuid references public.dist_projects(id) on delete set null,
  status              text not null default 'new' check (status in ('new','contacted','qualified','reserved','won','lost')),
  source              text not null default 'broker' check (source in ('broker','landtrack_campaign','developer_referral')),
  protected_until     timestamptz,
  notes               text not null default '',
  created_at          timestamptz not null default now(),
  created_by          uuid references auth.users(id) on delete set null
);
create index dist_leads_broker_idx on public.dist_leads(broker_id);
create index dist_leads_phone_idx  on public.dist_leads(phone_normalized);
create index dist_leads_email_idx  on public.dist_leads(email_normalized) where email_normalized <> '';

create table public.dist_reservations (
  id              uuid primary key default gen_random_uuid(),
  unit_id         uuid not null references public.dist_units(id) on delete restrict,
  lead_id         uuid not null references public.dist_leads(id) on delete restrict,
  broker_id       uuid not null references public.dist_brokers(id) on delete restrict,
  payment_plan_id uuid references public.dist_payment_plans(id) on delete set null,
  status          text not null default 'requested' check (status in ('requested','approved','rejected','expired','cancelled')),
  note            text not null default '',
  decision_note   text not null default '',
  requested_at    timestamptz not null default now(),
  decided_at      timestamptz,
  decided_by      uuid references auth.users(id) on delete set null,
  hold_expires_at timestamptz
);
-- Database-level guarantee: one live reservation per unit, one pending request per buyer.
create unique index dist_reservations_one_open_per_unit on public.dist_reservations(unit_id) where status in ('requested','approved');
create unique index dist_reservations_one_pending_per_lead on public.dist_reservations(lead_id) where status = 'requested';
create index dist_reservations_broker_idx on public.dist_reservations(broker_id);
create index dist_reservations_hold_idx on public.dist_reservations(hold_expires_at) where status = 'requested';

create table public.dist_sales (
  id             uuid primary key default gen_random_uuid(),
  reservation_id uuid not null unique references public.dist_reservations(id) on delete restrict,
  unit_id        uuid not null references public.dist_units(id) on delete restrict,
  project_id     uuid not null references public.dist_projects(id) on delete restrict,
  lead_id        uuid not null references public.dist_leads(id) on delete restrict,
  broker_id      uuid not null references public.dist_brokers(id) on delete restrict,
  price_usd      numeric(14,2) not null check (price_usd > 0),
  stage          text not null default 'booked' check (stage in ('booked','sold','cancelled')),
  booked_at      timestamptz not null default now(),
  sold_at        timestamptz
);
create index dist_sales_project_idx on public.dist_sales(project_id);
create index dist_sales_broker_idx  on public.dist_sales(broker_id);
create index dist_sales_unit_idx    on public.dist_sales(unit_id);

create table public.dist_commissions (
  id         uuid primary key default gen_random_uuid(),
  sale_id    uuid not null unique references public.dist_sales(id) on delete restrict,
  broker_id  uuid not null references public.dist_brokers(id) on delete restrict,
  rate_pct   numeric(5,2) not null check (rate_pct between 0 and 100),
  amount_usd numeric(14,2) not null check (amount_usd >= 0),
  status     text not null default 'pending' check (status in ('pending','earned','paid','void')),
  paid_at    timestamptz,
  paid_by    uuid references auth.users(id) on delete set null
);
create index dist_commissions_broker_idx on public.dist_commissions(broker_id);

create table public.dist_activity (
  id         bigint generated always as identity primary key,
  at         timestamptz not null default now(),
  kind       text not null check (kind in ('project','inventory','broker','access','lead','reservation','sale','commission')),
  actor_id   uuid references auth.users(id) on delete set null,
  project_id uuid references public.dist_projects(id) on delete set null,
  message    text not null
);
create index dist_activity_at_idx on public.dist_activity(at desc);
create index dist_activity_project_idx on public.dist_activity(project_id);

-- ─── 3. Permission helpers (SECURITY DEFINER so policies don't recurse) ──────

create function public.dist_is_admin()
returns boolean language sql stable security definer set search_path = public as $$
  select exists (select 1 from dist_admins where user_id = auth.uid())
$$;

-- The caller's broker id, only while approved
create function public.dist_my_broker_id()
returns uuid language sql stable security definer set search_path = public as $$
  select id from dist_brokers where user_id = auth.uid() and status = 'approved'
$$;

-- The caller's broker id in any status (to read their own history)
create function public.dist_my_broker_id_any()
returns uuid language sql stable security definer set search_path = public as $$
  select id from dist_brokers where user_id = auth.uid()
$$;

create function public.dist_is_developer_member(p_developer_id uuid)
returns boolean language sql stable security definer set search_path = public as $$
  select exists (select 1 from dist_developer_members where developer_id = p_developer_id and user_id = auth.uid())
$$;

create function public.dist_is_any_developer_member()
returns boolean language sql stable security definer set search_path = public as $$
  select exists (select 1 from dist_developer_members where user_id = auth.uid())
$$;

create function public.dist_can_manage_project(p_project_id uuid)
returns boolean language sql stable security definer set search_path = public as $$
  select dist_is_admin() or exists (
    select 1 from dist_projects p
    join dist_developer_members m on m.developer_id = p.developer_id
    where p.id = p_project_id and m.user_id = auth.uid()
  )
$$;

create function public.dist_can_manage_unit(p_unit_id uuid)
returns boolean language sql stable security definer set search_path = public as $$
  select exists (select 1 from dist_units u where u.id = p_unit_id and dist_can_manage_project(u.project_id))
$$;

-- Approved broker with access to an ACTIVE project
create function public.dist_broker_can_see_project(p_project_id uuid)
returns boolean language sql stable security definer set search_path = public as $$
  select exists (
    select 1 from dist_project_access a
    join dist_projects p on p.id = a.project_id
    where a.project_id = p_project_id and p.status = 'active' and a.broker_id = dist_my_broker_id()
  )
$$;

-- Developers see a buyer only once a reservation for one of their units exists
create function public.dist_developer_can_see_lead(p_lead_id uuid)
returns boolean language sql stable security definer set search_path = public as $$
  select exists (
    select 1 from dist_reservations r join dist_units u on u.id = r.unit_id
    where r.lead_id = p_lead_id and dist_can_manage_project(u.project_id)
  )
$$;

create function public.dist_log(p_kind text, p_message text, p_project_id uuid default null)
returns void language sql security definer set search_path = public as $$
  insert into dist_activity(kind, actor_id, project_id, message) values (p_kind, auth.uid(), p_project_id, p_message)
$$;

-- ─── 4. Triggers ─────────────────────────────────────────────────────────────

create function public.dist_touch_updated_at()
returns trigger language plpgsql set search_path = public as $$
begin
  new.updated_at := now();
  return new;
end $$;

create trigger dist_projects_touch before update on public.dist_projects
for each row execute function public.dist_touch_updated_at();

-- Units: status of a unit with an open deal can only change through the deal
-- functions below; exclusive allocation only to an approved broker with access.
create function public.dist_units_guard()
returns trigger language plpgsql security definer set search_path = public as $$
begin
  new.updated_at := now();
  new.code := upper(trim(new.code));

  if tg_op = 'UPDATE' and new.project_id <> old.project_id then
    raise exception 'A unit cannot be moved to another project.';
  end if;

  if coalesce(current_setting('dist.rpc', true), '') <> 'on'
     and tg_op = 'UPDATE' and new.status is distinct from old.status
     and (exists (select 1 from dist_reservations where unit_id = old.id and status = 'requested')
          or exists (select 1 from dist_sales where unit_id = old.id and stage in ('booked','sold'))) then
    raise exception 'Unit % has an open reservation or sale. Use the reservation or sale actions instead.', old.code;
  end if;

  if new.status <> 'blocked' and coalesce(current_setting('dist.rpc', true), '') <> 'on' then
    new.hold_expires_at := null;
  end if;

  if new.allocated_broker_id is not null
     and (tg_op = 'INSERT' or new.allocated_broker_id is distinct from old.allocated_broker_id)
     and not exists (
       select 1 from dist_brokers b
       join dist_project_access a on a.broker_id = b.id and a.project_id = new.project_id
       where b.id = new.allocated_broker_id and b.status = 'approved'
     ) then
    raise exception 'Units can only be allocated to an approved broker who has access to this project.';
  end if;
  return new;
end $$;

create trigger dist_units_guard before insert or update on public.dist_units
for each row execute function public.dist_units_guard();

-- Brokers: approval needs verified documents; stamp who approved and when.
create function public.dist_brokers_guard()
returns trigger language plpgsql security definer set search_path = public as $$
begin
  if new.status = 'approved' and old.status is distinct from 'approved' then
    if not new.documents_verified then
      raise exception 'Verify the broker''s documents before approving.';
    end if;
    new.approved_at := coalesce(old.approved_at, now());
    new.approved_by := auth.uid();
  end if;
  return new;
end $$;

create trigger dist_brokers_guard before update on public.dist_brokers
for each row execute function public.dist_brokers_guard();

-- Access can only be granted to approved brokers.
create function public.dist_access_guard()
returns trigger language plpgsql security definer set search_path = public as $$
begin
  if not exists (select 1 from dist_brokers where id = new.broker_id and status = 'approved') then
    raise exception 'Only approved brokers can be given project access.';
  end if;
  new.granted_by := auth.uid();
  new.granted_at := now();
  return new;
end $$;

create trigger dist_access_guard before insert on public.dist_project_access
for each row execute function public.dist_access_guard();

-- ─── 5. Row Level Security ───────────────────────────────────────────────────
-- Nothing is visible to anonymous users. Every rule is "to authenticated".

alter table public.dist_admins            enable row level security;
alter table public.dist_developers        enable row level security;
alter table public.dist_developer_members enable row level security;
alter table public.dist_projects          enable row level security;
alter table public.dist_payment_plans     enable row level security;
alter table public.dist_collateral        enable row level security;
alter table public.dist_brokers           enable row level security;
alter table public.dist_units             enable row level security;
alter table public.dist_project_access    enable row level security;
alter table public.dist_leads             enable row level security;
alter table public.dist_reservations      enable row level security;
alter table public.dist_sales             enable row level security;
alter table public.dist_commissions       enable row level security;
alter table public.dist_activity          enable row level security;

-- admins: a user can only check whether they are admin. Rows are managed in SQL.
create policy dist_admins_select on public.dist_admins for select to authenticated
  using (user_id = auth.uid() or public.dist_is_admin());

-- developers (company names are not sensitive)
create policy dist_developers_select on public.dist_developers for select to authenticated using (true);
create policy dist_developers_admin on public.dist_developers for all to authenticated
  using (public.dist_is_admin()) with check (public.dist_is_admin());
create policy dist_developers_member_update on public.dist_developers for update to authenticated
  using (public.dist_is_developer_member(id)) with check (public.dist_is_developer_member(id));

-- developer members
create policy dist_developer_members_select on public.dist_developer_members for select to authenticated
  using (user_id = auth.uid() or public.dist_is_admin());
create policy dist_developer_members_admin on public.dist_developer_members for all to authenticated
  using (public.dist_is_admin()) with check (public.dist_is_admin());

-- projects
-- Checks developer_id on the row itself (not a lookup by id), so INSERT … RETURNING works.
create policy dist_projects_select on public.dist_projects for select to authenticated
  using (public.dist_is_admin() or public.dist_is_developer_member(developer_id) or public.dist_broker_can_see_project(id));
create policy dist_projects_insert on public.dist_projects for insert to authenticated
  with check (public.dist_is_admin() or public.dist_is_developer_member(developer_id));
create policy dist_projects_update on public.dist_projects for update to authenticated
  using (public.dist_can_manage_project(id))
  with check (public.dist_is_admin() or public.dist_is_developer_member(developer_id));
create policy dist_projects_delete on public.dist_projects for delete to authenticated
  using (public.dist_is_admin());

-- payment plans and collateral: readable by brokers with access, managed by the developer
create policy dist_payment_plans_select on public.dist_payment_plans for select to authenticated
  using (public.dist_can_manage_project(project_id) or public.dist_broker_can_see_project(project_id));
create policy dist_payment_plans_write on public.dist_payment_plans for all to authenticated
  using (public.dist_can_manage_project(project_id)) with check (public.dist_can_manage_project(project_id));

create policy dist_collateral_select on public.dist_collateral for select to authenticated
  using (public.dist_can_manage_project(project_id) or public.dist_broker_can_see_project(project_id));
create policy dist_collateral_write on public.dist_collateral for all to authenticated
  using (public.dist_can_manage_project(project_id)) with check (public.dist_can_manage_project(project_id));

-- brokers
create policy dist_brokers_select on public.dist_brokers for select to authenticated
  using (
    user_id = auth.uid()
    or public.dist_is_admin()
    or (status = 'approved' and public.dist_is_any_developer_member())
  );
-- self-registration: always starts pending and unverified
create policy dist_brokers_register on public.dist_brokers for insert to authenticated
  with check (user_id = auth.uid() and status = 'pending' and documents_verified = false
              and approved_at is null and approved_by is null);
create policy dist_brokers_admin on public.dist_brokers for all to authenticated
  using (public.dist_is_admin()) with check (public.dist_is_admin());

-- units: brokers see units of shared active projects, minus units allocated to someone else
create policy dist_units_select on public.dist_units for select to authenticated
  using (
    public.dist_can_manage_project(project_id)
    or (public.dist_broker_can_see_project(project_id)
        and (allocated_broker_id is null or allocated_broker_id = public.dist_my_broker_id()))
  );
create policy dist_units_insert on public.dist_units for insert to authenticated
  with check (public.dist_can_manage_project(project_id));
create policy dist_units_update on public.dist_units for update to authenticated
  using (public.dist_can_manage_project(project_id)) with check (public.dist_can_manage_project(project_id));
create policy dist_units_delete on public.dist_units for delete to authenticated
  using (public.dist_can_manage_project(project_id) and status = 'available');

-- project access
create policy dist_access_select on public.dist_project_access for select to authenticated
  using (public.dist_can_manage_project(project_id) or broker_id = public.dist_my_broker_id_any());
create policy dist_access_insert on public.dist_project_access for insert to authenticated
  with check (public.dist_can_manage_project(project_id));
create policy dist_access_delete on public.dist_project_access for delete to authenticated
  using (public.dist_can_manage_project(project_id));

-- leads: brokers see only their own buyers. Creating / changing leads goes through
-- functions so lead protection cannot be bypassed.
create policy dist_leads_select on public.dist_leads for select to authenticated
  using (
    public.dist_is_admin()
    or broker_id = public.dist_my_broker_id_any()
    or public.dist_developer_can_see_lead(id)
  );
create policy dist_leads_admin_update on public.dist_leads for update to authenticated
  using (public.dist_is_admin()) with check (public.dist_is_admin());

-- reservations, sales, commissions: read-only tables; all writes through functions
create policy dist_reservations_select on public.dist_reservations for select to authenticated
  using (public.dist_is_admin() or broker_id = public.dist_my_broker_id_any() or public.dist_can_manage_unit(unit_id));
create policy dist_sales_select on public.dist_sales for select to authenticated
  using (public.dist_is_admin() or broker_id = public.dist_my_broker_id_any() or public.dist_can_manage_project(project_id));
create policy dist_commissions_select on public.dist_commissions for select to authenticated
  using (
    public.dist_is_admin()
    or broker_id = public.dist_my_broker_id_any()
    or exists (select 1 from public.dist_sales s where s.id = sale_id and public.dist_can_manage_project(s.project_id))
  );

-- activity feed
create policy dist_activity_select on public.dist_activity for select to authenticated
  using (
    public.dist_is_admin()
    or actor_id = auth.uid()
    or (project_id is not null and public.dist_can_manage_project(project_id))
  );

-- ─── 6. Business actions (the app calls these with POST /rest/v1/rpc/<name>) ──

-- Releases reservation requests whose 72h hold has passed. Safe to call any time.
create function public.dist_expire_holds()
returns integer language plpgsql security definer set search_path = public as $$
declare
  r record;
  n integer := 0;
begin
  perform set_config('dist.rpc', 'on', true);
  for r in
    select res.id, res.unit_id, res.lead_id, u.code, u.project_id
    from dist_reservations res join dist_units u on u.id = res.unit_id
    where res.status = 'requested' and res.hold_expires_at <= now()
    for update of res skip locked
  loop
    update dist_reservations set status = 'expired', decided_at = now() where id = r.id;
    update dist_units set status = 'available', hold_expires_at = null where id = r.unit_id and status = 'blocked';
    update dist_leads set status = 'qualified' where id = r.lead_id and status = 'reserved';
    perform dist_log('reservation', format('Hold on %s expired without a decision; unit released.', r.code), r.project_id);
    n := n + 1;
  end loop;
  return n;
end $$;

-- Broker (or admin, unassigned) registers a buyer, with 90-day lead protection.
create function public.dist_register_lead(
  p_full_name text,
  p_phone text,
  p_email text default '',
  p_city text default '',
  p_budget_usd numeric default null,
  p_interest_project_id uuid default null,
  p_notes text default ''
) returns uuid language plpgsql security definer set search_path = public as $$
declare
  v_broker uuid := dist_my_broker_id();
  v_phone  text := dist_normalize_phone(p_phone);
  v_email  text := lower(trim(coalesce(p_email, '')));
  v_hit    dist_leads%rowtype;
  v_id     uuid;
begin
  if v_broker is null and not dist_is_admin() then
    raise exception 'Only approved brokers can register buyers.';
  end if;
  if coalesce(trim(p_full_name), '') = '' then raise exception 'Buyer name is required.'; end if;
  if length(v_phone) < 7 then raise exception 'Enter the buyer''s mobile number.'; end if;
  if v_email <> '' and v_email !~ '^\S+@\S+\.\S+$' then raise exception 'Enter a valid email address.'; end if;

  -- Two brokers registering the same phone at the same moment: second one waits, then sees the first.
  perform pg_advisory_xact_lock(hashtext('dist_lead:' || v_phone));

  if v_broker is not null then
    select * into v_hit from dist_leads
    where broker_id = v_broker and status <> 'lost' and phone_normalized = v_phone limit 1;
    if found then raise exception 'You already registered this buyer as %.', v_hit.full_name; end if;
  end if;

  select * into v_hit from dist_leads
  where status <> 'lost' and broker_id is not null and broker_id is distinct from v_broker
    and protected_until >= now()
    and (phone_normalized = v_phone or (v_email <> '' and email_normalized = v_email))
  limit 1;
  if found then
    raise exception 'Lead protected: this buyer is registered with another broker until %. Contact LandTrack if you believe this is wrong.',
      to_char(v_hit.protected_until, 'DD Mon YYYY');
  end if;

  insert into dist_leads (broker_id, full_name, phone, email, city, budget_usd, interest_project_id,
                          status, source, protected_until, notes, created_by)
  values (v_broker, trim(p_full_name), trim(p_phone), trim(coalesce(p_email, '')), trim(coalesce(p_city, '')),
          p_budget_usd, p_interest_project_id, 'new',
          case when v_broker is null then 'landtrack_campaign' else 'broker' end,
          case when v_broker is null then null else now() + interval '90 days' end,
          trim(coalesce(p_notes, '')), auth.uid())
  returning id into v_id;

  perform dist_log('lead', case when v_broker is null
    then format('Captured inbound lead %s (unassigned).', trim(p_full_name))
    else format('Registered buyer %s (protected 90 days).', trim(p_full_name)) end, null);
  return v_id;
end $$;

-- Admin allocates / reassigns a lead to an approved broker.
create function public.dist_assign_lead(p_lead_id uuid, p_broker_id uuid)
returns void language plpgsql security definer set search_path = public as $$
declare
  v_lead dist_leads%rowtype;
begin
  if not dist_is_admin() then raise exception 'Only LandTrack admins can allocate leads.'; end if;
  select * into v_lead from dist_leads where id = p_lead_id for update;
  if not found then raise exception 'Lead not found.'; end if;
  if not exists (select 1 from dist_brokers where id = p_broker_id and status = 'approved') then
    raise exception 'Leads can only be allocated to approved brokers.';
  end if;
  if exists (select 1 from dist_reservations where lead_id = p_lead_id and status = 'requested') then
    raise exception 'This lead has an open reservation request. Decide it before reassigning.';
  end if;
  update dist_leads set broker_id = p_broker_id, protected_until = now() + interval '90 days' where id = p_lead_id;
  perform dist_log('lead', format('%s allocated to broker.', v_lead.full_name), null);
end $$;

-- Broker (own buyers) or admin moves a lead through new / contacted / qualified / lost.
create function public.dist_set_lead_status(p_lead_id uuid, p_status text)
returns void language plpgsql security definer set search_path = public as $$
declare
  v_lead dist_leads%rowtype;
begin
  select * into v_lead from dist_leads where id = p_lead_id for update;
  if not found then raise exception 'Lead not found.'; end if;
  if not (dist_is_admin() or (v_lead.broker_id is not null and v_lead.broker_id = dist_my_broker_id())) then
    raise exception 'Not allowed.';
  end if;
  if v_lead.status in ('won','reserved') then raise exception 'Status is managed by the reservation for this buyer.'; end if;
  if p_status not in ('new','contacted','qualified','lost') then raise exception 'Reserve a unit to move this buyer forward.'; end if;
  update dist_leads set status = p_status where id = p_lead_id;
  perform dist_log('lead', format('%s → %s.', v_lead.full_name, p_status), null);
end $$;

-- Broker requests a unit for one of their buyers: unit is blocked for 72 hours.
create function public.dist_request_reservation(
  p_unit_id uuid,
  p_lead_id uuid,
  p_payment_plan_id uuid default null,
  p_note text default ''
) returns uuid language plpgsql security definer set search_path = public as $$
declare
  v_broker uuid := dist_my_broker_id();
  v_unit   dist_units%rowtype;
  v_lead   dist_leads%rowtype;
  v_id     uuid;
  v_hold   timestamptz := now() + interval '72 hours';
begin
  if v_broker is null then raise exception 'Only approved brokers can request reservations.'; end if;
  perform dist_expire_holds();

  -- Row lock: a second broker requesting the same unit waits here, then sees it blocked.
  select * into v_unit from dist_units where id = p_unit_id for update;
  if not found then raise exception 'Unit not found.'; end if;
  if not dist_broker_can_see_project(v_unit.project_id)
     or (v_unit.allocated_broker_id is not null and v_unit.allocated_broker_id <> v_broker) then
    raise exception 'You do not have access to this unit.';
  end if;
  if v_unit.status <> 'available' then
    raise exception '% is % and cannot be reserved.', v_unit.code, v_unit.status;
  end if;

  select * into v_lead from dist_leads where id = p_lead_id for update;
  if not found or v_lead.broker_id is distinct from v_broker then raise exception 'Select one of your registered buyers.'; end if;
  if v_lead.status in ('lost','won') then raise exception '% is marked %.', v_lead.full_name, v_lead.status; end if;
  if exists (select 1 from dist_reservations where lead_id = v_lead.id and status = 'requested') then
    raise exception '% already has a reservation awaiting the developer''s decision.', v_lead.full_name;
  end if;
  if p_payment_plan_id is not null
     and not exists (select 1 from dist_payment_plans where id = p_payment_plan_id and project_id = v_unit.project_id) then
    raise exception 'Choose a valid payment plan.';
  end if;

  perform set_config('dist.rpc', 'on', true);
  insert into dist_reservations (unit_id, lead_id, broker_id, payment_plan_id, status, note, hold_expires_at)
  values (v_unit.id, v_lead.id, v_broker, p_payment_plan_id, 'requested', trim(coalesce(p_note, '')), v_hold)
  returning id into v_id;
  update dist_units set status = 'blocked', hold_expires_at = v_hold where id = v_unit.id;
  update dist_leads set status = 'reserved' where id = v_lead.id;
  perform dist_log('reservation',
    format('Requested reservation of %s (USD %s) for %s. Unit blocked for 72h.', v_unit.code, v_unit.price_usd, v_lead.full_name),
    v_unit.project_id);
  return v_id;
end $$;

-- Broker withdraws their own pending request (admin can too).
create function public.dist_cancel_reservation(p_reservation_id uuid)
returns void language plpgsql security definer set search_path = public as $$
declare
  r dist_reservations%rowtype;
  v_unit dist_units%rowtype;
begin
  select * into r from dist_reservations where id = p_reservation_id for update;
  if not found or r.status <> 'requested' then raise exception 'Only pending requests can be withdrawn.'; end if;
  if not (dist_is_admin() or r.broker_id = dist_my_broker_id_any()) then raise exception 'Not allowed.'; end if;
  select * into v_unit from dist_units where id = r.unit_id for update;
  perform set_config('dist.rpc', 'on', true);
  update dist_reservations set status = 'cancelled', decided_at = now(), decided_by = auth.uid(), hold_expires_at = null where id = r.id;
  update dist_units set status = 'available', hold_expires_at = null where id = r.unit_id;
  update dist_leads set status = 'qualified' where id = r.lead_id;
  perform dist_log('reservation', format('Withdrew reservation request on %s.', v_unit.code), v_unit.project_id);
end $$;

-- Developer (or admin) approves or rejects. Approval books the sale and a pending commission.
create function public.dist_decide_reservation(p_reservation_id uuid, p_approve boolean, p_note text default '')
returns void language plpgsql security definer set search_path = public as $$
declare
  r        dist_reservations%rowtype;
  v_unit   dist_units%rowtype;
  v_proj   dist_projects%rowtype;
  v_lead   dist_leads%rowtype;
  v_sale   uuid;
  v_amount numeric;
begin
  perform dist_expire_holds();
  select * into r from dist_reservations where id = p_reservation_id for update;
  if not found then raise exception 'Reservation not found.'; end if;
  select * into v_unit from dist_units where id = r.unit_id for update;
  if not dist_can_manage_project(v_unit.project_id) then raise exception 'Not allowed.'; end if;
  if r.status <> 'requested' then raise exception 'This request is already %.', r.status; end if;
  select * into v_proj from dist_projects where id = v_unit.project_id;
  select * into v_lead from dist_leads where id = r.lead_id for update;

  perform set_config('dist.rpc', 'on', true);
  update dist_reservations
     set status = case when p_approve then 'approved' else 'rejected' end,
         decided_at = now(), decided_by = auth.uid(),
         decision_note = trim(coalesce(p_note, '')), hold_expires_at = null
   where id = r.id;

  if not p_approve then
    update dist_units set status = 'available', hold_expires_at = null where id = v_unit.id;
    update dist_leads set status = 'qualified' where id = v_lead.id;
    perform dist_log('reservation', format('Rejected reservation of %s for %s. Unit released.', v_unit.code, v_lead.full_name), v_proj.id);
    return;
  end if;

  v_amount := round(v_unit.price_usd * v_proj.commission_rate / 100);
  update dist_units set status = 'reserved', hold_expires_at = null where id = v_unit.id;
  insert into dist_sales (reservation_id, unit_id, project_id, lead_id, broker_id, price_usd, stage)
  values (r.id, v_unit.id, v_proj.id, v_lead.id, r.broker_id, v_unit.price_usd, 'booked')
  returning id into v_sale;
  insert into dist_commissions (sale_id, broker_id, rate_pct, amount_usd, status)
  values (v_sale, r.broker_id, v_proj.commission_rate, v_amount, 'pending');
  perform dist_log('reservation',
    format('Approved reservation of %s for %s. Booking of USD %s and USD %s commission (%s%%) recorded.',
           v_unit.code, v_lead.full_name, v_unit.price_usd, v_amount, v_proj.commission_rate),
    v_proj.id);
end $$;

-- Developer confirms the sale (SPA signed): unit sold, commission earned.
create function public.dist_confirm_sale(p_sale_id uuid)
returns void language plpgsql security definer set search_path = public as $$
declare
  s dist_sales%rowtype;
  v_code text;
begin
  select * into s from dist_sales where id = p_sale_id for update;
  if not found or s.stage <> 'booked' then raise exception 'Only booked sales can be confirmed.'; end if;
  if not dist_can_manage_project(s.project_id) then raise exception 'Not allowed.'; end if;
  perform set_config('dist.rpc', 'on', true);
  update dist_sales set stage = 'sold', sold_at = now() where id = s.id;
  update dist_commissions set status = 'earned' where sale_id = s.id and status = 'pending';
  update dist_units set status = 'sold', hold_expires_at = null where id = s.unit_id returning code into v_code;
  update dist_leads set status = 'won' where id = s.lead_id;
  perform dist_log('sale', format('Sale of %s confirmed (SPA signed). Unit sold; commission now payable.', v_code), s.project_id);
end $$;

-- Developer cancels an unsigned booking: unit back to available, commission void.
create function public.dist_cancel_sale(p_sale_id uuid)
returns void language plpgsql security definer set search_path = public as $$
declare
  s dist_sales%rowtype;
  v_code text;
begin
  select * into s from dist_sales where id = p_sale_id for update;
  if not found or s.stage <> 'booked' then raise exception 'Only booked (unsigned) sales can be cancelled.'; end if;
  if not dist_can_manage_project(s.project_id) then raise exception 'Not allowed.'; end if;
  perform set_config('dist.rpc', 'on', true);
  update dist_sales set stage = 'cancelled' where id = s.id;
  update dist_commissions set status = 'void' where sale_id = s.id;
  update dist_reservations set status = 'cancelled', decided_at = now(), decided_by = auth.uid() where id = s.reservation_id;
  update dist_units set status = 'available', hold_expires_at = null where id = s.unit_id returning code into v_code;
  update dist_leads set status = 'lost' where id = s.lead_id;
  perform dist_log('sale', format('Booking on %s cancelled; unit returned to inventory, commission voided.', v_code), s.project_id);
end $$;

-- Admin pays out an earned commission.
create function public.dist_mark_commission_paid(p_commission_id uuid)
returns void language plpgsql security definer set search_path = public as $$
declare
  c dist_commissions%rowtype;
begin
  if not dist_is_admin() then raise exception 'Only LandTrack admins can mark commission paid.'; end if;
  select * into c from dist_commissions where id = p_commission_id for update;
  if not found then raise exception 'Commission not found.'; end if;
  if c.status <> 'earned' then raise exception 'Only earned commissions (sale confirmed) can be paid out.'; end if;
  update dist_commissions set status = 'paid', paid_at = now(), paid_by = auth.uid() where id = c.id;
  perform dist_log('commission', format('Paid USD %s commission.', c.amount_usd), null);
end $$;

-- Excel / CSV upload or API sync. p_rows is a JSON array of
-- {code, tower, floor, unit_type, bedrooms, area_sqm, price_usd, view, status, external_ref}.
-- Upserts by unit code. A unit with an open deal keeps its status (reported as a conflict).
create function public.dist_import_inventory(p_project_id uuid, p_rows jsonb, p_source text default 'upload')
returns jsonb language plpgsql security definer set search_path = public as $$
declare
  r         jsonb;
  u         dist_units%rowtype;
  v_code    text;
  v_status  text;
  v_price   numeric;
  v_tower   text;
  v_floor   integer;
  v_type    text;
  v_beds    integer;
  v_area    numeric;
  v_view    text;
  v_ref     text;
  v_locked  boolean;
  created   integer := 0;
  updated   integer := 0;
  unchanged integer := 0;
  conflicts jsonb := '[]'::jsonb;
begin
  if not dist_can_manage_project(p_project_id) then raise exception 'Not allowed.'; end if;
  if p_source not in ('upload','api') then raise exception 'Source must be upload or api.'; end if;
  if jsonb_typeof(p_rows) is distinct from 'array' or jsonb_array_length(p_rows) = 0 then
    raise exception 'No valid rows to import.';
  end if;
  if jsonb_array_length(p_rows) > 5000 then raise exception 'At most 5000 units per import.'; end if;

  for r in select value from jsonb_array_elements(p_rows) loop
    begin
      v_code   := upper(trim(coalesce(r->>'code', '')));
      v_price  := nullif(trim(coalesce(r->>'price_usd', '')), '')::numeric;
      v_status := lower(coalesce(nullif(trim(r->>'status'), ''), 'available'));
      v_tower  := coalesce(r->>'tower', '');
      v_floor  := coalesce(nullif(trim(coalesce(r->>'floor', '')), '')::numeric, 0)::integer;
      v_type   := coalesce(r->>'unit_type', '');
      v_beds   := coalesce(nullif(trim(coalesce(r->>'bedrooms', '')), '')::numeric, 0)::integer;
      v_area   := coalesce(nullif(trim(coalesce(r->>'area_sqm', '')), '')::numeric, 0);
      v_view   := coalesce(r->>'view', '');
      v_ref    := nullif(trim(coalesce(r->>'external_ref', '')), '');
    exception when others then
      conflicts := conflicts || jsonb_build_object('code', coalesce(r->>'code', '?'), 'message', 'Row has an invalid number.');
      continue;
    end;

    if v_code = '' or v_price is null or v_price <= 0 or v_status not in ('available','blocked','reserved','sold') then
      conflicts := conflicts || jsonb_build_object('code', coalesce(nullif(v_code, ''), '?'), 'message', 'Skipped: unit code, a positive price_usd and a valid status are required.');
      continue;
    end if;

    select * into u from dist_units where project_id = p_project_id and code = v_code for update;

    if not found then
      insert into dist_units (project_id, code, tower, floor, unit_type, bedrooms, area_sqm, price_usd, view, status, external_ref)
      values (p_project_id, v_code, v_tower, v_floor, v_type, v_beds, v_area, v_price, v_view, v_status, v_ref);
      created := created + 1;
      continue;
    end if;

    v_locked := exists (select 1 from dist_reservations where unit_id = u.id and status = 'requested')
             or exists (select 1 from dist_sales where unit_id = u.id and stage in ('booked','sold'));
    if v_status <> u.status and v_locked then
      conflicts := conflicts || jsonb_build_object('code', v_code,
        'message', format('Kept "%s": the platform holds an open reservation/sale; source says "%s".', u.status, v_status));
      v_status := u.status;
    end if;

    if (u.price_usd, u.status, u.tower, u.floor, u.unit_type, u.area_sqm, u.bedrooms, u.view)
       is not distinct from (v_price, v_status, v_tower, v_floor, v_type, v_area, v_beds, v_view) then
      unchanged := unchanged + 1;
      continue;
    end if;

    update dist_units
       set tower = v_tower, floor = v_floor, unit_type = v_type, bedrooms = v_beds, area_sqm = v_area,
           price_usd = v_price, view = v_view, status = v_status,
           hold_expires_at = case when v_status = 'blocked' then hold_expires_at else null end,
           external_ref = coalesce(v_ref, external_ref)
     where id = u.id;
    updated := updated + 1;
  end loop;

  update dist_projects set updated_at = now() where id = p_project_id;
  perform dist_log('inventory',
    format('Inventory %s: %s new, %s updated, %s unchanged, %s conflict(s).',
           case when p_source = 'api' then 'synced via API' else 'uploaded' end,
           created, updated, unchanged, jsonb_array_length(conflicts)),
    p_project_id);
  return jsonb_build_object('created', created, 'updated', updated, 'unchanged', unchanged, 'conflicts', conflicts);
end $$;

-- ─── 7. Grants ───────────────────────────────────────────────────────────────
-- Anonymous visitors get nothing. Logged-in users go through RLS above.

revoke all on public.dist_admins, public.dist_developers, public.dist_developer_members, public.dist_projects,
  public.dist_payment_plans, public.dist_collateral, public.dist_brokers, public.dist_units,
  public.dist_project_access, public.dist_leads, public.dist_reservations, public.dist_sales,
  public.dist_commissions, public.dist_activity
from anon;

grant select on public.dist_admins, public.dist_developers, public.dist_developer_members, public.dist_projects,
  public.dist_payment_plans, public.dist_collateral, public.dist_brokers, public.dist_units,
  public.dist_project_access, public.dist_leads, public.dist_reservations, public.dist_sales,
  public.dist_commissions, public.dist_activity
to authenticated;
grant insert, update, delete on public.dist_developers, public.dist_developer_members, public.dist_projects,
  public.dist_payment_plans, public.dist_collateral, public.dist_brokers, public.dist_units,
  public.dist_project_access
to authenticated;
grant update on public.dist_leads to authenticated;

-- Functions: Postgres lets everyone execute new functions by default. Lock them down.
revoke execute on function
  public.dist_normalize_phone(text), public.dist_is_admin(), public.dist_my_broker_id(), public.dist_my_broker_id_any(),
  public.dist_is_developer_member(uuid), public.dist_is_any_developer_member(), public.dist_can_manage_project(uuid),
  public.dist_can_manage_unit(uuid), public.dist_broker_can_see_project(uuid), public.dist_developer_can_see_lead(uuid),
  public.dist_log(text, text, uuid), public.dist_touch_updated_at(), public.dist_units_guard(),
  public.dist_brokers_guard(), public.dist_access_guard(),
  public.dist_expire_holds(), public.dist_register_lead(text, text, text, text, numeric, uuid, text),
  public.dist_assign_lead(uuid, uuid), public.dist_set_lead_status(uuid, text),
  public.dist_request_reservation(uuid, uuid, uuid, text), public.dist_cancel_reservation(uuid),
  public.dist_decide_reservation(uuid, boolean, text), public.dist_confirm_sale(uuid), public.dist_cancel_sale(uuid),
  public.dist_mark_commission_paid(uuid), public.dist_import_inventory(uuid, jsonb, text)
from public, anon;

-- dist_log is internal only: users must not be able to write fake activity.
revoke execute on function public.dist_log(text, text, uuid) from authenticated;

grant execute on function
  public.dist_normalize_phone(text), public.dist_is_admin(), public.dist_my_broker_id(), public.dist_my_broker_id_any(),
  public.dist_is_developer_member(uuid), public.dist_is_any_developer_member(), public.dist_can_manage_project(uuid),
  public.dist_can_manage_unit(uuid), public.dist_broker_can_see_project(uuid), public.dist_developer_can_see_lead(uuid),
  public.dist_expire_holds(), public.dist_register_lead(text, text, text, text, numeric, uuid, text),
  public.dist_assign_lead(uuid, uuid), public.dist_set_lead_status(uuid, text),
  public.dist_request_reservation(uuid, uuid, uuid, text), public.dist_cancel_reservation(uuid),
  public.dist_decide_reservation(uuid, boolean, text), public.dist_confirm_sale(uuid), public.dist_cancel_sale(uuid),
  public.dist_mark_commission_paid(uuid), public.dist_import_inventory(uuid, jsonb, text)
to authenticated;

-- ─── 8. First admin: the account the app already treats as admin ─────────────
insert into public.dist_admins (user_id)
select id from auth.users where id = '59a93ce0-0570-4f71-897a-162b72decf7e'
on conflict do nothing;

commit;
