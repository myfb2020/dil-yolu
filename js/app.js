// Dil Yolu — ana uygulama: yönlendirme ve ekranlar
import { ctx, persist, langInfo, topicInfo, currentUnitId, isUnlocked, testReady, unitOrder, levelOf, evaluateBadges } from './ctx.js';
import * as store from './store.js';
import { loadMeta, loadCourse } from './content.js';
import { today, addDays, weekStart } from './dates.js';
import { levelProgress, currentStreak, daysThisWeek, BADGES } from './game.js';
import { learnedCount } from './srs.js';
import { buildDailyTask, todaysTask, taskDoneToday, runFlow, buildTest, buildPractice, STEP_META } from './steps.js';
import * as sp from './speech.js';
import { $, $$, esc, toast } from './ui.js';

const app = document.getElementById('app');
const S = () => ctx.S;

// ------------------------------------------------------------------
// Başlangıç
// ------------------------------------------------------------------
async function init() {
  ctx.S = store.load();
  try {
    ctx.meta = await loadMeta();
    await ensureCourse(S().profile.activeLang);
    if (S().profile.secondLang) await ensureCourse(S().profile.secondLang).catch(() => {});
  } catch (e) {
    app.innerHTML = `<div class="card center"><h2>İçerik yüklenemedi</h2><p>İnternet bağlantını kontrol edip sayfayı yenile.</p><p class="muted small">${esc(e.message)}</p></div>`;
    return;
  }
  store.requestPersist();
  window.addEventListener('hashchange', route);
  if (!S().profile.onboarded) location.hash = '#/hos-geldin';
  route();
  if ('serviceWorker' in navigator) navigator.serviceWorker.register('sw.js').catch(() => {});
}

async function ensureCourse(code) {
  if (!ctx.courses[code]) ctx.courses[code] = await loadCourse(code);
  return ctx.courses[code];
}

// ------------------------------------------------------------------
// Yönlendirme
// ------------------------------------------------------------------
const routes = {
  '': home,
  'ana': home,
  'hos-geldin': onboarding,
  'yol': path,
  'unite': unitView,
  'gorev': startTask,
  'test': startTest,
  'pratik': startPractice,
  'rozetler': badges,
  'ayarlar': settings,
  'ebeveyn': parent,
};

