// Günlük görev akışı ve adımlar: kelime kartları, dinleme, konuşma, okuma, ünite testi.
import { ctx, persist, addXp, logListen, logSpeak, logCards, logTime, voiceTag, topicInfo, currentUnitId, unitOrder, evaluateBadges, speechMode, isUnlocked, levelComplete, langInfo } from './ctx.js';
import { langState, unitState, dayLog } from './store.js';
import { today } from './dates.js';
import { newCard, review, dueCards } from './srs.js';
import { XP, speakXp, applyStreak } from './game.js';
import { bestScore, scoreLabel } from './scoring.js';
import * as sp from './speech.js';
import { $, $$, esc, toast, confetti, sfx, wordsHTML, shuffle, seedFrom, splitSentences } from './ui.js';

const S = () => ctx.S;
const sfxOn = () => S().settings.sfx !== false;

// ------------------------------------------------------------------
// Görev oluşturma
// ------------------------------------------------------------------
function cardKey(uid, vid) {
  return `${uid}:${vid}`;
}

export function findCard(code, key) {
  const [uid, vid] = key.split(':');
  const unit = ctx.courses[code]?.byId[uid];
  const v = unit?.vocab.find((x) => x.id === vid);
  return v ? { v, unit } : null;
}

function pickCards(code, maxDue, maxNew) {
  const ls = langState(S(), code);
  const day = today();
  const due = dueCards(ls.cards, day).map((c) => c.id).filter((k) => findCard(code, k)).slice(0, maxDue);
  const fresh = [];
  const order = unitOrder(code).filter((u) => isUnlocked(code, u));
  const cur = currentUnitId(code);
  // önce mevcut ünite, sonra açık olan önceki üniteler
  const unitsFirst = [cur, ...order.filter((u) => u !== cur)];
  for (const uid of unitsFirst) {
    const unit = ctx.courses[code].byId[uid];
    for (const v of unit.vocab) {
      const k = cardKey(uid, v.id);
      if (!ls.cards[k] && fresh.length < maxNew) fresh.push(k);
    }
    if (fresh.length >= maxNew) break;
  }
  return { due, fresh };
}

function preferTopics(list) {
  const pref = S().profile.interests || [];
  return list.slice().sort((a, b) => (pref.includes(b.topic) ? 1 : 0) - (pref.includes(a.topic) ? 1 : 0));
}

function pickDialogue(code, uid, exclude = []) {
  const unit = ctx.courses[code].byId[uid];
  const us = unitState(S(), code, uid);
  const notDone = preferTopics(unit.dialogues.filter((d) => !us.dialogs.includes(d.id) && !exclude.includes(d.id)));
  if (notDone.length) return notDone[0];
  const rest = preferTopics(unit.dialogues.filter((d) => !exclude.includes(d.id)));
  return rest.length ? shuffle(rest, seedFrom(today()))[0] : null;
}

function shadowLines(d, n = 3) {
  const idx = d.lines.map((l, i) => ({ i, len: l[1].split(' ').length })).filter((x) => x.len >= 3 && x.len <= 14);
  const chosen = shuffle(idx.length ? idx : d.lines.map((_, i) => ({ i })), seedFrom(today() + d.id)).slice(0, n);
  return chosen.map((x) => x.i).sort((a, b) => a - b);
}

export function buildDailyTask() {
  const code = S().profile.activeLang;
  const uid = currentUnitId(code);
  const unit = ctx.courses[code].byId[uid];
  const us = unitState(S(), code, uid);
  const steps = [];
  const { due, fresh } = pickCards(code, 12, S().settings.newCardsPerDay || 6);
  if (due.length + fresh.length) steps.push({ type: 'cards', lang: code, ids: [...due, ...fresh], fresh });

  const second = S().profile.secondLang;
  if (second && second !== code && ctx.courses[second]?.units.length) {
    const c2 = pickCards(second, 4, 3);
    if (c2.due.length + c2.fresh.length) steps.push({ type: 'cards', lang: second, ids: [...c2.due, ...c2.fresh], fresh: c2.fresh, mini: true });
  }

  const d1 = pickDialogue(code, uid);
  if (d1) steps.push({ type: 'listen', lang: code, uid, did: d1.id });
  const rp = (unit.roleplay || []).map((_, i) => i);
  const rpPick = shuffle(rp, seedFrom(today() + uid)).slice(0, 2);
  if (d1) steps.push({ type: 'speak', lang: code, uid, did: d1.id, lines: shadowLines(d1), roleplay: rpPick });

  if (unit.reading && !us.reading) steps.push({ type: 'read', lang: code, uid });
  else {
    const d2 = pickDialogue(code, uid, d1 ? [d1.id] : []);
    if (d2) steps.push({ type: 'listen', lang: code, uid, did: d2.id });
  }
  steps.push({ type: 'done' });
  return { kind: 'daily', date: today(), lang: code, uid, steps, i: 0, xp: 0, res: { lc: 0, lt: 0, speak: [], cards: 0 } };
}

