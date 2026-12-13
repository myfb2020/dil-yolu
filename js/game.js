// Puan, seviye, günlük seri ve rozetler. Saf fonksiyonlar.
import { diffDays, weekStart } from './dates.js';

export const XP = {
  cardGood: 2,
  cardHard: 1,
  question: 5,
  speakGreat: 12, // >= 90
  speakGood: 8, // >= 75
  speakOk: 4, // >= 55
  taskBonus: 30,
  testPass: 60,
};

export function speakXp(score) {
  if (score >= 90) return XP.speakGreat;
  if (score >= 75) return XP.speakGood;
  if (score >= 55) return XP.speakOk;
  return 1;
}

// Seviye L için gereken toplam puan: 50 * L * (L - 1)  →  1:0, 2:100, 3:300, 4:600, 5:1000 ...
export function xpForLevel(level) {
  return 50 * level * (level - 1);
}

export function levelFromXp(xp) {
  let l = 1;
  while (xpForLevel(l + 1) <= xp) l++;
  return l;
}

export function levelProgress(xp) {
  const l = levelFromXp(xp);
  const lo = xpForLevel(l), hi = xpForLevel(l + 1);
  return { level: l, into: xp - lo, need: hi - lo, pct: Math.round(((xp - lo) / (hi - lo)) * 100) };
}

// Seri: her gün görev tamamlanınca artar. 7 günlük her seri bir "dondurma" kazandırır (en fazla 2).
// Bir gün kaçırılırsa ve dondurma varsa seri korunur.
export function applyStreak(streak, day) {
  const s = { count: 0, last: null, freezes: 0, best: 0, ...streak };
  let usedFreeze = false;
  if (s.last === day) return { streak: s, changed: false, usedFreeze };
  const gap = s.last ? diffDays(s.last, day) : null;
  if (gap === 1) s.count += 1;
  else if (gap !== null && gap > 1 && gap - 1 <= s.freezes) {
    s.freezes -= gap - 1;
    s.count += 1;
    usedFreeze = true;
  } else s.count = 1;
  s.last = day;
  if (s.count > 0 && s.count % 7 === 0) s.freezes = Math.min(2, s.freezes + 1);
  s.best = Math.max(s.best, s.count);
  return { streak: s, changed: true, usedFreeze };
}

// Şu an gösterilecek seri (bugün veya dün çalıştıysa ya da dondurma yetiyorsa devam ediyor)
export function currentStreak(streak, day) {
  if (!streak || !streak.last) return 0;
  const gap = diffDays(streak.last, day);
  if (gap <= 1) return streak.count;
  if (gap - 1 <= (streak.freezes || 0)) return streak.count;
  return 0;
}

export function daysThisWeek(log, day) {
  const ws = weekStart(day);
  return Object.keys(log).filter((d) => d >= ws && d <= day && (log[d].tasks || 0) > 0).length;
}

export const BADGES = [
  { id: 'first_task', icon: '🚀', name: 'İlk Adım', desc: 'İlk günlük görevini bitir.' },
  { id: 'streak3', icon: '🔥', name: 'Isınıyor', desc: '3 günlük seri yap.' },
  { id: 'streak7', icon: '⚡', name: 'Bir Hafta', desc: '7 günlük seri yap.' },
  { id: 'streak30', icon: '🏆', name: 'Durdurulamaz', desc: '30 günlük seri yap.' },
  { id: 'week5', icon: '📅', name: 'Hafta Savaşçısı', desc: 'Bir haftada 5 gün çalış.' },
  { id: 'words50', icon: '🧠', name: 'Kelime Avcısı', desc: '50 kelimeyi öğren.' },
  { id: 'words200', icon: '📚', name: 'Sözlük', desc: '200 kelimeyi öğren.' },
  { id: 'speak_perfect', icon: '🎤', name: 'Kusursuz', desc: 'Konuşmada 100 puan al.' },
  { id: 'speak50', icon: '🗣️', name: 'Konuşkan', desc: '50 konuşma alıştırması yap.' },
  { id: 'listen20', icon: '🎧', name: 'Kulak Kesildi', desc: '20 diyalog dinle.' },
  { id: 'unit_pass', icon: '✅', name: 'Ünite Bitti', desc: 'İlk ünite testini geç.' },
  { id: 'level_up', icon: '🎓', name: 'Seviye Atladı', desc: 'Bir CEFR seviyesini tamamla.' },
  { id: 'polyglot', icon: '🌍', name: 'Çok Dilli', desc: 'İkinci bir dile başla.' },
];

// Durumdan hangi rozetlerin hak edildiğini hesaplar; yalnızca yenileri döner.
export function checkBadges(ctx) {
  const { have, tasksDone, streakBest, weekDays, learned, perfectSpeak, speakCount, dialogs, unitsPassed, levelsDone, langsStarted } = ctx;
  const earned = [];
  const add = (id, cond) => { if (cond && !have[id]) earned.push(id); };
  add('first_task', tasksDone >= 1);
  add('streak3', streakBest >= 3);
  add('streak7', streakBest >= 7);
  add('streak30', streakBest >= 30);
  add('week5', weekDays >= 5);
  add('words50', learned >= 50);
  add('words200', learned >= 200);
  add('speak_perfect', perfectSpeak >= 1);
  add('speak50', speakCount >= 50);
  add('listen20', dialogs >= 20);
  add('unit_pass', unitsPassed >= 1);
  add('level_up', levelsDone >= 1);
  add('polyglot', langsStarted >= 2);
  return earned;
}
