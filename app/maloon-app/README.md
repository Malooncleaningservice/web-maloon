# indigo-app

Cleaning-service field management — SvelteKit 5 + Prisma + Railway.

## Developing

```sh
npm install
npm run dev
```

## Deploying

Use the deploy script from the monorepo root:

```sh
# Full deploy (build → git push → Railway)
app/maloon-app/scripts/deploy.sh -m "fix: your commit message"

# Skip Railway (rely on auto-deploy from git push)
app/maloon-app/scripts/deploy.sh --no-deploy -m "chore: css cleanup"

# Railway-only (already committed & pushed)
app/maloon-app/scripts/deploy.sh --no-build --no-push

# Just build to verify
app/maloon-app/scripts/deploy.sh --no-push --no-deploy
```

| Flag | Effect |
|------|--------|
| `--build` / `--no-build` | Run `npm run build` (default: on) |
| `--push` / `--no-push` | `git add -A && git commit -m "…" && git push` (default: on) |
| `--deploy` / `--no-deploy` | `railway up --detach` (default: on) |
| `-m "message"` | Git commit message (prompted if omitted) |
| `--dry-run` | Print what would happen without executing |
| `-h, --help` | Show full usage |

The script stops on the first failure, so you never deploy broken code.

For reference the manual steps are:

```sh
app/maloon-app/scripts/deploy.sh -m "describe your change"
```

That's it. Railway auto-deploys from git pushes on the deployed branch.

## Building (manual)

```sh
npm run build        # prisma generate + vite build
npm run preview      # preview production build locally
npm run db:push      # sync Prisma schema to database
```

## Agent access (Ada / AgentSam)

`GET /api/integrations/agentsam/snapshot` returns a read-only JSON snapshot for
AgentSam. It needs `Authorization: Bearer <token>`. The token opens this one
route and nothing else, and staff logins do not open it.

**Issue a token**

1. On your own computer, make one with `openssl rand -hex 32`.
2. On Indigo's Railway service, set these and deploy the change:
   - `AGENTSAM_INTEGRATION_TOKEN`: the token
   - `AGENTSAM_BUSINESS_TIMEZONE`: the business time zone, for example
     `America/New_York`
3. On AgentSam, set `AGENTSAM_MALOON_TOKEN` to the same token and
   `AGENTSAM_MALOON_URL` to Indigo's address.

Until both Indigo variables are set, the route answers 503. This repo is
public: never commit the token or real snapshot data.

**Revoke or replace it**

Delete `AGENTSAM_INTEGRATION_TOKEN` on Railway, or set a new one, and deploy
the change. The old token stops working once the new deployment is live.

**See who called**

Every call, allowed or refused, writes one line to the Railway log with
`"event":"integration_call"` and `"integration":"agentsam"`.

**What is included**

- Jobs from the last 7 days through the next 14, plus open jobs with no date.
  Quotes that are draft or sent. Active workers and services. All client names.
- `dispatch` has one entry per worker assigned to a listed job. A listed job
  with no entry is unassigned.
- `truncated` names any list that was cut at its size limit.
- Left out on purpose: tax IDs, W-9 files, login data, phone numbers, emails,
  street addresses, workers' full last names, notes and photos.