export function todaysTask() {
  const t = S().task;
  if (t && t.date === today()) return t;
  return null;
}

export function taskDoneToday() {
  return (dayLog(S(), today()).tasks || 0) > 0;
}

// ------------------------------------------------------------------
// Akış yürütücü
// ------------------------------------------------------------------
const STEP_META = {
  cards: { icon: '🃏', name: 'Kelime kartları' },
  listen: { icon: '🎧', name: 'Dinleme' },
  speak: { icon: '🎤', name: 'Konuşma' },
  read: { icon: '📖', name: 'Okuma' },
  test: { icon: '📝', name: 'Ünite testi' },
  done: { icon: '🏁', name: 'Bitti' },
};
export { STEP_META };

let alive = 0; // aktif akış belirteci (çıkışta sesleri susturmak için)

export function runFlow(root, flow, { onExit }) {
  const token = ++alive;
  const isAlive = () => token === alive;
  let stepStart = Date.now();

  const exit = () => {
    alive++;
    sp.stopSpeaking();
    sp.releaseAudio();
    logTime((Date.now() - stepStart) / 1000);
    persist();
    onExit();
  };

  function render() {
    if (!isAlive()) return;
    const step = flow.steps[flow.i];
    const total = flow.steps.filter((s) => s.type !== 'done').length;
    const pct = Math.round((Math.min(flow.i, total) / total) * 100);
    root.innerHTML = `
      <div class="flow">
        <div class="flow-top">
          <button class="icon-btn" data-x aria-label="Kapat">✕</button>
          <div class="bar"><div style="width:${pct}%"></div></div>
          <div class="xp-chip">⭐ ${flow.xp}</div>
        </div>
        <div class="flow-body"></div>
      </div>`;
    $('[data-x]', root).onclick = () => {
      if (step.type === 'done' || confirm('Çıkmak istiyor musun? İlerlemen kaydedildi, sonra devam edebilirsin.')) {
        exit();
      }
    };
    const body = $('.flow-body', root);
    const next = () => {
      if (!isAlive()) return;
      sp.stopSpeaking();
      sp.releaseAudio();
      logTime((Date.now() - stepStart) / 1000);
      stepStart = Date.now();
      flow.i++;
      if (flow.kind === 'daily') S().task = flow;
      persist();
      render();
      window.scrollTo(0, 0);
    };
    const fn = { cards: stepCards, listen: stepListen, speak: stepSpeak, read: stepRead, test: stepTest, done: stepDone }[step.type];
    fn(body, step, flow, next, { isAlive, exit });
  }

  if (flow.kind === 'daily') S().task = flow;
  render();
}

