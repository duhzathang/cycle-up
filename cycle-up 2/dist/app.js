'use strict';
const get = id => document.getElementById(id);
const minute = 60_000;
const key = 'cycle-up-v1';
const fresh = () => ({ mode: 'demo', demo: { phase: 'idle' }, manual: { phase: 'idle' },
  prefs: { early: true, complete: true, follow: true, interval: 15, desktop: false }, events: [], alerts: [] });
let state;
try { state = JSON.parse(localStorage.getItem(key)) || fresh(); } catch { state = fresh(); }
const cycle = () => state[state.mode];
const active = () => ['wash', 'dry'].includes(cycle().phase);
const waiting = () => ['wet', 'dryDone'].includes(cycle().phase);
const save = () => {
  try { localStorage.setItem(key, JSON.stringify(state)); }
  catch { get('status').textContent = 'Browser storage is unavailable. Activity will be lost when this page closes.'; }
};

function record(type, text, extra = {}) {
  state.events.push({ type, text, mode: state.mode, at: Date.now(), ...extra });
}

function alertUser(preference, title) {
  if (!state.prefs[preference]) return;
  state.alerts.push({ text: title, mode: state.mode, at: Date.now() });
  record('alert_created', title, { preference });
  if (state.prefs.desktop && window.Notification?.permission === 'granted') {
    try { new Notification('Cycle Up', { body: title }); } catch { /* In-app alert remains available. */ }
  }
}

function start(phase, duration) {
  const now = Date.now();
  const fromWashMs = phase === 'dry' && cycle().phase === 'wet' ? Math.max(0, now - cycle().finished) : null;
  state[state.mode] = { phase, start: now, end: now + duration * minute, warned: false };
  record(phase + '_started', phase === 'wash' ? 'Wash started' : 'Drying started', { fromWashMs });
  sync();
  refresh();
}

function sync() {
  const current = cycle();
  const now = Date.now();
  let changed = false;
  if (active()) {
    const washing = current.phase === 'wash';
    const name = washing ? 'Wash' : 'Dry cycle';
    const remaining = current.end - now;
    if (remaining <= 0) {
      state[state.mode] = { phase: washing ? 'wet' : 'dryDone', finished: current.end,
        remindAt: current.end + state.prefs.interval * minute };
      record(current.phase + '_completed', name + ' completed', { at: current.end });
      alertUser('complete', washing ? 'Wash complete. Your load is ready to dry.' : 'Drying complete. Collect your laundry.');
      changed = true;
    } else if (remaining <= 5 * minute && !current.warned) {
      current.warned = true;
      alertUser('early', name + (Math.ceil(remaining / minute) === 5 ? ' has 5 minutes left.' : ' has less than 5 minutes left.'));
      changed = true;
    }
  }
  const next = cycle();
  if (waiting() && state.prefs.follow && now >= next.remindAt) {
    alertUser('follow', next.phase === 'wet' ? 'Your washed laundry is still waiting.' : 'Your dry laundry is ready to collect.');
    next.remindAt = now + state.prefs.interval * minute;
    changed = true;
  }
  if (changed) refresh();
}

const phases = {
  idle: ['Ready', 'Ready for a load'],
  wash: ['Washing', 'Wash in progress'],
  wet: ['Wash complete', 'Ready to dry'],
  dry: ['Drying', 'Dry cycle in progress'],
  dryDone: ['Dry complete', 'Ready to collect']
};

function renderClock() {
  const current = cycle();
  const seconds = active() ? Math.max(0, Math.ceil((current.end - Date.now()) / 1000)) : 0;
  get('time').textContent = active() ? Math.floor(seconds / 60) + ':' + String(seconds % 60).padStart(2, '0') : '—';
  get('dial').style.setProperty('--progress', (active() ? 100 * Math.max(0, Math.min(1, 1 - (current.end - Date.now()) / (current.end - current.start))) : waiting() ? 100 : 0) + '%');
}

function list(id, items, empty) {
  get(id).replaceChildren(...(items.length ? items.map(item => {
    const row = document.createElement('li');
    const time = document.createElement('time');
    time.dateTime = new Date(item.at).toISOString();
    time.textContent = new Date(item.at).toLocaleString([], { dateStyle: 'medium', timeStyle: 'short' });
    row.append(item.text, time);
    return row;
  }) : [Object.assign(document.createElement('li'), { textContent: empty })]));
}

