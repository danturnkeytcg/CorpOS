import { PGlite } from "@electric-sql/pglite";
import { readFile, readdir } from "node:fs/promises";
import { NextResponse } from "next/server";

async function init() {
  const db = new PGlite();
  await db.exec(`create role authenticated; create role anon; create schema auth;
 create table auth.users(id uuid primary key default gen_random_uuid(), email text unique, email_confirmed_at timestamptz default now());
 create function auth.uid() returns uuid language sql stable as $$ select current_setting('request.jwt.claim.sub')::uuid $$;
 grant usage on schema auth to authenticated;`);
  const dir = process.cwd() + "/supabase/migrations/";
  for (const f of (await readdir(dir)).filter((f) => f.endsWith(".sql")).sort())
    await db.exec(await readFile(dir + f, "utf8"));
  return { db, sessions: new Map() };
}

export async function POST(req) {
  const origin = req.headers.get("origin");
  if (
    process.env.NODE_ENV !== "development" ||
    process.env.CORPOS_PREVIEW !== "1" ||
    !origin ||
    !/^http:\/\/(localhost|127\.0\.0\.1):\d+$/.test(origin) ||
    new URL(origin).host !== req.headers.get("host")
  )
    return new Response(null, { status: 404 });
  const { db, sessions } = await (globalThis.previewDB ??= init());
  const { action, args } = await req.json();
  const sid = req.cookies.get("preview")?.value;
  const user = sessions.get(sid);
  if (action === "login" || action === "logout") {
    sessions.delete(sid);
    const key = crypto.randomUUID();
    if (action === "login") {
      const { rows } = await db.query(
        "insert into auth.users(email) values(lower(trim($1))) on conflict(email) do update set email=excluded.email returning id,email",
        [args.email],
      );
      sessions.set(key, rows[0]);
    }
    const res = NextResponse.json(sessions.get(key) ?? null);
    res.cookies.set("preview", key, {
      httpOnly: true,
      sameSite: "strict",
      path: "/",
    });
    return res;
  }
  if (action === "session") return NextResponse.json(user ?? null);
  if (!user) return new Response("Sign in again", { status: 401 });
  const calls = {
    my_dashboards: ["select my_dashboards($1)", args.company],
    save_dashboard: [
      "select save_dashboard($1,$2,$3,$4,$5)",
      args.company,
      args.target,
      args.page_title,
      JSON.stringify(args.layout),
      args.version,
    ],
    report_library: ["select report_library($1)", args.company],
    report_history: ["select report_history($1,$2)", args.company, args.target],
    arrange_reports: [
      "select arrange_reports($1,$2,$3)",
      args.company,
      args.ordered,
      args.dismiss,
    ],
    import_metric: [
      "select import_metric($1,$2,$3,$4,$5,$6,$7)",
      args.company,
      args.target,
      args.settings,
      args.source_file,
      args.as_of,
      args.columns_map,
      JSON.stringify(args.observations),
    ],
    my_invites: ["select my_invites()"],
    workspace: ["select workspace($1)", args.company],
    setup_company: [
      "select setup_company($1,$2,$3)",
      args.company_name,
      args.domain_name,
      args.provider,
    ],
    set_email_policy: [
      "select set_email_policy($1,$2,$3)",
      args.company,
      args.domain_name,
      args.provider,
    ],
    invite_employee: [
      "select invite_employee($1,$2,$3)",
      args.company,
      args.recipient,
      args.permission,
    ],
    accept_invite: ["select accept_invite($1)", args.link],
    cancel_invite: ["select cancel_invite($1)", args.link],
    add: [
      "insert into tasks(org_id,title,due_on,visibility) values ($1,$2,$3,$4)",
      args.org_id,
      args.title,
      args.due_on,
      args.visibility,
    ],
    toggle: [
      "update tasks set completed=$1 where task_id=$2 and org_id=$3 returning task_id",
      args.completed,
      args.task_id,
      args.org_id,
    ],
  };
  try {
    const [sql, ...params] = calls[action];
    const result = await db.transaction(async (tx) => {
      await tx.query("select set_config('request.jwt.claim.sub',$1,true)", [
        user.id,
      ]);
      await tx.exec("set local role authenticated");
      return (await tx.query(sql, params)).rows[0]?.[action] ?? null;
    });
    return NextResponse.json(result);
  } catch (err) {
    return new Response(err.message, { status: 400 });
  }
}