// ------------------------------------------------------------------
// Konuşma bileşeni (tanıma veya kaydet-karşılaştır)
// ------------------------------------------------------------------
function mountSpeak(el, { targets, lang, modelText, onResult }) {
  const tag = voiceTag(lang);
  let best = null;

  function draw() {
    sp.releaseAudio();
    const mode = speechMode(sp.sttSupported());
    el.innerHTML = `
      <div class="speak">
        <button class="mic" data-mic aria-label="Konuş">🎤</button>
        <div class="speak-status">${mode === 'stt' ? 'Mikrofona dokun ve söyle' : 'Kayda başlamak için dokun'}</div>
        <div class="speak-result"></div>
      </div>`;
    const mic = $('[data-mic]', el);
    const status = $('.speak-status', el);
    const out = $('.speak-result', el);
    if (mode === 'stt') {
      mic.onclick = async () => {
        if (mic.classList.contains('on')) { sp.stopListening(); return; }
        mic.classList.add('on');
        status.textContent = 'Dinliyorum… konuş 🗣️';
        try {
          const { alternatives } = await sp.listen(tag);
          const r = bestScore(targets, alternatives, lang);
          const lab = scoreLabel(r.score);
          if (!best || r.score > best.score) best = r;
          out.innerHTML = `
            <div class="score ${lab.cls}"><b>${r.score}</b><span>${lab.text}</span></div>
            <div class="words">${wordsHTML(r.words)}</div>
            <div class="heard">Duyulan: “${esc(r.heardText)}”</div>
            ${r.score < 90 ? '<div class="hint">Kırmızı ve turuncu kelimelere dikkat. Örneği yavaş dinleyip tekrar dene.</div>' : ''}`;
          sfx(r.score >= 75 ? 'good' : 'bad', sfxOn());
          status.textContent = 'Tekrar denemek için yine dokun';
          onResult(r.score, false, r);
        } catch (e) {
          if (e.code === 'aborted') status.textContent = 'Durduruldu. Tekrar denemek için dokun.';
          else if (e.code === 'no-speech') status.textContent = 'Sesini duyamadım. Tekrar dokun ve biraz daha yüksek sesle söyle.';
          else if (e.code === 'network') status.textContent = 'Konuşma tanıma için internet gerekli.';
          else if (sp.isFatalSttError(e.code)) {
            ctx.sttBroken = true;
            toast('Konuşma tanıma bu modda çalışmadı → kayıt moduna geçildi', 'bad');
            draw();
            const n = document.createElement('div');
            n.className = 'notice';
            n.innerHTML = sp.isIOS() && sp.isStandalone()
              ? 'iPhone ana ekran modunda konuşma tanıma bazen kapalıdır. Puanlı konuşma için uygulamayı <b>Safari’de</b> aç. Şimdilik kendini kaydedip örnekle karşılaştırabilirsin.'
              : 'Mikrofon / konuşma tanıma izni yok. Ayarlar’dan izin verebilirsin. Şimdilik kendini kaydedip örnekle karşılaştırabilirsin.';
            el.prepend(n);
          } else status.textContent = `Bir sorun oldu (${e.code}). Tekrar dene.`;
        } finally {
          mic.classList.remove('on');
        }
      };
    } else {
      mic.onclick = async () => {
        if (mic.classList.contains('on')) { mic._stop?.(); return; }
        if (!sp.recorderSupported()) { status.textContent = 'Bu tarayıcı ses kaydını desteklemiyor.'; return; }
        mic.classList.add('on');
        status.textContent = 'Kaydediyorum… bitince tekrar dokun';
        try {
          const url = await sp.record(7000, (stop) => { mic._stop = stop; });
          mic.classList.remove('on');
          status.textContent = 'Kendi sesini örnekle karşılaştır:';
          out.innerHTML = `
            <div class="row">
              <button class="btn ghost" data-mine>▶ Benim sesim</button>
              <button class="btn ghost" data-model>🔊 Örnek</button>
            </div>
            <div class="self-rate">
              <p>Nasıldı?</p>
              <button class="btn small" data-rate="90">😎 Aynısı gibi</button>
              <button class="btn small" data-rate="70">🙂 Yakın</button>
              <button class="btn small ghost" data-rate="0">🔁 Tekrar</button>
            </div>`;
          const audio = new Audio(url);
          $('[data-mine]', out).onclick = () => { audio.currentTime = 0; audio.play(); };
          $('[data-model]', out).onclick = () => sp.speak(modelText, { lang: tag, rate: S().settings.slowRate });
          $$('[data-rate]', out).forEach((b) => {
            b.onclick = () => {
              const v = Number(b.dataset.rate);
              if (!v) { out.innerHTML = ''; status.textContent = 'Tekrar kaydetmek için dokun'; return; }
              if (!best || v > best.score) best = { score: v };
              out.innerHTML = `<div class="score ${v >= 90 ? 'great' : 'ok'}"><b>✓</b><span>Kaydedildi (kendi değerlendirmen)</span></div>`;
              onResult(v, true);
            };
          });
        } catch (e) {
          mic.classList.remove('on');
          status.textContent = 'Mikrofona erişilemedi. Ayarlar > Safari > Mikrofon iznini kontrol et.';
        }
      };
    }
  }
  draw();
  return { best: () => best };
}

