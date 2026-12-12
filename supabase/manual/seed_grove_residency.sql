-- Adds Dolmen Group and its project Grove Residency to Property Distribution.
--
-- Run 20261216000000_project_currency.sql first: Grove is priced in PKR.
--
-- Sources, and nothing else:
--   * Grove Residency brochure (PDF, 14 pages): towers, apartments, areas, prices,
--     payment plan, amenities.
--   * https://landtrack.global/projects/grove : location next to KPT Interchange,
--     the 250-metre walking track.
--
-- How the brochure maps to the tables:
--   * One unit row per apartment type per tower (A-1 … C-3, 11 rows). The brochure
--     gives each a price range by floor, not floor-wise units, so price_usd holds the
--     "starting from" price in PKR and the view line carries the "up to" price.
--     Where the brochure gives an area range, area_sqm is the smaller area.
--     Floor-wise units can replace these later through Excel/CSV upload.
--   * Areas are converted from sq ft to m² (÷ 10.7639); the app shows both.
--   * Payment plan: 25% down, 70% in equal monthly installments, 5% final payment.
--     Towers A and C: 5 months, so 4 installments of 17.5%.
--     Tower B: 9 months, so 8 installments of 8.75%.
--     The final payment is stored as the handover percentage.
--
-- Not in either source, so left for Dolmen to provide in the app:
-- handover date ('TBC'), broker commission (0%), unit numbers by floor, and the
-- developer's contact details and documents.
--
-- The company is created approved (added by LandTrack); link Dolmen's own app
-- account to it from Admin → Developers → Dolmen Group → Link an account.
-- The project stays a Draft until it is published from its project page.
--
-- Safe to run more than once: it updates the same company, project, units and plans.

begin;

do $$
declare
  v_admin uuid := '59a93ce0-0570-4f71-897a-162b72decf7e';
  v_dev   uuid;
  v_proj  uuid;
  v_new   boolean := false;
