import { PGlite } from '@electric-sql/pglite'
import { readdir, readFile } from 'node:fs/promises'
import { test } from 'node:test'
import assert from 'node:assert/strict'

const db = new PGlite()
const id = n => '00000000-0000-4000-8000-' + String(n).padStart(12, '0')
const [a,b,alice,bob,shared] = [1,2,3,4,5].map(id)
const changes = {
  tasks: ["completed = true", `(org_id,title) values ('${b}','intrusion')`],
  organizations: ["name = 'changed'", "(org_id,name) values (gen_random_uuid(),'new')"],
  memberships: ["role = 'owner'", `(org_id,user_id,role) values ('${b}','${alice}','owner')`],
  invitations: ["role = 'admin'", `(org_id,email,role,expires_at) values ('${b}','new@example.test','admin',now())`],
  org_modules: ["enabled = true", `(org_id,module_key) values ('${b}','new')`]
}

async function login(user) {
  await db.exec(`reset role; set role authenticated; set request.jwt.claim.sub = '${user}'`)
}

async function denied(sql) {
  try {
    const result = await db.query(sql)
    assert.equal(result.affectedRows, 0, sql)
  } catch (error) {
    assert.equal(error.code, '42501', error.message)
  }
}

async function visible(table, expected) {
  const { rows } = await db.query(`select org_id from public.${table} order by org_id`)
  assert.deepEqual(rows.map(r => r.org_id), expected, table)
}