// ------------------------------------------------------------------
// Adım: kelime kartları
// ------------------------------------------------------------------
function stepCards(el, step, flow, next) {
  const code = step.lang;
  const ls = langState(S(), code);
  const tag = voiceTag(code);
  const queue = step.ids.filter((k) => findCard(code, k));
  const again = new Set();
  let shown = 0;
  if (!queue.length) return next();

  function show() {
    if (!queue.length) {
      logCards(code, shown);
      flow.res.cards += shown;
      evaluateBadges();
      return next();
    }
    const key = queue[0];
    const { v } = findCard(code, key);
    const isNew = !ls.cards[key];
    el.innerHTML = `
      <div class="step-head">${step.mini ? `${langInfo(code).flag} Mini tekrar · ${langInfo(code).name}` : '🃏 Kelime kartları'} <span class="muted">· ${queue.length} kaldı</span></div>
      <div class="card flash">
        <span class="tag ${isNew ? 'new' : ''}">${isNew ? 'Yeni' : 'Tekrar'}</span>
        <div class="flash-front">${esc(v.t)}</div>
        <button class="icon-btn big" data-say>🔊</button>
        <div class="flash-back hidden">
          <div class="flash-tr">${esc(v.tr)}</div>
          ${v.ex ? `<div class="flash-ex"><button class="icon-btn" data-ex>🔊</button> ${esc(v.ex)}</div>` : ''}
          <div class="say-it"><div class="muted small">Sesli söyle (isteğe bağlı):</div><div data-speak></div></div>
        </div>
      </div>
      <div class="actions" data-front>
        <button class="btn primary wide" data-flip>Anlamını göster</button>
      </div>
      <div class="actions hidden" data-grade>
        <button class="btn bad" data-g="again">Bilmedim</button>
        <button class="btn mid" data-g="hard">Zor</button>
        <button class="btn good" data-g="good">Bildim</button>
      </div>`;
    const say = () => sp.speak(v.t.replace(/…/g, ''), { lang: tag, rate: S().settings.normalRate });
    say();
    $('[data-say]', el).onclick = say;
    $('[data-ex]', el)?.addEventListener('click', () => sp.speak(v.ex, { lang: tag }));
    $('[data-flip]', el).onclick = () => {
      $('.flash-back', el).classList.remove('hidden');
      $('[data-front]', el).classList.add('hidden');
      $('[data-grade]', el).classList.remove('hidden');
      const target = v.t.split('/')[0].replace(/…/g, '').trim();
      mountSpeak($('[data-speak]', el), { targets: [target], lang: code, modelText: target, onResult: () => {} });
    };
    $$('[data-g]', el).forEach((b) => {
      b.onclick = () => {
        const g = b.dataset.g;
        const card = ls.cards[key] || newCard(key, today());
        ls.cards[key] = review(card, g, today());
        queue.shift();
        if (g === 'again' && !again.has(key)) { again.add(key); queue.push(key); }
        else shown++;
        if (g === 'good') { addXp(XP.cardGood, flow); sfx('good', sfxOn()); }
        if (g === 'hard') addXp(XP.cardHard, flow);
        persist();
        $('.xp-chip')?.replaceChildren(document.createTextNode(`⭐ ${flow.xp}`));
        show();
      };
    });
  }
  show();
}

// ------------------------------------------------------------------
// Sorular (dinleme, okuma, test için ortak)
// ------------------------------------------------------------------
function runQuestions(el, questions, { title, onReplay, onDone, flow }) {
  let i = 0, correct = 0;
  function show() {
    if (i >= questions.length) return onDone(correct, questions.length);
    const q = questions[i];
    el.innerHTML = `
      <div class="step-head">${title} <span class="muted">· Soru ${i + 1}/${questions.length}</span></div>
      <div class="card">
        <div class="q">${esc(q.q)}</div>
        <div class="opts">${q.options.map((o, k) => `<button class="opt" data-k="${k}">${esc(o)}</button>`).join('')}</div>
        <div class="feedback"></div>
      </div>
      ${onReplay ? '<div class="actions"><button class="btn ghost" data-replay>🔁 Tekrar dinle</button><button class="btn ghost" data-slow>🐢 Yavaş</button></div>' : ''}`;
    if (onReplay) {
      $('[data-replay]', el).onclick = () => onReplay(false);
      $('[data-slow]', el).onclick = () => onReplay(true);
    }
    $$('.opt', el).forEach((b) => {
      b.onclick = () => {
        if (el.querySelector('.opt.locked')) return;
        $$('.opt', el).forEach((x) => x.classList.add('locked'));
        const k = Number(b.dataset.k);
        const ok = k === q.a;
        b.classList.add(ok ? 'right' : 'wrong');
        $$('.opt', el)[q.a].classList.add('right');
        if (ok) { correct++; addXp(XP.question, flow); }
        sfx(ok ? 'good' : 'bad', sfxOn());
        const fb = $('.feedback', el);
        fb.innerHTML = `<div class="${ok ? 'ok-msg' : 'bad-msg'}">${ok ? 'Doğru! 🎉' : 'Olmadı — doğru cevap yeşil.'}</div>
          <button class="btn primary wide" data-next>Devam</button>`;
        $('[data-next]', fb).onclick = () => { i++; show(); };
      };
    });
  }
  show();
}

// ------------------------------------------------------------------
// Diyalog oynatıcı
// ------------------------------------------------------------------
async function playDialogue(d, lang, rate, isAlive, onLine) {
  const tag = voiceTag(lang);
  const order = Object.keys(d.speakers);
  for (let i = 0; i < d.lines.length; i++) {
    if (!isAlive()) return;
    onLine?.(i);
    const [who, text] = d.lines[i];
    await sp.speak(text, { lang: tag, rate, speaker: order.indexOf(who) });
    await new Promise((r) => setTimeout(r, 250));
  }
  onLine?.(-1);
}

