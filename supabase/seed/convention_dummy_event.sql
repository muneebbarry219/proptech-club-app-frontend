-- Dummy convention event for building and testing the entry pass.
-- Run it by hand in the Supabase SQL editor, after the
-- 20261231000000_event_entry_pass.sql migration.
--
-- The event is NOT published, so only the admin account can see it.
-- Replace the title, dates, venue, cover and pass design when the real
-- material arrives, then publish it. Do not edit it in the Android event form
-- before then: saving that form publishes the event.

insert into public.events (
  title, description, event_date, end_date, venue, location,
  event_type, registration_type, registration_url, registration_deadline,
  is_featured, is_past, is_published, member_only, pass_enabled
)
values (
  'PropTech Convention 2027',
  'Sample event for testing the free digital entry pass. Details will be replaced with the real convention information.',
  '2027-02-13 10:00:00+05',
  '2027-02-14 18:00:00+05',
  'Expo Center',
  'Karachi',
  'convention',
  'open',
  null,
  null,
  true,
  false,
  false,
  false,
  true
)
returning id, title, is_published, pass_enabled;
