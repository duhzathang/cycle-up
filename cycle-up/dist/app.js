'use strict';
const get = id => document.getElementById(id);
const minute = 60_000;
const key = 'cycle-up-v1';
const washModes = [
  { id: 'cold', name: 'Cold water', water: 'cold water', note: 'Protects color', minutes: 35 },
  { id: 'warm', name: 'Warm water', water: 'warm water', note: 'Everyday loads', minutes: 40 },
  { id: 'delicates', name: 'Delicates', water: 'cold water', note: 'Gentle cycle', minutes: 25 },
  { id: 'heavy', name: 'Heavy', water: 'warm water', note: 'Towels and denim', minutes: 55 },
  { id: 'quick', name: 'Quick wash', water: 'warm water', note: 'Lightly soiled', minutes: 15 }
];
const dryModes = [
  { id: 'regular', name: 'Regular', heat: 'medium heat', note: 'Medium heat', minutes: 45 },
  { id: 'low', name: 'Low heat', heat: 'low heat', note: 'Gentler heat', minutes: 35 },
  { id: 'air', name: 'Air dry', heat: 'no heat', note: 'No heat', minutes: 20 },
  { id: 'heavy', name: 'Heavy', heat: 'medium heat', note: 'Longer dry', minutes: 60 }
];
const fabrics = [
  { id: 'cotton', name: 'Cotton', washMode: 'warm', washMinutes: 40, dryMode: 'regular', dryMinutes: 45 },
  { id: 'polyester', name: 'Polyester', washMode: 'cold', washMinutes: 30, dryMode: 'low', dryMinutes: 30 },
  { id: 'denim', name: 'Denim', washMode: 'warm', washMinutes: 50, dryMode: 'heavy', dryMinutes: 55 },
  { id: 'towels', name: 'Towels', washMode: 'warm', washMinutes: 55, dryMode: 'heavy', dryMinutes: 60 },
  { id: 'silk', name: 'Silk', washMode: 'delicates', washMinutes: 25, dryMode: 'air', dryMinutes: 20 },
  { id: 'wool', name: 'Wool', washMode: 'delicates', washMinutes: 22, dryMode: 'air', dryMinutes: 18 },
  { id: 'linen', name: 'Linen', washMode: 'warm', washMinutes: 35, dryMode: 'regular', dryMinutes: 40 },
  { id: 'mixed', name: 'Mixed fabrics', washMode: 'cold', washMinutes: 35, dryMode: 'low', dryMinutes: 35 }
];
const findMode = (list, id) => list.find(mode => mode.id === id);
const fabricById = id => fabrics.find(item => item.id === id);
const fresh = () => ({ cycle: { phase: 'idle' }, nextDry: null, load: null, wifi: { name: '', pass: '' },
  prefs: { early: true, complete: true, follow: true, interval: 15, desktop: false }, events: [], alerts: [] });

function migrate(saved) {
  const base = fresh();
  if (!saved || typeof saved !== 'object') return base;
  const previous = saved.cycle || saved.demo || saved.manual || { phase: 'idle' };
  const phase = ['wash', 'dry', 'wet', 'done'].includes(previous.phase) ? previous.phase : 'idle';
  const wifi = saved.wifi && typeof saved.wifi === 'object' ? saved.wifi : {};
  return {
    cycle: phase === 'idle' ? { phase: 'idle' } : { ...previous, phase },
    nextDry: saved.nextDry && saved.nextDry.id ? saved.nextDry : null,
    autoFor: typeof saved.autoFor === 'string' ? saved.autoFor : null,
    wifi: { name: typeof wifi.name === 'string' ? wifi.name : '', pass: typeof wifi.pass === 'string' ? wifi.pass : '' },
    load: fabricById(saved.load) ? saved.load : null,
    prefs: { ...base.prefs, ...(saved.prefs || {}) },
    events: Array.isArray(saved.events) ? saved.events : [],
    alerts: Array.isArray(saved.alerts) ? saved.alerts : []
  };
}

let state;
try { state = migrate(JSON.parse(localStorage.getItem(key))); } catch { state = fresh(); }
let sensing = false;
let senseTimer = 0;
const cycle = () => state.cycle;
const active = () => ['wash', 'dry'].includes(cycle().phase);
const fabric = () => fabricById(state.load) || fabrics[0];

const save = () => {
  try { localStorage.setItem(key, JSON.stringify(state)); }
  catch { get('status').textContent = 'Browser storage is unavailable. Activity will be lost when this page closes.'; }
};

function pickLoad(avoid) {
  const choices = fabrics.filter(item => item.id !== avoid);
  state.load = choices[Math.floor(Math.random() * choices.length)].id;
}

