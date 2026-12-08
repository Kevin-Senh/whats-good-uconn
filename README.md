# What's Good? Dining at UConn

An independent dining app for the eight Storrs dining halls. Visitors can browse menus and leave one editable rating per meal in the same browser. A signed cookie lets the server recognize a returning browser. The app asks for no name or email address. Clearing cookies, using a different browser, or switching devices creates a separate rating identity. The database stores ratings and optional preset tags. Displayed reviews are grouped by meal and dining hall.

## Run on Windows

Install Node.js 24 or later, extract all files, and double-click **Start App.cmd**. You can also type `node local.mjs` in this folder and open `http://127.0.0.1:4173`. This creates a local SQLite database and signing key in `.local/`. **Sync Today's Menus.cmd** runs the menu importer manually. `node --test` runs the app tests.

## Put the code on your GitHub profile

1. In GitHub, create an empty repository named `whats-good-uconn` on your account. Leave the options to add a README, `.gitignore`, or license unchecked for this first push. Choose **Public** if you want visitors to your profile to see the code.
2. Open a terminal inside the extracted folder. Replace `YOUR-USERNAME` with your GitHub username, then run:

   ```powershell
   git init -b main
   git add .
   git commit -m "Add What's Good dining app"
   git remote add origin https://github.com/YOUR-USERNAME/whats-good-uconn.git
   git push -u origin main
   ```

3. After deploying, add the `workers.dev` link to the repository's **About → Website** field. Share that link with friends. GitHub Pages serves static sites, while this app uses a backend for menus and shared ratings.

## Host the public app on Cloudflare Workers

Cloudflare provisions a `workers.dev` address for the Worker. The Workers Free plan supports this setup within its usage limits. Everyone can open the public URL on their phone and rate meals directly in the browser.

1. In the same terminal, use Wrangler to sign in to your Cloudflare account and create the shared D1 database:

   ```powershell
   npx wrangler@latest login
   npx wrangler@latest d1 create whats-good-uconn --update-config=false
   ```

2. Copy the returned database UUID into `wrangler.jsonc`, replacing `PASTE_YOUR_DATABASE_ID_HERE`. Leave the binding name as `DB`. Supply a `workers.dev` subdomain when Cloudflare prompts you, or set it in **Workers & Pages** in the Cloudflare dashboard.
3. Create the database tables, generate the secret in an ignored local file, and deploy:

   ```powershell
   npx wrangler@latest d1 migrations apply DB --remote
   node -e "const fs=require('node:fs'); const crypto=require('node:crypto'); fs.writeFileSync('.deploy-secrets.json',JSON.stringify({RATING_COOKIE_SECRET:crypto.randomBytes(32).toString('hex')}),{flag:'wx'})"
   npx wrangler@latest deploy --secrets-file .deploy-secrets.json
   ```

   Run the secret-generation command once. Keep `.deploy-secrets.json` off GitHub. Deploy updates with `npx wrangler@latest deploy`. Cloudflare preserves the stored secret across deployments. Changing that secret resets existing browser identities.

4. Open the deployment URL in two separate browsers. Rate the same published meal during or after service and check that the displayed count and average match. Edit a vote and verify that the count stays the same. The leaderboard ranks a hall once the current meal has at least five ratings.

You can connect the Worker to your GitHub repository in **Workers & Pages → What’s Good? Worker → Settings → Builds** to deploy future pushes automatically. Leave the build command blank. Use `npx wrangler deploy` as the deploy command. Select only this repository when granting GitHub access.

The website uses the public date-specific UConn menu pages. The hosted Worker refreshes menus when people visit and caches the results in D1. Its database starts with fresh ratings.
