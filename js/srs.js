// Aralıklı tekrar (Leitner kutuları). Kutu arttıkça kart daha seyrek gelir.
import { addDays } from './dates.js';

export const INTERVALS = [0, 1, 2, 4, 7, 15, 30, 60]; // kutu -> gün
export const LEARNED_BOX = 3;

export function newCard(id, day) {
  return { id, box: 0, due: day, reps: 0, lapses: 0 };
}

// grade: 'again' (bilmedim) | 'hard' (zor) | 'good' (bildim)
export function review(card, grade, day) {
  const c = { ...card, reps: card.reps + 1 };
  if (grade === 'again') {
    c.box = Math.max(0, c.box - 2);
    c.lapses += 1;
    c.due = day; // bugün tekrar sorulur
  } else if (grade === 'hard') {
    c.box = Math.max(1, c.box);
    c.due = addDays(day, Math.max(1, Math.floor(INTERVALS[c.box] / 2)));
  } else {
    c.box = Math.min(INTERVALS.length - 1, c.box + 1);
    c.due = addDays(day, INTERVALS[c.box]);
  }
  return c;
}

export function isDue(card, day) {
  return card.due <= day;
}

export function dueCards(cards, day) {
  return Object.values(cards)
    .filter((c) => c.reps > 0 && isDue(c, day))
    .sort((a, b) => (a.due < b.due ? -1 : a.due > b.due ? 1 : a.box - b.box));
}

export function learnedCount(cards) {
  return Object.values(cards).filter((c) => c.box >= LEARNED_BOX).length;
}
