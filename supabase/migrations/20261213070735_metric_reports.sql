-- One report records one additive measure. Each import is a complete snapshot.
create table public.metric_reports (
 org_id uuid not null, report_id uuid default gen_random_uuid(), creator_id uuid not null,
 title text not null check(length(trim(title)) between 1 and 90),
 unit text not null check(unit in ('number','USD','GBP','EUR','CAD')),
 visibility text not null check(visibility in ('private','company')),
 primary key(org_id,report_id),
 foreign key(org_id,creator_id) references public.memberships(org_id,user_id)
);
create index report_author on public.metric_reports(org_id,creator_id);
create table public.report_imports (
 org_id uuid not null, report_id uuid not null, imported_at timestamptz default clock_timestamp(),
 source_date date not null, filename text not null check(length(filename) between 1 and 255),
 mapping jsonb not null, observations jsonb not null,
 primary key(org_id,report_id,imported_at),
 foreign key(org_id,report_id) references public.metric_reports on delete cascade
);
create table public.report_preferences (
 org_id uuid not null, report_id uuid not null, user_id uuid default auth.uid(),
 position integer not null check(position>=0),
 dismissed_at timestamptz,
 primary key(org_id,report_id,user_id),
 foreign key(org_id,report_id) references public.metric_reports on delete cascade,
 foreign key(org_id,user_id) references public.memberships
);
create index preferences_member on public.report_preferences(org_id,user_id);
alter table public.metric_reports enable row level security;
alter table public.report_imports enable row level security;
alter table public.report_preferences enable row level security;
revoke all on public.metric_reports,public.report_imports,public.report_preferences from public,anon,authenticated;
grant select on public.metric_reports,public.report_imports,public.report_preferences to authenticated;
grant insert,update(position,dismissed_at) on public.report_preferences to authenticated;

create policy read_reports on public.metric_reports for select to authenticated using (
 public.member_role(org_id) is not null and (creator_id=(select auth.uid()) or visibility='company')
);
create policy read_versions on public.report_imports for select to authenticated using (
 exists (select from public.metric_reports r where r.org_id=report_imports.org_id and r.report_id=report_imports.report_id)
);
create policy own_preferences on public.report_preferences for all to authenticated using (
 user_id=(select auth.uid()) and exists (select from public.metric_reports r where r.org_id=report_preferences.org_id and r.report_id=report_preferences.report_id)
) with check (
 user_id=(select auth.uid()) and exists (select from public.metric_reports r where r.org_id=report_preferences.org_id and r.report_id=report_preferences.report_id)
);

create function corpos_private.import_metric(company uuid, target uuid, settings jsonb, source_file text,
 as_of date, columns_map jsonb, observations jsonb) returns uuid
language plpgsql security definer set search_path='' as $$
declare previous public.report_imports; author uuid:=auth.uid();
begin
 if not exists(select from public.memberships where org_id=company and user_id=author and revoked_at is null and role in ('editor','admin','owner'))
 then raise exception 'Editor access required'; end if;
 if target is null then
   insert into public.metric_reports(org_id,creator_id,title,unit,visibility)
   values(company,author,trim(settings->>'title'),settings->>'unit',settings->>'visibility') returning report_id into target;
 else
   perform from public.metric_reports r where r.org_id=company and r.report_id=target and r.creator_id=author for update;
   if not found then raise exception 'Only the report author can replace data'; end if;
 end if;
 if jsonb_typeof(observations) is distinct from 'array' or jsonb_array_length(observations) not between 1 and 5000
   or pg_column_size(observations)>2000000 or pg_column_size(columns_map)>4096
   or jsonb_typeof(columns_map) is distinct from 'object' or as_of is null or not isfinite(as_of)
   or exists(select from jsonb_array_elements(observations) x where
     not coalesce((x->>'day') ~ '^[0-9]{4}-[0-9]{2}-[0-9]{2}$',false) or (x->>'day')::date is null
     or jsonb_typeof(x->'value') is distinct from 'number' or abs((x->>'value')::numeric)>1000000000000
     or jsonb_typeof(x->'category') is distinct from 'string' or length(trim(x->>'category')) not between 1 and 100
     or (x - 'day' - 'category' - 'value') <> '{}'::jsonb)
 then raise exception 'Check the dates, numbers and categories in your file'; end if;
 select * into previous from public.report_imports i where i.org_id=company and i.report_id=target order by i.imported_at desc limit 1;
 if previous.source_date>as_of then raise exception 'A newer snapshot is already saved'; end if;
 if previous.observations=import_metric.observations and previous.source_date=as_of then return target; end if;
 insert into public.report_imports(org_id,report_id,source_date,filename,mapping,observations)
 values(company,target,as_of,source_file,columns_map,import_metric.observations);
 return target;
