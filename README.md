# StockPilot

Platform inventori multi-cabang dengan UI berbahasa Indonesia, API NestJS, PostgreSQL, dan ledger pergerakan stok.

## Prasyarat

- Bun
- PostgreSQL 15+
- Node.js 20.11+ untuk tooling NestJS

## Jalankan lokal

1. Instal dependensi:

   ```sh
   bun install
   ```

2. Siapkan API:

   ```sh
   cp apps/api/.env.example apps/api/.env
   ```

   Isi `DATABASE_URL`, `DIRECT_DATABASE_URL`, `JWT_ACCESS_SECRET`, dan `JWT_REFRESH_SECRET` untuk lingkungan lokal.

3. Migrasi, generate Prisma Client, dan isi data demo:

   ```sh
   bun run prisma:generate
   bun run --cwd apps/api prisma:deploy
   bun run db:seed
   ```

4. Jalankan API dan web di terminal terpisah:

   ```sh
   bun run dev:api
   bun run dev:web
   ```

   Web berjalan di `http://localhost:5173`; API di `http://localhost:3000/api/v1`. Swagger tersedia di `/api/docs`.

## Akun demo

Database seed membuat akun fiktif berikut. Gunakan hanya di lingkungan lokal:

| Peran | Email | Password |
|---|---|---|
| Super Admin | `superadmin@stockpilot.demo` | `Password123!` |
| Branch Manager | `manager.jkt@stockpilot.demo` | `Password123!` |

## Pemeriksaan

```sh
bun run typecheck
bun run build
bun run test
bun run --cwd apps/api test:e2e
```

API e2e dan smoke script membutuhkan PostgreSQL bermigrasi dan API yang berjalan. Jalankan smoke flow dengan `bash apps/api/scripts/smoke.sh` setelah seed database.

## Deploy

- Sediakan PostgreSQL terkelola dan konfigurasi API dari `apps/api/.env.example`.
- Set `NODE_ENV=production`, HTTPS, `COOKIE_SECURE=true`, CORS origin ke domain web, dan secret JWT yang kuat serta berbeda.
- Jalankan `bun run prisma:deploy` saat release, lalu `bun run build`.
- Jalankan API dengan `bun run --cwd apps/api start:prod`; sajikan `apps/web/dist` sebagai SPA dan arahkan `/api` ke API atau set `VITE_API_URL` saat build.
- Pastikan host web mengembalikan `index.html` untuk path aplikasi agar Vue Router history berfungsi.

Detail deployment dan variabel tersedia di [docs/deployment.md](docs/deployment.md).

## Struktur

- `apps/web`: Vue 3, TypeScript, Vite, TanStack Vue Query, Pinia
- `apps/api`: NestJS, Prisma, PostgreSQL
- `packages/api-contracts`: tipe bersama API dan web

Semua nilai dan data demo bersifat sintetis. Jangan gunakan seed akun di production.
