-- 009 : date de naissance + notification le jour de l'anniversaire (tâche planifiée chaque matin).
-- À coller dans Supabase > SQL Editor (projet Kicktraquer) > Run. Tout ou rien.
begin;
set local search_path = giftmas;

alter table profiles add column if not exists birth_date date check (birth_date between '1900-01-01' and '2100-01-01');

-- update_profile gagne la date de naissance (l'ancienne version est retirée pour éviter deux variantes)
drop function if exists update_profile(uuid, text, text, text, smallint, uuid[]);
create or replace function update_profile(p_profile uuid, p_name text, p_photo text, p_note text, p_birth_year smallint, p_families uuid[], p_birth_date date default null)
returns void language plpgsql security definer set search_path = giftmas as $$
begin
  if not (can_see_profile(p_profile) and can_manage_profile(p_profile)) then raise exception 'Non autorisé'; end if;
  if exists (select 1 from unnest(coalesce(p_families, '{}')) f where not is_member(f)) then raise exception 'Famille non autorisée'; end if;
  update profiles set name = trim(p_name), photo = p_photo, note = nullif(trim(p_note), ''),
    birth_date = p_birth_date, birth_year = coalesce(extract(year from p_birth_date)::smallint, p_birth_year) where id = p_profile;
  delete from profile_families where profile_id = p_profile and is_member(family_id) and not family_id = any(coalesce(p_families, '{}'));
  insert into profile_families select p_profile, unnest(coalesce(p_families, '{}')) on conflict do nothing;
  if not exists (select 1 from profile_families where profile_id = p_profile) then
    raise exception 'Le profil doit rester dans au moins une famille';
  end if;
end $$;

-- Chaque membre des familles de la personne (sauf elle) reçoit « C'est l'anniversaire de … ».
-- Le 29 février est fêté le 28 les années non bissextiles. Pas de doublon si la tâche tourne deux fois.
create or replace function birthday_notifs(p_day date default (now() at time zone 'Europe/Paris')::date) returns integer
language plpgsql security definer set search_path = giftmas as $$
declare n integer;
begin
  insert into notifications (recipient, profile_id, body)
  select distinct on (lower(trim(u.pseudo)), p.id) u.pseudo, p.id,
         format('🎂 C''est l''anniversaire de %s aujourd''hui (%s ans) !', p.name, extract(year from p_day)::int - extract(year from p.birth_date)::int)
  from profiles p
  join profile_families pf on pf.profile_id = p.id
  join memberships m on m.family_id = pf.family_id
  join app_users u on u.id = m.user_id
  where p.birth_date is not null
    and extract(month from p.birth_date) = extract(month from p_day)
    and (extract(day from p.birth_date) = extract(day from p_day)
         or (to_char(p.birth_date, 'MM-DD') = '02-29' and to_char(p_day, 'MM-DD') = '02-28'
             and extract(day from (date_trunc('year', p_day) + interval '2 months' - interval '1 day')) = 28))
    and not coalesce(same(u.pseudo, p.owner), false)
    and not exists (select 1 from notifications x where same(x.recipient, u.pseudo) and x.profile_id = p.id
                    and x.body like '🎂%' and x.created_at > now() - interval '20 hours');
  get diagnostics n = row_count;
  return n;
end $$;
revoke execute on function birthday_notifs(date) from public, anon, authenticated;
revoke execute on function update_profile(uuid, text, text, text, smallint, uuid[], date) from public, anon;
grant execute on function update_profile(uuid, text, text, text, smallint, uuid[], date) to authenticated;

commit;

-- Tâche planifiée : chaque matin à 7 h (heure de Paris en hiver, 8 h en été).
create extension if not exists pg_cron;
select cron.schedule('giftmas-anniversaires', '0 6 * * *', $$select giftmas.birthday_notifs()$$);
