-- Teacher accounts are managed on the web by an admin teacher (docs/SECURITY.md §2, docs/DATABASE.md).
-- The oldest account becomes the admin, so a school that already has its first teacher keeps control of it.

alter table public.teachers
  add column is_admin boolean not null default false;

update public.teachers
set is_admin = true
where id = (select id from public.teachers order by created_at, id limit 1);
