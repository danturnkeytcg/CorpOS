# CorpOS

Next.js workspace for company onboarding, email-bound invitations and personal task dashboards. Requires Node.js 22 and npm.

## Local preview

Run `npm ci`, then `npm run preview` and open http://127.0.0.1:3000. Use fictional emails only. The development-only preview simulates verified identities and runs the migrations in an in-memory PostgreSQL database. Anyone with access to the local preview can impersonate any preview identity. Restarting clears the data. Never expose the preview to a network.

1. Enter an owner email, create a company and add a private task and a company task.
2. Choose **Invite employees**, enter a second address, select a role and create an invitation. Copy the link.
3. Open the link in a private window and enter the second address. After accepting, check the Shared tab. Private tasks stay with the author.
4. Switch companies with the company menu. Reload to refresh activity from another session.

## Connect Supabase

Use a dedicated Supabase project with email sign-in, email verification and signups enabled. After `npx supabase login`, verify the target with `npx supabase projects list`. Link with `npx supabase link --project-ref YOUR_PROJECT_REF`. Review `npx supabase db push --remote --dry-run --skip-vault` before applying `npx supabase db push --remote --skip-vault` to the intended database.

Set these in .env.local and in the hosting environment. Never include a secret or service-role key.

```
NEXT_PUBLIC_SUPABASE_URL=https://YOUR_PROJECT_REF.supabase.co
NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY=YOUR_PUBLISHABLE_KEY
```

Run `npm run dev` and open http://localhost:3000. Configure Supabase Auth's site URL and allowed redirects for the app origin including the trailing slash. The default email magic link creates or signs into an account. Use a reachable HTTPS deployment and configure SMTP before inviting outside employees. Invitation creation generates a copyable URL and an email draft. The sender delivers that draft. Each link requires the matching verified email and expires in seven days. Pending invitations also appear after sign-in.

Use `node --env-file=.env.local tests/hosted.mjs` to check email signup settings, confirmation requirements and anonymous access on the linked deployment. The script uses the publishable key and performs no writes. For end-to-end testing, use two email addresses that can receive sign-in links. Confirm that the second account sees only shared tasks and its own private tasks. Sign out and back in to check persistence.

## Authorization and tests

Run `npm test` for migration and policy tests, `npm run build` for the production build and `node tests/preview.mjs` with Chrome installed and the local preview running for the browser flow. Verify email delivery and real sessions on staging before production.

Members can create private tasks. Editors, admins and owners can also share tasks. Only the creator can change task completion, subject to current permissions. Owners can invite admins, editors and viewers. Admins can invite editors and viewers. Both can inspect the roster and revoke pending invitations. Membership revocation is separate from invitation cancellation. The app does not yet support offboarding or reactivating a revoked membership.

SQL migrations define the authenticated RPCs and row policies. Provisioning and invitation functions use restricted definer privileges with explicit authorization checks. Dashboard task reads run with the caller's permissions. The briefing uses task dates and completion counts. No external data sources or language models are connected.
