import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { DatabaseSync } from 'node:sqlite';
import { test } from 'node:test';
import { campusTime, halls, rankHalls, serviceWindow, shiftDay } from './public/domain.mjs';
import { parseMenu } from './server/foodpro.mjs';
import { createHandler } from './server/index.mjs';
import { sqliteAdapter } from './local.mjs';
import { needsMenuRefresh, syncMenus } from './server/menu-cache.mjs';

const origin = 'https://example.test';
const fixture = `<!doctype html><h1>Menus for Monday, December 7, 2026</h1>
  <div class="shortmenumeals">Lunch</div><div class='shortmenucats'>-- Entrées --</div>
  <div class="shortmenurecipes"><a name="Recipe_Desc">Chicken &amp; rice</a><img src="foo"><br>Allergens: Milk</div>
  <div class=shortmenumeals>Dinner</div><div class="shortmenucats">-- Sides --</div><a name=Recipe_Desc>Broccoli</a>`;

test('FoodPro parser keeps dishes with their meal and refuses the wrong date', () => {
  assert.deepEqual(parseMenu(fixture, '2026-12-07'), {
    Breakfast: [], Lunch: [{ name: 'Chicken & rice', station: 'Entrées' }], Dinner: [{ name: 'Broccoli', station: 'Sides' }],
  });
  assert.throws(() => parseMenu(fixture, '2026-12-08'), /requested menu date/);
});

test('current service, minimum ratings and break hours determine eligible rankings', () => {
  assert.equal(campusTime(new Date('2026-12-08T03:30:00Z')).day, '2026-12-07');
  assert.deepEqual(serviceWindow(halls.find(hall => hall.id === 'mcmahon'), 'Dinner', '2026-12-20'), [960, 1155]);
  assert.equal(serviceWindow(halls.find(hall => hall.id === 'north'), 'Lunch', '2026-12-20'), null);
  assert.deepEqual(rankHalls([
    { name: 'One', count: 4, average: 5, isServing: true }, { name: 'Two', count: 5, average: 4.5, isServing: true },
    { name: 'Three', count: 20, average: 4.9, isServing: false }, { name: 'Four', count: 20, average: 4.8, isServing: true },
  ]).map(hall => hall.name), ['Four', 'Two']);
});

test('five browsers share a meal average and editing a vote preserves its count', async () => {
  const db = new DatabaseSync(':memory:');
  const worker = createHandler();
  db.exec(await readFile(new URL('./migrations/0001_dining.sql', import.meta.url), 'utf8'));
  const env = { DB: sqliteAdapter(db), RATING_COOKIE_SECRET: 'a local test secret long enough for signing' };
  const day = shiftDay(campusTime().day, -1);
  const now = Date.now();
  const menu = JSON.stringify(parseMenu(fixture, '2026-12-07'));
  for (const hall of halls) db.prepare('INSERT INTO menu_cache VALUES (?, ?, ?, ?, ?)').run(day, hall.id, now, now, menu);
  const session = (headers = { Origin: origin }) => worker.fetch(new Request(`${origin}/api/reviewer`, { method: 'POST', headers }), env);
  const submit = (cookie, stars, meal = 'Lunch', headers = {}) => worker.fetch(new Request(`${origin}/api/reviews`, {
    method: 'POST', headers: { Origin: origin, 'Content-Type': 'application/json', Cookie: cookie, ...headers },
    body: JSON.stringify({ day, hall: 'north', meal, stars, tags: ['Good variety'] }),
  }), env);
  assert.equal((await session({ Origin: 'https://other.example' })).status, 403);
  const cookies = [];
  for (let i = 0; i < 5; i++) {
    const response = await session();
    assert.equal(response.status, 200);
    const cookie = response.headers.get('Set-Cookie');
    assert.match(cookie, /HttpOnly; SameSite=Lax; Secure/);
    cookies.push(cookie.split(';')[0]);
  }
  assert.equal((await session({ Origin: origin, Cookie: cookies[0] })).headers.get('Set-Cookie'), null);
  assert.equal((await submit('', 3)).status, 401);
  assert.equal((await submit(cookies[0].slice(0, -1) + (cookies[0].endsWith('0') ? '1' : '0'), 3)).status, 401);
  assert.equal((await submit(cookies[0], 3, 'Breakfast')).status, 409);
  for (const [id, stars] of [4, 4, 5, 5, 4].entries()) assert.equal((await submit(cookies[id], stars)).status, 200);
  assert.equal((await submit(cookies[0], 5)).status, 200);
  const result = await worker.fetch(new Request(`${origin}/api/board?day=${day}`), env);
  assert.equal(result.status, 200);
  const board = await result.json();
  const north = board.locations.find(hall => hall.id === 'north');
  assert.equal(north.service.Lunch.count, 5);
  assert.equal(north.service.Lunch.average, 4.6);
  assert.deepEqual(north.service.Lunch.topTags, [{ tag: 'Good variety', count: 5 }]);
  assert.equal(north.service.Lunch.myStars, null);
  assert.equal(north.service.Dinner.count, 0);
  const ownBoard = await worker.fetch(new Request(`${origin}/api/board?day=${day}`, { headers: { Cookie: cookies[0] } }), env);
  assert.equal((await ownBoard.json()).locations.find(hall => hall.id === 'north').service.Lunch.myStars, 5);
  db.close();
});