end $$;
create function public.import_metric(company uuid,target uuid,settings jsonb,source_file text,
 as_of date,columns_map jsonb,observations jsonb) returns uuid
language sql security invoker set search_path='' as $$
 select corpos_private.import_metric(company,target,settings,source_file,as_of,columns_map,observations)
$$;

-- Reduce the latest version in Postgres, independent of the Data API row limit.
create function public.report_library(company uuid) returns jsonb
language sql stable security invoker set search_path='' as $$
 select coalesce(jsonb_agg(to_jsonb(r)||jsonb_build_object(
   'updated',v.imported_at,'asOf',v.source_date,'filename',v.filename,'mapping',v.mapping,
   'count',jsonb_array_length(v.observations),'series',points.series,'position',p.position,
   'dismissed',coalesce(p.dismissed_at>=v.imported_at,false))
   order by p.position nulls last,v.imported_at desc),'[]')
 from public.metric_reports r
 cross join lateral (select * from public.report_imports i where i.org_id=r.org_id and i.report_id=r.report_id order by imported_at desc limit 1) v
 left join public.report_preferences p on p.org_id=r.org_id and p.report_id=r.report_id and p.user_id=auth.uid()
 cross join lateral (
   select jsonb_agg(t order by day,category) series from (
     select day,category,sum(value) as value from jsonb_to_recordset(v.observations) as x(day date,category text,value numeric)
     group by day,category
   ) t
 ) points
 where r.org_id=company
$$;
create function public.report_history(company uuid,target uuid) returns jsonb
language sql stable security invoker set search_path='' as $$
 select coalesce(jsonb_agg(jsonb_build_object('filename',filename,'sourceDate',source_date,
 'imported',imported_at,'count',jsonb_array_length(observations)) order by imported_at desc),'[]')
 from public.report_imports where org_id=company and report_id=target
$$;
create function public.arrange_reports(company uuid,ordered uuid[],dismiss uuid default null) returns void
language plpgsql security invoker set search_path='' as $$
begin
 insert into public.report_preferences(org_id,report_id,user_id,position,dismissed_at)
 select company,x.id,auth.uid(),x.n,case when x.id=dismiss then now() else null end
 from unnest(ordered) with ordinality x(id,n)
 on conflict(org_id,report_id,user_id) do update set position=excluded.position,
 dismissed_at=coalesce(excluded.dismissed_at,report_preferences.dismissed_at);
end $$;
revoke all on function corpos_private.import_metric(uuid,uuid,jsonb,text,date,jsonb,jsonb),
 public.import_metric(uuid,uuid,jsonb,text,date,jsonb,jsonb),public.report_library(uuid),
 public.report_history(uuid,uuid),public.arrange_reports(uuid,uuid[],uuid) from public,anon;
grant execute on function corpos_private.import_metric(uuid,uuid,jsonb,text,date,jsonb,jsonb),
 public.import_metric(uuid,uuid,jsonb,text,date,jsonb,jsonb),public.report_library(uuid),
 public.report_history(uuid,uuid),public.arrange_reports(uuid,uuid[],uuid) to authenticated;
