// Konuşma puanlama: hedef cümle ile tanınan metni kelime kelime hizalar.
// Saf fonksiyonlar — tarayıcı ve Node'da çalışır.

const EN_CONTRACTIONS = {
  "i'm": 'i am', "you're": 'you are', "we're": 'we are', "they're": 'they are',
  "he's": 'he is', "she's": 'she is', "it's": 'it is', "that's": 'that is',
  "what's": 'what is', "where's": 'where is', "there's": 'there is', "who's": 'who is',
  "how's": 'how is', "let's": 'let us', "i've": 'i have', "you've": 'you have',
  "we've": 'we have', "they've": 'they have', "i'll": 'i will', "you'll": 'you will',
  "we'll": 'we will', "they'll": 'they will', "he'll": 'he will', "she'll": 'she will',
  "it'll": 'it will', "i'd": 'i would', "you'd": 'you would', "can't": 'can not',
  "cannot": 'can not', "won't": 'will not', "gonna": 'going to', "wanna": 'want to',
};

const EN_NUMBERS = ['zero', 'one', 'two', 'three', 'four', 'five', 'six', 'seven', 'eight', 'nine',
  'ten', 'eleven', 'twelve', 'thirteen', 'fourteen', 'fifteen', 'sixteen', 'seventeen',
  'eighteen', 'nineteen', 'twenty'];
const EN_TENS = { 30: 'thirty', 40: 'forty', 50: 'fifty', 60: 'sixty', 70: 'seventy', 80: 'eighty', 90: 'ninety', 100: 'one hundred' };

function numberToWords(n, lang) {
  if (lang !== 'en') return String(n);
  if (n <= 20) return EN_NUMBERS[n];
  if (EN_TENS[n]) return EN_TENS[n];
  if (n < 100) {
    const t = Math.floor(n / 10) * 10;
    const tw = t === 20 ? 'twenty' : EN_TENS[t];
    return `${tw} ${EN_NUMBERS[n % 10]}`;
  }
  return String(n);
}

function stripAccents(s) {
  return s.normalize('NFD').replace(/[̀-ͯ]/g, '');
}

