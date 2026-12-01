# THE MARKETS

THE MARKETS is a food-delivery university project. Its customer account, cart, checkout, and order history use an Express API and PostgreSQL; passwords are hashed on the server and customer data is never read from browser storage.

GitHub project: [Ghanendra3366/FOOD-DELIVERY-AND-RESTAURANT-MANAGEMENT-SYSTEM](https://github.com/Ghanendra3366/FOOD-DELIVERY-AND-RESTAURANT-MANAGEMENT-SYSTEM).

## Requirements

- Node.js 22 or newer and npm.
- PostgreSQL 15 or newer, running locally or reachable through `DATABASE_URL`.

## Run locally (Windows PowerShell)

1. Create a PostgreSQL role and database, for example:

   ```sql
   CREATE ROLE themarkets LOGIN PASSWORD 'use-a-unique-local-password';
   CREATE DATABASE themarkets OWNER themarkets;
   ```

2. From this project directory, install packages and create a private environment file:

   ```powershell
   npm install
   Copy-Item .env.example .env
   ```

3. Edit `.env` and set `DATABASE_URL` to your PostgreSQL username, password, host, port, and database. Generate a new session secret:

   ```powershell
   node -e "console.log(require('node:crypto').randomBytes(48).toString('base64url'))"
   ```

   Paste the output into `SESSION_SECRET`. Never commit `.env` or use the example secret.

4. Create the database tables and seed the menu:

   ```powershell
   npm run db:migrate
   ```

5. To enable the private staff areas, create staff accounts from an interactive terminal. The password prompt is hidden; public registration creates customer accounts only:

   ```powershell
   npm run account:create
   ```

   Choose `admin`, `employee`, or `delivery`. No default staff credentials are created.

6. Start the website and open <http://127.0.0.1:3000>:

   ```powershell
   npm start
   ```

   Do not open the HTML files as `file://`; the pages require the API and session cookie served by Express.

## Tests

Run the validation suite:

```powershell
npm test
```

For the API/PostgreSQL integration test, use a separate disposable test database: set `DATABASE_URL` to that database, run `npm run db:migrate`, set `TEST_DATABASE_URL` to the same test database, then run `npm run test:integration`. The integration test creates and removes its test accounts/orders.

## Customer flow

Register with a 12-character-minimum password, log in as a customer, search the menu, and check out with cash on delivery. The login page supports customer, administrator, restaurant employee, and delivery-partner roles; each role can access only its own dashboard. Staff accounts must first be provisioned by an authorized local operator with `npm run account:create`.

The customer area also supports editable profile and password details, saved delivery addresses, a customer-owned wishlist, reviews for purchased food, server-validated offer codes, order notifications, and saved support requests. These records persist in PostgreSQL and are scoped to the logged-in customer.

Order tracking displays the status saved on the order; it does not simulate delivery steps or provide a live map. Orders currently start as `confirmed` because restaurant fulfilment and status updates are not connected. Support requests are stored, but support-agent replies are not connected. Online payments are not available.

## Production deployment

The app requires HTTPS in production, a strong unique `SESSION_SECRET`, `SESSION_COOKIE_SECURE=true`, an exact HTTPS `APP_ORIGIN`, and a PostgreSQL connection with TLS as required by the database host. Configure `TRUST_PROXY=true` only behind a trusted single reverse proxy. Run `npm run db:migrate` as a deployment release step, then run `npm start`. Use a managed PostgreSQL service with backups, restricted network access, and a least-privilege database role. Keep secrets in the hosting provider's secret manager.

This repository contains the server-side customer ordering baseline, not a payment system or a complete restaurant operations platform. Configure HTTPS hosting, production database credentials/backups, privacy/retention policies, monitoring, and operational incident response before exposing it publicly.

### Deploying on Vercel

Connect this repository to Vercel with the project root as the Root Directory. `vercel.json` selects the Express framework and root request handler; the `vercel-build` script publishes the homepage, public pages, and shared assets to its CDN. Customer and staff pages stay behind the Express role checks.

Set these Vercel environment variables for the deployments that need them:

- `DATABASE_URL` — connection URL for a reachable managed PostgreSQL database.
- `SESSION_SECRET` — a newly generated secret of at least 32 bytes.
- `APP_ORIGIN` — the exact HTTPS origin for the production custom domain, with no trailing slash. If unset, the app uses the deployment's Vercel URL; configure it separately for a custom production domain.
- `PGSSL=true` when required by the PostgreSQL provider.
- `DATABASE_POOL_SIZE=3` to keep serverless database connections bounded; adjust to the provider's connection limit.

Before using the site, run `npm run db:migrate` once with `DATABASE_URL` pointed at the production database. Do not use the local `.env` database URL for deployment, commit production credentials, or expose them in build logs. Use a separate database and environment variables for Preview deployments.

## Project layout

- `index.html`, `pages/`, `css/` — existing HTML/CSS interface
- `js/app.js` — customer UI and same-origin API requests
- `server/` — Express application, sessions, validation, and database access
- `database/migrations/` — PostgreSQL schema and initial menu
- `scripts/migrate.js` — transactional schema migration runner
- `docs/` — product and team documentation
