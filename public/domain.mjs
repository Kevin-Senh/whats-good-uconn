export const meals = ['Breakfast', 'Lunch', 'Dinner'];
export const tags = ['Would get again', 'Great flavor', 'Good variety', 'Worth the walk', 'Could be warmer', 'Limited options'];
export const minimumRatings = 5;
export const hoursUrl = 'https://dining.uconn.edu/hours/';
export const menuHost = 'https://nutritionanalysis.dds.uconn.edu';
const breakfast = [420, 645];
const usualLunch = [660, 900];
const usualDinner = [990, 1155];
const weekend = ([, end]) => [630, end];
const endOfSemester = { Breakfast: [420, 630], Lunch: [630, 855], Dinner: [960, 1155] };

export const halls = [
  { id: 'connecticut', name: 'Connecticut', abbr: 'CT', area: 'Mirror Lake', number: '03', sourceName: 'Connecticut Dining Hall', lunch: [660, 870], dinner: [960, 1155], color: 'blue' },
  { id: 'gelfenbien', name: 'Gelfenbien', abbr: 'GE', area: 'Towers', number: '42', sourceName: 'Gelfenbien Commons, Halal & Kosher', weekendBreakfast: [570, 630], color: 'mint' },
  { id: 'mcmahon', name: 'McMahon', abbr: 'MC', area: 'West campus', number: '05', sourceName: 'McMahon Dining Hall', lunch: [660, 840], dinner: [930, 1155], color: 'plum' },
  { id: 'north', name: 'North', abbr: 'NO', area: 'North Campus', number: '07', sourceName: 'North Campus Dining Hall', color: 'amber' },
  { id: 'northwest', name: 'Northwest', abbr: 'NW', area: 'Northwest', number: '15', sourceName: 'Northwest Marketplace', lunch: [660, 855], dinner: [945, 1155], late: true, color: 'pink' },
  { id: 'putnam', name: 'Putnam', abbr: 'PU', area: 'Hilltop', number: '06', sourceName: 'Putnam Dining Hall', lunch: [660, 870], dinner: [960, 1155], weekendBreakfast: [570, 630], color: 'blue' },
  { id: 'south', name: 'South', abbr: 'SO', area: 'South Campus', number: '16', sourceName: 'South Campus Marketplace', weekendBreakfast: [420, 630], sundayBreakfast: [480, 630], late: true, color: 'mint' },
  { id: 'whitney', name: 'Whitney', abbr: 'WH', area: 'East Campus', number: '01', sourceName: 'Whitney Dining Hall', color: 'plum' },
];

export function campusTime(now = new Date()) {
  const fields = Object.fromEntries(new Intl.DateTimeFormat('en-US', {
    timeZone: 'America/New_York', year: 'numeric', month: '2-digit', day: '2-digit', hour: '2-digit', minute: '2-digit', hourCycle: 'h23',
  }).formatToParts(now).map(({ type, value }) => [type, value]));
  return { day: `${fields.year}-${fields.month}-${fields.day}`, minute: Number(fields.hour) * 60 + Number(fields.minute) };
}

export function shiftDay(day, amount) {
  const date = new Date(`${day}T12:00:00Z`);
  date.setUTCDate(date.getUTCDate() + amount);
  return date.toISOString().slice(0, 10);
}

export function validDay(day) {
  if (typeof day !== 'string' || !/^20\d{2}-\d{2}-\d{2}$/.test(day)) return false;
  const date = new Date(`${day}T12:00:00Z`);
  return Number.isFinite(+date) && date.toISOString().slice(0, 10) === day;
}

export function menuUrl(hall, day) {
  const [year, month, date] = day.split('-');
  const params = new URLSearchParams({ locationName: hall.sourceName, locationNum: hall.number, naFlag: '1', sName: 'UCONN Dining Services', WeeksMenus: "This Week's Menus", myaction: 'read', dtdate: `${+month}/${+date}/${year}` });
  return `${menuHost}/shortmenu.aspx?${params}`;
}

export function serviceWindow(hall, meal, day) {
  if (day === '2026-12-19') return ['south', 'mcmahon', 'northwest'].includes(hall.id) ? endOfSemester[meal] : null;
  if (day === '2026-12-20') return hall.id === 'mcmahon' ? endOfSemester[meal] : null;
  const weekday = new Date(`${day}T12:00:00Z`).getUTCDay();
  const isWeekend = weekday === 0 || weekday === 6;
  if (meal === 'Breakfast') return isWeekend ? (weekday === 0 && hall.sundayBreakfast || hall.weekendBreakfast || null) : breakfast;
  if (meal === 'Lunch') return isWeekend ? weekend(hall.lunch || usualLunch) : (hall.lunch || usualLunch);
  const dinner = hall.dinner || usualDinner;
  return hall.late && weekday < 5 ? [dinner[0], 1320] : dinner;
}

export function suggestedMeal(day, minute) {
  for (const meal of meals) {
    if (halls.some(hall => (serviceWindow(hall, meal, day)?.[1] ?? 0) > minute)) return meal;
  }
  return null;
}

export function rankHalls(cards) {
  return [...cards].filter(card => card.isServing && card.count >= minimumRatings)
    .sort((a, b) => b.average - a.average || b.count - a.count || a.name.localeCompare(b.name));
}
