// İçerik doğrulayıcı: yeni dil/ünite eklerken `npm run check` ile çalıştır.
import { readFileSync, existsSync } from 'node:fs';
import { bestScore } from '../js/scoring.js';

const root = new URL('../content/', import.meta.url);
const read = (p) => JSON.parse(readFileSync(new URL(p, root), 'utf8'));
const errors = [];
const err = (where, msg) => errors.push(`${where}: ${msg}`);

const { languages, topics } = read('languages.json');
const topicIds = new Set(topics.map((t) => t.id));

function checkQ(where, q, { needSay = false } = {}) {
  if (!q.q && q.type !== 'speak') err(where, 'soru metni yok');
  if (q.type === 'speak') { if (!q.say) err(where, 'speak için say gerekli'); return; }
  if (!Array.isArray(q.options) || q.options.length < 2) err(where, 'en az 2 seçenek olmalı');
  if (!(q.a >= 0 && q.a < q.options.length)) err(where, `doğru cevap indeksi geçersiz: ${q.a}`);
  if (needSay && !q.say) err(where, 'listen için say gerekli');
}

let unitCount = 0;
for (const lang of languages) {
  const course = read(`${lang.code}/course.json`);
  if (course.lang !== lang.code) err(lang.code, 'course.lang uyuşmuyor');
  for (const level of course.levels) {
    for (const uid of level.units) {
      const path = `${lang.code}/units/${uid}.json`;
      if (!existsSync(new URL(path, root))) { err(path, 'dosya yok'); continue; }
      const u = read(path);
      unitCount++;
      const w = `${lang.code}/${uid}`;
      if (u.id !== uid) err(w, 'id dosya adıyla aynı olmalı');
      if (u.level !== level.id) err(w, 'level uyuşmuyor');
      const vids = new Set();
      for (const v of u.vocab) {
        if (!v.id || !v.t || !v.tr) err(w, `eksik kelime alanı ${JSON.stringify(v)}`);
        if (vids.has(v.id)) err(w, `tekrar eden kelime id ${v.id}`);
        vids.add(v.id);
      }
      if (!u.dialogues?.length) err(w, 'diyalog yok');
      for (const d of u.dialogues) {
        if (!topicIds.has(d.topic)) err(`${w}/${d.id}`, `bilinmeyen konu ${d.topic}`);
        for (const l of d.lines) if (!d.speakers[l[0]]) err(`${w}/${d.id}`, `bilinmeyen konuşmacı ${l[0]}`);
        d.questions.forEach((q, i) => checkQ(`${w}/${d.id}/q${i}`, q));
      }
      if (u.reading) {
        if (!topicIds.has(u.reading.topic)) err(`${w}/reading`, 'bilinmeyen konu');
        u.reading.questions.forEach((q, i) => checkQ(`${w}/reading/q${i}`, q));
      }
      for (const [i, r] of (u.roleplay || []).entries()) {
        const best = bestScore(r.answers, [{ transcript: r.model }], lang.code);
        if (best.score < 80) err(`${w}/roleplay${i}`, `örnek cevap kabul edilen cevaplarla uyuşmuyor (${best.score})`);
      }
      u.test.forEach((q, i) => checkQ(`${w}/test${i}`, q, { needSay: q.type === 'listen' }));
    }
  }
}

if (errors.length) {
  console.error(`✗ ${errors.length} hata:\n` + errors.join('\n'));
  process.exit(1);
}
console.log(`✓ İçerik geçerli: ${languages.length} dil, ${unitCount} ünite`);
