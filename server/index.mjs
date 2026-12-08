import { campusTime, halls, meals, menuUrl, serviceWindow, shiftDay, tags, validDay } from '../public/domain.mjs';
import { needsMenuRefresh, readMenus, syncMenus } from './menu-cache.mjs';
import { canIdentifyReviewers, reviewerCookie, reviewerId } from './reviewer.mjs';

const json = (body, status = 200) => Response.json(body, { status, headers: { 'Cache-Control': 'no-store', 'X-Content-Type-Options': 'nosniff' } });

function visibleDay(day, today) {
  return validDay(day) && day >= shiftDay(today, -7) && day <= shiftDay(today, 7);
}

function windowFor(env, day, hall, meal) {
  try {
    const overrides = JSON.parse(env.HOURS_OVERRIDES || '{}');
    const calendar = overrides[day]?.[hall.id];
    if (calendar && Object.hasOwn(calendar, meal)) {
      const value = calendar[meal];
      if (value === null) return null;
      if (Array.isArray(value) && value.length === 2 && value.every(Number.isInteger) && value[0] >= 0 && value[1] <= 1440 && value[0] < value[1]) return value;
    }
  } catch (error) {
    console.warn(`Invalid hours override: ${error.message}`);
  }
  return serviceWindow(hall, meal, day);
}

async function board(request, env, url) {
  const now = Date.now();
  const campus = campusTime(new Date(now));
  const day = url.searchParams.get('day') || campus.day;
  if (!visibleDay(day, campus.day)) return json({ error: 'Choose a date within seven days of today.' }, 400);
  const user = await reviewerId(request, env);
  const canRate = Boolean(env.DB && canIdentifyReviewers(env));
  const cache = env.DB ? await readMenus(env.DB, day) : new Map();
  const reviews = env.DB ? await env.DB.prepare(`SELECT hall, meal, COUNT(*) AS count, AVG(stars) AS average,
    MAX(CASE WHEN user_id = ? THEN stars END) AS myStars, MAX(CASE WHEN user_id = ? THEN tags END) AS myTags
    FROM reviews WHERE day = ? GROUP BY hall, meal`).bind(user || '', user || '', day).all() : { results: [] };
  const stats = new Map(reviews.results.map(row => [`${row.hall}/${row.meal}`, row]));
  const popular = env.DB ? await env.DB.prepare(`SELECT hall, meal, value AS tag, COUNT(*) AS count
    FROM reviews, json_each(reviews.tags) WHERE day = ? GROUP BY hall, meal, value ORDER BY COUNT(*) DESC, value`).bind(day).all() : { results: [] };
  const tagCounts = new Map();
  for (const { hall, meal, tag, count } of popular.results) {
    const key = `${hall}/${meal}`;
    if (!tagCounts.has(key)) tagCounts.set(key, []);
    tagCounts.get(key).push({ tag, count });
  }

  const locations = halls.map(hall => {
    const cached = cache.get(hall.id);
    const source = cached?.menu ? JSON.parse(cached.menu) : null;
    const service = Object.fromEntries(meals.map(meal => {
      const hours = windowFor(env, day, hall, meal);
      const dishes = source?.[meal] ?? null;
      const stat = stats.get(`${hall.id}/${meal}`);
      const started = day < campus.day || Boolean(day === campus.day && hours && campus.minute >= hours[0]);
      return [meal, {
        dishes, hours, count: stat?.count ?? 0, average: stat?.average ?? null,
        myStars: stat?.myStars ?? null, myTags: JSON.parse(stat?.myTags ?? '[]'), topTags: tagCounts.get(`${hall.id}/${meal}`) ?? [],
        isServing: Boolean(day === campus.day && hours && dishes?.length && campus.minute >= hours[0] && campus.minute < hours[1]),
        reviewOpen: Boolean(started && dishes?.length && day >= shiftDay(campus.day, -1)),
      }];
    }));
    return { id: hall.id, name: hall.name, sourceUrl: menuUrl(hall, day), syncedAt: cached?.synced_at ?? null,
      stale: Boolean(cached?.synced_at && (cached.attempted_at > cached.synced_at || needsMenuRefresh(cached, day, now))), service };
  });
  const refreshHalls = env.DB ? halls.filter(hall => needsMenuRefresh(cache.get(hall.id), day, now)).map(hall => hall.id) : [];
  return json({ day, campus, locations, canRate, refreshHalls });
}

