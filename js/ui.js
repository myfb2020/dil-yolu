// Küçük arayüz yardımcıları
export const $ = (sel, root = document) => root.querySelector(sel);
export const $$ = (sel, root = document) => [...root.querySelectorAll(sel)];

export function esc(s) {
  return String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
}

export function toast(msg, kind = '') {
  const t = document.createElement('div');
  t.className = `toast ${kind}`;
  t.textContent = msg;
  document.body.appendChild(t);
  requestAnimationFrame(() => t.classList.add('show'));
  setTimeout(() => { t.classList.remove('show'); setTimeout(() => t.remove(), 300); }, 1800);
}

export function confetti() {
  const box = document.createElement('div');
  box.className = 'confetti';
  const items = ['🎉', '⭐', '✨', '🔥', '💪', '🎈'];
  for (let i = 0; i < 24; i++) {
    const s = document.createElement('span');
    s.textContent = items[i % items.length];
    s.style.left = `${Math.random() * 100}%`;
    s.style.animationDelay = `${Math.random() * 0.4}s`;
    s.style.fontSize = `${18 + Math.random() * 18}px`;
    box.appendChild(s);
  }
  document.body.appendChild(box);
  setTimeout(() => box.remove(), 2200);
}

// Kısa ses efektleri (Web Audio). Dosya gerekmez.
let actx = null;
export function sfx(kind, enabled = true) {
  if (!enabled) return;
  try {
    actx = actx || new (window.AudioContext || window.webkitAudioContext)();
    const notes = { good: [660, 880], bad: [300, 220], done: [523, 659, 784, 1046] }[kind] || [440];
    notes.forEach((f, i) => {
      const o = actx.createOscillator();
      const g = actx.createGain();
      o.type = 'sine';
      o.frequency.value = f;
      const t0 = actx.currentTime + i * 0.09;
      g.gain.setValueAtTime(0.0001, t0);
      g.gain.exponentialRampToValueAtTime(0.15, t0 + 0.02);
      g.gain.exponentialRampToValueAtTime(0.0001, t0 + 0.18);
      o.connect(g).connect(actx.destination);
      o.start(t0);
      o.stop(t0 + 0.2);
    });
  } catch { /* yoksay */ }
}

// Puanlanmış kelimeleri renkli gösterir
export function wordsHTML(words) {
  return words.map((w) => {
    const text = w.text === '*' || w.text.startsWith('*') ? '…' : w.text;
    const title = w.status !== 'ok' && w.heard ? ` title="Duyulan: ${esc(w.heard)}"` : '';
    return `<span class="w ${w.status}"${title}>${esc(text)}</span>`;
  }).join(' ');
}

export function shuffle(arr, seed) {
  const a = arr.slice();
  let s = seed ?? Math.floor(Math.random() * 1e9);
  const rnd = () => { s = (s * 1103515245 + 12345) % 2147483648; return s / 2147483648; };
  for (let i = a.length - 1; i > 0; i--) {
    const j = Math.floor(rnd() * (i + 1));
    [a[i], a[j]] = [a[j], a[i]];
  }
  return a;
}

export function seedFrom(str) {
  let h = 0;
  for (const c of str) h = (h * 31 + c.charCodeAt(0)) >>> 0;
  return h;
}

export function splitSentences(text) {
  return text.match(/[^.!?]+[.!?]+(\s|$)|[^.!?]+$/g)?.map((s) => s.trim()).filter(Boolean) || [text];
}
