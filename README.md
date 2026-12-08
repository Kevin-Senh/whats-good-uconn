What's Good? Dining at UConn

What's on the menu, and where are people eating well right now? **What's Good?** is a student-built web app for comparing all eight residential dining halls at UConn Storrs. Browse the day's menus, search for a dish, and see how other diners rated the meal.

<img src="public/banner.jpg" alt="Dining tray with chicken, fries, greens, and an orange drink" width="560">

## What you can do

- Browse breakfast, lunch, and dinner menus by dining hall and date.
- Search for a hall or dish and view the full menu grouped by station.
- Leave a 1–5 star meal rating with optional tags. You can edit your rating in the same browser through the following day.
- Compare halls serving the current meal. A hall enters the ranking after five ratings for that meal, and each score shows its vote count.

## How it works

The server reads date-specific menus from [UConn Dining Services](https://dining.uconn.edu/nutrition/) and caches them by hall and date. It keeps the last successful menu if a refresh fails. Service times use Eastern time and follow the [published dining hall schedule](https://dining.uconn.edu/hours/).

Ratings are grouped by hall, date, and meal. A signed browser cookie connects a returning visitor to their own rating. Browsing and rating require no account. The hosted app uses Cloudflare Workers and D1, and the local version uses Node.js and SQLite.

## Run locally

Install **Node.js 24 or newer**. From the repository folder, run:

```bash
node local.mjs
```

Open [localhost:4173](http://127.0.0.1:4173). On Windows, you can also double-click **Start App.cmd**. Select **Try demo** to explore with sample menus and ratings.

```bash
node sync-menus.mjs   # Import today's menus now
node --test          # Run the tests
```

## Deploy to Cloudflare

The repository includes the [Worker configuration](wrangler.jsonc) and [D1 migration](migrations/0001_dining.sql).

1. Sign in and create the D1 database:

   ```bash
   npx wrangler@latest login
   npx wrangler@latest d1 create whats-good-uconn --update-config=false
   ```

2. In `wrangler.jsonc`, replace `PASTE_YOUR_DATABASE_ID_HERE` with the database UUID. Keep the binding name `DB`.
3. Apply the migration and deploy:

   ```bash
   npx wrangler@latest d1 migrations apply DB --remote
   node -e "const fs=require('node:fs');const crypto=require('node:crypto');fs.writeFileSync('.deploy-secrets.json',JSON.stringify({RATING_COOKIE_SECRET:crypto.randomBytes(32).toString('hex')}),{flag:'wx'})"
   npx wrangler@latest deploy --secrets-file .deploy-secrets.json
   ```

   Generate the secret once and keep `.deploy-secrets.json` out of version control. For later deploys, run `npx wrangler@latest deploy`.
