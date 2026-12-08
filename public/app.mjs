import { campusTime, halls, meals, menuUrl, minimumRatings, rankHalls, serviceWindow, shiftDay, suggestedMeal, tags, validDay } from './domain.mjs';

const $ = selector => document.querySelector(selector);
const date = $('#day');
const notice = $('#notice');
const cards = $('#cards');
const dialog = $('#detail');
const demoToggle = $('#demo-toggle');
const search = $('#search');
const campus = campusTime();
const state = { day: campus.day, meal: suggestedMeal(campus.day, campus.minute) || 'Dinner', demo: false, autoMeal: true, data: null, error: '', sequence: 0 };
const dateFormat = new Intl.DateTimeFormat('en-US', { timeZone: 'UTC', weekday: 'long', month: 'short', day: 'numeric' });
const clockFormat = new Intl.DateTimeFormat('en-US', { timeZone: 'America/New_York', month: 'short', day: 'numeric', hour: 'numeric', minute: '2-digit' });
const escape = value => String(value).replace(/[&<>"']/g, key => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[key]);
const showDay = day => dateFormat.format(new Date(`${day}T12:00:00Z`));
const reviewCount = count => `${count} ${count === 1 ? 'rating' : 'ratings'}`;
const demoReviews = new Map();
const sampleMenus = {
  Breakfast: ['French toast', 'Scrambled eggs', 'Breakfast potatoes', 'Overnight oats'],
  Lunch: ['Garlic chicken bowls', 'Wood-fired cheese pizza', 'Chicken dumplings', 'Roasted veggie wraps', 'Street tacos', 'Pesto pasta', 'BBQ chicken sandwiches', 'Sesame tofu bowls'],
  Dinner: ['Grilled chicken thighs', 'Teriyaki salmon', 'Mushroom ravioli', 'BBQ beef brisket', 'Veggie flatbread', 'Chicken parmesan', 'Cajun salmon', 'Vegetable curry'],
};

function demoBoard() {
  return { day: state.day, campus: campusTime(), canRate: true, locations: halls.map((hall, i) => {
    const service = Object.fromEntries(meals.map(meal => {
      const key = `${state.day}/${hall.id}/${meal}`;
      const review = demoReviews.get(key);
      const hours = serviceWindow(hall, meal, state.day);
      const counts = [25, 10, 17, 4, 9, 6, 21, 11];
      const totals = [119, 41, 78, 19, 37, 23, 93, 44];
      const count = hours ? counts[i] + (review ? 1 : 0) : 0;
      const dishes = hours ? [{ name: sampleMenus[meal][i % sampleMenus[meal].length], station: 'Entrées' },
        { name: i % 2 === 0 ? 'Seasonal greens' : 'Roasted broccoli', station: 'Sides' },
        { name: 'Chocolate chip cookies', station: 'Desserts' }] : [];
      return [meal, { dishes, hours, isServing: Boolean(hours), reviewOpen: Boolean(hours), count,
        average: count ? (totals[i] + (review?.stars || 0)) / count : null, myStars: review?.stars,
        myTags: review?.tags || [], topTags: count ? [{ tag: 'Would get again', count: Math.ceil(count / 2) }, { tag: 'Good variety', count: Math.ceil(count / 3) }] : [] }];
    }));
    return { id: hall.id, name: hall.name, service, sourceUrl: menuUrl(hall, state.day) };
  }) };
}

function clock(minutes) {
  const hour = Math.floor(minutes / 60);
  return `${hour % 12 || 12}:${String(minutes % 60).padStart(2, '0')} ${hour >= 12 ? 'PM' : 'AM'}`;
}

function hoursText(hours) {
  return hours ? `${clock(hours[0])} – ${clock(hours[1])}` : '';
}

function statusFor(card) {
  if (state.demo && card.isServing) return '<b>Sample service</b>';
  if (card.isServing) return '<b class="serving">Serving now*</b>';
  if (card.dishes === null) return '<b>Menu unavailable</b>';
  if (card.dishes?.length === 0) return '<b>No menu listed</b>';
  if (!card.hours) return '<b>Check official hours</b>';
  if (state.day === state.data?.campus.day) return `<b>${state.data.campus.minute < card.hours[0] ? 'Starts later' : 'Service ended'}</b>`;
  return '<b>Scheduled</b>';
}

function showCards() {
  const live = state.data;
  const available = live?.locations ?? [];
  const query = search.value.trim().toLowerCase();
  const locations = available.map(hall => ({ ...halls.find(location => location.id === hall.id), ...hall, ...hall.service[state.meal] }));
  const ranked = rankHalls(locations);
  const position = new Map(ranked.map((hall, index) => [hall.id, index + 1]));
  const shown = locations.filter(hall => !query || hall.name.toLowerCase().includes(query) || hall.dishes?.some(dish => dish.name.toLowerCase().includes(query)))
    .sort((a, b) => (position.get(a.id) ?? 99) - (position.get(b.id) ?? 99) || Number(b.isServing) - Number(a.isServing) || a.name.localeCompare(b.name));
  const leader = $('#leader');
  leader.hidden = !ranked.length || Boolean(query);
  if (!leader.hidden) {
    const best = ranked[0];
    leader.innerHTML = `<div><small>${state.demo ? 'Sample leader' : 'Top rated right now'}</small><b>${escape(best.name)}</b></div><span class="score">★ ${best.average.toFixed(1)} <small>${reviewCount(best.count)}</small></span>`;
  }
  const serving = locations.filter(hall => hall.isServing).length;
  $('#hours-note').hidden = state.demo || !locations.length;
  $('#board-title').textContent = `${state.meal} ${state.day === (live?.campus.day || campusTime().day) ? 'at Storrs' : `· ${showDay(state.day)}`}`;
  $('#rank-hint').textContent = `${minimumRatings} ratings to rank`;
  $('#dashboard-caption').textContent = state.demo ? 'Explore the app with sample menus and ratings.' : 'Compare the eight halls at Storrs.';
  const synced = Math.max(0, ...locations.filter(hall => !hall.stale).map(hall => hall.syncedAt || 0));
  const missing = locations.filter(hall => hall.dishes === null || hall.stale).length;
  notice.classList.toggle('demo', state.demo);
  let status = state.error || 'Loading Dining Services menus…';
  if (state.demo) status = 'Demo mode · Sample menus and ratings. Demo votes reset when you reload.';
  else if (live) {
    const pieces = [];
    if (serving) pieces.push(`${serving} ${serving === 1 ? 'hall' : 'halls'} scheduled to serve now*`);
    if (synced) pieces.push(`Menu sync ${clockFormat.format(new Date(synced))} ET`);
    if (missing) pieces.push(`${missing} ${missing === 1 ? 'menu' : 'menus'} unavailable or out of date`);
    if (!serving && !missing && !synced) pieces.push('No current meal service listed');
    if (serving && ranked.length === 0) pieces.push('Waiting for more ratings');
    status = pieces.join(' · ');
  }
  if (notice.textContent !== status) notice.textContent = status;
  cards.setAttribute('aria-busy', String(!live && !state.error));
  const focused = document.activeElement?.closest?.('[data-hall]');
  const rendered = shown.map(hall => {
    const matching = query ? hall.dishes?.filter(dish => dish.name.toLowerCase().includes(query)) : [];
    const preview = (matching?.length ? matching : hall.dishes)?.slice(0, 3).map(dish => dish.name).join(' · ');
    const score = hall.count ? `★ ${hall.average.toFixed(1)} <small>${reviewCount(hall.count)}</small>` : '<small>No ratings</small>';
    const rank = position.get(hall.id);
    return `<article class="card"><div class="card-head"><span class="hall-icon ${hall.color}" aria-hidden="true">${hall.abbr}</span>
      <div><h4>${escape(hall.name)}</h4><span class="area">${escape(hall.area)}</span></div><div class="score">${score}</div></div>
      <div class="status">${statusFor(hall)}${hall.hours && hall.dishes?.length ? `<span>· ${hoursText(hall.hours)}</span>` : ''}${rank ? `<span>· Ranked #${rank}</span>` : ''}${hall.stale ? '<span>· Last known menu</span>' : ''}</div>
      <p class="dish-preview">${escape(preview || (hall.dishes === null ? 'Check the official menu for the latest dishes.' : 'Dining Services has no dishes listed for this meal.'))}</p>
      <div class="card-actions"><button class="button button-outline" data-hall="${hall.id}" data-action="menu" aria-label="View ${escape(hall.name)} menu">View menu</button>
      ${hall.reviewOpen ? `<button class="button button-primary" data-hall="${hall.id}" data-action="rate" aria-label="${hall.myStars ? 'Edit' : 'Rate'} ${escape(hall.name)} meal">${hall.myStars ? 'Edit rating' : 'Rate meal'}</button>` : ''}</div></article>`;
  }).join('');
  const result = rendered || `<p class="empty">${state.error ? `${escape(state.error)} <a href="https://dining.uconn.edu/nutrition/">Official UConn menus</a>` : live ? 'No halls or dishes match your search.' : 'Checking the official menus for this date…'}</p>`;
  if (cards.dataset.rendered !== result) {
    cards.innerHTML = result;
    cards.dataset.rendered = result;
    if (focused && !dialog.open) cards.querySelector(`[data-hall="${focused.dataset.hall}"][data-action="${focused.dataset.action}"]`)?.focus({ preventScroll: true });
  }
  document.querySelectorAll('[data-meal]').forEach(button => button.setAttribute('aria-pressed', String(button.dataset.meal === state.meal)));
}

async function loadBoard({ background = false } = {}) {
  const sequence = ++state.sequence;
  const day = state.day;
  date.value = state.day;
  if (state.demo) {
    state.data = demoBoard();
    state.error = '';
    showCards();
    return;
  }
  if (!background) {
    state.error = '';
    state.data = null;
    showCards();
  }
  try {
    const dateQuery = `day=${encodeURIComponent(day)}`;
    const readBoard = async () => {
      const response = await fetch(`/api/board?${dateQuery}`);
      const data = await response.json();
      if (!response.ok) throw new Error(data.error || 'Could not load menus.');
      return data;
    };
    let data = await readBoard();
    const locations = data.refreshHalls || [];
    for (let start = 0; start < locations.length && sequence === state.sequence; start += 3) {
      await Promise.allSettled(locations.slice(start, start + 3).map(hall => fetch(`/api/menus?${dateQuery}&hall=${encodeURIComponent(hall)}`)));
    }
    if (sequence !== state.sequence) return;
    if (locations.length) data = await readBoard();
    if (sequence !== state.sequence) return;
    state.data = data;
    state.error = '';
    if (state.autoMeal && state.day === data.campus.day) state.meal = suggestedMeal(state.day, data.campus.minute) || 'Dinner';
  } catch {
    if (sequence !== state.sequence) return;
    state.error = 'Dining data is temporarily unavailable.';
  }
  showCards();
}

function changeDay(day) {
  if (!validDay(day)) { date.value = state.day; return; }
  state.day = day;
  state.autoMeal = day === campusTime().day;
  loadBoard();
}

function toast(text) {
  const target = $('#toast');
  target.hidden = false;
  target.textContent = text;
  clearTimeout(toast.timer);
  toast.timer = setTimeout(() => { target.hidden = true; }, 3500);
}

function openDetail(id, action) {
  const hall = state.data?.locations.find(location => location.id === id);
  if (!hall) return;
  const service = hall.service[state.meal];
  const heading = `<div class="dialog-header"><div><h2 id="dialog-title">${escape(hall.name)} · ${action === 'rate' ? 'Rate your meal' : escape(state.meal)}</h2><p>${showDay(state.day)}${action === 'rate' ? ` · ${state.meal}` : ''}${state.demo ? ' · Demo' : ''}</p></div><button class="close" type="button" data-close aria-label="Close">×</button></div>`;
  let body;
  if (action === 'menu') {
    const groups = new Map();
    for (const dish of service.dishes ?? []) {
      if (!groups.has(dish.station)) groups.set(dish.station, []);
      groups.get(dish.station).push(dish.name);
    }
    body = [...groups].map(([station, dishes]) => `<section class="menu-group"><h3>${escape(station.toLowerCase())}</h3><ul>${dishes.map(name => `<li>${escape(name)}</li>`).join('')}</ul></section>`).join('');
    if (!body) body = `<p>${service.dishes === null ? 'This menu is currently unavailable here.' : 'No dishes are listed for this meal.'}</p>`;
    if (service.count) {
      const highlights = service.topTags?.slice(0, 3).map(({ tag, count }) => `${escape(tag)} (${count})`).join(' · ');
      body = `<section class="meal-reviews"><h3>Meal reviews</h3><p><b>★ ${service.average.toFixed(1)}/5</b> from ${reviewCount(service.count)}</p>${highlights ? `<p>${highlights}</p>` : ''}</section>${body}`;
    }
    if (!state.demo) body += `<p class="dialog-links"><a class="button button-outline" href="${escape(hall.sourceUrl)}" target="_blank" rel="noopener">Official menu &amp; nutrition</a>${service.reviewOpen ? '<button type="button" data-rate class="button button-primary">Rate meal</button>' : ''}</p>`;
    else if (service.reviewOpen) body += '<p class="dialog-links"><button type="button" data-rate class="button button-primary">Rate sample meal</button></p>';
  } else if (!state.data.canRate) {
    body = '<p>Ratings are temporarily unavailable.</p>';
  } else {
    body = `<form id="rating-form"><fieldset><legend>How was the food?</legend><div class="star-options">${[1, 2, 3, 4, 5].map(stars => `<label><input type="radio" name="stars" value="${stars}" aria-label="${stars} ${stars === 1 ? 'star' : 'stars'}" required ${service.myStars === stars ? 'checked' : ''}><span>★ ${stars}</span></label>`).join('')}</div></fieldset>
      <fieldset><legend>Add up to three tags (optional)</legend><div class="review-tags">${tags.map(tag => `<label><input type="checkbox" name="tags" value="${escape(tag)}" ${service.myTags.includes(tag) ? 'checked' : ''}><span>${escape(tag)}</span></label>`).join('')}</div></fieldset>
      ${state.demo ? '' : '<p class="muted">You can edit this rating in the same browser.</p>'}<p id="rating-feedback" class="rating-feedback" role="status"></p><div class="rating-actions"><button type="submit" class="button button-primary">Save ${state.demo ? 'demo ' : ''}rating</button><button type="button" class="button button-outline" data-close>Cancel</button></div></form>`;
  }
  $('#dialog-content').innerHTML = `${heading}<div class="dialog-inner">${body}</div>`;
  if (!dialog.open) dialog.showModal();
  dialog.querySelectorAll('[data-close]').forEach(button => button.addEventListener('click', () => dialog.close()));
  dialog.querySelector('[data-rate]')?.addEventListener('click', () => openDetail(id, 'rate'));
  dialog.querySelector('#rating-form')?.addEventListener('submit', event => saveRating(event, id));
}

async function saveRating(event, hall) {
  event.preventDefault();
  const form = event.currentTarget;
  const data = new FormData(form);
  const review = { day: state.day, hall, meal: state.meal, stars: Number(data.get('stars')), tags: data.getAll('tags') };
  const feedback = form.querySelector('#rating-feedback');
  if (review.tags.length > 3) { feedback.textContent = 'Choose up to three tags.'; return; }
  const submit = form.querySelector('[type=submit]');
  submit.disabled = true;
  try {
    if (state.demo) demoReviews.set(`${state.day}/${hall}/${state.meal}`, review);
    else {
      const session = await fetch('/api/reviewer', { method: 'POST' });
      if (!session.ok) throw new Error((await session.json()).error || 'Could not start your rating.');
      const response = await fetch('/api/reviews', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(review) });
      if (!response.ok) throw new Error((await response.json()).error || 'Could not save your rating.');
    }
    dialog.close();
    toast(state.demo ? 'Demo rating saved for this visit.' : 'Meal rating saved.');
    await loadBoard({ background: true });
  } catch (error) {
    feedback.textContent = error.message || 'Could not save your rating. Try again.';
  } finally { submit.disabled = false; }
}

for (const button of document.querySelectorAll('[data-meal]')) button.addEventListener('click', () => {
  state.autoMeal = false;
  state.meal = button.dataset.meal;
  showCards();
});
search.addEventListener('input', showCards);
date.addEventListener('change', () => changeDay(date.value));
$('#today').addEventListener('click', () => changeDay(campusTime().day));
demoToggle.addEventListener('click', () => {
  state.demo = !state.demo;
  demoToggle.textContent = state.demo ? 'Exit demo' : 'Try demo';
  demoToggle.setAttribute('aria-pressed', String(state.demo));
  loadBoard();
});
cards.addEventListener('click', event => {
  const button = event.target.closest('[data-action]');
  if (button) openDetail(button.dataset.hall, button.dataset.action);
});
dialog.addEventListener('click', event => { if (event.target === dialog) dialog.close(); });
const refresh = () => {
  const today = campusTime().day;
  date.min = shiftDay(today, -7);
  date.max = shiftDay(today, 7);
  if (!state.demo && !dialog.open && !document.hidden) {
    if (state.autoMeal && state.day !== today) changeDay(today);
    else loadBoard({ background: true });
  }
};
date.min = shiftDay(campus.day, -7);
date.max = shiftDay(campus.day, 7);
setInterval(refresh, 45000);
document.addEventListener('visibilitychange', () => { if (!document.hidden) refresh(); });
loadBoard();
