-- ═════════════════════════════════════════════════════════════════════════════
-- Project pictures: online storage, uploaded by the developer from the app
--
-- Run AFTER 20261213000000_developer_documents.sql, in Supabase → SQL Editor.
--
-- • Table dist_project_images: one row per picture (caption, category, order).
--   Lowest sort_order is the cover.
-- • Storage bucket "project-images". Files: JPG, PNG, WEBP, max 10 MB, stored as
--   <project id>/<random name>. It is public: these are marketing pictures, and anyone
--   who has a picture's exact link can open it. Listing files is not public.
-- • Only the project's own approved developer and LandTrack admins can add, change
--   or delete pictures. Brokers see them once the project is shared and active.
-- • Creates new objects only. Safe to run more than once. If anything fails, nothing changes.
-- ═════════════════════════════════════════════════════════════════════════════

begin;

create table if not exists public.dist_project_images (
  id         uuid primary key default gen_random_uuid(),
  project_id uuid not null references public.dist_projects(id) on delete cascade,
  path       text not null unique,
  caption    text not null default '' check (length(caption) <= 80),
  category   text not null default 'Exterior' check (category in ('Exterior', 'Interiors', 'Amenities')),
  focus_y    smallint not null default 50 check (focus_y between 0 and 100),
  sort_order integer not null default 0,
  created_at timestamptz not null default now(),
  -- A row can only point at a file in its own project's folder.
  check (path like project_id::text || '/%')
);
create index if not exists dist_project_images_project_idx on public.dist_project_images(project_id, sort_order);

alter table public.dist_project_images enable row level security;

drop policy if exists dist_project_images_select on public.dist_project_images;
create policy dist_project_images_select on public.dist_project_images for select to authenticated
  using (public.dist_can_manage_project(project_id) or public.dist_broker_can_see_project(project_id));

drop policy if exists dist_project_images_write on public.dist_project_images;
create policy dist_project_images_write on public.dist_project_images for all to authenticated
  using (public.dist_can_manage_project(project_id)) with check (public.dist_can_manage_project(project_id));

revoke all on public.dist_project_images from anon;
grant select, insert, update, delete on public.dist_project_images to authenticated;

-- ─── Storage bucket and access rules ────────────────────────────────────────
insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values ('project-images', 'project-images', true, 10485760, array['image/jpeg', 'image/png', 'image/webp'])
on conflict (id) do update
  set public = true, file_size_limit = excluded.file_size_limit, allowed_mime_types = excluded.allowed_mime_types;

-- May the caller manage the project whose folder this file is in?
-- CASE keeps file names of other buckets (not starting with a project id) from failing the cast.
create or replace function public.dist_can_manage_project_file(p_name text)
returns boolean language sql stable security definer set search_path = public as $$
  select case
    when p_name ~* '^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}/[^/]+$'
      then dist_can_manage_project(split_part(p_name, '/', 1)::uuid)
    else false
  end
$$;
revoke execute on function public.dist_can_manage_project_file(text) from public, anon;
grant execute on function public.dist_can_manage_project_file(text) to authenticated;

drop policy if exists dist_project_images_upload on storage.objects;
create policy dist_project_images_upload on storage.objects for insert to authenticated
  with check (bucket_id = 'project-images' and public.dist_can_manage_project_file(name));

-- Storage needs to read a file's record before it can delete the file.
drop policy if exists dist_project_images_read on storage.objects;
create policy dist_project_images_read on storage.objects for select to authenticated
  using (bucket_id = 'project-images' and public.dist_can_manage_project_file(name));

drop policy if exists dist_project_images_delete on storage.objects;
create policy dist_project_images_delete on storage.objects for delete to authenticated
  using (bucket_id = 'project-images' and public.dist_can_manage_project_file(name));

commit;

notify pgrst, 'reload schema';