function transcriptHTML(d, showTr) {
  return `<div class="transcript">${d.lines.map(([who, text, tr], i) => `
    <div class="line ${Object.keys(d.speakers).indexOf(who) === 1 ? 'b' : 'a'}" data-line="${i}">
      <div class="who">${esc(d.speakers[who])}</div>
      <div class="bubble"><span>${esc(text)}</span>${showTr && tr ? `<small>${esc(tr)}</small>` : ''}</div>
    </div>`).join('')}</div>`;
}

// ------------------------------------------------------------------
// Adım: dinleme
// ------------------------------------------------------------------
function stepListen(el, step, flow, next, { isAlive }) {
  const code = step.lang;
  const unit = ctx.courses[code].byId[step.uid];
  const d = unit.dialogues.find((x) => x.id === step.did);
  const topic = topicInfo(d.topic);
  let plays = 0;
  let playing = false;

  const play = async (slow) => {
    if (playing) { sp.stopSpeaking(); playing = false; return; }
    playing = true;
    plays++;
    const btns = $$('[data-play]', el);
    btns.forEach((b) => b.classList.add('dim'));
    await playDialogue(d, code, slow ? S().settings.slowRate : S().settings.normalRate, () => isAlive() && playing, (i) => {
      $$('.line', el).forEach((l) => l.classList.toggle('speaking', Number(l.dataset.line) === i));
      const who = $('.now-speaking', el);
      if (who) who.textContent = i >= 0 ? `🗣️ ${d.speakers[d.lines[i][0]]}` : '';
    });
    playing = false;
    btns.forEach((b) => b.classList.remove('dim'));
    const go = $('[data-go]', el);
    if (go) go.disabled = false;
  };

  function intro() {
    el.innerHTML = `
      <div class="step-head">🎧 Dinleme</div>
      <div class="card">
        <div class="topic-pill">${topic.icon} ${esc(topic.name)}</div>
        <h2>${esc(d.title)}</h2>
        <p class="muted">Konuşanlar: ${Object.values(d.speakers).map(esc).join(' & ')}</p>
        <p>Önce metni görmeden dinle. Anlamazsan yavaş dinle — sorun değil!</p>
        <div class="now-speaking"></div>
        <div class="play-row">
          <button class="btn big-play" data-play="slow">🐢<span>Yavaş</span></button>
          <button class="btn big-play" data-play="normal">▶<span>Normal</span></button>
        </div>
      </div>
      <div class="actions"><button class="btn primary wide" data-go disabled>Sorulara geç</button></div>`;
    $('[data-play="slow"]', el).onclick = () => play(true);
    $('[data-play="normal"]', el).onclick = () => play(false);
    $('[data-go]', el).onclick = () => { sp.stopSpeaking(); playing = false; questions(); };
  }

  function questions() {
    runQuestions(el, d.questions, {
      title: '🎧 Dinleme',
      flow,
      onReplay: (slow) => playDialogue(d, code, slow ? S().settings.slowRate : S().settings.normalRate, isAlive),
      onDone: (c, t) => {
        flow.res.lc += c;
        flow.res.lt += t;
        logListen(code, c, t);
        const us = unitState(S(), code, step.uid);
        if (!us.dialogs.includes(d.id)) us.dialogs.push(d.id);
        S().stats.dialogs += 1;
        persist();
        showTranscript(c, t);
      },
    });
  }

  function showTranscript(c, t) {
    el.innerHTML = `
      <div class="step-head">🎧 Dinleme · ${c}/${t} doğru</div>
      <div class="card">
        <p>Şimdi metinle birlikte dinle. Bir satıra dokunursan o satırı tekrar duyarsın.</p>
        <div class="play-row">
          <button class="btn ghost" data-play="slow">🐢 Yavaş</button>
          <button class="btn ghost" data-play="normal">▶ Normal</button>
          <button class="btn ghost" data-tr>🇹🇷 Çeviri</button>
        </div>
        <div data-tx>${transcriptHTML(d, false)}</div>
      </div>
      <div class="actions"><button class="btn primary wide" data-next>Devam</button></div>`;
    let tr = false;
    const bindLines = () => $$('.line', el).forEach((l) => {
      l.onclick = () => {
        const [who, text] = d.lines[Number(l.dataset.line)];
        sp.speak(text, { lang: voiceTag(code), rate: S().settings.slowRate, speaker: Object.keys(d.speakers).indexOf(who) });
      };
    });
    bindLines();
    $('[data-tr]', el).onclick = () => { tr = !tr; $('[data-tx]', el).innerHTML = transcriptHTML(d, tr); bindLines(); };
    $('[data-play="slow"]', el).onclick = () => play(true);
    $('[data-play="normal"]', el).onclick = () => play(false);
    $('[data-next]', el).onclick = next;
  }

  intro();
}