function route() {
  const [name, ...args] = location.hash.replace(/^#\/?/, '').split('/');
  const view = routes[name] || home;
  if (S().profile.onboarded === false && name !== 'hos-geldin') { location.hash = '#/hos-geldin'; return; }
  sp.stopSpeaking();
  sp.releaseAudio();
  view(...args.map(decodeURIComponent));
}

const go = (h) => { location.hash = h; };

function shell(active, inner) {
  const tabs = [
    ['ana', '🏠', 'Ana'], ['yol', '🗺️', 'Yol'], ['rozetler', '🏅', 'Rozetler'], ['ayarlar', '⚙️', 'Ayarlar'],
  ];
  app.innerHTML = `
    <main class="page">${inner}</main>
    <nav class="tabs">${tabs.map(([id, ic, name]) => `<a href="#/${id}" class="${active === id ? 'on' : ''}"><span>${ic}</span>${name}</a>`).join('')}</nav>`;
  window.scrollTo(0, 0);
}

// ------------------------------------------------------------------
// Ana sayfa
// ------------------------------------------------------------------
function weekDots() {
  const ws = weekStart(today());
  const names = ['Pt', 'Sa', 'Ça', 'Pe', 'Cu', 'Ct', 'Pz'];
  return names.map((n, i) => {
    const d = addDays(ws, i);
    const done = (S().log[d]?.tasks || 0) > 0;
    const isToday = d === today();
    return `<div class="dot ${done ? 'done' : ''} ${isToday ? 'today' : ''}"><span>${done ? '✓' : ''}</span><small>${n}</small></div>`;
  }).join('');
}

function home() {
  const code = S().profile.activeLang;
  const course = ctx.courses[code];
  const li = langInfo(code);
  const streak = currentStreak(S().streak, today());
  const lp = levelProgress(S().xp);
  const done = taskDoneToday();
  const running = todaysTask();
  const hasContent = course?.units.length;
  let unitCard = '';
  let taskCard = '';
  if (hasContent) {
    const uid = currentUnitId(code);
    const unit = course.byId[uid];
    const lv = levelOf(code, uid);
    const us = store.unitState(S(), code, uid);
    const ready = testReady(code, uid) && !us.passed;
    unitCard = `
      <a class="card unit-card" href="#/unite/${uid}">
        <div class="muted small">${esc(lv.title)} · Ünite ${lv.units.indexOf(uid) + 1}/${lv.units.length}</div>
        <h3>${esc(unit.title)}</h3>
        <div class="muted">${esc(unit.goal)}</div>
        <div class="checks">
          <span class="${us.dialogs.length >= Math.min(2, unit.dialogues.length) ? 'ok' : ''}">🎧 Diyalog ${us.dialogs.length}/${unit.dialogues.length}</span>
          <span class="${us.reading ? 'ok' : ''}">📖 Okuma</span>
          <span class="${us.passed ? 'ok' : ''}">📝 Test</span>
        </div>
        ${ready ? '<div class="cta-inline">📝 Ünite testi hazır! Dokun →</div>' : ''}
      </a>`;
    const steps = (running?.steps || buildDailyTask().steps).filter((s) => s.type !== 'done');
    taskCard = done
      ? `<div class="card task-card done">
          <div class="big-emoji">✅</div>
          <h3>Bugünkü görev tamam!</h3>
          <p class="muted">Yarın yine gel, serini sürdür. İstersen ekstra pratik yap.</p>
          <a class="btn ghost wide" href="#/unite/${currentUnitId(code)}">Ekstra pratik</a>
        </div>`
      : `<div class="card task-card">
          <div class="muted small">BUGÜNÜN GÖREVİ · ~15 dk</div>
          <h3>${running && running.i > 0 ? 'Kaldığın yerden devam et' : 'Hazır mısın?'}</h3>
          <div class="step-icons">${steps.map((s, i) => `<span class="${running && i < running.i ? 'ok' : ''}" title="${STEP_META[s.type].name}">${STEP_META[s.type].icon}</span>`).join('')}</div>
          <a class="btn primary wide big" href="#/gorev">${running && running.i > 0 ? 'Devam et ▶' : 'Başla ▶'}</a>
        </div>`;
  } else {
    taskCard = `<div class="card"><h3>${li.flag} ${esc(li.name)} içeriği yakında</h3><p class="muted">Bu dilin yapısı hazır; ünite dosyaları eklenince burada görünecek. Ayarlar’dan başka bir dil seçebilirsin.</p></div>`;
  }
  shell('ana', `
    <header class="hero">
      <div>
        <div class="muted small">Selam${S().profile.nick ? `, ${esc(S().profile.nick)}` : ''}! 👋</div>
        <h1>Dil Yolu</h1>
      </div>
      <a class="lang-chip" href="#/ayarlar">${li.flag} ${esc(li.native)}</a>
    </header>
    <div class="stats-row">
      <div class="stat fire"><b>🔥 ${streak}</b><span>gün seri</span></div>
      <div class="stat"><b>⭐ ${S().xp}</b><span>puan</span></div>
      <div class="stat"><b>❄️ ${S().streak.freezes || 0}</b><span>dondurma</span></div>
    </div>
    <div class="card level">
      <div class="row-between"><b>Seviye ${lp.level}</b><span class="muted small">${lp.into}/${lp.need} puan</span></div>
      <div class="bar"><div style="width:${lp.pct}%"></div></div>
    </div>
    ${taskCard}
    <div class="card week"><div class="muted small">BU HAFTA</div><div class="dots">${weekDots()}</div></div>
    ${unitCard}
  `);
}

// ------------------------------------------------------------------
// Görev / test / pratik başlatıcıları
// ------------------------------------------------------------------
function startTask() {
  const code = S().profile.activeLang;
  if (!ctx.courses[code]?.units.length) return go('#/ana');
  let flow = todaysTask();
  if (!flow || (flow.i >= flow.steps.length - 1 && taskDoneToday())) {
    if (taskDoneToday()) return go('#/ana');
    flow = buildDailyTask();
  }
  app.innerHTML = '';
  runFlow(app, flow, { onExit: () => go('#/ana') });
}

function startTest(uid) {
  const code = S().profile.activeLang;
  if (!ctx.courses[code]?.byId[uid]) return go('#/yol');
  app.innerHTML = '';
  runFlow(app, buildTest(code, uid), { onExit: () => go(`#/unite/${uid}`) });
}

function startPractice(uid, kind, did) {
  const code = S().profile.activeLang;
  if (!ctx.courses[code]?.byId[uid]) return go('#/yol');
  app.innerHTML = '';
  runFlow(app, buildPractice(code, uid, kind, did), { onExit: () => go(`#/unite/${uid}`) });
}

// ------------------------------------------------------------------
// Yol haritası
// ------------------------------------------------------------------
async function path(viewLang) {
  const code = viewLang || S().profile.activeLang;
  const course = await ensureCourse(code).catch(() => null);
  const ls = store.langState(S(), code);
  const langTabs = ctx.meta.languages.map((l) => `<a class="lang-tab ${l.code === code ? 'on' : ''}" href="#/yol/${l.code}">${l.flag}<small>${esc(l.name)}</small></a>`).join('');
  const levels = course ? course.levels.map((lv) => {
    if (!lv.units.length) return `<div class="level-block locked"><h3>${esc(lv.title)}</h3><p class="muted small">İçerik yakında eklenecek</p></div>`;
    return `<div class="level-block"><h3>${esc(lv.title)}</h3>
      ${lv.unitData.map((u, i) => {
        const open = isUnlocked(code, u.id);
        const st = ls.units[u.id];
        const icon = st?.passed ? '✅' : open ? '🟣' : '🔒';
        return open
          ? `<a class="unit-row" href="#/unite/${u.id}${code !== S().profile.activeLang ? `/${code}` : ''}"><span class="u-ic">${icon}</span><span><b>Ünite ${i + 1}</b> · ${esc(u.title)}</span><span class="muted">${st?.testBest != null ? `${st.testBest}%` : ''}</span></a>`
          : `<div class="unit-row locked"><span class="u-ic">${icon}</span><span><b>Ünite ${i + 1}</b> · ${esc(u.title)}</span></div>`;
      }).join('')}</div>`;
  }).join('') : '<p>Yüklenemedi.</p>';
  const switchBtn = code !== S().profile.activeLang && course?.units.length
    ? `<button class="btn primary wide" data-switch>${langInfo(code).flag} ${esc(langInfo(code).name)} ana dilim olsun</button>` : '';
  shell('yol', `
    <h1>Yol haritası</h1>
    <div class="lang-tabs">${langTabs}</div>
    ${switchBtn}
    ${levels}
  `);
  $('[data-switch]')?.addEventListener('click', () => setActiveLang(code));
}

async function setActiveLang(code) {
  await ensureCourse(code);
  S().profile.activeLang = code;
  if (S().profile.secondLang === code) S().profile.secondLang = null;
  S().task = null;
  persist();
  toast(`${langInfo(code).flag} ${langInfo(code).name} seçildi`);
  go('#/ana');
}

// ------------------------------------------------------------------
// Ünite sayfası
// ------------------------------------------------------------------
async function unitView(uid, codeArg) {
  const code = codeArg || S().profile.activeLang;
  const course = await ensureCourse(code);
  const unit = course.byId[uid];
  if (!unit) return go('#/yol');
  const us = store.unitState(S(), code, uid);
  const lv = levelOf(code, uid);
  const other = code !== S().profile.activeLang;
  const ready = testReady(code, uid);
  shell('yol', `
    <a class="back" href="#/yol${other ? `/${code}` : ''}">‹ Yol haritası</a>
    <div class="muted small">${esc(lv.title)} · Ünite ${lv.units.indexOf(uid) + 1}</div>
    <h1>${esc(unit.title)}</h1>
    <p class="muted">🎯 ${esc(unit.goal)}</p>
    ${other ? `<div class="notice">Bu ünite ${langInfo(code).flag} ${esc(langInfo(code).name)}. Çalışmak için Yol ekranından bu dili ana dil yap.</div>` : ''}
    <div class="card">
      <h3>🎧 Diyaloglar</h3>
      ${unit.dialogues.map((d) => {
        const t = topicInfo(d.topic);
        return `<a class="list-row" ${other ? '' : `href="#/pratik/${uid}/dialog/${d.id}"`}><span>${t.icon}</span><span>${esc(d.title)}</span><span>${us.dialogs.includes(d.id) ? '✅' : '▶'}</span></a>`;
      }).join('')}
    </div>
    <div class="card">
      <h3>🎤 Konuşma ve 📖 Okuma</h3>
      <a class="list-row" ${other ? '' : `href="#/pratik/${uid}/speak"`}><span>🎭</span><span>Rol yapma (${unit.roleplay?.length || 0} soru)</span><span>▶</span></a>
      ${unit.reading ? `<a class="list-row" ${other ? '' : `href="#/pratik/${uid}/read"`}><span>📖</span><span>${esc(unit.reading.title)}</span><span>${us.reading ? '✅' : '▶'}</span></a>` : ''}
      <a class="list-row" ${other ? '' : `href="#/pratik/${uid}/cards"`}><span>🃏</span><span>Tüm kelimeleri çalış</span><span>▶</span></a>
    </div>
    <div class="card">
      <h3>📝 Ünite testi</h3>
      ${us.passed ? `<p>✅ Geçtin · En iyi: ${us.testBest}%</p>` : ready ? '<p>Hazırsın! %70 ve üstü alırsan sonraki ünite açılır.</p>' : `<p class="muted">Test, en az ${Math.min(2, unit.dialogues.length)} diyalog ve okuma bitince açılır. İstersen şimdi de deneyebilirsin.</p>`}
      ${other ? '' : `<a class="btn ${ready && !us.passed ? 'primary' : 'ghost'} wide" href="#/test/${uid}">${us.passed ? 'Tekrar çöz' : 'Teste gir'}</a>`}
    </div>
    <div class="card">
      <h3>🃏 Kelimeler</h3>
      <div class="vocab">${unit.vocab.map((v) => `<button class="vocab-row" data-say="${esc(v.t.replace(/…/g, ''))}"><b>${esc(v.t)}</b><span>${esc(v.tr)}</span></button>`).join('')}</div>
    </div>
  `);
  $$('[data-say]').forEach((b) => { b.onclick = () => sp.speak(b.dataset.say, { lang: langInfo(code).voice }); });
}

// ------------------------------------------------------------------
// Rozetler ve profil
// ------------------------------------------------------------------
function badges() {
  evaluateBadges();
  ctx.pending.length = 0;
  persist();
  const lp = levelProgress(S().xp);
  const learned = Object.values(S().langs).reduce((n, l) => n + learnedCount(l.cards), 0);
  shell('rozetler', `
    <h1>Rozetler</h1>
    <div class="card level">
      <div class="row-between"><b>Seviye ${lp.level}</b><span class="muted small">Toplam ${S().xp} puan</span></div>
      <div class="bar"><div style="width:${lp.pct}%"></div></div>
      <p class="muted small">Sonraki seviyeye ${lp.need - lp.into} puan kaldı.</p>
    </div>
    <div class="stats-row">
      <div class="stat"><b>${S().stats.tasksDone}</b><span>görev</span></div>
      <div class="stat"><b>${learned}</b><span>öğrenilen kelime</span></div>
      <div class="stat"><b>${S().streak.best || 0}</b><span>en uzun seri</span></div>
    </div>
    <div class="badge-grid">
      ${BADGES.map((b) => {
        const got = S().badges[b.id];
        return `<div class="badge ${got ? 'got' : ''}"><div class="b-ic">${got ? b.icon : '🔒'}</div><b>${esc(b.name)}</b><small>${esc(b.desc)}</small></div>`;
      }).join('')}
    </div>
  `);
}

// ------------------------------------------------------------------
// Ayarlar
// ------------------------------------------------------------------
function settings() {
  const p = S().profile;
  const st = S().settings;
  const langs = ctx.meta.languages;
  const usable = (l) => l.status !== 'empty';
  shell('ayarlar', `
    <h1>Ayarlar</h1>
    <div class="card">
      <h3>👤 Profil</h3>
      <label>Takma ad (sadece bu telefonda kalır)
        <input data-nick maxlength="20" value="${esc(p.nick)}" placeholder="ör. Deniz"></label>
      <div class="muted small" style="margin-top:12px">İlgi alanların (diyaloglar buna göre seçilir):</div>
      <div class="chips">${ctx.meta.topics.map((t) => `<button class="chip ${p.interests.includes(t.id) ? 'on' : ''}" data-topic="${t.id}">${t.icon} ${esc(t.name)}</button>`).join('')}</div>
    </div>
    <div class="card">
      <h3>🌍 Diller</h3>
      <label>Ana dil (günlük görev)
        <select data-active>${langs.map((l) => `<option value="${l.code}" ${l.code === p.activeLang ? 'selected' : ''} ${usable(l) ? '' : 'disabled'}>${l.flag} ${esc(l.name)}${usable(l) ? (l.status === 'sample' ? ' (örnek)' : '') : ' (yakında)'}</option>`).join('')}</select></label>
      <label>İkinci dil (göreve 2-3 dk mini tekrar ekler)
        <select data-second><option value="">Yok</option>${langs.filter((l) => l.code !== p.activeLang).map((l) => `<option value="${l.code}" ${l.code === p.secondLang ? 'selected' : ''} ${usable(l) ? '' : 'disabled'}>${l.flag} ${esc(l.name)}${usable(l) ? '' : ' (yakında)'}</option>`).join('')}</select></label>
    </div>
    <div class="card">
      <h3>🔊 Ses ve konuşma</h3>
      <label>Yavaş hız: <b data-ratev>${st.slowRate}</b>
        <input type="range" min="0.5" max="0.9" step="0.05" value="${st.slowRate}" data-rate></label>
      <label>Konuşma modu
        <select data-mode>
          <option value="auto" ${st.speechMode === 'auto' ? 'selected' : ''}>Otomatik (konuşma tanıma + puan)</option>
          <option value="record" ${st.speechMode === 'record' ? 'selected' : ''}>Kaydet & karşılaştır (tanıma olmadan)</option>
        </select></label>
      <label class="check"><input type="checkbox" data-tr ${st.showTranslation ? 'checked' : ''}> Konuşmada Türkçe çeviriyi göster</label>
      <label class="check"><input type="checkbox" data-sfx ${st.sfx !== false ? 'checked' : ''}> Ses efektleri</label>
      <label>Günde yeni kelime
        <select data-newc>${[4, 6, 8, 10].map((n) => `<option ${n === st.newCardsPerDay ? 'selected' : ''}>${n}</option>`).join('')}</select></label>
      <div class="row">
        <button class="btn ghost" data-testtts>🔊 Sesi dene</button>
        <button class="btn ghost" data-testmic>🎤 Mikrofonu dene</button>
      </div>
      <div class="mic-result muted small"></div>
    </div>
    <div class="card">
      <h3>👪 Ebeveyn</h3>
      <a class="btn ghost wide" href="#/ebeveyn">Ebeveyn ekranını aç (PIN)</a>
    </div>
    <div class="card">
      <h3>💾 Yedek</h3>
      <p class="muted small">İlerleme sadece bu telefonda durur. Safari verilerini silersen kaybolur — ara sıra yedek al (Dosyalar’a kaydedebilirsin).</p>
      <div class="row">
        <button class="btn ghost" data-export>⬇️ Yedeği kaydet</button>
        <label class="btn ghost file">⬆️ Yedeği yükle<input type="file" accept=".json,application/json" data-import hidden></label>
      </div>
    </div>
    <div class="card">
      <h3>🔒 Gizlilik</h3>
      <p class="muted small">Dil Yolu hesap istemez, reklam ve takip içermez, hiçbir veriyi sunucuya göndermez. Not: Konuşma tanıma iPhone’un kendi hizmetini kullanır; Apple sesi işlemek için kısa süreliğine sunucusuna gönderebilir. İstemezsen “Kaydet & karşılaştır” modunu seç — o modda ses telefondan çıkmaz.</p>
      <button class="btn bad-ghost wide" data-reset>Tüm ilerlemeyi sil</button>
    </div>
    <p class="muted small center">Dil Yolu · sürüm 1.0</p>
  `);
  $('[data-nick]').onchange = (e) => { p.nick = e.target.value.trim(); persist(); };
  $$('[data-topic]').forEach((b) => {
    b.onclick = () => {
      const id = b.dataset.topic;
      p.interests = p.interests.includes(id) ? p.interests.filter((x) => x !== id) : [...p.interests, id];
      b.classList.toggle('on');
      persist();
    };
  });
  $('[data-active]').onchange = (e) => setActiveLang(e.target.value);
  $('[data-second]').onchange = async (e) => {
    p.secondLang = e.target.value || null;
    if (p.secondLang) await ensureCourse(p.secondLang);
    S().task = taskDoneToday() ? S().task : null;
    persist();
    toast(p.secondLang ? 'İkinci dil eklendi' : 'İkinci dil kapatıldı');
  };
  $('[data-rate]').oninput = (e) => { st.slowRate = Number(e.target.value); $('[data-ratev]').textContent = st.slowRate; persist(); };
  $('[data-mode]').onchange = (e) => { st.speechMode = e.target.value; persist(); };
  $('[data-tr]').onchange = (e) => { st.showTranslation = e.target.checked; persist(); };
  $('[data-sfx]').onchange = (e) => { st.sfx = e.target.checked; persist(); };
  $('[data-newc]').onchange = (e) => { st.newCardsPerDay = Number(e.target.value); persist(); };
  $('[data-testtts]').onclick = () => sp.speak('Hello! This is your English voice.', { lang: langInfo(p.activeLang).voice });
  $('[data-testmic]').onclick = () => micTest($('.mic-result'));
  $('[data-export]').onclick = exportBackup;
  $('[data-import]').onchange = importBackup;
  $('[data-reset]').onclick = () => {
    const ans = prompt('Bütün ilerleme silinecek. Onaylamak için SİL yaz:');
    if (ans && ans.trim().toLocaleUpperCase('tr') === 'SİL') { store.reset(); location.hash = ''; location.reload(); }
  };
}

async function micTest(out) {
  if (!sp.sttSupported()) {
    out.textContent = 'Bu tarayıcıda konuşma tanıma yok → uygulama “Kaydet & karşılaştır” modunu kullanacak.';
    return false;
  }
  out.textContent = '🎤 “Hello, how are you?” de…';
  try {
    const { alternatives } = await sp.listen(langInfo(S().profile.activeLang).voice);
    out.textContent = `✅ Çalışıyor! Duyulan: “${alternatives[0].transcript}”`;
    ctx.sttBroken = false;
    return true;
  } catch (e) {
    if (sp.isFatalSttError(e.code)) {
      ctx.sttBroken = true;
      out.innerHTML = sp.isIOS() && sp.isStandalone()
        ? '⚠️ Ana ekran modunda konuşma tanıma kapalı görünüyor. Puanlı konuşma için uygulamayı Safari’de aç; burada “Kaydet & karşılaştır” modu çalışır.'
        : `⚠️ Mikrofon veya konuşma tanıma izni verilmedi (${esc(e.code)}). iPhone: Ayarlar › Safari › Mikrofon ve Ayarlar › Genel › Klavye › Dikte’yi aç.`;
    } else out.textContent = `Ses duyulmadı (${e.code}). Tekrar dene.`;
    return false;
  }
}

function exportBackup() {
  const blob = new Blob([store.exportBackup(S())], { type: 'application/json' });
  const name = `dil-yolu-yedek-${today()}.json`;
  const file = new File([blob], name, { type: 'application/json' });
  if (navigator.canShare?.({ files: [file] })) {
    navigator.share({ files: [file], title: 'Dil Yolu yedeği' }).catch(() => {});
    return;
  }
  const a = document.createElement('a');
  a.href = URL.createObjectURL(blob);
  a.download = name;
  a.click();
  setTimeout(() => URL.revokeObjectURL(a.href), 2000);
}

function importBackup(e) {
  const f = e.target.files?.[0];
  if (!f) return;
  f.text().then((t) => {
    try {
      const st = store.importBackup(t);
      if (!confirm('Yedek yüklenecek ve şu anki ilerlemenin yerine geçecek. Devam?')) return;
      ctx.S = st;
      persist();
      toast('Yedek yüklendi ✓', 'good');
      location.hash = '#/ana';
      location.reload();
    } catch (err) {
      toast(err.message || 'Yedek okunamadı', 'bad');
    }
  });
}

// ------------------------------------------------------------------
// Ebeveyn ekranı
// ------------------------------------------------------------------
const hashPin = (pin) => String([...`dy:${pin}`].reduce((h, c) => (h * 33 + c.charCodeAt(0)) >>> 0, 5381));
let parentOpen = false;

function parent() {
  if (!parentOpen) return parentGate();
  const code = S().profile.activeLang;
  const day = today();
  const ws = weekStart(day);
  const log = S().log;
  const sum = (from, to, fn) => Object.entries(log).filter(([d]) => d >= from && d <= to).reduce((a, [, v]) => a + fn(v), 0);
  const avg = (from, to, lang) => {
    let lc = 0, lt = 0, ss = 0, sn = 0;
    for (const [d, v] of Object.entries(log)) {
      if (d < from || d > to) continue;
      for (const [l, b] of Object.entries(v.by || {})) {
        if (lang && l !== lang) continue;
        lc += b.lc; lt += b.lt; ss += b.ss; sn += b.sn;
      }
    }
    return { listen: lt ? Math.round((lc / lt) * 100) : null, speak: sn ? Math.round(ss / sn) : null };
  };
  const wk = avg(ws, day);
  const all = avg('0000-00-00', day);
  const weekMin = Math.round(sum(ws, day, (v) => v.sec || 0) / 60);
  const weeks = [3, 2, 1, 0].map((k) => {
    const s = addDays(ws, -7 * k);
    const e = addDays(s, 6);
    return { label: k === 0 ? 'Bu hafta' : `${k} hf önce`, days: Object.keys(log).filter((d) => d >= s && d <= e && log[d].tasks > 0).length };
  });
  const langRows = ctx.meta.languages.map((l) => {
    const ls = S().langs[l.code];
    const course = ctx.courses[l.code];
    if (!ls || !Object.keys(ls.cards).length && !Object.keys(ls.units).length) {
      return `<tr><td>${l.flag} ${esc(l.name)}</td><td colspan="3" class="muted">Başlanmadı</td></tr>`;
    }
    const uid = course ? currentUnitId(l.code) : null;
    const lv = uid ? levelOf(l.code, uid) : null;
    const passed = Object.values(ls.units).filter((u) => u.passed).length;
    const a = avg('0000-00-00', day, l.code);
    return `<tr><td>${l.flag} ${esc(l.name)}</td><td><b>${lv ? esc(lv.id.toUpperCase()) : '–'}</b><br><small>${passed} ünite geçti</small></td><td>${a.listen ?? '–'}${a.listen != null ? '%' : ''}</td><td>${a.speak ?? '–'}</td></tr>`;
  }).join('');
  const last7 = [...Array(7)].map((_, i) => addDays(day, -i)).map((d) => {
    const v = log[d];
    const b = Object.values(v?.by || {}).reduce((acc, x) => ({ lc: acc.lc + x.lc, lt: acc.lt + x.lt, ss: acc.ss + x.ss, sn: acc.sn + x.sn }), { lc: 0, lt: 0, ss: 0, sn: 0 });
    return `<tr><td>${d.slice(5).split('-').reverse().join('.')}</td><td>${v?.tasks ? '✅' : '—'}</td><td>${v ? Math.round((v.sec || 0) / 60) : 0} dk</td><td>${b.lt ? `${Math.round((b.lc / b.lt) * 100)}%` : '–'}</td><td>${b.sn ? Math.round(b.ss / b.sn) : '–'}</td></tr>`;
  }).join('');
  const selfCount = Object.values(log).reduce((n, v) => n + Object.values(v.by || {}).reduce((m, b) => m + (b.self || 0), 0), 0);
  shell('ayarlar', `
    <a class="back" href="#/ayarlar">‹ Ayarlar</a>
    <h1>👪 Ebeveyn ekranı</h1>
    <div class="stats-row">
      <div class="stat"><b>${daysThisWeek(log, day)}/7</b><span>gün bu hafta</span></div>
      <div class="stat"><b>${weekMin}</b><span>dk bu hafta</span></div>
      <div class="stat fire"><b>${currentStreak(S().streak, day)}</b><span>gün seri</span></div>
    </div>
    <div class="card">
      <h3>Bu hafta</h3>
      <div class="kv"><span>🎧 Dinleme (doğru cevap)</span><b>${wk.listen ?? '–'}${wk.listen != null ? '%' : ''}</b></div>
      <div class="kv"><span>🎤 Konuşma (ortalama puan)</span><b>${wk.speak ?? '–'}</b></div>
      <div class="kv"><span>Tüm zamanlar: dinleme / konuşma</span><b>${all.listen ?? '–'}% / ${all.speak ?? '–'}</b></div>
    </div>
    <div class="card">
      <h3>Diller ve seviyeler</h3>
      <table class="tbl"><thead><tr><th>Dil</th><th>Seviye</th><th>Dinleme</th><th>Konuşma</th></tr></thead><tbody>${langRows}</tbody></table>
      <p class="muted small">Etkin dil: ${langInfo(code).flag} ${esc(langInfo(code).name)}</p>
    </div>
    <div class="card">
      <h3>Son 4 hafta (çalışılan gün)</h3>
      <div class="bars">${weeks.map((w) => `<div class="bcol"><div class="bval" style="height:${(w.days / 7) * 100}%"></div><b>${w.days}</b><small>${w.label}</small></div>`).join('')}</div>
    </div>
    <div class="card">
      <h3>Son 7 gün</h3>
      <table class="tbl"><thead><tr><th>Tarih</th><th>Görev</th><th>Süre</th><th>Dinl.</th><th>Konuş.</th></tr></thead><tbody>${last7}</tbody></table>
      ${selfCount ? `<p class="muted small">Not: ${selfCount} konuşma puanı “Kaydet & karşılaştır” modunda öğrencinin kendi değerlendirmesidir.</p>` : ''}
      <p class="muted small">Dinleme: diyalog ve test sorularında doğru cevap oranı. Konuşma: telefonun konuşma tanımasına göre 0-100 doğruluk puanı.</p>
    </div>
    <div class="row">
      <button class="btn ghost" data-chpin>PIN’i değiştir</button>
      <button class="btn primary" data-close>Kapat</button>
    </div>
  `);
  $('[data-close]').onclick = () => { parentOpen = false; go('#/ana'); };
  $('[data-chpin]').onclick = () => { S().parent.pin = null; persist(); parentOpen = false; parentGate(); };
}

function parentGate() {
  const creating = !S().parent.pin;
  let first = null;
  shell('ayarlar', `
    <a class="back" href="#/ayarlar">‹ Ayarlar</a>
    <div class="card center">
      <div class="big-emoji">👪</div>
      <h2>Ebeveyn ekranı</h2>
      <p class="muted" data-msg>${creating ? 'Ebeveyn için 4 haneli bir PIN belirle.' : 'PIN’i gir.'}</p>
      <input class="pin" data-pin inputmode="numeric" pattern="[0-9]*" maxlength="4" autocomplete="off" placeholder="••••">
      <button class="btn primary wide" data-ok>Tamam</button>
      ${creating ? '' : '<button class="link" data-forgot>PIN’i unuttum</button>'}
    </div>`);
  const inp = $('[data-pin]');
  inp.focus();
  const ok = () => {
    const v = inp.value.trim();
    if (!/^\d{4}$/.test(v)) return toast('4 rakam gir', 'bad');
    if (creating) {
      if (!first) { first = v; inp.value = ''; $('[data-msg]').textContent = 'PIN’i tekrar gir.'; return; }
      if (first !== v) { first = null; inp.value = ''; $('[data-msg]').textContent = 'Eşleşmedi. Yeni PIN belirle.'; return; }
      S().parent.pin = hashPin(v);
      persist();
    } else if (hashPin(v) !== S().parent.pin) { inp.value = ''; return toast('PIN yanlış', 'bad'); }
    parentOpen = true;
    parent();
  };
  $('[data-ok]').onclick = ok;
  inp.onkeydown = (e) => { if (e.key === 'Enter') ok(); };
  $('[data-forgot]')?.addEventListener('click', () => {
    const a = 6 + Math.floor(Math.random() * 7), b = 12 + Math.floor(Math.random() * 8);
    const ans = prompt(`PIN sıfırlama (ilerleme silinmez). ${a} × ${b} = ?`);
    if (Number(ans) === a * b) { S().parent.pin = null; persist(); parentGate(); } else toast('Yanlış', 'bad');
  });
}

// ------------------------------------------------------------------
// İlk açılış
// ------------------------------------------------------------------
function onboarding(stepArg) {
  const p = S().profile;
  const step = Number(stepArg || 0);
  const nav = (n) => go(`#/hos-geldin/${n}`);
  const wrap = (inner) => { app.innerHTML = `<main class="page onboard"><div class="ob-dots">${[0, 1, 2, 3].map((i) => `<i class="${i <= step ? 'on' : ''}"></i>`).join('')}</div>${inner}</main>`; };
  if (step === 0) {
    wrap(`
      <div class="big-emoji">🗣️</div>
      <h1>Dil Yolu’na hoş geldin!</h1>
      <p>Her gün 15 dakika: <b>dinle, konuş, kelime öğren, oku</b>. Gramer ezberi yok — gerçek konuşmalar var.</p>
      <label>Sana nasıl seslenelim? (isteğe bağlı)<input data-nick maxlength="20" value="${esc(p.nick)}" placeholder="Takma adın"></label>
      <p class="muted small">🔒 Hesap yok, reklam yok. Her şey sadece bu telefonda kalır.</p>
      <button class="btn primary wide big" data-next>Başlayalım</button>`);
    $('[data-next]').onclick = () => { p.nick = $('[data-nick]').value.trim(); persist(); nav(1); };
  } else if (step === 1) {
    wrap(`
      <h1>Neleri seversin?</h1>
      <p class="muted">Diyaloglar ve okumalar ilgi alanlarına göre seçilir. En az birini seç.</p>
      <div class="chips big">${ctx.meta.topics.map((t) => `<button class="chip ${p.interests.includes(t.id) ? 'on' : ''}" data-topic="${t.id}">${t.icon} ${esc(t.name)}</button>`).join('')}</div>
      <button class="btn primary wide big" data-next ${p.interests.length ? '' : 'disabled'}>Devam</button>`);
    $$('[data-topic]').forEach((b) => {
      b.onclick = () => {
        const id = b.dataset.topic;
        p.interests = p.interests.includes(id) ? p.interests.filter((x) => x !== id) : [...p.interests, id];
        b.classList.toggle('on');
        $('[data-next]').disabled = !p.interests.length;
        persist();
      };
    });
    $('[data-next]').onclick = () => nav(2);
  } else if (step === 2) {
    wrap(`
      <h1>Nereden başlayalım?</h1>
      <p class="muted">🇬🇧 İngilizce ile başlıyoruz. Diğer diller (🇩🇪 🇫🇷 🇮🇹) içerik eklendikçe açılacak.</p>
      <button class="choice-card" data-lvl="a1"><b>A1 · Baştan başla</b><span>Tanışma, sevdiklerin, günlük rutin… Temeli sağlam kur. (Önerilen)</span></button>
      <button class="choice-card" data-lvl="a2"><b>A2 · Temel biliyorum</b><span>Geçmiş zaman, planlar, karşılaştırma. A1 üniteleri de açık kalır.</span></button>`);
    $$('[data-lvl]').forEach((b) => {
      b.onclick = () => {
        p.startLevel = b.dataset.lvl;
        const ls = store.langState(S(), 'en');
        if (p.startLevel === 'a2') {
          const c = ctx.courses.en;
          const a1 = c.levels.find((l) => l.id === 'a1').units;
          const a2first = c.levels.find((l) => l.id === 'a2').units[0];
          ls.unlocked = [...new Set([...ls.unlocked, ...a1, a2first])];
          // A1 ünitelerini "geçilmiş" saymayız; sadece kilitlerini açarız ve A2'den başlarız
          a1.forEach((u) => { store.unitState(S(), 'en', u).skipped = true; });
        }
        persist();
        nav(3);
      };
    });
  } else {
    const ios = sp.isIOS();
    const standalone = sp.isStandalone();
    wrap(`
      <h1>Ses ve mikrofon</h1>
      <p>Uygulama sana İngilizce konuşacak ve senin konuşmanı dinleyip puanlayacak.</p>
      <div class="row"><button class="btn ghost" data-tts>🔊 Sesi dene</button><button class="btn ghost" data-mic>🎤 Mikrofonu dene</button></div>
      <div class="mic-result muted small"></div>
      ${ios && !standalone ? `<div class="notice">📲 <b>Ana ekrana ekle:</b> Safari’de alttaki <b>Paylaş</b> (□↑) düğmesine dokun → <b>Ana Ekrana Ekle</b>. Böylece uygulama gibi açılır ve internetsiz de çalışır.</div>` : ''}
      <p class="muted small">iPhone ipucu: Sessiz modu kapat ve sesi aç. Konuşma tanıma için Ayarlar › Genel › Klavye › <b>Dikte</b> açık olmalı.</p>
      <button class="btn primary wide big" data-finish>Hadi başlayalım! 🚀</button>`);
    $('[data-tts]').onclick = () => sp.speak('Hello! Nice to meet you. Are you ready?', { lang: 'en-US' });
    $('[data-mic]').onclick = () => micTest($('.mic-result'));
    $('[data-finish]').onclick = () => {
      if (!p.interests.length) p.interests = ['games'];
      p.onboarded = true;
      persist();
      go('#/ana');
    };
  }
}

init();
