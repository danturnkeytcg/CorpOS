import { PGlite } from '@electric-sql/pglite'
import { readdir, readFile } from 'node:fs/promises'
import { test } from 'node:test'
import assert from 'node:assert/strict'

const db = new PGlite()
const id = n => '00000000-0000-4000-8000-' + String(n).padStart(12, '0')
const [a,b,alice,bob,shared] = [1,2,3,4,5].map(id)
const changes = {
  dashboard_pages:["title='Other'",`(org_id,title,blocks) values ('${b}','Other','[{}]')`],
  metric_reports:["title='changed'",`(org_id,creator_id,title,unit,visibility) values ('${b}','${bob}','Test','number','company')`],
  report_imports:["filename='changed'",`(org_id,report_id,source_date,filename,mapping,observations) values ('${b}','${b}',current_date,'x','{}','[]')`],
  report_preferences:["position=2",`(org_id,report_id,position) values ('${b}','${b}',1)`],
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
      insert into dashboard_pages values ('${org}','${org}','${user}','Personal','[{}]');
      insert into metric_reports values ('${org}','${org}','${user}','Test','number','private');
      insert into report_imports values ('${org}','${org}',now(),current_date,'fixture.csv','{}','[{"day":"2026-01-01","value":1,"category":"A"}]');
      insert into report_preferences values ('${org}','${org}','${user}',1);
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
  await t.test('private dashboards and conflict handling', async()=>{
    await login(shared)
    const pages=async()=>(await db.query("select my_dashboards($1) pages",[a])).rows[0].pages
    assert.deepEqual(await pages(),[])
    const save=(target,version)=>db.query("select save_dashboard($1,$2,'Test','[{}]',$3)",[a,target,version])
    await save(null,null)
    const [p]=await pages()
    await save(p.page_id,p.updated_at)
    await assert.rejects(save(p.page_id,p.updated_at),/dashboard changed/)
    await login(alice)
    await assert.rejects(save(p.page_id,p.updated_at),/dashboard changed/)
    assert.equal((await pages()).length,1)
  })
  await t.test('snapshot totals, imports and private relevance settings', async()=>{
    const rpc=async(sql,...args)=>(await db.query('select '+sql+' val',args)).rows[0].val
    const save=(org,target=null,date='2026-02-03',value=4)=>rpc(
      `import_metric($1,$2,'{"title":"Units","unit":"number","visibility":"company"}','data.csv',$3,'{}',$4)`,
      org,target,date,JSON.stringify([value,2].map(value=>({day:'2026-02-01',category:'West',value}))))
    const library=org=>rpc('report_library($1)',org)
    await login(alice)
    await assert.rejects(save(b),/Editor access/)
    const report=await save(a)
    await save(a,report)
    assert.equal((await rpc('report_history($1,$2)',a,report)).length,1)
    await assert.rejects(save(a,report,'2026-01-01'),/newer snapshot/)
    await assert.rejects(save(a,report,'2026-02-04','oops'),/Check the dates|invalid input/)
    await save(a,report,'2026-02-04',5)
    await rpc('arrange_reports($1,array[$2::uuid],$2)',a,report)
    const first=(await library(a))[0]
    assert.equal(first.series[0].value,7)
    assert.equal(first.dismissed,true)
    await login(shared)
    assert.equal((await library(a)).length,1)
    assert.equal((await library(a))[0].dismissed,false)
    assert.deepEqual(await rpc('report_history($1,$2)',a,a),[])
    await assert.rejects(save(a,report),/report author/)
    await assert.rejects(save(b),/Editor access/)
    await login(bob)
    assert.deepEqual(await library(a),[])
    await assert.rejects(rpc('arrange_reports($1,array[$2::uuid])',a,report),{code:'42501'})
  })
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
  await t.test('company email policy is owner-controlled, exact and tenant scoped', async () => {
    const query=async (sql,...args)=>(await db.query('select '+sql+' as val',args)).rows[0].val
    await login(alice)
    await assert.rejects(query("setup_company('Invalid','*.test','default')"),/valid domain/)
    const org=await query("setup_company('Domain test','  EXAMPLE.TEST ','google')")
    const invite=email=>query("invite_employee($1,$2,'admin')",org,email)
    const policy=domain=>query("set_email_policy($1,$2,'microsoft')",org,domain)
    const settings=(await query("workspace($1)",org)).companies.find(c=>c.org_id===org)
    assert.equal(settings.employee_domain,'example.test')
    assert.equal(settings.mail_provider,'google')
    for(const email of ['x@sub.example.test','x@notexample.test','x@example.test.evil'])
      await assert.rejects(invite(email),/ending in @example.test/)
    const oldLink=await invite('bob@example.test')
    await policy('different.test')
    await policy('example.test')
    await login(bob)
    await assert.rejects(query("accept_invite($1)",oldLink),/invalid/)
    await assert.rejects(policy(null),/Only an owner/)
    await login(alice)
    const link=await invite('Bob@EXAMPLE.TEST')
    await login(bob)
    assert.equal(await query("accept_invite($1)",link),org)
    await assert.rejects(policy(null),/Only an owner/)
    await login(alice)
    await policy(null)
    assert.ok(await invite('x@different.test'))
    assert.equal((await query('workspace($1)',org)).members.length,2)
  })
})