// ------------------------------------------------------------------
// Adım: konuşma (gölge tekrar + rol yapma)
// ------------------------------------------------------------------
function stepSpeak(el, step, flow, next) {
  const code = step.lang;
  const tag = voiceTag(code);
  const unit = ctx.courses[code].byId[step.uid];
  const d = unit.dialogues.find((x) => x.id === step.did);
  const items = [
    ...(step.lines || []).map((i) => ({ kind: 'shadow', text: d.lines[i][1], tr: d.lines[i][2], speaker: Object.keys(d.speakers).indexOf(d.lines[i][0]) })),
    ...(step.roleplay || []).map((i) => ({ kind: 'role', ...unit.roleplay[i] })).filter((x) => x.ask),
    ...(step.items || []),
  ];
  let i = 0;
  if (!items.length) return next();

  function show() {
    if (i >= items.length) return next();
    const it = items[i];
    let best = null;
    if (it.kind === 'shadow') {
      el.innerHTML = `
        <div class="step-head">🎤 Dinle ve tekrar et <span class="muted">· ${i + 1}/${items.length}</span></div>
        <div class="card">
          <div class="target">${esc(it.text)}</div>
          ${S().settings.showTranslation && it.tr ? `<div class="muted">${esc(it.tr)}</div>` : ''}
          <div class="play-row">
            <button class="btn ghost" data-n>🔊 Dinle</button>
            <button class="btn ghost" data-s>🐢 Yavaş</button>
          </div>
          <div data-speak></div>
        </div>`;
      const say = (slow) => sp.speak(it.text, { lang: tag, rate: slow ? S().settings.slowRate : S().settings.normalRate, speaker: it.speaker || 0 });
      $('[data-n]', el).onclick = () => say(false);
      $('[data-s]', el).onclick = () => say(true);
      say(false);
    } else {
      el.innerHTML = `
        <div class="step-head">🎭 Rol yap <span class="muted">· ${i + 1}/${items.length}</span></div>
        <div class="card">
          <div class="role-ask"><button class="icon-btn" data-ask>🔊</button> <span>${esc(it.ask)}</span></div>
          <div class="role-task">👉 ${esc(it.tr)}</div>
          <details class="model"><summary>Örnek cevabı göster</summary><div><button class="icon-btn" data-model>🔊</button> ${esc(it.model)}</div></details>
          <div data-speak></div>
        </div>`;
      const ask = () => sp.speak(it.ask, { lang: tag, speaker: 1 });
      $('[data-ask]', el).onclick = ask;
      $('[data-model]', el).onclick = () => sp.speak(it.model, { lang: tag, rate: S().settings.slowRate });
      ask();
    }
    const targets = it.kind === 'shadow' ? [it.text] : it.answers;
    const nav = document.createElement('div');
    nav.className = 'actions';
    nav.innerHTML = '<button class="btn ghost" data-skip>Geç</button><button class="btn primary" data-next disabled>Devam</button>';
    el.appendChild(nav);
    mountSpeak($('[data-speak]', el), {
      targets,
      lang: code,
      modelText: it.kind === 'shadow' ? it.text : it.model,
      onResult: (score, self) => {
        if (!best || score > best.score) best = { score, self };
        $('[data-next]', el).disabled = false;
      },
    });
    $('[data-skip]', el).onclick = () => { i++; show(); };
    $('[data-next]', el).onclick = () => {
      if (best) {
        logSpeak(code, best.score, best.self);
        flow.res.speak.push(best.score);
        addXp(speakXp(best.score), flow);
        persist();
      }
      i++;
      show();
    };
  }
  show();
}

