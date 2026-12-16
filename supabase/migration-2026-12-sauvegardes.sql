-- Pécule : sauvegardes automatiques (7 derniers jours) — à exécuter une fois dans Supabase › SQL Editor.
-- Sans danger pour les données existantes : crée seulement une nouvelle table.
create table if not exists public.user_backups (
  user_id    uuid not null references auth.users(id) on delete cascade,
  day        date not null,
  data       jsonb not null,
  created_at timestamptz not null default now(),
  primary key (user_id, day)
);
alter table public.user_backups enable row level security;
drop policy if exists "backups_select_own" on public.user_backups;
drop policy if exists "backups_insert_own" on public.user_backups;
drop policy if exists "backups_update_own" on public.user_backups;
drop policy if exists "backups_delete_own" on public.user_backups;
create policy "backups_select_own" on public.user_backups for select using (auth.uid() = user_id);
create policy "backups_insert_own" on public.user_backups for insert with check (auth.uid() = user_id);
create policy "backups_update_own" on public.user_backups for update using (auth.uid() = user_id);
create policy "backups_delete_own" on public.user_backups for delete using (auth.uid() = user_id);