function refresh() {
  save();
  const { phase, warned } = cycle();
  const demo = state.mode === 'demo';
  const [badge, title] = phases[phase];
  get('badge').textContent = badge;
  get('phase').textContent = title;
  get('modeTitle').textContent = demo ? 'Laundry Room Combo' : 'Manual timer';
  get('modeDescription').textContent = demo ? 'Paired in simulator · No physical appliance connected' : 'Estimated time · Start the cycle at your machine';
  const hints = {
    idle: demo ? 'Start a simulated wash to try the full cycle.' : 'Choose a cycle and enter the time shown on your machine.',
    wash: demo ? 'The simulated wash is running.' : 'Time remaining is based on the duration you entered.',
    wet: demo ? 'The simulated combo holds the washed load. Start drying or mark it collected.' : 'Load and start your dryer locally, then start the dry timer. You can also mark the load collected.',
    dry: demo ? 'The simulated dryer is running.' : 'Time remaining is based on the duration you entered.',
    dryDone: 'Mark your laundry collected to stop reminders.'
  };
  get('hint').textContent = hints[phase];
  const button = get('primary');
  button.hidden = active();
  button.textContent = { idle: demo ? 'Start simulated wash' : 'Start timer', wet: demo ? 'Start simulated drying' : 'Start dry timer', dryDone: 'Mark collected' }[phase] || '';
  get('stop').hidden = !active() && phase !== 'wet';
  get('stop').textContent = phase === 'wet' ? 'Mark collected' : 'Cancel cycle';
  get('kind').disabled = phase !== 'idle' || demo;
  get('minutes').disabled = demo || !['idle', 'wet'].includes(phase);
  get('manualFields').hidden = get('minutes').disabled;
  get('demoPanel').hidden = !demo;
  get('warning').disabled = !active() || warned;
  get('finish').disabled = !active();
  get('remind').disabled = !waiting() || !state.prefs.follow;
  document.querySelectorAll('[data-step]').forEach(step => {
    const current = { wash: 'wash', wet: 'dry', dry: 'dry', dryDone: 'collect' }[phase];
    if (step.dataset.step === current) step.setAttribute('aria-current', 'step');
    else step.removeAttribute('aria-current');
  });
  document.querySelectorAll('[name=mode]').forEach(radio => { radio.checked = radio.value === state.mode; });
  const alerts = state.alerts.filter(item => item.mode === state.mode);
  get('alertCount').textContent = alerts.length;
  list('alerts', alerts.slice(-4).reverse(), 'No alerts yet.');
  const events = state.events.filter(item => item.mode === state.mode);
  list('historyList', events.filter(item => item.type !== 'alert_created').slice(-8).reverse(), 'No cycles recorded yet.');
  get('washMetric').textContent = events.filter(item => item.type === 'wash_completed').length;
  get('dryMetric').textContent = events.filter(item => item.type === 'dry_completed').length;
  const delays = events.filter(item => item.type === 'dry_started' && Number.isFinite(item.fromWashMs));
  get('delayMetric').textContent = delays.length ? (delays.reduce((sum, item) => sum + item.fromWashMs, 0) / delays.length / minute).toFixed(1) + ' min' : '—';
  for (const pref of ['early', 'complete', 'follow']) get(pref).checked = state.prefs[pref];
  get('interval').value = state.prefs.interval;
  const desktop = state.prefs.desktop && window.Notification?.permission === 'granted';
  get('desktop').textContent = desktop ? 'Disable browser notifications' : 'Enable browser notifications';
  renderClock();
}

function collect() {
  record('collected', 'Laundry collected', { phase: cycle().phase, afterMs: Date.now() - cycle().finished });
  state[state.mode] = { phase: 'idle' };
  refresh();
}

get('controls').addEventListener('submit', event => {
  event.preventDefault();
  if (active()) return;
  const demo = state.mode === 'demo';
  const phase = cycle().phase;
  if (phase === 'dryDone') return collect();
  start(phase === 'wet' ? 'dry' : demo ? 'wash' : get('kind').value,
    demo ? (phase === 'wet' ? 35 : 42) : get('minutes').valueAsNumber);
});
get('stop').onclick = () => {
  if (cycle().phase === 'wet') return collect();
  if (!active()) return;
  record('cycle_cancelled', 'Cycle tracking cancelled', { phase: cycle().phase });
  state[state.mode] = { phase: 'idle' };
  refresh();
};
for (const [id, action] of Object.entries({
  warning: () => { if (active() && !cycle().warned) cycle().end = Math.min(cycle().end, Date.now() + 5 * minute); },
  finish: () => { if (active()) cycle().end = Date.now(); },
  remind: () => { if (waiting() && state.prefs.follow) cycle().remindAt = Date.now(); }
})) {
  get(id).onclick = () => {
    if (state.mode !== 'demo') return;
    action();
    sync();
  };
}

document.querySelectorAll('[name=mode]').forEach(radio => {
  radio.onchange = () => {
    state.mode = radio.value;
    sync();
    refresh();
  };
});
for (const pref of ['early', 'complete', 'follow']) {
  get(pref).onchange = event => {
    state.prefs[pref] = event.target.checked;
    if (pref === 'follow') resetReminders();
    refresh();
  };
}
function resetReminders() {
  for (const mode of ['demo', 'manual']) {
    if (['wet', 'dryDone'].includes(state[mode].phase)) state[mode].remindAt = Date.now() + state.prefs.interval * minute;
  }
}
get('interval').onchange = event => {
  state.prefs.interval = Number(event.target.value);
  resetReminders();
  refresh();
};
get('desktop').onclick = async () => {
  const status = get('notificationStatus');
  if (state.prefs.desktop && window.Notification?.permission === 'granted') {
    state.prefs.desktop = false;
    status.textContent = 'Browser notifications are off. In-app alerts remain available.';
  } else {
    try { state.prefs.desktop = await window.Notification?.requestPermission() === 'granted'; }
    catch { state.prefs.desktop = false; }
    status.textContent = state.prefs.desktop ? 'Browser notifications enabled while Cycle Up is running.' : 'Browser permission is unavailable or blocked. In-app alerts remain available.';
  }
  refresh();
};
get('export').onclick = () => {
  const url = URL.createObjectURL(new Blob([JSON.stringify(state.events, null, 2)], { type: 'application/json' }));
  Object.assign(document.createElement('a'), { href: url, download: 'cycle-up-events.json' }).click();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
};

window.addEventListener('storage', event => {
  if (event.key === key && event.newValue) {
    state = JSON.parse(event.newValue);
    refresh();
  }
});
function tick() {
  sync();
  renderClock();
}
document.addEventListener('visibilitychange', tick);
tick();
refresh();
setInterval(tick, 1000);
