-- Only manually authored tasks. Imported content needs source-level checks.
create table public.tasks (
  org_id uuid not null,
  task_id uuid default gen_random_uuid(),
  creator_id uuid not null default auth.uid(),
  visibility text not null default 'private' check (visibility in ('private','company')),
  title text not null check (length(btrim(title)) between 1 and 500),
  due_on date,
  completed boolean not null default false,
  created_at timestamptz not null default now(),
  primary key (org_id, task_id),
  foreign key (org_id, creator_id) references public.memberships (org_id, user_id)
);
create index open_tasks_by_due_date on public.tasks (org_id, due_on) where not completed;

alter table public.tasks enable row level security;
revoke all on public.tasks from public, anon, authenticated;
grant select, delete on public.tasks to authenticated;
grant insert (org_id, title, due_on, visibility),
      update (title, due_on, completed) on public.tasks to authenticated;

create policy visible_tasks on public.tasks for select to authenticated using (
  public.member_role(org_id) is not null
  and (creator_id = (select auth.uid()) or visibility = 'company')
);
create policy new_tasks on public.tasks for insert to authenticated with check (
  creator_id = (select auth.uid()) and public.member_role(org_id) is not null
  and (visibility = 'private' or public.member_role(org_id) in ('owner','admin','editor'))
);
create policy edit_tasks on public.tasks for update to authenticated using (
  creator_id = (select auth.uid()) and public.member_role(org_id) is not null
  and (visibility = 'private' or public.member_role(org_id) in ('owner','admin','editor'))
);
create policy remove_tasks on public.tasks for delete to authenticated using (
  creator_id = (select auth.uid()) and public.member_role(org_id) is not null
  and (visibility = 'private' or public.member_role(org_id) in ('owner','admin','editor'))
);