begin
  if not exists (select 1 from information_schema.columns
                 where table_schema = 'public' and table_name = 'dist_projects' and column_name = 'currency') then
    raise exception 'Run supabase/migrations/20261216000000_project_currency.sql first.';
  end if;

  -- Developer
  select id into v_dev from public.dist_developers
  where lower(name) in ('dolmen group', 'dolmen developers') order by applied_at limit 1;
  if v_dev is null then
    insert into public.dist_developers
      (name, country, city, tagline, website, status, documents_verified, approved_by)
    values
      ('Dolmen Group', 'Pakistan', 'Karachi', 'Building a better future', '', 'approved', true, v_admin)
    returning id into v_dev;
  else
    update public.dist_developers set tagline = 'Building a better future'
    where id = v_dev and tagline in ('', 'Developer of Grove Residency, Karachi');
  end if;

  -- Project
  select id into v_proj from public.dist_projects where developer_id = v_dev and lower(name) = 'grove residency';
  if v_proj is null then
    insert into public.dist_projects (developer_id, name, status) values (v_dev, 'Grove Residency', 'draft')
    returning id into v_proj;
    v_new := true;
  end if;

  update public.dist_projects set
    city = 'Karachi',
    country = 'Pakistan',
    district = 'Adjacent to KPT Interchange',
    currency = 'PKR',
    handover = case when handover = '' then 'TBC' else handover end,
    description =
      'Grove Residency by Dolmen Group is a vertical gated community in Karachi, adjacent to KPT Interchange. '
      || 'It offers all-corner, spacious three-bedroom apartments in three towers (A, B and C), from 2,218 to 2,703 sq ft, '
      || 'facing DHA Phase 7, Creek Road, Shaheed-e-Millat Road, Malir Expressway or the 30,000 sq ft elevated garden. '
      || 'Prices start from PKR 65,000,000 and go up to PKR 88,000,000, depending on tower, apartment and floor. '
      || 'Payment plan: 25% down payment, 70% in monthly installments over 5 months (Towers A and C) or 9 months (Tower B), and a 5% final payment.',
    amenities = array[
      'Vertical gated community',
      'All-corner 3-bedroom apartments',
      'Elevated garden, 30,000 sq ft',
      'Outdoor walking track, 250 m',
      'Gym and fitness facilities',
      'Café',
      'Indoor children''s play area',
      'Prayer area',
      'Community hall'
    ]
  where id = v_proj;

  -- Units: one per apartment type per tower. Prices in PKR ("starting from").
  insert into public.dist_units (project_id, code, tower, floor, unit_type, bedrooms, area_sqm, price_usd, view, status)
  select v_proj, u.code, u.tower, 0, '3 Bed corner apartment', 3, round(u.sqft / 10.7639, 2), u.price_from, u.view, 'available'
  from (values
    ('A-1', 'Tower A', 2218, 65000000, 'Creek Road facing · 2,218 sq ft · PKR 65M to 69M by floor'),
    ('A-2', 'Tower A', 2248, 71000000, 'DHA Phase 7 facing · 2,248 sq ft · PKR 71M to 75M by floor'),
    ('A-3', 'Tower A', 2248, 75000000, 'Shaheed-e-Millat Rd facing · 2,248 sq ft · PKR 75M'),
    ('A-4', 'Tower A', 2218, 65000000, 'Malir Expressway facing · 2,218 to 2,408 sq ft · PKR 65M to 75M by floor'),
    ('B-1', 'Tower B', 2362, 75000000, 'DHA Phase 7 facing · 2,362 sq ft · PKR 75M to 82M by floor'),
    ('B-2', 'Tower B', 2432, 72000000, 'Shaheed-e-Millat Rd facing · 2,432 to 2,497 sq ft · PKR 72M to 81M by floor'),
    ('B-3', 'Tower B', 2517, 74000000, 'Malir Expressway facing · 2,517 to 2,582 sq ft · PKR 74M to 78M by floor'),
    ('B-4', 'Tower B', 2447, 76000000, 'Creek Road facing · 2,447 sq ft · PKR 76M to 80M by floor'),
    ('C-1', 'Tower C', 2611, 81000000, 'Malir Expressway facing · 2,611 sq ft · PKR 81M to 85M by floor'),
    ('C-2', 'Tower C', 2703, 79000000, 'Creek Road and DHA Phase 7 facing · 2,703 sq ft · PKR 79M to 88M by floor'),
    ('C-3', 'Tower C', 2531, 80000000, 'Shaheed-e-Millat Rd facing · 2,531 sq ft · PKR 80M to 84M by floor')
  ) as u(code, tower, sqft, price_from, view)
  on conflict (project_id, code) do update set
    tower = excluded.tower, unit_type = excluded.unit_type, bedrooms = excluded.bedrooms,
    area_sqm = excluded.area_sqm, price_usd = excluded.price_usd, view = excluded.view
  where public.dist_units.status = 'available';  -- never touch a unit that is blocked, reserved or sold

  -- Payment plans
  if not exists (select 1 from public.dist_payment_plans where project_id = v_proj and name = 'Towers A & C · 5 months') then
    insert into public.dist_payment_plans
      (project_id, name, down_payment_pct, installment_pct, installment_count, installment_frequency, handover_pct)
    values (v_proj, 'Towers A & C · 5 months', 25, 70, 4, 'monthly', 5);
  end if;
  if not exists (select 1 from public.dist_payment_plans where project_id = v_proj and name = 'Tower B · 9 months') then
    insert into public.dist_payment_plans
      (project_id, name, down_payment_pct, installment_pct, installment_count, installment_frequency, handover_pct)
    values (v_proj, 'Tower B · 9 months', 25, 70, 8, 'monthly', 5);
  end if;

  -- Listing link
  if not exists (select 1 from public.dist_collateral where project_id = v_proj and url = 'https://landtrack.global/projects/grove') then
    insert into public.dist_collateral (project_id, title, kind, url)
    values (v_proj, 'Grove Residency on Landtrack Global', 'other', 'https://landtrack.global/projects/grove');
  end if;

  if v_new then
    insert into public.dist_activity (kind, actor_id, project_id, message)
    values ('project', v_admin, v_proj, 'Added Dolmen Group and Grove Residency from the brochure and the Landtrack Global listing.');
  end if;

  raise notice 'Dolmen Group (%) · Grove Residency (%) ready.', v_dev, v_proj;
end $$;

commit;
