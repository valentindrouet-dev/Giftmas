-- v0.32 : cadeaux reçus (historique) et pleins pouvoirs du MJ (créateur de la famille).
-- À lancer une fois dans Supabase > SQL Editor (déjà inclus dans schema.sql pour une nouvelle installation).
begin;
set local search_path = giftmas;

alter table gifts add column if not exists received_at timestamptz,
  add column if not exists received_from text check (length(received_from) <= 60),
  add column if not exists occasion text check (length(occasion) <= 40),
  add column if not exists occasion_year smallint check (occasion_year between 1900 and 2100);

-- MJ : le créateur d'une famille a tous les droits sur les membres et cadeaux de cette famille.
create or replace function is_family_admin(p uuid) returns boolean language sql stable security definer set search_path = giftmas as
$$ select exists (select 1 from profile_families pf join families f on f.id = pf.family_id
                  where pf.profile_id = p and is_member(f.id) and same(f.created_by, my_pseudo())) $$;

create or replace function can_manage_profile(p uuid) returns boolean language sql stable security definer set search_path = giftmas as
$$ select is_family_admin(p) or exists (select 1 from profiles where id = p and (same(created_by, my_pseudo()) or same(owner, my_pseudo()))) $$;

-- Une famille créée avant v0.15 n'a pas de MJ : le premier membre qui le demande le devient.
create or replace function claim_family(p_family uuid) returns void language plpgsql security definer set search_path = giftmas as $$
begin
  if not is_member(p_family) then raise exception 'Non autorisé'; end if;
  update families set created_by = my_pseudo() where id = p_family and created_by is null;
  if not found then raise exception 'Cette famille a déjà un MJ'; end if;
end $$;

-- Cadeau reçu (occasion, année, offert par) ou remis dans les idées (p_occasion null : la réservation est annulée).
create or replace function set_received(p_gift uuid, p_from text, p_occasion text, p_year smallint) returns void
language plpgsql security definer set search_path = giftmas as $$
declare g gifts;
begin
  select * into g from gifts where id = p_gift;
  if g.id is null or not can_see_profile(g.profile_id) or not can_manage_profile(g.profile_id) then raise exception 'Non autorisé'; end if;
  if p_occasion is null then
    update gifts set received_at = null, received_from = null, occasion = null, occasion_year = null where id = p_gift;
    delete from reservations where gift_id = p_gift;
  else
    update gifts set received_at = coalesce(received_at, now()), received_from = nullif(trim(p_from), ''),
      occasion = trim(p_occasion), occasion_year = p_year where id = p_gift;
  end if;
end $$;

drop policy if exists prof_delete on profiles;
create policy prof_delete on profiles for delete to authenticated
  using (can_see_profile(id) and (same(created_by, my_pseudo()) or is_family_admin(id)));
drop policy if exists resa_delete on reservations;
create policy resa_delete on reservations for delete to authenticated
  using (can_see_gift(gift_id) and (same(reserved_by, my_pseudo()) or is_family_admin((select profile_id from gifts where id = gift_id))));

create or replace view gifts_v as
  select id, profile_id, name, url, image, added_by, created_at, case when can_see_price(id) then price end as price,
         received_at, received_from, occasion, occasion_year
  from gifts where can_see_profile(profile_id);

grant select (received_at, received_from, occasion, occasion_year) on gifts to authenticated;
revoke execute on function is_family_admin(uuid), claim_family(uuid), set_received(uuid, text, text, smallint) from public;
grant execute on function is_family_admin(uuid), claim_family(uuid), set_received(uuid, text, text, smallint) to authenticated;

commit;
