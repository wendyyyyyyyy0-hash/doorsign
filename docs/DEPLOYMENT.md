# Deployment Guide (Vercel + Neon PostgreSQL)

This is the production deployment procedure for the DoorSign web layer. The
application architecture stays exactly as validated locally: Next.js App
Router Route Handlers, stateless API, PostgreSQL via `DATABASE_URL` through the
`postgres` package. No Vercel-Postgres-specific APIs are used.

## Architecture invariants (already implemented)

- All durable data lives in PostgreSQL; the deployment filesystem is never written.
- API handlers are stateless and idempotent (`on conflict (device_id, boot_id, seq) do nothing`).
- Near-real-time dashboard behavior uses polling, not long-lived sockets.
- Secrets (`DATABASE_URL`, `DEVICE_INGEST_KEY`) are environment variables only.

## 1. Accounts

- **Vercel**: any account (Hobby plan is sufficient). Sign up at vercel.com.
- **Neon** (default managed PostgreSQL recommendation): neon.tech free tier
  is sufficient for this project. Alternatives (Supabase, RDS, etc.) work
  because the app only uses a standard `DATABASE_URL`.

## 2. Neon database setup

1. Create a project, e.g. `doorsign`.
2. Copy the **pooled** connection string (Neon dashboard -> Dashboard ->
   "Pooled connection" with `-pooler` in the host) into the value
   `DATABASE_URL`:

   ```text
   postgresql://user:password@ep-doorsign-pooler.region.aws.neon.tech/doorsign?sslmode=require
   ```

   Use the pooled endpoint for the Vercel app (many short-lived serverless
   functions). Keep the direct (non-pooled) endpoint for one-off migrations.

3. Save both strings in a password manager; they are never committed.

## 3. Database migration

Run migrations against the **direct** connection string before switching the
app on:

```bash
DATABASE_URL="<direct-connection-string>" npm run db:migrate
```

`db/migrations/*.sql` are idempotent (`create table if not exists` /
`on conflict do nothing`), so re-running is safe.

## 4. Vercel project setup

1. Push the repository to GitHub (`origin` is already configured:
   `https://github.com/wendyyyyyyyy0-hash/doorsign.git`).
2. In Vercel: **Add New -> Project -> Import** the `doorsign` repository.
   Framework preset **Next.js** is auto-detected; `vercel.json` pins the build
   command. No changes to defaults are required.
3. **Settings -> Environment Variables** (Production and Preview):

   | Variable | Value |
   |---|---|
   | `DATABASE_URL` | Neon **pooled** connection string |
   | `DEVICE_INGEST_KEY` | a long random secret (`openssl rand -hex 32`) |
   | `NEXT_PUBLIC_POLL_INTERVAL_MS` | `5000` (optional) |

4. **Deploy**. Confirm the build passes (same `npm run build` as local).

## 5. Post-deploy checks

```bash
BASE=https://<your-project>.vercel.app

curl -fsS "$BASE/api/health"          # {"ok":true,"database":"ok",...}
curl -fsS "$BASE/"                    # dashboard HTML 200
curl -fsS -X POST "$BASE/api/ingest"  # 401 without key
curl -fsS -X POST "$BASE/api/ingest" -H "Content-Type: application/json" \
  -H "X-Device-Key: <DEVICE_INGEST_KEY>" -d '<valid payload>'
curl -fsS "$BASE/api/latest"          # ok:true with the row just ingested
```

## 6. Firmware production switch (on-site, S16/S18 phase)

In each node's local ignored `secrets.h`:

```cpp
#define API_URL "https://<your-project>.vercel.app/api/ingest"
#define DEVICE_INGEST_KEY "<same production key>"
static const char ROOT_CA_PEM[] = "<trusted root CA PEM for the endpoint>";
```

HTTPS with a non-empty `ROOT_CA_PEM` is mandatory in production; the firmware
refuses insecure TLS. Local HTTP bring-up (`http://<LAN-IP>:3000`) remains the
development path.

## 7. Rollback / recovery

- Vercel keeps automatic instant rollbacks to previous deployments
  (Deployments -> ... -> Rollback).
- The database is the system of record; a redeploy never loses data.
- If the pooled connection saturates, see Neon's connection limit docs; the
  app uses `max: 5` per instance and idempotent writes.

## Status

Local validation of the production architecture is complete (see
`scripts/test_deploy_prep.mjs`). The live Vercel/Neon deploy executes when
the account credentials are available; until then the session is marked
BLOCKED only by that external dependency - there is no code or architecture
blocker.