// ------------------------------------------------------------------
// Adım: okuma
// ------------------------------------------------------------------
function stepRead(el, step, flow, next) {
  const code = step.lang;
  const unit = ctx.courses[code].byId[step.uid];
  const r = unit.reading;
  const tag = voiceTag(code);
  const sentences = splitSentences(r.text);
  const topic = topicInfo(r.topic);
  el.innerHTML = `
    <div class="step-head">📖 Okuma</div>
    <div class="card">
      <div class="topic-pill">${topic.icon} ${esc(topic.name)}</div>
      <h2>${esc(r.title)}</h2>
      <p class="muted small">Bir cümleye dokun, sesli dinle.</p>
      <div class="reading">${sentences.map((s, i) => `<span class="sent" data-s="${i}">${esc(s)}</span>`).join(' ')}</div>
      <div class="play-row"><button class="btn ghost" data-all>🔊 Hepsini dinle</button></div>
    </div>
    <div class="actions"><button class="btn primary wide" data-q>Sorulara geç</button></div>`;
  $$('.sent', el).forEach((s) => {
    s.onclick = () => {
      $$('.sent', el).forEach((x) => x.classList.remove('speaking'));
      s.classList.add('speaking');
      sp.speak(sentences[Number(s.dataset.s)], { lang: tag, rate: S().settings.slowRate });
    };
  });
  $('[data-all]', el).onclick = () => sp.speak(r.text, { lang: tag, rate: S().settings.normalRate });
  $('[data-q]', el).onclick = () => {
    sp.stopSpeaking();
    runQuestions(el, r.questions, {
      title: '📖 Okuma',
      flow,
      onDone: (c, t) => {
        unitState(S(), code, step.uid).reading = true;
        flow.res.rc = (flow.res.rc || 0) + c;
        flow.res.rt = (flow.res.rt || 0) + t;
        persist();
        next();
      },
    });
  };
}

// ------------------------------------------------------------------
// Adım: ünite testi
// ------------------------------------------------------------------
export function buildTest(code, uid) {
  return { kind: 'test', lang: code, uid, steps: [{ type: 'test', lang: code, uid }], i: 0, xp: 0, res: {} };
}

function stepTest(el, step, flow, next, { exit }) {
  const code = step.lang;
  const tag = voiceTag(code);
  const unit = ctx.courses[code].byId[step.uid];
  const qs = unit.test;
  let i = 0, points = 0;
  let listenC = 0, listenT = 0;

  function show() {
    if (i >= qs.length) return result();
    const q = qs[i];
    const head = `<div class="step-head">📝 Ünite testi <span class="muted">· ${i + 1}/${qs.length}</span></div>`;
    if (q.type === 'speak') {
      let best = null;
      el.innerHTML = `${head}
        <div class="card">
          <div class="q">Bu cümleyi söyle:</div>
          <div class="target">${esc(q.say)}</div>
          <div class="play-row"><button class="btn ghost" data-n>🔊 Dinle</button></div>
          <div data-speak></div>
        </div>
        <div class="actions"><button class="btn primary wide" data-next disabled>Devam</button></div>`;
      $('[data-n]', el).onclick = () => sp.speak(q.say, { lang: tag, rate: S().settings.slowRate });
      mountSpeak($('[data-speak]', el), {
        targets: [q.say], lang: code, modelText: q.say,
        onResult: (score, self) => {
          if (!best || score > best.score) best = { score, self };
          $('[data-next]', el).disabled = false;
        },
      });
      $('[data-next]', el).onclick = () => {
        if (best) {
          logSpeak(code, best.score, best.self);
          if (best.score >= 60) points++;
        }
        i++; show();
      };
      return;
    }
    const say = (slow) => sp.speak(q.say, { lang: tag, rate: slow ? S().settings.slowRate : S().settings.normalRate });
    el.innerHTML = `${head}
      <div class="card">
        ${q.type === 'listen' ? '<div class="play-row"><button class="btn big-play" data-n>▶<span>Dinle</span></button><button class="btn big-play" data-s>🐢<span>Yavaş</span></button></div>' : ''}
        <div class="q">${esc(q.q)}</div>
        <div class="opts">${q.options.map((o, k) => `<button class="opt" data-k="${k}">${esc(o)}</button>`).join('')}</div>
      </div>`;
    if (q.type === 'listen') {
      $('[data-n]', el).onclick = () => say(false);
      $('[data-s]', el).onclick = () => say(true);
      say(false);
    }
    $$('.opt', el).forEach((b) => {
      b.onclick = () => {
        const ok = Number(b.dataset.k) === q.a;
        if (ok) points++;
        if (q.type === 'listen') { listenT++; if (ok) listenC++; }
        b.classList.add('chosen');
        setTimeout(() => { i++; show(); }, 250);
      };
    });
  }

  function result() {
    const pct = Math.round((points / qs.length) * 100);
    const passed = pct >= 70;
    const us = unitState(S(), code, step.uid);
    const firstPass = passed && !us.passed;
    us.testBest = Math.max(us.testBest || 0, pct);
    if (listenT) logListen(code, listenC, listenT);
    let levelMsg = '';
    if (passed) {
      us.passed = true;
      addXp(firstPass ? XP.testPass : 10, flow);
      const lv = ctx.courses[code].levels.find((l) => l.units.includes(step.uid));
      if (firstPass && levelComplete(code, lv.id)) {
        S().stats.levelsDone += 1;
        const nextLv = ctx.courses[code].levels[ctx.courses[code].levels.indexOf(lv) + 1];
        levelMsg = `<div class="level-up">🎓 ${esc(lv.title)} tamamlandı!${nextLv ? ` Sıradaki: <b>${esc(nextLv.title)}</b>` : ''}</div>`;
      }
      sfx('done', sfxOn());
      confetti();
    } else sfx('bad', sfxOn());
    evaluateBadges();
    persist();
    el.innerHTML = `
      <div class="card center">
        <div class="big-emoji">${passed ? '🏆' : '💪'}</div>
        <h2>${passed ? 'Testi geçtin!' : 'Az kaldı!'}</h2>
        <div class="score-big ${passed ? 'great' : 'low'}">${pct}%</div>
        <p>${points}/${qs.length} doğru · Geçme sınırı %70</p>
        ${levelMsg}
        ${passed ? (firstPass ? '<p>Yeni ünite açıldı. 🔓</p>' : '') : '<p>Bu ünitenin diyaloglarını tekrar dinle, kelime kartlarını çalış ve yeniden dene.</p>'}
      </div>
      <div class="actions"><button class="btn primary wide" data-close>Tamam</button></div>`;
    $('[data-close]', el).onclick = exit;
  }
  show();
}

