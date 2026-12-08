import { meals, menuHost, menuUrl } from '../public/domain.mjs';

const monthNames = 'January February March April May June July August September October November December'.split(' ');
const entities = { amp: '&', lt: '<', gt: '>', quot: '"', apos: "'", nbsp: ' ', ndash: '–', mdash: '—', rsquo: '’', eacute: 'é', reg: '®' };

function clean(html) {
  return html.replace(/<[^>]*>/g, ' ').replace(/&(#x[0-9a-f]+|#\d+|[a-z]+);/gi, (original, name) => {
    if (!name.startsWith('#')) return entities[name.toLowerCase()] ?? original;
    const code = name[1].toLowerCase() === 'x' ? parseInt(name.slice(2), 16) : Number(name.slice(1));
    return code > 0 && code <= 0x10ffff ? String.fromCodePoint(code) : original;
  }).replace(/\s+/g, ' ').trim();
}

export function parseMenu(html, day) {
  const body = html.replace(/<!--[\s\S]*?-->|<(script|style)\b[^>]*>[\s\S]*?<\/\1\s*>/gi, ' ');
  const title = clean(body).match(/Menus?\s+for\s+(?:[A-Za-z]+,\s*)?([A-Za-z]+)\s+(\d{1,2}),?\s+(\d{4})\b/i);
  const month = monthNames.findIndex(value => value.toLowerCase() === title?.[1]?.toLowerCase()) + 1;
  const actual = title && `${title[3]}-${String(month).padStart(2, '0')}-${title[2].padStart(2, '0')}`;
  if (actual !== day) throw new Error(actual ? `FoodPro did not return the requested menu date (${day}); it returned ${actual}` : 'FoodPro did not return the requested menu date; no date heading found');

  const data = Object.fromEntries(meals.map(meal => [meal, []]));
  const section = /<([a-z][\w:-]*)\b(?=[^>]*\bclass\s*=\s*(?:"[^"]*\b(shortmenumeals|shortmenucats|shortmenurecipes)\b[^"]*"|'[^']*\b(shortmenumeals|shortmenucats|shortmenurecipes)\b[^']*'|(shortmenumeals|shortmenucats|shortmenurecipes)\b))[^>]*>([\s\S]*?)<\/\1\s*>|<a\b(?=[^>]*\bname\s*=\s*["']?Recipe_Desc\b)[^>]*>([\s\S]*?)<\/a\s*>/gi;
  let meal;
  let station = 'Menu';
  for (const match of body.matchAll(section)) {
    const kind = (match[2] || match[3] || match[4] || 'shortmenurecipes').toLowerCase();
    const markup = match[5] ?? match[6];
    const label = clean(markup.split(/<br\b/i)[0]);
    if (kind === 'shortmenumeals') {
      const normalized = label.toLowerCase().replace(/\s+menu$/, '');
      meal = normalized === 'brunch' ? 'Lunch' : meals.find(option => option.toLowerCase() === normalized);
      station = 'Menu';
    } else if (kind === 'shortmenucats') {
      station = label.replace(/^[-–—\s]+|[-–—\s]+$/g, '').slice(0, 80) || 'Menu';
    } else if (meal && label && label.length <= 160 && !/^(?:allergens?:|no menu|closed\b)/i.test(label)) {
      const item = data[meal];
      if (!item.some(dish => dish.name === label && dish.station === station)) item.push({ name: label, station });
    }
  }
  if (!Object.values(data).some(items => items.length) && !/no (?:meal|menu|service)s? (?:available|scheduled)|(?:location|dining hall) is closed/i.test(clean(body))) {
    throw new Error('FoodPro did not return recognizable dishes');
  }
  return data;
}

export async function fetchMenu(hall, day) {
  const url = menuUrl(hall, day);
  let response;
  try {
    response = await fetch(url, { headers: { Accept: 'text/html' }, signal: AbortSignal.timeout(10_000) });
  } catch (error) {
    throw new Error(`Could not reach FoodPro (${error.cause?.code || error.name})`, { cause: error });
  }
  if (!response.ok || new URL(response.url || url).origin !== menuHost || !/^text\/html\b/i.test(response.headers.get('content-type') || '')) {
    throw new Error(`FoodPro returned an unexpected response (HTTP ${response.status})`);
  }
  return parseMenu(await response.text(), day);
}
