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

## Alerts to the iPhone apps

`src/lib/server/alerts.ts` decides who hears about what, and `push.ts` sends it
through Expo's push service. Alerts never hold up or undo a change. They show on
locked phones and pass through Expo and Apple, so keep addresses, notes, prices
and W-9 details out of them.

Nothing needs setting up here. If "enhanced security for push notifications" is
turned on in the Expo account, set `EXPO_ACCESS_TOKEN` on Railway.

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

### Changes from Ada

Seven more routes under `/api/integrations/agentsam/` let Ada create and update
jobs, assign workers, draft quotes and edit the price list. They use a separate
token, `AGENTSAM_INTEGRATION_WRITE_TOKEN`, and answer 503 until it is set. It
must differ from the read token.

- **Turn on:** make a token with `openssl rand -hex 32`. Set it on Indigo as
  `AGENTSAM_INTEGRATION_WRITE_TOKEN` and on AgentSam as
  `AGENTSAM_MALOON_WRITE_TOKEN`, deploy both, then switch on "Allow Indigo
  changes" in AgentSam.
- **Turn off:** delete the variable on Indigo and deploy.
- **See what Ada did:** open **Ada** in the admin menu (`/admin/ada-changes`).
  Every change, done or refused, is kept in the `AgentChange` table. Nothing in
  the app edits or deletes those rows.
- **Add an action:** describe its fields and what it does with `agentWrite` from
  `src/lib/server/agent-writes.ts`, and list its path in
  `src/lib/integration-auth.ts`. Never return addresses, notes, phone numbers or
  emails: the answers reach Ada's AI provider.

## Testing

```sh
npm run build
TEST_DATABASE_URL=mysql://user:pass@127.0.0.1:3306/indigo_test \
TEST_ALERTS_DATABASE_URL=mysql://user:pass@127.0.0.1:3306/indigo_alerts_test npm test
```

The tests delete everything in that database, so its name must contain "test".