test('tenant boundaries', async t => {
  t.after(() => db.close())
  await db.exec(`
    create role authenticated;
    create role anon;
    create schema auth;
    create table auth.users (id uuid primary key, email text, email_confirmed_at timestamptz);
    create function auth.uid() returns uuid language sql stable as $$
      select current_setting('request.jwt.claim.sub', true)::uuid
    $$;
    grant usage on schema auth to authenticated;
    insert into auth.users values ('${alice}'),('${bob}'),('${shared}');
  `)
  const dir = 'supabase/migrations'
  for (const file of (await readdir(dir)).filter(f => f.endsWith('.sql')).sort()) {
    await db.exec(await readFile(dir + '/' + file, 'utf8'))
  }
  const { rows } = await db.query("select tablename, rowsecurity from pg_tables where schemaname='public'")
  assert.deepEqual(rows.map(r => r.tablename).sort(), Object.keys(changes).sort())
  assert.ok(rows.every(r => r.rowsecurity))
  for (const [org,user,name,role] of [[a,alice,'Fixture A','admin'],[b,bob,'Fixture B','viewer']]) {
    await db.exec(`
      insert into organizations values ('${org}','${name}');
      insert into memberships values ('${org}','${user}','owner'), ('${org}','${shared}','${role}');
      insert into invitations (org_id,email,role,expires_at)
        values ('${org}','person@example.test','viewer',now()+interval '1 day');
      insert into tasks (org_id,creator_id,title,visibility)
        values ('${org}','${user}','Team update','company');
      insert into org_modules values ('${org}','sales',false);
    `)
  }
  for (const [table,[update,insert]] of Object.entries(changes)) {
    await t.test(table, async () => {
      await db.exec('reset role; set role anon')
      await assert.rejects(db.query('select * from ' + table), { code: '42501' })
      await login(bob)
      await visible(table,[b])
      await login(alice)
      await visible(table,[a])
      await denied(`insert into ${table} ${insert}`)
      await denied(`update ${table} set ${update} where org_id = '${b}'`)
      await denied(`delete from ${table} where org_id = '${b}'`)
    })
  }
  await t.test('private tasks stay private even from owners', async () => {
    await login(shared)
    await db.query("insert into tasks (org_id,title) values ($1,'Private reminder')", [b])
    await visible('tasks',[a,b,b])
    await denied(`insert into tasks (org_id,title,visibility) values ('${b}','Team','company')`)
    await denied("update tasks set visibility='company'")
    await denied("update tasks set completed=true where visibility='company'")
    await denied("delete from tasks where visibility='company'")
    assert.equal((await db.query("update tasks set completed=true where visibility='private'")).affectedRows,1)
    await login(bob)
    await visible('tasks',[b])
    await denied("delete from tasks where visibility='private'")
    await login(shared)
    assert.equal((await db.query("delete from tasks where completed")).affectedRows,1)
    await db.query("insert into tasks (org_id,title,visibility) values ($1,'New update','company')", [a])
    await login(alice)
    await visible('tasks',[a,a])
    await denied("update tasks set completed=true where title='New update'")
  })
  await t.test('permissions follow each membership', async () => {
    await login(shared)
    await visible('organizations',[a,b])
    await visible('invitations',[a])
    await denied("update memberships set role='owner'")
    await denied(`update org_modules set org_id='${b}'`)
    const result = await db.query('update org_modules set enabled=true returning org_id')
    assert.deepEqual(result.rows,[{org_id:a}])
    await db.exec(`reset role; update memberships set revoked_at=now() where user_id='${shared}' and org_id='${a}'`)
    await login(shared)
    await visible('organizations',[b])
    await visible('tasks',[b])
    await denied("delete from tasks where title='New update'")
    await visible('invitations',[])
    await denied('update org_modules set enabled=false')
  })
  await t.test('the read check detects both missing and overbroad policies', async () => {
    await db.exec('reset role; begin; drop policy member_modules on org_modules')
    try {
      await login(alice)
      await assert.rejects(visible('org_modules',[a]), { code: 'ERR_ASSERTION' })
      await db.exec('reset role; create policy unrestricted on org_modules for select using (true)')
      await login(alice)
      await assert.rejects(visible('org_modules',[a]), { code: 'ERR_ASSERTION' })
    } finally {
      await db.exec('rollback')
    }
  })
  await t.test('verified onboarding, invitation lifecycle and tenant role checks',async()=>{
    const scalar=async(sql,...params)=>(await db.query('select '+sql+' as result',params)).rows[0].result
    const send=(role='viewer')=>scalar("invite_employee($1,'Bob@example.test',$2)",org,role)
    const accept=link=>scalar('accept_invite($1)',link)
    await db.exec(`reset role; update auth.users set email_confirmed_at=now(),email=case id when '${alice}' then 'alice@example.test' when '${bob}' then 'bob@example.test' else 'other@example.test' end;set role anon`)
    await assert.rejects(scalar("create_company('Test')"),{code:'42501'})
    await login(alice)
    const org=await scalar("create_company('Test')")
    assert.equal(await scalar('member_role($1)',org),'owner')
    const cancelled=await send()
    await scalar('cancel_invite($1)',cancelled)
    const expired=await send()
    await db.exec(`reset role; update invitations set expires_at=now() where invitation_id='${expired}';update auth.users set email_confirmed_at=null where id='${bob}'`)
    await login(alice)
    const link=await send('admin')
    await login(shared)
    assert.deepEqual(await scalar('my_invites()'),[])
    await assert.rejects(accept(link),/different email/)
    await assert.rejects(send(),/Permission denied/)
    await login(bob)
    await assert.rejects(accept(link),/different email/)
    await db.exec(`reset role;update auth.users set email_confirmed_at=now() where id='${bob}'`)
    await login(bob)
    for (const invalid of [cancelled,expired])await assert.rejects(accept(invalid),/invalid/)
    assert.equal((await scalar('my_invites()'))[0].link,link)
    assert.equal(await accept(link),org)
    await assert.rejects(accept(link),/invalid/)
    assert.equal(await scalar('member_role($1)',org),'admin')
    await assert.rejects(scalar("invite_employee($1,'other@example.test','admin')",org),/Permission denied/)
    assert.equal((await scalar("workspace($1)",org)).members.length,2)
    await login(shared)
    assert.deepEqual((await scalar("workspace($1)",org)).members,[])
  })
})
