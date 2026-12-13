// Read-only smoke test. Requires only the two public environment values.
import assert from "node:assert/strict";
import { createClient } from "@supabase/supabase-js";

const url = process.env.NEXT_PUBLIC_SUPABASE_URL;
const key = process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY;
assert(key?.startsWith("sb_publishable_"), "Use a publishable key");
const db = createClient(url, key);
const settings = await fetch(new URL("/auth/v1/settings", url), {
  headers: { apikey: key },
});
assert.equal(settings.status, 200);
const auth = await settings.json();
assert.equal(auth.external.email, true);
assert.equal(auth.disable_signup, false);
assert.equal(auth.mailer_autoconfirm, false);
console.log("Email signup enabled, verification required");
for (const name of [
  "dashboard_pages",
  "metric_reports",
  "report_imports",
  "report_preferences",
  "organizations",
  "memberships",
  "tasks",
  "invitations",
  "org_modules",
]) {
  const { error, status } = await db.from(name).select("org_id").limit(0);
  assert.equal(status, 401, name);
  assert.equal(error.code, "42501", name);
}
for (const [name, args] of Object.entries({
  my_dashboards: { company: null },
  report_library: { company: null },
  report_history: { company: null, target: null },
  workspace: { company: null },
  team: { company: null },
  my_invites: {},
  member_role: { target_org: null },
})) {
  const { status, error } = await db.rpc(name, args);
  assert.equal(status, 401, name);
  assert.equal(error.code, "42501", name);
}
console.log(
  "Anonymous access denied on all workspace tables and read functions",
);
