// Tüm ilerleme yalnızca bu telefonda (localStorage) tutulur. Sunucuya hiçbir şey gönderilmez.
import { today } from './dates.js';

const KEY = 'dilyolu.v1';

export function defaultState() {
  return {
    version: 1,
    created: today(),
    profile: { nick: '', interests: [], activeLang: 'en', secondLang: null, onboarded: false, startLevel: 'a1' },
    settings: { slowRate: 0.7, normalRate: 1.0, speechMode: 'auto', showTranslation: true, newCardsPerDay: 6 },
    xp: 0,
    streak: { count: 0, last: null, freezes: 0, best: 0 },
    badges: {},
    langs: {},
    log: {},
    stats: { tasksDone: 0, speakCount: 0, perfectSpeak: 0, dialogs: 0, levelsDone: 0 },
    parent: { pin: null },
    task: null, // bugünkü görevin durumu
  };
}

export function langState(state, code) {
  if (!state.langs[code]) state.langs[code] = { units: {}, cards: {}, unlocked: [], started: today() };
  return state.langs[code];
}

export function unitState(state, code, uid) {
  const ls = langState(state, code);
  if (!ls.units[uid]) ls.units[uid] = { dialogs: [], reading: false, testBest: null, passed: false };
  return ls.units[uid];
}

export function dayLog(state, day, lang) {
  if (!state.log[day]) state.log[day] = { sec: 0, tasks: 0, by: {} };
  const d = state.log[day];
  if (lang && !d.by[lang]) d.by[lang] = { lc: 0, lt: 0, ss: 0, sn: 0, cards: 0, tasks: 0 };
  return lang ? d.by[lang] : d;
}

function merge(base, saved) {
  // eski kayıtlara yeni alanları ekler
  const out = { ...base, ...saved };
  for (const k of ['profile', 'settings', 'streak', 'stats', 'parent']) out[k] = { ...base[k], ...(saved[k] || {}) };
  return out;
}

export function load() {
  try {
    const raw = localStorage.getItem(KEY);
    if (!raw) return defaultState();
    return merge(defaultState(), JSON.parse(raw));
  } catch {
    return defaultState();
  }
}

export function save(state) {
  try {
    localStorage.setItem(KEY, JSON.stringify(state));
    return true;
  } catch {
    return false;
  }
}

export function exportBackup(state) {
  return JSON.stringify({ app: 'dil-yolu', exported: new Date().toISOString(), state }, null, 1);
}

export function importBackup(text) {
  const data = JSON.parse(text);
  if (data.app !== 'dil-yolu' || !data.state) throw new Error('Bu dosya bir Dil Yolu yedeği değil.');
  return merge(defaultState(), data.state);
}

export function reset() {
  localStorage.removeItem(KEY);
}

// Tarayıcıdan verinin silinmemesini rica et (destekleniyorsa)
export async function requestPersist() {
  try {
    if (navigator.storage?.persist) await navigator.storage.persist();
  } catch { /* yoksay */ }
}
