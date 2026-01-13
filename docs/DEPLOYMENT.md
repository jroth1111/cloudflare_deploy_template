# Deployment

This template includes a two-pass deploy script that auto-injects URLs between the
API Worker and the web Worker.

## Quick start

1. Copy `.dev.vars.example` to `.dev.vars` and fill in secrets.
2. Update `wrangler.toml` and `apps/web/wrangler.jsonc` with your app names and
   resource IDs.
3. Run:

```
bun scripts/deploy-workers.ts --env production --sync-secrets
```

## Bootstrap Cloudflare resources

Create D1 + KV (and KV preview) and update `wrangler.toml`:

```
bun scripts/cf-bootstrap.ts --env production
```

Override names/bindings if needed:

```
bun scripts/cf-bootstrap.ts --env production --db-name my-db --db-binding DB \\
  --kv-name my-cache --kv-binding CACHE --kv-preview-name my-cache-preview
```

Skip preview KV:

```
bun scripts/cf-bootstrap.ts --env production --skip-preview
```

## Auto-injection flow

1. Deploy API Worker (initial vars)
2. Extract `apiUrl`
3. Build web with `VITE_API_URL=apiUrl` (or your configured build var)
4. Deploy web Worker, extract `webUrl`
5. Redeploy API Worker with:
   - `APP_URL=webUrl`
   - `CORS_ORIGIN=webUrl`
   - `API_URL=apiUrl` (optional, if you use it)

## Customization points

Edit `deploy.config.ts` to match your repo structure:

- `requiredSecrets` / `autoSecrets`
- `urlVars` to match your env var names
- `webBuild` paths and command
- `migrationsDir` / `migrationsCwd`

You can also override via env vars:

- `DEPLOY_CONFIG=deploy.config.ts`
- `DEPLOY_REQUIRED_SECRETS=SECRET_A,SECRET_B`
- `DEPLOY_AUTO_SECRETS=SECRET_A`
- `DEPLOY_WEB_BUILD_CMD=bun`
- `DEPLOY_WEB_BUILD_ARGS=run,build`
- `DEPLOY_WEB_BUILD_CWD=apps/web`
- `DEPLOY_MIGRATIONS_DIR=packages/db/src/migrations`
- `DEPLOY_MIGRATIONS_CWD=packages/db/src`
- `DEPLOY_APP_URL_VAR=APP_URL`
- `DEPLOY_API_URL_VAR=API_URL`
- `DEPLOY_CORS_ORIGIN_VAR=CORS_ORIGIN`
- `DEPLOY_WEB_API_VAR=VITE_API_URL`
- `DEPLOY_API_VARS=FEATURE_FLAG=true,APP_ENV=production`

Override config path via CLI:

```
bun scripts/deploy-workers.ts --env production --deploy-config ./deploy.config.ts
```

## Secrets

- `--sync-secrets` uploads secrets from `.dev.vars` / `DEV_VARS` to Cloudflare.
- Auto-generates secrets listed in `autoSecrets` if missing.

Example:

```
bun scripts/deploy-workers.ts --env production --sync-secrets
```

## Migrations

By default, the deploy script runs D1 migrations from `packages/db/src/migrations`.
Skip with:

```
bun scripts/deploy-workers.ts --env production --skip-migrations
```

## Cron trigger limits

If your account hits the cron trigger limit, the script retries without crons.
You can force this behavior:

```
bun scripts/deploy-workers.ts --env production --skip-crons
```

## Smoke test

Run a health check after deploy:

```
bun scripts/smoke-test.ts --url https://your-api.workers.dev/health
```

You can also pass a base URL:

```
bun scripts/smoke-test.ts --base-url https://your-api.workers.dev
```

## Dev doctor

Validate `.dev.vars`, tooling, and bindings before local dev:

```
bun scripts/dev-doctor.ts --env development
```

Dev doctor enforces required secrets and URL vars via Zod and exits non-zero on
missing or invalid values.

## First production deploy safety

When there is no prior deployment to roll back to, the script refuses to deploy
with placeholder URLs. Provide explicit production URLs (`APP_URL`,
`CORS_ORIGIN`, and optionally `API_URL`) for the first deploy.

To require `API_URL` on first production deploy:

```
bun scripts/deploy-workers.ts --env production --require-api-url
```
