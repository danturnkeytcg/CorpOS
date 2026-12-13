-- Keep privileged bodies out of the REST schema. Public RPCs run as
-- the caller and expose only the named, permission-checked operations.
create schema corpos_private;
revoke all on schema corpos_private from public, anon;
grant usage on schema corpos_private to authenticated;

alter function public.create_company(text) set schema corpos_private;
alter function public.invite_employee(uuid,text,text) set schema corpos_private;
alter function public.cancel_invite(uuid) set schema corpos_private;
alter function public.accept_invite(uuid) set schema corpos_private;
alter function public.team(uuid) set schema corpos_private;
alter function public.my_invites() set schema corpos_private;

create function public.create_company(company_name text) returns uuid
language sql security invoker set search_path='' as $$
 select corpos_private.create_company(company_name)
$$;
create function public.invite_employee(company uuid,recipient text,permission text) returns uuid
language sql security invoker set search_path='' as $$
 select corpos_private.invite_employee(company,recipient,permission)
$$;
create function public.cancel_invite(link uuid) returns void
language sql security invoker set search_path='' as $$
 select corpos_private.cancel_invite(link)
$$;
create function public.accept_invite(link uuid) returns uuid
language sql security invoker set search_path='' as $$
 select corpos_private.accept_invite(link)
$$;
create function public.team(company uuid) returns table(email text, role text)
language sql stable security invoker set search_path='' as $$
 select * from corpos_private.team(company)
$$;
create function public.my_invites() returns jsonb
language sql stable security invoker set search_path='' as $$
 select corpos_private.my_invites()
$$;
revoke all on function public.create_company(text),public.invite_employee(uuid,text,text),
 public.accept_invite(uuid),public.cancel_invite(uuid),public.team(uuid),public.my_invites() from public,anon;
grant execute on function public.create_company(text),public.invite_employee(uuid,text,text),
 public.accept_invite(uuid),public.cancel_invite(uuid),public.team(uuid),public.my_invites() to authenticated;
create index tasks_by_creator on public.tasks(org_id,creator_id);
create unique index invitations_by_id on public.invitations(invitation_id);
