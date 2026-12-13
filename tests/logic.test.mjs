import { test } from 'node:test';
import assert from 'node:assert/strict';
import { scoreSentence, bestScore, normalize } from '../js/scoring.js';
import { newCard, review, dueCards } from '../js/srs.js';
import { applyStreak, currentStreak, levelFromXp, checkBadges } from '../js/game.js';
import { addDays, weekStart } from '../js/dates.js';

test('normalize: kısaltmalar ve sayılar açılır', () => {
  assert.deepEqual(normalize("I'm 15. I don't know!"), ['i', 'am', 'fifteen', 'i', 'do', 'not', 'know']);
  assert.deepEqual(normalize("It’s twenty-one"), ['it', 'is', 'twenty', 'one']);
});

test('tam doğru cümle 100 puan', () => {
  const r = scoreSentence('Hi! My name is Leo.', 'hi my name is leo');
  assert.equal(r.score, 100);
  assert.ok(r.words.every((w) => w.status === 'ok'));
});

test('kısaltma ile söylenen cümle de doğru sayılır', () => {
  assert.equal(scoreSentence('I am fifteen years old.', "I'm 15 years old").score, 100);
});

test('yanlış kelime işaretlenir', () => {
  const r = scoreSentence('I play football every day.', 'I play basketball every day');
  const bad = r.words.find((w) => w.text === 'football');
  assert.equal(bad.status, 'wrong');
  assert.equal(bad.heard, 'basketball');
  assert.ok(r.score < 90 && r.score > 60, String(r.score));
});

test('eksik kelime işaretlenir', () => {
  const r = scoreSentence('Where is the train station?', 'where is train station');
  assert.equal(r.words.find((w) => w.text === 'the').status, 'missing');
});

test('yakın kelime (telaffuz hatası) "near" olur', () => {
  const r = scoreSentence('I like this series.', 'I like this serie');
  assert.equal(r.words.find((w) => w.text === 'series.').status, 'near');
});

test('tam doğru cümle, düşük güvenle de 100', () => {
  assert.equal(scoreSentence('I love music.', 'I love music', 'en', 0.6).score, 100);
});

test('boş tanıma 0 puan', () => {
  assert.equal(scoreSentence('Hello there', '').score, 0);
});

test('yıldızlı kalıp serbest kelimeyi kabul eder', () => {
  const r = bestScore(['My name is *.', "I'm *."], [{ transcript: 'my name is Deniz Kaya' }]);
  assert.equal(r.score, 100);
  const r2 = bestScore(['My name is *.'], [{ transcript: 'my name is' }]);
  assert.ok(r2.score < 100);
});

test('en iyi alternatif seçilir', () => {
  const r = bestScore(['I love music.'], [{ transcript: 'I love magic' }, { transcript: 'I love music' }]);
  assert.equal(r.score, 100);
});

test('SRS: bildim → kutu artar, bilmedim → bugün tekrar', () => {
  const d = '2026-12-13';
  let c = newCard('x', d);
  c = review(c, 'good', d);
  assert.equal(c.box, 1);
  assert.equal(c.due, addDays(d, 1));
  c = review(c, 'good', c.due);
  assert.equal(c.box, 2);
  c = review(c, 'again', c.due);
  assert.equal(c.box, 0);
  assert.equal(dueCards({ x: c }, c.due).length, 1);
});

test('seri: ardışık günler artar, boşlukta sıfırlanır, dondurma korur', () => {
  let s = {};
  s = applyStreak(s, '2026-12-01').streak;
  s = applyStreak(s, '2026-12-02').streak;
  assert.equal(s.count, 2);
  assert.equal(applyStreak(s, '2026-12-02').changed, false);
  s = applyStreak(s, '2026-12-05').streak;
  assert.equal(s.count, 1);
  // 7 gün → 1 dondurma
  let t = {};
  for (let i = 0; i < 7; i++) t = applyStreak(t, addDays('2026-12-01', i)).streak;
  assert.equal(t.freezes, 1);
  assert.equal(currentStreak(t, addDays('2026-12-07', 2)), 7);
  const r = applyStreak(t, addDays('2026-12-07', 2));
  assert.equal(r.usedFreeze, true);
  assert.equal(r.streak.count, 8);
  assert.equal(currentStreak(t, addDays('2026-12-07', 5)), 0);
});

test('seviye hesabı', () => {
  assert.equal(levelFromXp(0), 1);
  assert.equal(levelFromXp(99), 1);
  assert.equal(levelFromXp(100), 2);
  assert.equal(levelFromXp(300), 3);
});

test('rozetler yalnızca bir kez verilir', () => {
  const ctx = { have: {}, tasksDone: 1, streakBest: 3, weekDays: 1, learned: 0, perfectSpeak: 0, speakCount: 0, dialogs: 0, unitsPassed: 0, levelsDone: 0, langsStarted: 1 };
  assert.deepEqual(checkBadges(ctx), ['first_task', 'streak3']);
  assert.deepEqual(checkBadges({ ...ctx, have: { first_task: 'x', streak3: 'x' } }), []);
});

test('hafta pazartesi başlar', () => {
  assert.equal(weekStart('2026-12-13'), '2026-12-07'); // Pazar → önceki Pazartesi
});
