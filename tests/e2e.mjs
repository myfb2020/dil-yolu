// Uçtan uca test: iPhone ekranında ilk açılış → günlük görev → test → ebeveyn ekranı.
// Konuşma tanıma sahte bir nesneyle taklit edilir (doğru cümleyi "duyar").
// Çalıştırma: python3 -m http.server 8765 &  node tests/e2e.mjs
import { createRequire } from 'node:module';
const { chromium, devices } = createRequire(import.meta.url)('playwright');

const BASE = process.env.BASE || 'http://localhost:8765/';
const SHOTS = process.env.SHOTS || null;
const browser = await chromium.launch();
const context = await browser.newContext({ ...devices['iPhone 13'], serviceWorkers: 'block' });
await context.addInitScript(() => {
  // Sahte konuşma tanıma: ekrandaki hedef cümleyi (veya örnek cevabı) duymuş gibi davranır
  class FakeRec {
    start() {
      setTimeout(() => {
        const model = document.querySelector('.model div')?.textContent?.replace('🔊', '').trim();
        const target = model || document.querySelector('.target')?.textContent || document.querySelector('.flash-front')?.textContent || 'hello how are you';
        const alt = { transcript: target, confidence: 0.9 };
        const res = [alt];
        this.onresult?.({ results: [res] });
        this.onend?.();
      }, 50);
    }
    stop() {}
  }
  window.webkitSpeechRecognition = FakeRec;
  window.SpeechRecognition = FakeRec;
  // Ses sentezini hızlandır
  if (window.speechSynthesis) {
    window.speechSynthesis.speak = (u) => setTimeout(() => u.onend?.(), 10);
  }
  window.confirm = () => true;
});
const page = await context.newPage();
const errors = [];
page.on('pageerror', (e) => errors.push(e.message));
page.on('console', (m) => { if (m.type() === 'error') errors.push(m.text()); });
let n = 0;
const shot = async (name) => { if (SHOTS) await page.screenshot({ path: `${SHOTS}/${String(++n).padStart(2, '0')}-${name}.png` }); };
const click = (sel) => page.locator(sel).first().click();
const step = (msg) => console.log('•', msg);

await page.goto(BASE);
await page.waitForSelector('text=Dil Yolu’na hoş geldin');
await shot('onboard');
await page.fill('[data-nick]', 'Deniz');
await click('[data-next]');
await click('[data-topic="games"]');
await click('[data-topic="music"]');
await click('[data-next]');
await click('[data-lvl="a1"]');
await click('[data-mic]');
await page.waitForSelector('text=Çalışıyor');
await click('[data-finish]');
await page.waitForSelector('text=BUGÜNÜN GÖREVİ');
await shot('home');
step('ilk açılış tamam');

await click('a[href="#/gorev"]');
// Kartlar
await page.waitForSelector('[data-flip]');
let cards = 0;
while (await page.locator('[data-flip]').count()) {
  await click('[data-flip]');
  if (cards === 0) {
    await click('.say-it [data-mic]');
    await page.waitForSelector('.say-it .score');
    await shot('card');
  }
  await click(cards === 1 ? '[data-g="again"]' : '[data-g="good"]');
  cards++;
}
step(`kelime kartları: ${cards} gösterim`);

// Dinleme
await page.waitForSelector('text=🎧 Dinleme');
await shot('listen');
await click('[data-play="slow"]');
await page.waitForFunction(() => !document.querySelector('[data-go]')?.disabled, null, { timeout: 30000 });
await click('[data-go]');
for (let i = 0; i < 3; i++) {
  await click('.opt');
  if (i === 0) await shot('question');
  await click('[data-next]');
}
await page.waitForSelector('.transcript');
await click('[data-tr]');
await shot('transcript');
await click('[data-next]');
step('dinleme tamam');

