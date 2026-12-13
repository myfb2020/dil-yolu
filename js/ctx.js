// Uygulamanın paylaşılan durumu ve ortak işlemler
import * as store from './store.js';
import { today } from './dates.js';
import { learnedCount } from './srs.js';
import { checkBadges, levelFromXp, daysThisWeek, BADGES } from './game.js';
import { toast } from './ui.js';

export const ctx = {
  S: null, // kalıcı durum
  meta: null, // diller ve konular
  courses: {}, // yüklenen kurslar
  sttBroken: false, // bu oturumda konuşma tanıma çalışmadı mı
  pending: [], // gösterilecek yeni rozet / seviye bildirimleri
};

export function persist() {
  if (!store.save(ctx.S)) toast('Kaydedilemedi: telefon hafızası dolu olabilir.', 'bad');
}

export const activeLang = () => ctx.S.profile.activeLang;

export function langInfo(code) {
  return ctx.meta.languages.find((l) => l.code === code);
}

export function voiceTag(code) {
  return langInfo(code)?.voice || 'en-US';
}

export function topicInfo(id) {
  return ctx.meta.topics.find((t) => t.id === id) || { name: id, icon: '•' };
}

// ---- Puan ve günlük kayıt ----
export function addXp(n, task) {
  const before = levelFromXp(ctx.S.xp);
  ctx.S.xp += n;
  if (task) task.xp = (task.xp || 0) + n;
  const after = levelFromXp(ctx.S.xp);
  if (after > before) ctx.pending.push({ kind: 'level', level: after });
}

export function logListen(code, correct, total) {
  const d = store.dayLog(ctx.S, today(), code);
  d.lc += correct;
  d.lt += total;
}

export function logSpeak(code, score, self = false) {
  const d = store.dayLog(ctx.S, today(), code);
  d.ss += score;
  d.sn += 1;
  if (self) d.self = (d.self || 0) + 1;
  ctx.S.stats.speakCount += 1;
  if (score >= 100) ctx.S.stats.perfectSpeak += 1;
}

export function logCards(code, n) {
  store.dayLog(ctx.S, today(), code).cards += n;
}

export function logTime(sec) {
  store.dayLog(ctx.S, today()).sec += Math.min(sec, 900);
}

// ---- Ünite kilidi ----
export function unitOrder(code) {
  const c = ctx.courses[code];
  return c ? c.units.map((u) => u.id) : [];
}

export function isUnlocked(code, uid) {
  const order = unitOrder(code);
  const i = order.indexOf(uid);
  if (i <= 0) return i === 0;
  const ls = store.langState(ctx.S, code);
  if (ls.unlocked.includes(uid)) return true;
  return !!ls.units[order[i - 1]]?.passed;
}

export function currentUnitId(code) {
  const order = unitOrder(code);
  const ls = store.langState(ctx.S, code);
  const open = order.filter((u) => isUnlocked(code, u));
  return open.find((u) => !ls.units[u]?.passed && !ls.units[u]?.skipped) || open[open.length - 1] || order[0];
}

export function testReady(code, uid) {
  const u = store.unitState(ctx.S, code, uid);
  const unit = ctx.courses[code]?.byId[uid];
  if (!unit) return false;
  const needDialogs = Math.min(2, unit.dialogues.length);
  return u.dialogs.length >= needDialogs && (u.reading || !unit.reading);
}

export function levelOf(code, uid) {
  return ctx.courses[code]?.levels.find((l) => l.units.includes(uid));
}

// Bir CEFR seviyesindeki tüm üniteler geçildi mi?
export function levelComplete(code, levelId) {
  const lv = ctx.courses[code]?.levels.find((l) => l.id === levelId);
  if (!lv || !lv.units.length) return false;
  const ls = store.langState(ctx.S, code);
  return lv.units.every((u) => ls.units[u]?.passed);
}

// ---- Rozetler ----
export function evaluateBadges() {
  const S = ctx.S;
  const learned = Object.values(S.langs).reduce((n, l) => n + learnedCount(l.cards), 0);
  const unitsPassed = Object.values(S.langs).reduce((n, l) => n + Object.values(l.units).filter((u) => u.passed).length, 0);
  const langsStarted = Object.values(S.langs).filter((l) => Object.keys(l.cards).length > 0).length;
  const fresh = checkBadges({
    have: S.badges,
    tasksDone: S.stats.tasksDone,
    streakBest: S.streak.best || 0,
    weekDays: daysThisWeek(S.log, today()),
    learned,
    perfectSpeak: S.stats.perfectSpeak,
    speakCount: S.stats.speakCount,
    dialogs: S.stats.dialogs,
    unitsPassed,
    levelsDone: S.stats.levelsDone,
    langsStarted,
  });
  for (const id of fresh) {
    S.badges[id] = today();
    ctx.pending.push({ kind: 'badge', badge: BADGES.find((b) => b.id === id) });
  }
  return fresh;
}

// Konuşma kipi: 'stt' (tanıma) veya 'record' (kaydet & karşılaştır)
export function speechMode(sttSupported) {
  if (ctx.S.settings.speechMode === 'record') return 'record';
  if (!sttSupported || ctx.sttBroken) return 'record';
  return 'stt';
}
