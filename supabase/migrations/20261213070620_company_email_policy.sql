-- The domain is a filter on invitations, never proof of domain ownership.
-- Existing companies keep their invitation-only behavior until an owner opts in.
alter table public.organizations
  add column employee_domain text check (
    length(employee_domain) <= 253 and
    employee_domain ~ '^[a-z0-9]([a-z0-9-]{0,61}[a-z0-9])?([.][a-z0-9]([a-z0-9-]{0,61}[a-z0-9])?)+$'
  ),
  add column mail_provider text not null default 'default'
    check (mail_provider in ('default','google','microsoft'));

create function corpos_private.set_email_policy(company uuid, domain_name text, provider text)
returns void language plpgsql security definer set search_path='' as $$
begin
  if not exists(select from public.memberships where org_id=company and user_id=auth.uid()
      and role='owner' and revoked_at is null) then raise exception 'Only an owner can change email settings'; end if;
  domain_name := nullif(lower(trim(domain_name)), '');
  update public.organizations set employee_domain=domain_name,mail_provider=provider where org_id=company;
  -- Do not resurrect old invitations if the owner relaxes the policy later.
  update public.invitations set revoked_at=now() where org_id=company and revoked_at is null
    and accepted_at is null and lower(split_part(email,'@',2)) <> domain_name;
exception when check_violation then raise exception 'Enter a valid domain such as company.com and select a mail app';
end $$;

create function public.set_email_policy(company uuid, domain_name text, provider text)
returns void language sql security invoker set search_path='' as $$
 select corpos_private.set_email_policy(company,domain_name,provider)
$$;

create function public.setup_company(company_name text,domain_name text,provider text)
returns uuid language plpgsql security invoker set search_path='' as $$
declare company uuid;
begin
  company := public.create_company(company_name);
  perform public.set_email_policy(company,domain_name,provider);
  return company;
end $$;

-- Both invite creation and redemption run within the existing trusted RPCs.
create function corpos_private.enforce_employee_domain() returns trigger
language plpgsql security invoker set search_path='' as $$
declare required_domain text;
begin
  select employee_domain into strict required_domain from public.organizations
    where org_id=new.org_id for share;
  if required_domain is not null and lower(split_part(new.email,'@',2)) <> required_domain then
    raise exception 'Use a work email ending in @%',required_domain;
  end if;
  return new;
end $$;
create trigger employee_domain_check before insert or update of accepted_at,email on public.invitations
for each row execute function corpos_private.enforce_employee_domain();

revoke all on function corpos_private.enforce_employee_domain() from public,anon,authenticated;
revoke all on function corpos_private.set_email_policy(uuid,text,text),
 public.set_email_policy(uuid,text,text),public.setup_company(text,text,text) from public,anon;
grant execute on function corpos_private.set_email_policy(uuid,text,text),
 public.set_email_policy(uuid,text,text),public.setup_company(text,text,text) to authenticated;

create or replace function public.workspace(company uuid default null) returns jsonb
language sql stable security invoker set search_path = '' as $$
  select jsonb_build_object(
    'companies',coalesce((select jsonb_agg(c order by c.name) from (
      select org_id,name,role,employee_domain,mail_provider from public.organizations join public.memberships using(org_id)) c),'[]'),
    'tasks',coalesce((select jsonb_agg(t order by completed,due_on,created_at desc)
      from public.tasks t where org_id=company),'[]'),
    'members',coalesce((select jsonb_agg(m order by email) from public.team(company) m),'[]'),
    'invites',coalesce((select jsonb_agg(i order by expires_at desc) from public.invitations i
      where org_id=company and revoked_at is null and accepted_at is null and expires_at>now()),'[]'))
$$;
