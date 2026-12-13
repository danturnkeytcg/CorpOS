-- Provisioning, invitations and role changes require trusted workflows.
create table public.organizations (
  org_id uuid primary key default gen_random_uuid(),
  name text not null check (btrim(name) <> ''),
  created_at timestamptz not null default now()
);

create table public.memberships (
  org_id uuid references public.organizations on delete cascade,
  user_id uuid references auth.users on delete cascade,
  role text not null check (role in ('owner','admin','editor','viewer')),
  revoked_at timestamptz,
  primary key (org_id, user_id)
);
create index memberships_by_user on public.memberships (user_id, org_id);

create table public.invitations (
  org_id uuid not null references public.organizations on delete cascade,
  invitation_id uuid default gen_random_uuid(),
  email text not null check (btrim(email) <> ''),
  role text not null check (role in ('admin','editor','viewer')),
  expires_at timestamptz not null,
  revoked_at timestamptz,
  accepted_at timestamptz,
  primary key (org_id, invitation_id)
);

create table public.org_modules (
  org_id uuid references public.organizations on delete cascade,
  module_key text check (btrim(module_key) <> ''),
  enabled boolean not null default false,
  primary key (org_id, module_key)
);

alter table public.organizations enable row level security;
alter table public.memberships enable row level security;
alter table public.invitations enable row level security;
alter table public.org_modules enable row level security;

revoke all on public.organizations, public.memberships, public.invitations,
  public.org_modules from public, anon, authenticated;
grant select on public.organizations, public.memberships, public.invitations,
  public.org_modules to authenticated;
grant update (enabled) on public.org_modules to authenticated;

-- Self-only lookup breaks the recursive dependency on membership policies.
create policy own_memberships on public.memberships for select to authenticated
  using (user_id = (select auth.uid()) and revoked_at is null);

create function public.member_role(target_org uuid) returns text
language sql stable security invoker set search_path = '' as $$
  select role from public.memberships
  where org_id = target_org and revoked_at is null and user_id = (select auth.uid())
$$;
revoke all on function public.member_role(uuid) from public, anon;
grant execute on function public.member_role(uuid) to authenticated;

create policy member_organizations on public.organizations for select to authenticated
  using (public.member_role(org_id) is not null);
create policy manage_invite_visibility on public.invitations for select to authenticated
  using (public.member_role(org_id) in ('owner','admin'));
create policy member_modules on public.org_modules for select to authenticated
  using (public.member_role(org_id) is not null);
-- A visibility switch grants no access to the underlying business data.
create policy configure_modules on public.org_modules for update to authenticated
  using (public.member_role(org_id) in ('owner','admin'))
  with check (public.member_role(org_id) in ('owner','admin'));
