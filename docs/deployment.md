# Deployment

## Production checklist

1. Provision PostgreSQL and restrict network access to API runtime.
2. Set API environment variables:
   - `DATABASE_URL` for runtime connection.
   - `DIRECT_DATABASE_URL` for Prisma migration connection.
   - `JWT_ACCESS_SECRET` and `JWT_REFRESH_SECRET` as distinct, randomly generated secrets.
   - `NODE_ENV=production`, `COOKIE_SECURE=true`, `COOKIE_DOMAIN` to the cookie domain, and `CORS_ORIGINS` to exact web origins.
   - `PORT` and `API_PREFIX` if runtime defaults do not fit host.
3. Run `bun run prisma:deploy` once per release before serving new API code.
4. Run `bun run build`, then run API with `bun run --cwd apps/api start:prod`.
5. Serve `apps/web/dist` over HTTPS. Configure SPA fallback to `index.html` and proxy `/api` to API, or set `VITE_API_URL` to API base URL during frontend build.
6. Run health check at `/api/v1/health` and validate sign-in, branch-scoped access, stock operations, and exports before opening traffic.

Do not use demo seed credentials or local secrets in production. Keep PostgreSQL backups and verify restore process before launch.

## Runtime notes

- Access and refresh tokens use HTTP-only cookies; the API also accepts bearer access tokens.
- HTTPS is required when secure cookies are enabled.
- Keep web and API origins explicit in CORS configuration. Do not use wildcard origins with credentials.
- Do not run `prisma migrate dev` in production; use `prisma migrate deploy`.
- Upload endpoint limits file size to 10 MB.
