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

-- ---------- IA: control de acceso y cupos ----------
-- Uso diario de la IA compartida (solo lo escribe la función "ai" con la clave de servicio).
create table if not exists public.ai_usage (
  user_id uuid not null references auth.users (id) on delete cascade,
  day     date not null default current_date,
  count   int  not null default 0,
  primary key (user_id, day)
);
alter table public.ai_usage enable row level security;  -- sin políticas: nadie desde el navegador

create or replace function public.ai_bump(p_user uuid) returns int
language plpgsql security definer set search_path = public as $$
declare c int;
begin
  insert into ai_usage (user_id, day, count) values (p_user, (now() at time zone 'utc')::date, 1)
  on conflict (user_id, day) do update set count = ai_usage.count + 1
  returning count into c;
  return c;
end $$;
revoke all on function public.ai_bump(uuid) from public, anon, authenticated;
grant execute on function public.ai_bump(uuid) to service_role;

-- Clave de IA propia de cada usuario (opcional). Cada uno solo gestiona la suya.
create table if not exists public.user_ai_keys (
  user_id    uuid primary key default auth.uid() references auth.users (id) on delete cascade,
  provider   text not null check (provider in ('gemini', 'anthropic')),
  api_key    text not null,
  updated_at timestamptz not null default now()
);
alter table public.user_ai_keys enable row level security;
drop policy if exists "keys_select_own" on public.user_ai_keys;
drop policy if exists "keys_insert_own" on public.user_ai_keys;
drop policy if exists "keys_update_own" on public.user_ai_keys;
drop policy if exists "keys_delete_own" on public.user_ai_keys;
create policy "keys_select_own" on public.user_ai_keys for select to authenticated using (auth.uid() = user_id);
create policy "keys_insert_own" on public.user_ai_keys for insert to authenticated with check (auth.uid() = user_id);
create policy "keys_update_own" on public.user_ai_keys for update to authenticated using (auth.uid() = user_id) with check (auth.uid() = user_id);
create policy "keys_delete_own" on public.user_ai_keys for delete to authenticated using (auth.uid() = user_id);
grant select, insert, update, delete on public.user_ai_keys to authenticated;

-- ---------- Panel de administración ----------
-- Permiso de IA de cada usuario (lo gestiona el administrador desde la web, a través de la función "ai").
create table if not exists public.ai_access (
  user_id     uuid primary key references auth.users (id) on delete cascade,
  allowed     boolean not null default true,
  daily_limit int,
  updated_at  timestamptz not null default now()
);
alter table public.ai_access enable row level security;    -- sin políticas: nadie desde el navegador

-- Ajustes generales de la app (por ejemplo, qué IA tienen los usuarios nuevos).
create table if not exists public.app_settings (
  key        text primary key,
  value      jsonb not null,
  updated_at timestamptz not null default now()
);
alter table public.app_settings enable row level security; -- sin políticas: nadie desde el navegador
