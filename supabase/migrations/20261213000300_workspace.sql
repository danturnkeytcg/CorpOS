-- Only these narrow, authenticated entry points may bypass self-only membership reads.
create function public.create_company(company_name text) returns uuid
language plpgsql security definer set search_path = '' as $$
declare company uuid;
begin
  if not exists (select from auth.users where id=auth.uid() and email_confirmed_at is not null)
    then raise exception 'Verify your email first'; end if;
  if length(trim(company_name)) not between 1 and 100 then raise exception 'Invalid name'; end if;
  insert into public.organizations(name) values(trim(company_name)) returning org_id into company;
  insert into public.memberships(org_id,user_id,role) values(company,auth.uid(),'owner');
  return company;
end $$;

create unique index one_pending_invite on public.invitations(org_id,lower(email))
  where revoked_at is null and accepted_at is null;

create function public.invite_employee(company uuid, recipient text, permission text) returns uuid
language plpgsql security definer set search_path = '' as $$
declare link uuid;
begin
  recipient := lower(trim(recipient));
  if not exists(select from public.memberships where org_id=company and user_id=auth.uid()
    and revoked_at is null and (role='owner' or (role='admin' and permission in ('viewer','editor'))))
    then raise exception 'Permission denied'; end if;
  if recipient !~ '^[^@[:space:]]+@[^@[:space:]]+[.][^@[:space:]]+$' or length(recipient)>254
    then raise exception 'Invalid email'; end if;
  if exists(select from public.memberships m join auth.users u on u.id=m.user_id
    where m.org_id=company and lower(u.email)=recipient and m.revoked_at is null)
    then raise exception 'Already a member'; end if;
  update public.invitations set revoked_at=now() where org_id=company and lower(email)=recipient
    and revoked_at is null and accepted_at is null;
  insert into public.invitations(org_id,email,role,expires_at)
    values(company,recipient,permission,now()+interval '7 days') returning invitation_id into link;
  return link;
end $$;

create function public.accept_invite(link uuid) returns uuid
language plpgsql security definer set search_path = '' as $$
declare inv public.invitations;
begin
  update public.invitations set accepted_at=now()
    where invitation_id=link and revoked_at is null and accepted_at is null and expires_at>now()
    and lower(email)=(select lower(email) from auth.users where id=auth.uid() and email_confirmed_at is not null)
    returning * into inv;
  if not found then raise exception 'This invitation is invalid, expired or for a different email'; end if;
  insert into public.memberships(org_id,user_id,role) values(inv.org_id,auth.uid(),inv.role);
  return inv.org_id;
end $$;

create function public.cancel_invite(link uuid) returns void
language plpgsql security definer set search_path = '' as $$
begin
  update public.invitations i set revoked_at=now() where invitation_id=link and revoked_at is null
    and accepted_at is null and exists(select from public.memberships m where m.org_id=i.org_id
      and m.user_id=auth.uid() and m.revoked_at is null and m.role in ('owner','admin'));
  if not found then raise exception 'Invitation unavailable'; end if;
end $$;

create function public.team(company uuid) returns table(email text, role text)
language sql stable security definer set search_path = '' as $$
  select u.email::text,m.role from public.memberships m join auth.users u on u.id=m.user_id
    where m.org_id=company and m.revoked_at is null and exists(
      select from public.memberships where org_id=company and user_id=auth.uid()
      and revoked_at is null and role in ('admin','owner'))
$$;

create function public.workspace(company uuid default null) returns jsonb
language sql stable security invoker set search_path = '' as $$
  select jsonb_build_object(
    'companies',coalesce((select jsonb_agg(c order by c.name) from (
      select org_id,name,role from public.organizations join public.memberships using(org_id)) c),'[]'),
    'tasks',coalesce((select jsonb_agg(t order by completed,due_on,created_at desc)
      from public.tasks t where org_id=company),'[]'),
    'members',coalesce((select jsonb_agg(m order by email) from public.team(company) m),'[]'),
    'invites',coalesce((select jsonb_agg(i order by expires_at desc) from public.invitations i
      where org_id=company and revoked_at is null and accepted_at is null and expires_at>now()),'[]'))
$$;

revoke all on function public.create_company(text),public.invite_employee(uuid,text,text),
 public.accept_invite(uuid),public.cancel_invite(uuid),public.team(uuid),public.workspace(uuid) from public,anon;
grant execute on function public.create_company(text),public.invite_employee(uuid,text,text),
 public.accept_invite(uuid),public.cancel_invite(uuid),public.team(uuid),public.workspace(uuid) to authenticated;

-- Recover an invitation after a magic link opens in another tab or device.
create function public.my_invites() returns jsonb
language sql stable security definer set search_path = '' as $$
 select coalesce(jsonb_agg(jsonb_build_object('link',i.invitation_id,'name',o.name,'role',i.role)
    order by i.expires_at desc),'[]')
 from public.invitations i join public.organizations o using(org_id)
 join auth.users u on lower(u.email)=lower(i.email)
 where u.id=auth.uid() and u.email_confirmed_at is not null
 and i.accepted_at is null and i.revoked_at is null and i.expires_at>now()
$$;
revoke all on function public.my_invites() from public,anon;
grant execute on function public.my_invites() to authenticated;
