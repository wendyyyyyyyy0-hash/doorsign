# Vercel Deployment Readiness

This repository is designed to be deployable to Vercel without restructuring the application.

## Production topology

- Next.js project -> Vercel.
- PostgreSQL -> managed provider connected with `DATABASE_URL`.
- Recommended default: Neon via Vercel Marketplace.
- ESP32 firmware -> production `https://<project>.vercel.app/api/ingest` URL.

## Required environment variables

```text
DATABASE_URL
DEVICE_INGEST_KEY
NEXT_PUBLIC_POLL_INTERVAL_MS
```

## Deployment gate

Before S17 is DONE:

- `npm run build` must pass locally.
- all Route Handlers must work without local filesystem persistence;
- schema migrations must be repeatable;
- no `.env.local` or firmware secrets may be tracked;
- production database connection must be tested;
- HTTPS ingestion from a real ESP32-C3 must be tested or explicitly recorded as a remaining deployment dependency.

## Database product note

The application intentionally uses standard PostgreSQL rather than a legacy Vercel-specific database API. Current Vercel deployments connect external PostgreSQL providers through Marketplace integrations.
