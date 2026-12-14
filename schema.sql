-- Mi gym: tabla de datos por usuario con seguridad a nivel de fila (RLS).
-- Ejecútalo una vez en Supabase → SQL Editor → New query → Run.

create table if not exists public.docs (
  user_id    uuid        not null default auth.uid() references auth.users (id) on delete cascade,
  col        text        not null check (col in ('w', 'r')),  -- w: entrenos, dieta, peso, perfil, plan · r: rutinas
  id         text        not null,
  data       jsonb       not null,
  updated_at timestamptz not null default now(),
  primary key (user_id, col, id)
);

alter table public.docs enable row level security;

-- Permisos de la API para usuarios con sesión iniciada (los proyectos nuevos no los dan por defecto).
grant usage on schema public to authenticated;
grant select, insert, update, delete on public.docs to authenticated;

-- Cada usuario solo puede ver y modificar sus propios datos.
drop policy if exists "docs_select_own" on public.docs;
drop policy if exists "docs_insert_own" on public.docs;
drop policy if exists "docs_update_own" on public.docs;
drop policy if exists "docs_delete_own" on public.docs;

create policy "docs_select_own" on public.docs for select to authenticated using (auth.uid() = user_id);
create policy "docs_insert_own" on public.docs for insert to authenticated with check (auth.uid() = user_id);
create policy "docs_update_own" on public.docs for update to authenticated using (auth.uid() = user_id) with check (auth.uid() = user_id);
create policy "docs_delete_own" on public.docs for delete to authenticated using (auth.uid() = user_id);
