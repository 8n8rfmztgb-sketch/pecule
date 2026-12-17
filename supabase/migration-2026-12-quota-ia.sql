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