// Konuşma
let spoken = 0;
while (await page.locator('.speak [data-mic]').count() && !(await page.locator('text=Günlük görev tamam').count())) {
  if (await page.locator('.flow-body .opt').count()) break;
  await click('.speak [data-mic]');
  await page.waitForSelector('.speak-result .score');
  if (spoken === 0) await shot('speak-shadow');
  if (spoken === 3) await shot('speak-role');
  await click('[data-next]');
  spoken++;
  if (await page.locator('text=📖 Okuma').count()) break;
}
step(`konuşma: ${spoken} alıştırma`);

// Okuma
await page.waitForSelector('text=📖 Okuma');
await shot('reading');
await click('[data-q]');
for (let i = 0; i < 3; i++) { await click('.opt'); await click('[data-next]'); }
await page.waitForSelector('text=Günlük görev tamam');
await shot('done');
step('görev bitti');
await click('[data-home]');
await page.waitForSelector('text=Bugünkü görev tamam');
await shot('home-done');

// Ünite ve test
await click('.unit-card');
await page.waitForSelector('text=Ünite testi');
await shot('unit');
await click('a[href^="#/test/"]');
for (let i = 0; i < 8; i++) {
  if (await page.locator('.speak [data-mic]').count()) {
    await click('.speak [data-mic]');
    await page.waitForSelector('.speak-result .score');
    await click('[data-next]');
  } else {
    // doğru cevabı bilmeden ilkini seç
    await click('.opt');
  }
  await page.waitForTimeout(350);
}
await page.waitForSelector('.score-big');
await shot('test-result');
step(`test sonucu: ${await page.locator('.score-big').textContent()}`);
await click('[data-close]');

// Rozetler, yol, ayarlar
await page.goto(BASE + '#/rozetler');
await page.waitForSelector('.badge-grid');
await shot('badges');
step(`kazanılan rozet: ${await page.locator('.badge.got').count()}`);
await page.goto(BASE + '#/yol');
await page.waitForSelector('.level-block');
await shot('path');
await page.goto(BASE + '#/yol/de');
await page.waitForSelector('text=ana dilim olsun');
await page.goto(BASE + '#/ayarlar');
await page.waitForSelector('text=Yedek');
await shot('settings');

// Ebeveyn
await page.goto(BASE + '#/ebeveyn');
await page.fill('[data-pin]', '1234');
await click('[data-ok]');
await page.fill('[data-pin]', '1234');
await click('[data-ok]');
await page.waitForSelector('text=Ebeveyn ekranı');
await page.waitForSelector('.tbl');
await shot('parent');
const parentText = await page.locator('.page').innerText();
step('ebeveyn ekranı: ' + parentText.split('\n').slice(1, 8).join(' | '));

// Kalıcılık: yeniden yükle
await page.goto(BASE + '#/ana');
await page.reload();
await page.waitForSelector('text=Bugünkü görev tamam');
step('yeniden yüklemeden sonra ilerleme korundu');

// Kayıt modu (konuşma tanıma yok) — iPhone ana ekran yedeği
const ctx2 = await browser.newContext({ ...devices['iPhone 13'], serviceWorkers: 'block' });
await ctx2.addInitScript(() => {
  delete window.webkitSpeechRecognition; delete window.SpeechRecognition;
  window.speechSynthesis && (window.speechSynthesis.speak = (u) => setTimeout(() => u.onend?.(), 10));
});
const p2 = await ctx2.newPage();
p2.on('pageerror', (e) => errors.push('kayıt modu: ' + e.message));
await p2.goto(BASE);
await p2.waitForSelector('text=Dil Yolu’na hoş geldin');
await p2.click('[data-next]');
await p2.click('[data-topic="sports"]');
await p2.click('[data-next]');
await p2.click('[data-lvl="a2"]');
await p2.click('[data-mic]');
await p2.waitForSelector('text=Kaydet & karşılaştır');
await p2.click('[data-finish]');
await p2.waitForSelector('text=A2 · Temel');
step('A2 başlangıcı ve kayıt modu uyarısı çalışıyor');
await ctx2.close();

await browser.close();
if (errors.length) {
  console.error('HATALAR:\n' + errors.join('\n'));
  process.exit(1);
}
console.log('✓ Uçtan uca test geçti');
