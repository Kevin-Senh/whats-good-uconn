import { createServer } from 'node:http';
import { spawn } from 'node:child_process';
import { randomBytes } from 'node:crypto';
import { mkdir, readFile, writeFile } from 'node:fs/promises';
import { Readable } from 'node:stream';
import { DatabaseSync } from 'node:sqlite';
import { campusTime } from './public/domain.mjs';
import { menuRefreshMinutes, syncMenus } from './server/menu-cache.mjs';
import worker from './server/index.mjs';

export function sqliteAdapter(db) {
  return { prepare(sql) {
    const statement = db.prepare(sql);
    const bind = (...values) => ({
      async all() { return { results: statement.all(...values) }; },
      async first() { return statement.get(...values) ?? null; },
      async run() { return statement.run(...values); },
    });
    return { ...bind(), bind };
  } };
}

export async function openLocalDatabase() {
  await mkdir(new URL('./.local/', import.meta.url), { recursive: true });
  const db = new DatabaseSync(new URL('./.local/preview.sqlite', import.meta.url));
  db.exec('PRAGMA busy_timeout = 5000; PRAGMA journal_mode = WAL;');
  db.exec(await readFile(new URL('./migrations/0001_dining.sql', import.meta.url), 'utf8'));
  return db;
}

const publicFiles = new Map([
  ['/', ['index.html', 'text/html; charset=utf-8']],
  ['/app.mjs', ['app.mjs', 'text/javascript; charset=utf-8']],
  ['/domain.mjs', ['domain.mjs', 'text/javascript; charset=utf-8']],
  ['/style.css', ['style.css', 'text/css; charset=utf-8']],
  ['/banner.jpg', ['banner.jpg', 'image/jpeg']],
]);

const localAssets = {
  async fetch(request) {
    const asset = publicFiles.get(new URL(request.url).pathname);
    if (!asset) return new Response('Not found', { status: 404 });
    const [name, type] = asset;
    const body = request.method === 'HEAD' ? null : await readFile(new URL(`./public/${name}`, import.meta.url));
    return new Response(body, { headers: { 'Content-Type': type } });
  },
};

if (import.meta.main) {
  const db = await openLocalDatabase();
  const database = sqliteAdapter(db);
  const secretPath = new URL('./.local/rating-cookie-secret', import.meta.url);
  try {
    await writeFile(secretPath, randomBytes(32).toString('hex'), { flag: 'wx', mode: 0o600 });
  } catch (error) {
    if (error.code !== 'EEXIST') throw error;
  }
  const secret = await readFile(secretPath, 'utf8');
  const port = Number(process.env.PORT || 4173);
  createServer(async (incoming, outgoing) => {
    try {
      const headers = new Headers(incoming.headers);
      const method = incoming.method;
      const body = ['GET', 'HEAD'].includes(method) ? undefined : Readable.toWeb(incoming);
      const request = new Request(`http://127.0.0.1:${port}${incoming.url}`, { method, headers, body, duplex: 'half' });
      const response = await worker.fetch(request, { ASSETS: localAssets, DB: database, RATING_COOKIE_SECRET: secret, HOURS_OVERRIDES: process.env.HOURS_OVERRIDES });
      outgoing.writeHead(response.status, Object.fromEntries(response.headers));
      if (response.body) Readable.fromWeb(response.body).pipe(outgoing);
      else outgoing.end();
    } catch (error) {
      console.error(error.message);
      outgoing.writeHead(500).end('Local preview error');
    }
  }).listen(port, '127.0.0.1', () => {
    const address = `http://127.0.0.1:${port}`;
    console.log(`What’s Good? is running at ${address}`);
    console.log('Keep this window open while you use the app. Press Ctrl+C to stop it.');
    if (process.platform === 'win32' && process.argv.includes('--open')) {
      const browser = spawn('rundll32.exe', ['url.dll,FileProtocolHandler', address], { detached: true, stdio: 'ignore', windowsHide: true });
      browser.on('error', () => console.log(`Open ${address} in your browser.`));
      browser.unref();
    }
    setInterval(async () => {
      const campus = campusTime();
      if (campus.minute < menuRefreshMinutes[0]) return;
      try {
        const { outcomes } = await syncMenus(database, campus.day);
        for (const outcome of outcomes) {
          if (outcome.status === 'failed') console.warn(`Menu unavailable for ${outcome.hall} on ${campus.day}: ${outcome.error}`);
        }
      } catch (error) {
        console.warn(`Menu refresh failed: ${error.message}`);
      }
    }, 5 * 60_000).unref();
  });
}