// ------------------------------------------------------------------
// Adım: bitiş
// ------------------------------------------------------------------
function stepDone(el, step, flow, next, { exit }) {
  const day = today();
  let streakMsg = '';
  if (flow.kind === 'daily' && !flow.rewarded) {
    flow.rewarded = true;
    addXp(XP.taskBonus, flow);
    const dl = dayLog(S(), day);
    dl.tasks = (dl.tasks || 0) + 1;
    dayLog(S(), day, flow.lang).tasks += 1;
    S().stats.tasksDone += 1;
    const r = applyStreak(S().streak, day);
    S().streak = r.streak;
    if (r.usedFreeze) streakMsg = '❄️ Bir dondurma hakkı kullanıldı, serin korundu!';
    evaluateBadges();
    persist();
    sfx('done', sfxOn());
    confetti();
  }
  const sp100 = flow.res.speak.length ? Math.round(flow.res.speak.reduce((a, b) => a + b, 0) / flow.res.speak.length) : null;
  const pend = ctx.pending.splice(0);
  el.innerHTML = `
    <div class="card center">
      <div class="big-emoji">🔥</div>
      <h2>${flow.kind === 'daily' ? 'Günlük görev tamam!' : 'Pratik tamam!'}</h2>
      ${flow.kind === 'daily' ? `<div class="streak-big">${S().streak.count} günlük seri</div>` : ''}
      ${streakMsg ? `<p>${streakMsg}</p>` : ''}
      <div class="sum-grid">
        <div><b>⭐ ${flow.xp}</b><span>puan</span></div>
        <div><b>🎧 ${flow.res.lt ? `${flow.res.lc}/${flow.res.lt}` : '–'}</b><span>dinleme</span></div>
        <div><b>🎤 ${sp100 ?? '–'}</b><span>konuşma</span></div>
        <div><b>🃏 ${flow.res.cards}</b><span>kart</span></div>
      </div>
      ${pend.map((p) => p.kind === 'badge'
        ? `<div class="new-badge">${p.badge.icon} Yeni rozet: <b>${esc(p.badge.name)}</b></div>`
        : `<div class="new-badge">⬆️ Seviye atladın: <b>Seviye ${p.level}</b></div>`).join('')}
    </div>
    <div class="actions"><button class="btn primary wide" data-home>Ana sayfaya dön</button></div>`;
  $('[data-home]', el).onclick = exit;
}

// ------------------------------------------------------------------
// Serbest pratik akışları (ünite sayfasından)
// ------------------------------------------------------------------
export function buildPractice(code, uid, kind, did) {
  const unit = ctx.courses[code].byId[uid];
  const steps = [];
  if (kind === 'dialog') {
    steps.push({ type: 'listen', lang: code, uid, did });
    const d = unit.dialogues.find((x) => x.id === did);
    steps.push({ type: 'speak', lang: code, uid, did, lines: shadowLines(d, 4), roleplay: [] });
  } else if (kind === 'speak') {
    const d = unit.dialogues[0];
    steps.push({ type: 'speak', lang: code, uid, did: d.id, lines: [], roleplay: unit.roleplay.map((_, i) => i) });
  } else if (kind === 'read') {
    steps.push({ type: 'read', lang: code, uid });
  } else if (kind === 'cards') {
    steps.push({ type: 'cards', lang: code, ids: unit.vocab.map((v) => cardKey(uid, v.id)), fresh: [] });
  }
  steps.push({ type: 'done' });
  return { kind: 'practice', lang: code, uid, steps, i: 0, xp: 0, res: { lc: 0, lt: 0, speak: [], cards: 0 } };
}
