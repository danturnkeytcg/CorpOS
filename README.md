# CorpOS

CorpOS is a multi-tenant workspace for company reporting, personal insights and tasks. This first commit contains the PostgreSQL foundation and local tests. There is no hosted service or web UI yet.

## Run locally

With Node.js 22 and npm, run

```sh
npm ci --ignore-scripts
npm test
```

The suite runs SQL migrations against an ephemeral PGlite database. It simulates authenticated identities and anonymous requests with synthetic fixtures. No credentials or cloud resources are needed. The tests check every public table for row-level security and test isolation, revoked memberships, private tasks and role boundaries. They also deliberately break a policy inside a rolled-back transaction.

## Access model

- Members see their own active memberships and the corresponding organizations and module settings.
- Owners and admins see invitations and can toggle modules. Enabling a module does not grant access to its records.
- Members can create private tasks. Editors, admins and owners can also create company-visible tasks. Only the creator can change or delete a task, subject to their current role. Visibility is fixed at creation.
- Revoke access by setting memberships.revoked_at through a trusted process. Preserve membership rows referenced by tasks. Account erasure and task reassignment still need dedicated workflows.
- Client roles cannot provision tenants or change memberships. Trusted provisioning has yet to be implemented.

The SQL expects auth.users, auth.uid(), anon and authenticated. A different identity system needs an equivalent trusted adapter. Verify with real authentication and the deployed database before onboarding users. Never put privileged database credentials in a client.
