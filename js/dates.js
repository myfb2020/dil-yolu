// Tarihler yerel saatle 'YYYY-MM-DD' metni olarak tutulur.
export function today(d = new Date()) {
  const y = d.getFullYear();
  const m = String(d.getMonth() + 1).padStart(2, '0');
  const day = String(d.getDate()).padStart(2, '0');
  return `${y}-${m}-${day}`;
}

export function parse(s) {
  const [y, m, d] = s.split('-').map(Number);
  return new Date(y, m - 1, d);
}

export function addDays(s, n) {
  const d = parse(s);
  d.setDate(d.getDate() + n);
  return today(d);
}

export function diffDays(a, b) {
  // b - a, gün olarak
  return Math.round((parse(b) - parse(a)) / 86400000);
}

// Pazartesi ile başlayan haftanın ilk günü
export function weekStart(s) {
  const d = parse(s);
  const dow = (d.getDay() + 6) % 7;
  d.setDate(d.getDate() - dow);
  return today(d);
}