// Tek bir kelimeyi (görünen biçimiyle) normalize edilmiş parçalara çevirir.
export function normalizeWord(word, lang = 'en') {
  let w = word.toLowerCase().replace(/[’‘`´]/g, "'");
  w = w.replace(/[^\p{L}\p{N}'*\s-]/gu, ' ').replace(/-/g, ' ').trim();
  if (!w) return [];
  const out = [];
  for (let part of w.split(/\s+/)) {
    if (part === '*') { out.push('*'); continue; }
    if (lang === 'en') {
      if (EN_CONTRACTIONS[part]) { out.push(...EN_CONTRACTIONS[part].split(' ')); continue; }
      if (part.endsWith("n't")) { out.push(part.slice(0, -3), 'not'); continue; }
    }
    part = part.replace(/'/g, '');
    if (/^\d+$/.test(part)) { out.push(...numberToWords(Number(part), lang).split(' ')); continue; }
    if (part) out.push(stripAccents(part));
  }
  return out;
}

export function normalize(text, lang = 'en') {
  return text.split(/\s+/).flatMap((w) => normalizeWord(w, lang));
}

function levenshtein(a, b) {
  if (a === b) return 0;
  const m = a.length, n = b.length;
  if (!m) return n;
  if (!n) return m;
  let prev = Array.from({ length: n + 1 }, (_, j) => j);
  for (let i = 1; i <= m; i++) {
    const cur = [i];
    for (let j = 1; j <= n; j++) {
      cur[j] = Math.min(prev[j] + 1, cur[j - 1] + 1, prev[j - 1] + (a[i - 1] === b[j - 1] ? 0 : 1));
    }
    prev = cur;
  }
  return prev[n];
}

export function similarity(a, b) {
  const len = Math.max(a.length, b.length);
  return len ? 1 - levenshtein(a, b) / len : 1;
}

// Hedef kelime dizisi ile duyulan diziyi hizalar.
// Dönen: her hedef kelime için {status: ok|near|wrong|missing, heard}
// '*' hedef kelimesi bir veya daha fazla serbest kelimeyle eşleşir (ör. "my name is *").
export function align(target, heard) {
  const m = target.length, n = heard.length;
  const INF = 1e9;
  const dp = Array.from({ length: m + 1 }, () => new Array(n + 1).fill(INF));
  const bp = Array.from({ length: m + 1 }, () => new Array(n + 1).fill(null));
  dp[0][0] = 0;
  for (let j = 1; j <= n; j++) { dp[0][j] = j * 0.5; bp[0][j] = 'ins'; }
  for (let i = 1; i <= m; i++) {
    const t = target[i - 1];
    for (let j = 0; j <= n; j++) {
      // hedef kelime atlandı (söylenmedi)
      let best = dp[i - 1][j] + 1, how = 'del';
      if (j > 0) {
        const h = heard[j - 1];
        if (t === '*') {
          if (dp[i - 1][j - 1] < best) { best = dp[i - 1][j - 1]; how = 'star'; }
          // yıldız birden fazla kelimeyi yutar
          if (bp[i][j - 1] === 'star' || bp[i][j - 1] === 'starmore') {
            if (dp[i][j - 1] < best) { best = dp[i][j - 1]; how = 'starmore'; }
          }
        } else {
          const sim = similarity(t, h);
          const cost = t === h ? 0 : sim >= 0.7 ? 0.4 : 1;
          if (dp[i - 1][j - 1] + cost < best) { best = dp[i - 1][j - 1] + cost; how = 'sub'; }
        }
        // fazladan söylenen kelime
        if (dp[i][j - 1] + 0.5 < best) { best = dp[i][j - 1] + 0.5; how = 'ins'; }
      }
      dp[i][j] = best; bp[i][j] = how;
    }
  }
  // geri izleme
  const result = new Array(m);
  let extras = 0;
  let i = m, j = n;
  while (i > 0 || j > 0) {
    const how = bp[i][j];
    if (i > 0 && (how === 'del' || j === 0)) {
      result[i - 1] = { status: 'missing', heard: '' }; i--;
    } else if (how === 'ins' || i === 0) {
      extras++; j--;
    } else if (how === 'starmore') {
      j--;
    } else if (how === 'star') {
      result[i - 1] = { status: 'ok', heard: heard[j - 1] }; i--; j--;
    } else {
      const t = target[i - 1], h = heard[j - 1];
      const status = t === h ? 'ok' : similarity(t, h) >= 0.7 ? 'near' : 'wrong';
      result[i - 1] = { status, heard: h }; i--; j--;
    }
  }
  return { words: result, extras };
}

const RANK = { ok: 0, near: 1, wrong: 2, missing: 3 };

// Bir hedef cümleyi tanınan metinle puanlar.
// Dönen: {score 0-100, words:[{text, status, heard}], extras}
export function scoreSentence(targetText, heardText, lang = 'en', confidence = 0) {
  const display = targetText.split(/\s+/).filter(Boolean);
  const normTarget = [];
  const owner = [];
  display.forEach((w, idx) => {
    for (const p of normalizeWord(w, lang)) { normTarget.push(p); owner.push(idx); }
  });
  const heard = normalize(heardText || '', lang);
  const { words, extras } = align(normTarget, heard);
  const disp = display.map((text) => ({ text, status: 'ok', heard: '' }));
  const hasNorm = new Array(display.length).fill(false);
  words.forEach((r, k) => {
    const d = disp[owner[k]];
    hasNorm[owner[k]] = true;
    if (RANK[r.status] > RANK[d.status]) d.status = r.status;
    if (r.heard) d.heard = d.heard ? `${d.heard} ${r.heard}` : r.heard;
  });
  // noktalama gibi boş kalan kelimeler "ok" kalır
  let pts = 0;
  for (const r of words) pts += r.status === 'ok' ? 1 : r.status === 'near' ? 0.6 : 0;
  const total = Math.max(1, words.length);
  let acc = pts / total - Math.min(0.3, extras * 0.05);
  acc = Math.max(0, Math.min(1, acc));
  let score = acc;
  // Tüm kelimeler doğruysa tam puan; değilse tanıma güveni puanı biraz etkiler
  if (acc < 1 && confidence > 0 && confidence <= 1) score = acc * 0.85 + acc * confidence * 0.15;
  return { score: Math.round(score * 100), words: disp, extras };
}

// Birden fazla kabul edilebilir cevap ve birden fazla tanıma alternatifi arasından en iyisini seçer.
export function bestScore(targets, alternatives, lang = 'en') {
  let best = null;
  for (const t of targets) {
    for (const alt of alternatives) {
      const r = scoreSentence(t, alt.transcript, lang, alt.confidence || 0);
      r.target = t;
      r.heardText = alt.transcript;
      if (!best || r.score > best.score) best = r;
    }
  }
  return best || { score: 0, words: [], extras: 0, target: targets[0], heardText: '' };
}

export function scoreLabel(score) {
  if (score >= 90) return { text: 'Harika!', cls: 'great' };
  if (score >= 75) return { text: 'Çok iyi', cls: 'good' };
  if (score >= 55) return { text: 'Fena değil', cls: 'ok' };
  return { text: 'Tekrar dene', cls: 'low' };
}
