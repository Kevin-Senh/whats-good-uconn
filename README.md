# What's Good? Dining at UConn

A mobile-friendly app for comparing the eight Storrs residential dining halls, their menus, and meal-specific student ratings.

## Run locally

On Windows, extract the whole ZIP and double-click **Start App.cmd**. The launcher needs Node.js 24 or later. **Open Demo.html** works directly in your browser without Node.js.

To start manually, open a terminal in this directory and type `node local.mjs`. Here `node` is the program and `local.mjs` is the filename. Open `http://127.0.0.1:4173` in your browser. No package installation is required. The local preview uses a single mock identity and a SQLite database in `.local/`. Select **Try demo** to use sample menus and practice submitting a rating even when the university source is inaccessible.

Run `node --test` to check menu parsing, service windows, and the rating average. Run `node build.mjs` to produce the deployable Cloudflare Worker and hosting manifest. The published Site uses its managed D1 database and Sign in with ChatGPT. Database migrations are in `drizzle/`.

## Import menus

On Windows, double-click **Sync Today's Menus.cmd**. With a terminal, run `node sync-menus.mjs` or pass a date like `node sync-menus.mjs 2026-12-08`. The importer prints the number of dishes found for each meal and saves them to the same `.local/preview.sqlite` database that **Start App.cmd** uses. A `cached` result means that import is already current. A date you request must be within seven days of today and its menu must be published by UConn.

The local app fetches the needed date when you open it. While the local server is running, today’s menus are checked for updates around 6:15 a.m., 10:15 a.m., and 3:15 p.m. Eastern. The refresh can start first if somebody already has the page open. A failed request is eligible to retry 30 minutes later, and any last successful menu is kept. Dates ahead of today are fetched only when requested and are cached until the next Eastern calendar day. The hosted Worker refreshes on demand.

For one daily import with the app closed, set a task in Windows Task Scheduler. Use the full path to `node.exe` for **Program/script**, `sync-menus.mjs` for **Add arguments**, and the extracted app folder for **Start in**. Set a daily trigger for a time after 6:15 a.m. Eastern. The computer must be on and able to reach UConn.

## Menus, reviews, and hours

- The app requests one public FoodPro page per hall and date. It checks the date heading, then reads the meal, station, and dish entries. An unexpected date or page layout leaves the previous successful import intact. To upgrade in place, close the running app and extract the new files into the existing app folder. Keep `.local` to retain saved ratings.
- A reviewer can submit or edit one 1–5 star rating per hall, date, and meal after service starts and through the following calendar day. Ratings and optional preset tags are aggregated without exposing account details. The live leaderboard includes halls scheduled to be serving the selected meal with five or more ratings. The demo uses sample menus and counts and makes no server writes.
- Regular and exam-week hours come from UConn Dining Services. `HOURS_OVERRIDES` can supply updated schedules through Site environment variables. Example `{"2026-12-20":{"mcmahon":{"Breakfast":[420,630],"Lunch":[630,855],"Dinner":[960,1155]},"south":{"Breakfast":null,"Lunch":null,"Dinner":null}}}`. Times are Eastern minutes after midnight. `null` closes the specified service. Only exceptional hours need entries.
- The private preview accepts the Site owner's sign-in. Before a student-only pilot, configure `REVIEW_EMAIL_DOMAIN=uconn.edu` in Site environment variables and test with an eligible account. Access settings control who can open the Site, separately from who can post a review.

## Campus pilot

Check with [UConn Dining Services](https://dining.uconn.edu/contact-us/) about its supported menu feed and reuse expectations. Ask a small group to test on their phones and rate the same meal at two halls. Five contributors at each hall can exercise the live leaderboard during service.
