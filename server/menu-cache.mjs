import { campusTime, halls } from '../public/domain.mjs';
import { fetchMenu } from './foodpro.mjs';

export const menuRefreshMinutes = [375, 615, 915]; // 6:15 AM, 10:15 AM, and 3:15 PM Eastern
const retryMs = 30 * 60_000;
const concurrency = 3;

function refreshSlot(day, timestamp) {
  const campus = campusTime(new Date(timestamp));
  if (day < campus.day) return 'past';
  if (day > campus.day) return campus.day;
  return `${campus.day}/${menuRefreshMinutes.filter(minute => campus.minute >= minute).length}`;
}

export function needsMenuRefresh(row, day, now) {
  if (!row?.menu || row.synced_at !== row.attempted_at) return !row || now - row.attempted_at >= retryMs;
  if (day < campusTime(new Date(now)).day) return false;
  return refreshSlot(day, row.synced_at) !== refreshSlot(day, now);
}

export async function readMenus(db, day) {
  const rows = await db.prepare('SELECT * FROM menu_cache WHERE day = ?').bind(day).all();
  return new Map(rows.results.map(row => [row.hall, row]));
}

export async function syncMenus(db, day, { now = Date.now(), loadMenu = fetchMenu, locations = halls } = {}) {
  const snapshot = await readMenus(db, day);
  const outcomes = [];
  for (let start = 0; start < locations.length; start += concurrency) {
    const results = await Promise.all(locations.slice(start, start + concurrency).map(async hall => {
      const old = snapshot.get(hall.id);
      if (!needsMenuRefresh(old, day, now)) {
        return { hall: hall.id, status: old?.menu && old.attempted_at === old.synced_at ? 'cached' : 'retry-later' };
      }
      // Claim each hall/date atomically so a page visit and the scheduler share the same import.
      const lease = await db.prepare(`INSERT INTO menu_cache (day, hall, attempted_at) VALUES (?, ?, ?)
        ON CONFLICT(day, hall) DO UPDATE SET attempted_at = excluded.attempted_at
        WHERE menu_cache.attempted_at = ? RETURNING hall`).bind(day, hall.id, now, old?.attempted_at ?? 0).first();
      if (!lease) return { hall: hall.id, status: 'in-progress' };
      let menu;
      try {
        menu = await loadMenu(hall, day);
      } catch (error) {
        return { hall: hall.id, status: 'failed', error: error.message };
      }
      await db.prepare('UPDATE menu_cache SET menu = ?, synced_at = ? WHERE day = ? AND hall = ? AND attempted_at = ?')
        .bind(JSON.stringify(menu), now, day, hall.id, now).run();
      return { hall: hall.id, status: 'updated' };
    }));
    outcomes.push(...results);
  }
  const changed = outcomes.some(({ status }) => ['updated', 'failed', 'in-progress'].includes(status));
  return { cache: changed ? await readMenus(db, day) : snapshot, outcomes };
}