function readLoad(replace) {
  pickLoad(replace ? state.load : null);
  sensing = true;
  clearTimeout(senseTimer);
  refresh();
  senseTimer = setTimeout(() => { sensing = false; if (!runSuggested()) refresh(); }, 900);
}

function record(type, text, extra = {}) {
  state.events.push({ type, text, at: Date.now(), ...extra });
}

function alertUser(preference, title) {
  if (!state.prefs[preference]) return;
  state.alerts.push({ text: title, at: Date.now() });
  record('alert_created', title, { preference });
  if (state.prefs.desktop && window.Notification?.permission === 'granted') {
    try { new Notification('Cycle Up', { body: title }); } catch { /* In-app alert remains available. */ }
  }
}

function suggestedDry() {
  const load = fabric();
  const mode = findMode(dryModes, load.dryMode);
  return { id: mode.id, name: mode.name, detail: mode.heat, minutes: load.dryMinutes };
}

function start(phase, duration, program, at = Date.now()) {
  const fromWashMs = phase === 'dry' && cycle().phase === 'wash' ? 0 : null;
  state.cycle = { phase, start: at, end: at + duration * minute, warned: false, program: { ...program, minutes: duration } };
  record(phase + '_started', program.name + ' started', { at, fromWashMs, fabric: state.load, program: program.id });
}

function runSuggested() {
  if (sensing || cycle().phase !== 'idle' || state.autoFor === state.load) return false;
  state.autoFor = state.load;
  const load = fabric();
  const wash = findMode(washModes, load.washMode);
  state.nextDry = suggestedDry();
  start('wash', load.washMinutes, { id: wash.id, name: wash.name, detail: wash.water });
  sync();
  refresh();
  return true;
}

function choose(kind, minutes, program) {
  closePicker();
  if (kind === 'dry' && cycle().phase === 'wash') {
    state.nextDry = { ...program, minutes };
    refresh();
    return;
  }
  if (kind === 'wash' && !state.nextDry) state.nextDry = suggestedDry();
  start(kind === 'wash' ? 'wash' : 'dry', minutes, program);
  if (kind === 'dry') state.nextDry = null;
  sync();
  refresh();
}

function sync() {
  const now = Date.now();
  let changed = false;
  for (let step = 0; step < 3; step++) {
    const current = cycle();
    if (current.phase === 'wet') {
      const program = state.nextDry || suggestedDry();
      const at = current.finished || now;
      record('wash_completed', 'Wash completed', { at });
      alertUser('complete', 'Wash complete. ' + program.name + ' started.');
      state.nextDry = null;
      start('dry', program.minutes, program, at);
      changed = true;
      continue;
    }
    if (current.phase === 'wash' && now >= current.end) {
      const program = state.nextDry || suggestedDry();
      record('wash_completed', 'Wash completed', { at: current.end });
      alertUser('complete', 'Wash complete. ' + program.name + ' started.');
      state.nextDry = null;
      start('dry', program.minutes, program, current.end);
      changed = true;
      continue;
    }
    if (current.phase === 'dry' && now >= current.end) {
      record('dry_completed', 'Dry cycle completed', { at: current.end });
      alertUser('complete', 'Drying complete.');
      state.cycle = { phase: 'done' };
      state.nextDry = null;
      changed = true;
      break;
    }
    if (active()) {
      const remaining = current.end - now;
      const name = current.phase === 'wash' ? 'Wash' : 'Dry cycle';
      if (remaining <= 5 * minute && !current.warned) {
        current.warned = true;
        alertUser('early', name + (Math.ceil(remaining / minute) === 5 ? ' has 5 minutes left.' : ' has less than 5 minutes left.'));
        changed = true;
      }
    }
    break;
  }
  if (changed) refresh();
}

function renderClock() {
  const current = cycle();
  const running = active();
  const done = current.phase === 'done';
  const seconds = running ? Math.max(0, Math.ceil((current.end - Date.now()) / 1000)) : 0;
  const load = fabric();
  const suggested = current.phase === 'wet' ? load.dryMinutes : load.washMinutes;
  const dial = get('dial');
  dial.classList.toggle('running', running);
  dial.classList.toggle('done', done);
  get('time').textContent = sensing ? '—' : running ? Math.floor(seconds / 60) + ':' + String(seconds % 60).padStart(2, '0') : done ? 'Done' : String(suggested);
  get('timeLabel').textContent = running ? 'TIME LEFT' : done ? 'FINISHED' : 'SUGGESTED';
  const progress = running ? 100 * Math.max(0, Math.min(1, 1 - (current.end - Date.now()) / (current.end - current.start))) : done || current.phase === 'wet' ? 100 : 0;
  dial.style.setProperty('--progress', progress + '%');
  get('statusClock').textContent = new Date().toLocaleTimeString([], { hour: 'numeric', minute: '2-digit' });
}

