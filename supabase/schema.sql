-- =====================================================================
-- Pécule — schéma Supabase (PostgreSQL)
-- À exécuter une fois dans : Supabase > SQL Editor > New query > Run
-- Chaque table est protégée par Row Level Security (RLS) :
-- un utilisateur ne peut lire et écrire QUE ses propres lignes.
-- =====================================================================

-- 1. Données de l'utilisateur (document unique, fusionné entité par entité côté client)
create table if not exists public.user_data (
  user_id    uuid primary key references auth.users(id) on delete cascade,
  data       jsonb not null,
  updated_at timestamptz not null default now(),
  device     text
);
alter table public.user_data enable row level security;

drop policy if exists "user_data_select_own" on public.user_data;
drop policy if exists "user_data_insert_own" on public.user_data;
drop policy if exists "user_data_update_own" on public.user_data;
drop policy if exists "user_data_delete_own" on public.user_data;
create policy "user_data_select_own" on public.user_data for select using (auth.uid() = user_id);
create policy "user_data_insert_own" on public.user_data for insert with check (auth.uid() = user_id);
create policy "user_data_update_own" on public.user_data for update using (auth.uid() = user_id) with check (auth.uid() = user_id);
create policy "user_data_delete_own" on public.user_data for delete using (auth.uid() = user_id);

-- Limite de taille (protection contre les abus) : 5 Mo par utilisateur
alter table public.user_data drop constraint if exists user_data_size;
alter table public.user_data add constraint user_data_size check (pg_column_size(data) < 5 * 1024 * 1024);

-- 2. Abonnements aux notifications push (un par appareil)
create table if not exists public.push_subscriptions (
  id         bigint generated always as identity primary key,
  user_id    uuid not null references auth.users(id) on delete cascade,
  endpoint   text not null unique,
  p256dh     text not null,
  auth       text not null,
  timezone   text not null default 'Europe/Paris',
  user_agent text,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create index if not exists push_subscriptions_user_idx on public.push_subscriptions(user_id);
alter table public.push_subscriptions enable row level security;

drop policy if exists "push_select_own" on public.push_subscriptions;
drop policy if exists "push_insert_own" on public.push_subscriptions;
drop policy if exists "push_update_own" on public.push_subscriptions;
drop policy if exists "push_delete_own" on public.push_subscriptions;
create policy "push_select_own" on public.push_subscriptions for select using (auth.uid() = user_id);
create policy "push_insert_own" on public.push_subscriptions for insert with check (auth.uid() = user_id);
create policy "push_update_own" on public.push_subscriptions for update using (auth.uid() = user_id) with check (auth.uid() = user_id);
create policy "push_delete_own" on public.push_subscriptions for delete using (auth.uid() = user_id);

-- 3. Journal des notifications envoyées par le serveur (déduplication + historique)
create table if not exists public.notification_log (
  id       bigint generated always as identity primary key,
  user_id  uuid not null references auth.users(id) on delete cascade,
  key      text not null,
  type     text not null,
  title    text not null,
  body     text not null,
  url      text,
  sent_at  timestamptz not null default now(),
  unique (user_id, key)
);
create index if not exists notification_log_user_idx on public.notification_log(user_id, sent_at desc);
alter table public.notification_log enable row level security;

drop policy if exists "log_select_own" on public.notification_log;
drop policy if exists "log_delete_own" on public.notification_log;
create policy "log_select_own" on public.notification_log for select using (auth.uid() = user_id);
create policy "log_delete_own" on public.notification_log for delete using (auth.uid() = user_id);
-- (aucune politique d'insertion : seul le serveur, avec la clé service_role, peut écrire)

-- 4. Limitation d'usage de l'IA facultative (anti-abus, côté serveur uniquement)
create table if not exists public.ai_usage (
  user_id uuid not null references auth.users(id) on delete cascade,
  day     date not null,
  count   int not null default 0,
  primary key (user_id, day)
);
alter table public.ai_usage enable row level security;
-- aucune politique : table inaccessible depuis le navigateur

-- 5. Stockage des photos de justificatifs (bucket privé)
insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values ('receipts', 'receipts', false, 3145728, array['image/jpeg', 'image/png', 'image/webp'])
on conflict (id) do update set public = false;

drop policy if exists "receipts_select_own" on storage.objects;
drop policy if exists "receipts_insert_own" on storage.objects;
drop policy if exists "receipts_update_own" on storage.objects;
drop policy if exists "receipts_delete_own" on storage.objects;
create policy "receipts_select_own" on storage.objects for select using (bucket_id = 'receipts' and (storage.foldername(name))[1] = auth.uid()::text);
create policy "receipts_insert_own" on storage.objects for insert with check (bucket_id = 'receipts' and (storage.foldername(name))[1] = auth.uid()::text);
create policy "receipts_update_own" on storage.objects for update using (bucket_id = 'receipts' and (storage.foldername(name))[1] = auth.uid()::text);
create policy "receipts_delete_own" on storage.objects for delete using (bucket_id = 'receipts' and (storage.foldername(name))[1] = auth.uid()::text);

-- 6. Sauvegardes automatiques (voir migration-2026-12-sauvegardes.sql)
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
-- Pécule : quota IA réservé d'un seul coup (pas de dépassement avec des requêtes simultanées).
-- Sans danger pour les données existantes : ajoute deux colonnes, une fonction et une règle de lecture.
alter table public.ai_usage add column if not exists minute_start timestamptz;
alter table public.ai_usage add column if not exists minute_count int not null default 0;

create or replace function public.consume_ai_quota(p_user uuid, p_daily int, p_minute int, p_global int)
returns int language plpgsql security definer set search_path = public as $$
declare c int; total int;
begin
  select coalesce(sum(count), 0) into total from public.ai_usage where day = current_date;
  if total >= p_global then return -2; end if;
  insert into public.ai_usage as u (user_id, day, count, minute_start, minute_count)
  values (p_user, current_date, 1, now(), 1)
  on conflict (user_id, day) do update set
    count = u.count + 1,
    minute_count = case when u.minute_start > now() - interval '1 minute' then u.minute_count + 1 else 1 end,
    minute_start = case when u.minute_start > now() - interval '1 minute' then u.minute_start else now() end
  where u.count < p_daily and not (u.minute_start > now() - interval '1 minute' and u.minute_count >= p_minute)
  returning count into c;
  if c is null then return -1; end if;
  return p_daily - c;
end $$;
revoke all on function public.consume_ai_quota(uuid, int, int, int) from public, anon, authenticated;

-- Chacun peut lire (seulement) son propre compteur, pour l'afficher dans l'app
drop policy if exists "ai_usage_select_own" on public.ai_usage;
create policy "ai_usage_select_own" on public.ai_usage for select using (auth.uid() = user_id);
