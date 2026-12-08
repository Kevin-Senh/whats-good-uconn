import { campusTime, halls, meals, shiftDay, validDay } from './public/domain.mjs';
import { openLocalDatabase, sqliteAdapter } from './local.mjs';
import { syncMenus } from './server/menu-cache.mjs';

const today = campusTime().day;
const args = process.argv.slice(2);
const day = args[0] || today;
if (args.length > 1 || !validDay(day) || day < shiftDay(today, -7) || day > shiftDay(today, 7)) {
  console.error('Usage: node sync-menus.mjs [YYYY-MM-DD]. Choose a date within seven days of today.');
  process.exitCode = 2;
} else {
  const db = await openLocalDatabase();
  try {
    const { cache, outcomes } = await syncMenus(sqliteAdapter(db), day);
    console.log(`UConn dining menus for ${day} (Eastern time)`);
    console.table(outcomes.map(({ hall, status, error }) => {
      const row = cache.get(hall);
      const menu = row?.menu && JSON.parse(row.menu);
      const result = Object.fromEntries(meals.map(meal => [meal, menu ? menu[meal].length : '—']));
      const name = halls.find(location => location.id === hall).name;
      return { Hall: name, ...result, Status: error ? `${status}; ${error}` : status };
    }));
    if (outcomes.some(({ status }) => status === 'failed' || status === 'retry-later')) process.exitCode = 1;
  } finally {
    db.close();
  }
}