function showTab() {
  const name = location.hash.slice(1);
  const tab = ['dashboard', 'history', 'settings', 'wifi'].includes(name) ? name : 'dashboard';
  for (const id of ['dashboard', 'history', 'settings', 'wifi']) get(id).hidden = id !== tab;
  document.querySelectorAll('.tabbar a').forEach(link => {
    if (link.getAttribute('href') === '#' + tab) link.setAttribute('aria-current', 'page');
    else link.removeAttribute('aria-current');
  });
  const main = document.querySelector('main');
  if (main) main.scrollTop = 0;
  closePicker();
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
  const current = cycle();
  const { phase } = current;
  const load = fabric();
  const wash = findMode(washModes, load.washMode);
  const dry = findMode(dryModes, load.dryMode);
  const running = current.program;
  if (sensing) {
    get('badge').textContent = 'Reading';
    get('phase').textContent = 'Checking the load';
    get('modeTitle').textContent = 'Washer';
    get('hint').textContent = 'Reading the fabric in the washer.';
    get('modeDescription').textContent = 'A wash time and water temperature will follow.';
  } else if (phase === 'idle') {
    get('badge').textContent = 'Sensed';
    get('phase').textContent = load.name;
    get('modeTitle').textContent = load.washMinutes + ' min · ' + wash.name;
    get('hint').textContent = 'Wash for ' + load.washMinutes + ' minutes in ' + wash.water + '.';
    get('modeDescription').textContent = 'The washer read this load as ' + load.name.toLowerCase() + '.';
  } else if (phase === 'done') {
    get('badge').textContent = 'Done';
    get('phase').textContent = 'Cycle finished';
    get('modeTitle').textContent = load.name;
    get('hint').textContent = 'Wash and dry are finished.';
    get('modeDescription').textContent = 'The ring stays red until the next load starts.';
  } else if (phase === 'wash') {
    const queued = state.nextDry || suggestedDry();
    get('badge').textContent = 'Washing';
    get('phase').textContent = 'Washing';
    get('modeTitle').textContent = running ? running.name : wash.name;
    get('hint').textContent = load.name + (running ? ' · ' + running.detail : '') + '.';
    get('modeDescription').textContent = queued.name + ' starts on its own when this wash ends, even if you leave.';
  } else if (phase === 'wet') {
    get('badge').textContent = 'Wash done';
    get('phase').textContent = 'Ready to dry';
    get('modeTitle').textContent = load.dryMinutes + ' min · ' + dry.name;
    get('hint').textContent = 'Dry for ' + load.dryMinutes + ' minutes with ' + dry.heat + '.';
    get('modeDescription').textContent = load.name + ' is washed and ready for the dryer.';
  } else {
    get('badge').textContent = 'Drying';
    get('phase').textContent = 'Drying';
    get('modeTitle').textContent = running ? running.name : dry.name;
    get('hint').textContent = load.name + (running ? ' · ' + running.detail : '') + '.';
    get('modeDescription').textContent = 'This dry cycle keeps going if you leave.';
  }
  get('washBtn').hidden = active();
  get('dryBtn').hidden = phase === 'dry' || phase === 'done' || sensing;
  get('dryBtn').textContent = phase === 'wash' ? 'Dry next' : 'Dry';
  get('washBtn').disabled = sensing;
  get('dryBtn').disabled = sensing;
  get('washBtn').classList.toggle('secondary', phase === 'wet');
  get('dryBtn').classList.toggle('secondary', phase !== 'wet');
  get('stop').hidden = !active();
  document.querySelectorAll('[data-step]').forEach(step => {
    const currentStep = phase === 'wash' ? 'wash' : phase === 'wet' || phase === 'dry' ? 'dry' : '';
    if (!sensing && step.dataset.step === currentStep) step.setAttribute('aria-current', 'step');
    else step.removeAttribute('aria-current');
  });
  const alerts = state.alerts;
  get('alertCount').textContent = alerts.length;
  list('alerts', alerts.slice(-4).reverse(), 'No alerts yet.');
  list('historyList', state.events.filter(item => item.type !== 'alert_created').slice(-8).reverse(), 'No cycles recorded yet.');
  get('washMetric').textContent = state.events.filter(item => item.type === 'wash_completed').length;
  get('dryMetric').textContent = state.events.filter(item => item.type === 'dry_completed').length;
  const delays = state.events.filter(item => item.type === 'dry_started' && Number.isFinite(item.fromWashMs));
  get('delayMetric').textContent = delays.length ? (delays.reduce((sum, item) => sum + item.fromWashMs, 0) / delays.length / minute).toFixed(1) + ' min' : '—';
  for (const pref of ['early', 'complete', 'follow']) get(pref).checked = state.prefs[pref];
  get('interval').value = state.prefs.interval;
  const desktop = state.prefs.desktop && window.Notification?.permission === 'granted';
  get('desktop').textContent = desktop ? 'Disable browser notifications' : 'Enable browser notifications';
  const nameInput = get('wifiName');
  const passInput = get('wifiPass');
  if (document.activeElement !== nameInput) nameInput.value = state.wifi.name;
  if (document.activeElement !== passInput) passInput.value = state.wifi.pass;
  renderClock();
}

