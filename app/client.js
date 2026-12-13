import { createClient } from "@supabase/supabase-js";
const url = process.env.NEXT_PUBLIC_SUPABASE_URL;
const key = process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY;
let client;
export async function call(preview, action, args = {}) {
  if (preview) {
    const res = await fetch("/api/preview", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ action, args }),
    });
    if (!res.ok) throw Error(await res.text());
    return res.json();
  }
  if (!url || !key)
    throw Error(
      "Supabase is not configured. Set the project URL and publishable key, or run npm run preview locally.",
    );
  const db = (client ??= createClient(url, key));
  let result;
  switch (action) {
    case "session": {
      const { data, error } = await db.auth.getSession();
      if (error) throw error;
      if (!data.session) return null;
      const verified = await db.auth.getUser();
      if (verified.error) {
        if ([401, 403].includes(verified.error.status)) {
          await db.auth.signOut({ scope: "local" });
          return null;
        }
        throw verified.error;
      }
      return verified.data.user;
    }
    case "login":
      result = await db.auth.signInWithOtp({
        email: args.email,
        options: { emailRedirectTo: location.origin + "/" },
      });
      break;
    case "logout":
      result = await db.auth.signOut({ scope: "local" });
      break;
    case "add":
      result = await db.from("tasks").insert(args);
      break;
    case "toggle":
      result = await db
        .from("tasks")
        .update({ completed: args.completed })
        .eq("org_id", args.org_id)
        .eq("task_id", args.task_id)
        .select("task_id")
        .single();
      break;
    default:
      result = await db.rpc(action, args);
  }
  if (result.error?.code === "email_address_not_authorized")
    throw Error(
      "Email delivery is restricted to Supabase project team members until custom SMTP is configured.",
    );
  if (result.error?.status === 429)
    throw Error(
      "Too many requests. Please wait before requesting another link.",
    );
  if (result.error) throw result.error;
  return result.data;
}
