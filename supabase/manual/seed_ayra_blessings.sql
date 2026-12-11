-- Adds Anaz Properties and its project Ayra Blessings to Property Distribution.
--
-- Run 20261216000000_project_currency.sql first: Ayra Blessings is priced in PKR.
--
-- Source, and nothing else: the Ayra Blessings flyer (PDF, 2 pages).
--
-- How the flyer maps to the tables:
--   * One unit row per apartment type per floor, exactly as the price table lists
--     them (10 rows): Type A and B on floors 1, 3 and 4; Type C on floors 1 to 4.
--     price_usd holds the flyer's total price in PKR for that type and floor.
--   * "3 Rooms" = lounge and 2 bedrooms (each with attached bath), kitchen and
--     balcony, so bedrooms = 2.
--   * Areas are converted from sq ft to m² (÷ 10.7639); the app shows both.
--   * Payment plan (6 months): five equal payments of 20% on booking, on
--     confirmation, and in months 2, 4 and 6. Stored as 20% down and 80% in 4
--     installments; the app's frequency field only offers monthly or quarterly,
--     so the plan's name states the real schedule.
--   * Extra charges (road facing, west open, corner, documentation etc.) are not
--     part of the unit price; they are listed in the project description.
--
-- Not in the flyer, so left for Anaz Properties to provide in the app: broker
-- commission (0%), unit numbers, and the company's documents.
--
-- The company is created approved (added by LandTrack); link Anaz Properties' own
-- app account to it from Admin → Developers → Anaz Properties → Link an account.
-- The project stays a Draft until it is published from its project page.
--
-- Safe to run more than once: it updates the same company, project, units and plan.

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
  select id into v_dev from public.dist_developers where lower(name) = 'anaz properties' order by applied_at limit 1;
  if v_dev is null then
    insert into public.dist_developers
      (name, country, city, tagline, website, status, documents_verified, approved_by)
    values
      ('Anaz Properties', 'Pakistan', 'Karachi', 'Developer of Ayra Blessings, Karachi', 'https://www.anazproperties.com',
       'approved', true, v_admin)
    returning id into v_dev;
  end if;

  -- Contact details from the flyer, only where nothing is filled in yet.
  update public.dist_developer_kyc set
    phone   = case when phone = '' then '+92 304 304 6261, +92 310 303 0313' else phone end,
    address = case when address = '' then 'Head office: Office G-28, Ground Floor, City Center, Main Shahrah-e-Faisal, Karachi' else address end
  where developer_id = v_dev;

  -- Project
  select id into v_proj from public.dist_projects where developer_id = v_dev and lower(name) = 'ayra blessings';
  if v_proj is null then
    insert into public.dist_projects (developer_id, name, status) values (v_dev, 'Ayra Blessings', 'draft')
    returning id into v_proj;
    v_new := true;
  end if;

  update public.dist_projects set
    city = 'Karachi',
    country = 'Pakistan',
    district = 'Garden City, Scheme-45, Taiser Town (Maymar Road)',
    currency = 'PKR',
    handover = 'Ready for possession in 2027',
    description =
      'Ayra Blessings by Anaz Properties is a ground + 4-storey building of 3-room apartments '
      || '(lounge, 2 bedrooms with attached baths, kitchen and balcony) and showrooms with basements, '
      || 'at SA-26, Block-B, Garden City, I.B. Soomro / Maymar Road, Taiser Town, Scheme-45, Karachi. '
      || 'It fronts the 150-foot-wide Maymar Road, with access to the Super Highway through Gulshan-e-Maymar and the Karachi Northern Bypass. '
      || 'Apartments: Type A 700 sq ft, Type B 680 sq ft, Type C 664 sq ft, priced from PKR 6,806,000 to PKR 8,225,000 by type and floor, '
      || 'payable in 6 months (five equal payments). Home bank financing is available. '
      || 'Extra charges: road facing PKR 300,000, west open PKR 200,000, corner PKR 200,000; '
      || 'documentation, electrification and development charges are paid separately on demand.',
    amenities = array[
      'CCTV 24/7 monitoring',
      'Solar system',
      'Backup generator',
      'Nearby masjid and park',
      'Fronting 150 ft wide Maymar Road',
      'Home bank financing available',
      'Showrooms with basements',
      'Ground + 4 storeys'
    ]
  where id = v_proj;

  -- Units: one per type per floor, total price in PKR.
  insert into public.dist_units (project_id, code, tower, floor, unit_type, bedrooms, area_sqm, price_usd, view, status)
  select v_proj, u.code, 'Ayra Blessings', u.floor, u.unit_type, 2, round(u.sqft / 10.7639, 2), u.price, '', 'available'
  from (values
    ('A-1F', 1, 'Type A · 3 rooms', 700, 8225000),
    ('A-3F', 3, 'Type A · 3 rooms', 700, 7350000),
    ('A-4F', 4, 'Type A · 3 rooms', 700, 7175000),
    ('B-1F', 1, 'Type B · 3 rooms', 680, 7990000),
    ('B-3F', 3, 'Type B · 3 rooms', 680, 7140000),
    ('B-4F', 4, 'Type B · 3 rooms', 680, 6970000),
    ('C-1F', 1, 'Type C · 3 rooms', 664, 7802000),
    ('C-2F', 2, 'Type C · 3 rooms', 664, 7304000),
    ('C-3F', 3, 'Type C · 3 rooms', 664, 6972000),
    ('C-4F', 4, 'Type C · 3 rooms', 664, 6806000)
  ) as u(code, floor, unit_type, sqft, price)
  on conflict (project_id, code) do update set
    tower = excluded.tower, floor = excluded.floor, unit_type = excluded.unit_type, bedrooms = excluded.bedrooms,
    area_sqm = excluded.area_sqm, price_usd = excluded.price_usd
  where public.dist_units.status = 'available';  -- never touch a unit that is blocked, reserved or sold

  -- Payment plan
  if not exists (select 1 from public.dist_payment_plans where project_id = v_proj and name like '6 months%') then
    insert into public.dist_payment_plans
      (project_id, name, down_payment_pct, installment_pct, installment_count, installment_frequency, handover_pct)
    values (v_proj, '6 months · 20% on booking, confirmation, month 2, 4 and 6', 20, 80, 4, 'monthly', 0);
  end if;

  -- Website link
  if not exists (select 1 from public.dist_collateral where project_id = v_proj and url = 'https://www.anazproperties.com') then
    insert into public.dist_collateral (project_id, title, kind, url)
    values (v_proj, 'Anaz Properties website', 'other', 'https://www.anazproperties.com');
  end if;

  if v_new then
    insert into public.dist_activity (kind, actor_id, project_id, message)
    values ('project', v_admin, v_proj, 'Added Anaz Properties and Ayra Blessings from the project flyer.');
  end if;

  raise notice 'Anaz Properties (%) · Ayra Blessings (%) ready.', v_dev, v_proj;
end $$;

commit;
