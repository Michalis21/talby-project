-- Metis relay (CAT-A529): one shared pot of free requests a day, split equally. Only salted hashes. Old days are not cleared yet.
create table if not exists private.metis_use(day date not null, kind text not null, who text not null, n int not null default 0, primary key(day,kind,who));

create or replace function public.metis_take(device text, ip text, pool int)
returns json language plpgsql security definer set search_path='' as $$
declare today date := (now() at time zone 'utc')::date; salt text; d text; i text; people int; share int; used_d int; used_i int; used_all int;
begin
  perform pg_advisory_xact_lock(hashtext('metis'));
  select s.value into salt from private.salt s limit 1;
  d := md5(salt || 'd' || device); i := md5(salt || 'i' || ip);
  select greatest(1,
    (select count(*) from private.metis_use where day=today and kind='d' and who<>d) + 1,
    (select count(*) from private.metis_use where day=today-1 and kind='d')) into people;
  share := least(40, greatest(3, pool / people));
  select coalesce(sum(n) filter (where kind='d' and who=d),0), coalesce(sum(n) filter (where kind='i' and who=i),0), coalesce(sum(n) filter (where kind='d'),0)
    into used_d, used_i, used_all from private.metis_use where day=today;
  if used_d >= share or used_i >= share*3 or used_all >= pool then return json_build_object('ok',false,'left',0); end if;
  insert into private.metis_use(day,kind,who,n) values (today,'d',d,1),(today,'i',i,1)
    on conflict(day,kind,who) do update set n = private.metis_use.n + 1;
  return json_build_object('ok',true,'left',share-used_d-1);
end $$;

create or replace function public.metis_give(device text, ip text)
returns void language plpgsql security definer set search_path='' as $$
declare today date := (now() at time zone 'utc')::date; salt text;
begin
  select s.value into salt from private.salt s limit 1;
  update private.metis_use set n=greatest(0,n-1) where day=today and ((kind='d' and who=md5(salt||'d'||device)) or (kind='i' and who=md5(salt||'i'||ip)));
end $$;

revoke execute on function public.metis_take(text,text,int) from public, anon, authenticated;
revoke execute on function public.metis_give(text,text) from public, anon, authenticated;
grant execute on function public.metis_take(text,text,int) to service_role;
grant execute on function public.metis_give(text,text) to service_role;