function closePicker() { get('picker').hidden = true; }

function openPicker(kind) {
  if (sensing || (kind === 'wash' && active()) || (kind === 'dry' && cycle().phase === 'dry')) return;
  const load = fabric();
  const washing = kind === 'wash';
  const modes = washing ? washModes : dryModes;
  const suggestedId = washing ? load.washMode : load.dryMode;
  const suggestedMinutes = washing ? load.washMinutes : load.dryMinutes;
  get('pickerEyebrow').textContent = washing ? 'Wash' : 'Dry';
  get('pickerTitle').textContent = washing ? 'Pick a wash mode' : 'Pick a dry mode';
  const suggested = findMode(modes, suggestedId);
  get('pickerSuggest').textContent = !washing && cycle().phase === 'wash'
    ? 'This starts on its own when the wash ends, even if you leave.'
    : load.name + ': ' + suggestedMinutes + ' min, ' + (washing ? suggested.water : suggested.heat) + '.';
  get('modeList').replaceChildren(...modes.map(mode => {
    const chosen = mode.id === suggestedId;
    const minutes = chosen ? suggestedMinutes : mode.minutes;
    const button = document.createElement('button');
    button.type = 'button';
    button.className = 'mode-option' + (chosen ? ' suggested' : '');
    const copy = document.createElement('span');
    const name = document.createElement('strong');
    name.textContent = mode.name;
    const note = document.createElement('small');
    note.textContent = [mode.note, washing && !['cold', 'warm'].includes(mode.id) ? mode.water : '', chosen ? 'Suggested' : ''].filter(Boolean).join(' · ');
    copy.append(name, note);
    const time = document.createElement('b');
    time.textContent = minutes + ' min';
    button.append(copy, time);
    button.onclick = () => choose(washing ? 'wash' : 'dry', minutes, {
      id: mode.id,
      name: mode.name,
      detail: washing ? mode.water : mode.heat
    });
    return button;
  }));
  get('picker').hidden = false;
}

get('openSettings').onclick = () => { location.hash = 'wifi'; };
get('saveWifi').onclick = () => {
  state.wifi = { name: get('wifiName').value.trim(), pass: get('wifiPass').value };
  get('wifiStatus').textContent = state.wifi.name
    ? 'Saved ' + state.wifi.name + '. Enter this when the washer asks for your network.'
    : 'Enter a network name, then save.';
  refresh();
};
get('washBtn').onclick = () => openPicker('wash');
get('dryBtn').onclick = () => openPicker('dry');
get('pickerClose').onclick = closePicker;
get('stop').onclick = () => {
  if (!active()) return;
  record('cycle_cancelled', 'Cycle cancelled', { phase: cycle().phase });
  state.cycle = { phase: 'idle' };
  state.nextDry = null;
  refresh();
};
for (const pref of ['early', 'complete', 'follow']) {
  get(pref).onchange = event => {
    state.prefs[pref] = event.target.checked;
    if (pref === 'follow' && cycle().phase === 'wet') cycle().remindAt = Date.now() + state.prefs.interval * minute;
    refresh();
  };
}
get('interval').onchange = event => {
  state.prefs.interval = Number(event.target.value);
  if (cycle().phase === 'wet') cycle().remindAt = Date.now() + state.prefs.interval * minute;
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
    state = migrate(JSON.parse(event.newValue));
    refresh();
  }
});
function tick() {
  sync();
  renderClock();
}
document.addEventListener('visibilitychange', tick);
if ('scrollRestoration' in history) history.scrollRestoration = 'manual';
window.addEventListener('hashchange', showTab);
showTab();
if (!state.load) readLoad(false);
else { refresh(); runSuggested(); }
tick();
setInterval(tick, 1000);