test('the menu is refreshed once per meal window and future dates follow the Eastern calendar', () => {
  const time = value => +new Date(value);
  const saved = (stamp) => ({ menu: '{}', synced_at: time(stamp), attempted_at: time(stamp) });
  const today = '2026-12-07';
  const morning = saved('2026-12-07T11:15:00Z');
  assert.equal(needsMenuRefresh(morning, today, time('2026-12-07T15:14:59Z')), false);
  assert.equal(needsMenuRefresh(morning, today, time('2026-12-07T15:15:00Z')), true);
  const preview = saved('2026-12-07T13:00:00Z');
  assert.equal(needsMenuRefresh(preview, '2026-12-08', time('2026-12-08T04:59:59Z')), false);
  assert.equal(needsMenuRefresh(preview, '2026-12-08', time('2026-12-08T05:00:00Z')), true);
  assert.equal(needsMenuRefresh(morning, today, time('2026-12-09T20:00:00Z')), false);
});

test('simultaneous imports fetch each hall once and failures leave the last good meal intact', async () => {
  const db = new DatabaseSync(':memory:');
  try {
    db.exec(await readFile(new URL('./migrations/0001_dining.sql', import.meta.url), 'utf8'));
    const database = sqliteAdapter(db);
    const day = '2026-12-07';
    const morning = +new Date(`${day}T12:00:00Z`);
    const midday = +new Date(`${day}T16:00:00Z`);
    const menu = parseMenu(fixture, day);
    const counts = new Map();
    const loadMenu = async hall => {
      counts.set(hall.id, (counts.get(hall.id) ?? 0) + 1);
      return menu;
    };
    await Promise.all([syncMenus(database, day, { now: morning, loadMenu }), syncMenus(database, day, { now: morning, loadMenu })]);
    assert.equal(counts.size, 8);
    assert.ok([...counts.values()].every(count => count === 1));
    const failNorth = async hall => {
      if (hall.id === 'north') throw new Error('Source unavailable');
      return loadMenu(hall);
    };
    const refresh = await syncMenus(database, day, { now: midday, loadMenu: failNorth });
    assert.equal(refresh.cache.get('north').synced_at, morning);
    assert.deepEqual(JSON.parse(refresh.cache.get('north').menu), menu);
    const earlyRetry = await syncMenus(database, day, { now: midday + 29 * 60_000, loadMenu });
    assert.equal(earlyRetry.outcomes.find(outcome => outcome.hall === 'north').status, 'retry-later');
    const recovered = await syncMenus(database, day, { now: midday + 30 * 60_000, loadMenu });
    assert.equal(recovered.outcomes.find(outcome => outcome.hall === 'north').status, 'updated');
    assert.ok(recovered.outcomes.filter(outcome => outcome.hall !== 'north').every(outcome => outcome.status === 'cached'));
  } finally {
    db.close();
  }
});
