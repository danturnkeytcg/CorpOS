-- Layouts hold display options and report identifiers. Rendering always reads
-- the current user's RLS-filtered report library, never a saved result.
create table public.dashboard_pages (
 org_id uuid not null, page_id uuid default gen_random_uuid(),
 user_id uuid not null default auth.uid(),
 title text not null check (length(trim(title)) between 1 and 90),
 blocks jsonb not null check (jsonb_typeof(blocks)='array' and jsonb_array_length(blocks) between 1 and 24 and pg_column_size(blocks)<=64000),
 updated_at timestamptz not null default clock_timestamp(),
 primary key(org_id,page_id),
 foreign key(org_id,user_id) references public.memberships
);
create index dashboard_by_member on public.dashboard_pages(org_id,user_id);
alter table public.dashboard_pages enable row level security;
revoke all on public.dashboard_pages from public,anon,authenticated;
grant select,insert(org_id,title,blocks),update(title,blocks,updated_at) on public.dashboard_pages to authenticated;
create policy personal_layouts on public.dashboard_pages for all to authenticated
 using (user_id=(select auth.uid()) and public.member_role(org_id) is not null)
 with check (user_id=(select auth.uid()) and public.member_role(org_id) is not null);

create function public.save_dashboard(company uuid, target uuid, page_title text, layout jsonb, version timestamptz)
returns uuid language plpgsql security invoker set search_path='' as $$
begin
 if target is null then
   insert into public.dashboard_pages(org_id,title,blocks) values(company,trim(page_title),layout) returning page_id into target;
 else
   update public.dashboard_pages set title=trim(page_title),blocks=layout,updated_at=clock_timestamp()
   where org_id=company and page_id=target and updated_at=version;
   if not found then raise exception 'This dashboard changed. Reload before editing.'; end if;
 end if;
 return target;
end $$;

create function public.my_dashboards(company uuid) returns jsonb
language sql stable security invoker set search_path='' as $$
 select coalesce(jsonb_agg(p order by updated_at desc),'[]') from public.dashboard_pages p where org_id=company
$$;
revoke all on function public.save_dashboard(uuid,uuid,text,jsonb,timestamptz),public.my_dashboards(uuid) from public,anon;
grant execute on function public.save_dashboard(uuid,uuid,text,jsonb,timestamptz),public.my_dashboards(uuid) to authenticated;