async function updateMenu(env, url) {
  if (!env.DB) return json({ error: 'Menus are temporarily unavailable.' }, 503);
  const { day: today } = campusTime();
  const day = url.searchParams.get('day') || today;
  const hall = halls.find(location => location.id === url.searchParams.get('hall'));
  if (!visibleDay(day, today) || !hall) return json({ error: 'Choose a Storrs dining hall and a date within seven days of today.' }, 400);
  // One source page per request keeps HTML parsing within the small Worker CPU budget.
  const { outcomes } = await syncMenus(env.DB, day, { locations: [hall] });
  const [{ status, error }] = outcomes;
  if (status === 'failed') {
    console.warn(`Menu unavailable for ${hall.id} on ${day}: ${error}`);
    return json({ status }, 503);
  }
  return json({ status });
}

async function startReview(request, env, url) {
  if (request.headers.get('origin') !== url.origin) return json({ error: 'Open the app to submit a rating.' }, 403);
  if (!env.DB || !canIdentifyReviewers(env)) return json({ error: 'Ratings are temporarily unavailable.' }, 503);
  if (await reviewerId(request, env)) return json({ ready: true });
  const response = json({ ready: true });
  response.headers.append('Set-Cookie', await reviewerCookie(env, url.protocol === 'https:'));
  return response;
}

async function saveReview(request, env, url) {
  if (request.headers.get('origin') !== url.origin || !/^application\/json\b/i.test(request.headers.get('content-type') || '')) return json({ error: 'Open the app to submit a rating.' }, 403);
  if (!env.DB || !canIdentifyReviewers(env)) return json({ error: 'Ratings are temporarily unavailable.' }, 503);
  const user = await reviewerId(request, env);
  if (!user) return json({ error: 'Allow cookies for this site to save your rating.' }, 401);
  const reader = request.body?.getReader();
  const decoder = new TextDecoder();
  let raw = '';
  let length = 0;
  if (reader) {
    for (let part = await reader.read(); !part.done; part = await reader.read()) {
      length += part.value.byteLength;
      if (length > 1200) {
        await reader.cancel();
        return json({ error: 'Review is too large.' }, 413);
      }
      raw += decoder.decode(part.value, { stream: true });
    }
    raw += decoder.decode();
  }
  let input;
  try { input = JSON.parse(raw); } catch { return json({ error: 'Invalid review.' }, 400); }
  const { day, hall: hallId, meal, stars, tags: selected = [] } = input ?? {};
  const hall = halls.find(location => location.id === hallId);
  if (!validDay(day) || !hall || !meals.includes(meal) || !Number.isInteger(stars) || stars < 1 || stars > 5 ||
    !Array.isArray(selected) || selected.length > 3 || !selected.every(tag => tags.includes(tag))) return json({ error: 'Choose 1–5 stars and up to three tags.' }, 400);

  const campus = campusTime();
  const hours = windowFor(env, day, hall, meal);
  const started = day === shiftDay(campus.day, -1) || Boolean(day === campus.day && hours && campus.minute >= hours[0]);
  if (!started) return json({ error: 'You can rate meals after service starts, through the following day.' }, 409);
  const menu = await env.DB.prepare('SELECT menu FROM menu_cache WHERE day = ? AND hall = ?').bind(day, hallId).first();
  if (!menu?.menu || !JSON.parse(menu.menu)[meal]?.length) return json({ error: 'This meal has no confirmed menu yet.' }, 409);

  await env.DB.prepare(`INSERT INTO reviews (day, hall, meal, user_id, stars, tags, updated_at) VALUES (?, ?, ?, ?, ?, ?, ?)
    ON CONFLICT(day, hall, meal, user_id) DO UPDATE SET stars = excluded.stars, tags = excluded.tags, updated_at = excluded.updated_at`)
    .bind(day, hallId, meal, user, stars, JSON.stringify([...new Set(selected)]), Date.now()).run();
  return json({ saved: true });
}

export function createHandler() {
  return {
    async fetch(request, env) {
      const url = new URL(request.url);
      try {
        if (request.method === 'GET' && url.pathname === '/api/board') return await board(request, env, url);
        if (request.method === 'GET' && url.pathname === '/api/menus') return await updateMenu(env, url);
        if (request.method === 'POST' && url.pathname === '/api/reviewer') return await startReview(request, env, url);
        if (request.method === 'POST' && url.pathname === '/api/reviews') return await saveReview(request, env, url);
      } catch (error) {
        console.error(error.message);
        return json({ error: 'Dining data is temporarily unavailable. Try again in a moment.' }, 503);
      }
      if (!env.ASSETS || url.pathname.startsWith('/api/') || !['GET', 'HEAD'].includes(request.method)) return new Response('Not found', { status: 404 });
      return env.ASSETS.fetch(request);
    },
  };
}

export default createHandler();
