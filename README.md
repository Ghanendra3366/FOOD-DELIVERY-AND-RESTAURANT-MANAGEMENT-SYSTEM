# THE MARKETS

THE MARKETS is a food ordering application built with MongoDB, Express, React, and Node.js. Customers can browse restaurants and food, keep a cart, create an account, check out with cash on delivery, and view order history. Staff can update order status from the order board.

GitHub project: [Ghanendra3366/FOOD-DELIVERY-AND-RESTAURANT-MANAGEMENT-SYSTEM](https://github.com/Ghanendra3366/FOOD-DELIVERY-AND-RESTAURANT-MANAGEMENT-SYSTEM).

## Requirements

- Node.js 22.12 or newer and npm.
- MongoDB running locally or a MongoDB Atlas connection string.

## Run locally (Windows PowerShell)

1. Install dependencies and make a private environment file:

   ```powershell
   npm install
   Copy-Item .env.example .env
   ```

2. Start a local MongoDB server, or set `MONGODB_URI` in `.env` to your MongoDB Atlas connection string. Generate a fresh session secret:

   ```powershell
   node -e "console.log(require('node:crypto').randomBytes(48).toString('base64url'))"
   ```

   Put the output in `SESSION_SECRET`. Never commit `.env` or use the example secret.

3. Start the Express API and Vite development server:

   ```powershell
   npm run dev
   ```

   Open <http://127.0.0.1:5173>. Vite sends `/api` requests to Express on port 3000. `npm start` serves the built app from Express on port 3000 after `npm run build`.

The menu and offer catalog are initialized automatically the first time the API is used. You can also run `npm run db:seed` to seed them explicitly.

## Staff accounts

Public sign up creates customer accounts only. From an interactive terminal with `MONGODB_URI` set, create a staff account:

```powershell
npm run account:create
```

Choose `admin` or `employee`. The password prompt does not echo the password. Never create staff credentials in a public registration form.

## Vercel deployment

The project exports its Express app from the root `index.js`. Vercel serves built files in `public/` through its CDN and routes application requests to Express.

1. Connect the GitHub repository to the `markets-for-food` Vercel project.
2. Set `MONGODB_URI` to a reachable MongoDB Atlas database and set `SESSION_SECRET` to a new random value of at least 32 bytes in the Vercel Production environment. Set both for Preview if preview deployments should use the API. Keep these values in Vercel's environment-variable settings; never commit them.
3. Set `APP_ORIGIN` to the exact HTTPS site origin when using a custom domain. Leave it unset to validate same-origin requests against the deployment host.
4. Deploy. Vercel runs `npm run vercel-build`, which builds the React app into `public/`; Express serves `/api/*`.

The API health endpoint is `/api/health`. It confirms MongoDB connectivity. If the site renders but the API reports MongoDB is unavailable, verify the `MONGODB_URI` value, network access list, and database user permissions in Atlas.

## Main routes

- `/` — home and featured food
- `/menu` and `/restaurants` — catalog, search, and categories
- `/cart` — guest cart or account cart and checkout
- `/register`, `/login`, `/account` — customer account and profile
- `/orders` — customer order history
- `/staff` — staff order board

Order totals are calculated on the server. Sessions are stored in MongoDB, passwords are hashed, requests that change account data require a CSRF token, and staff routes check roles. Payments currently use cash on delivery; online payment processing is not configured.

## Build

```powershell
npm run build
```

This outputs the React app into `public/`. Keep generated build output out of Git; it is ignored by `.gitignore`.
