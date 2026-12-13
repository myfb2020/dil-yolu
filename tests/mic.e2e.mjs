// Mikrofon testi: mikrofon yalnızca 🎤'a basınca açılmalı ve hemen kapanmalı.
// Çalıştırma: python3 -m http.server 8765 &  node tests/mic.e2e.mjs
import { createRequire } from 'node:module';
const { chromium, devices } = createRequire(import.meta.url)('playwright');

const BASE = process.env.BASE || 'http://localhost:8765/';
const browser = await chromium.launch({ args: ['--use-fake-device-for-media-stream', '--use-fake-ui-for-media-stream'] });
const failures = [];
const check = (cond, msg) => { console.log(cond ? '✓' : '✗', msg); if (!cond) failures.push(msg); };

const state = JSON.stringify({ profile: { onboarded: true, interests: ['games'], activeLang: 'en', nick: '', secondLang: null, startLevel: 'a1' }, settings: { speechMode: 'auto' } });

async function setup(withStt) {
  const ctx = await browser.newContext({ ...devices['iPhone 13'], serviceWorkers: 'block', permissions: ['microphone'] });
  await ctx.addInitScript(([withStt, state]) => {
    localStorage.setItem('dilyolu.v1', state);
    // Açık mikrofon izleri
    window.__tracks = [];
    const orig = navigator.mediaDevices.getUserMedia.bind(navigator.mediaDevices);
    navigator.mediaDevices.getUserMedia = async (c) => { const s = await orig(c); window.__tracks.push(...s.getTracks()); return s; };
    window.__liveTracks = () => window.__tracks.filter((t) => t.readyState === 'live').length;
    // Sahte konuşma tanıma: çalışırken sayılır
    window.__recLive = 0;
    if (withStt) {
      class FakeRec {
        start() { window.__recLive++; this.live = true; this.t = setTimeout(() => { if (!this.live) return; this.onresult?.({ results: [[{ transcript: window.__answer || 'hello', confidence: 0.9 }]] }); this.onend?.(); }, window.__delay ?? 50); }
        stop() { this.abort(); }
        abort() { if (this.live) { this.live = false; window.__recLive--; clearTimeout(this.t); } }
      }
      window.webkitSpeechRecognition = FakeRec;
      window.SpeechRecognition = FakeRec;
    } else {
      delete window.webkitSpeechRecognition; delete window.SpeechRecognition;
    }
    window.speechSynthesis && (window.speechSynthesis.speak = (u) => setTimeout(() => u.onend?.(), 5));
    window.confirm = () => true;
  }, [withStt, state]);
  const page = await ctx.newPage();
  page.on('pageerror', (e) => failures.push('sayfa hatası: ' + e.message));
  return { ctx, page };
}

const live = (p) => p.evaluate(() => window.__liveTracks());
const recLive = (p) => p.evaluate(() => window.__recLive);
const toSpeak = async (p) => {
  await p.goto(BASE + '#/pratik/a1-u01/speak');
  await p.waitForSelector('.speak [data-mic]');
};

// --- Kayıt modu (iPhone ana ekran yedeği) ---
{
  const { ctx, page } = await setup(false);
  await page.goto(BASE + '#/ana');
  await page.waitForSelector('text=BUGÜNÜN GÖREVİ');
  check(await live(page) === 0, 'kayıt modu: açılışta mikrofon kapalı');
  await toSpeak(page);
  check(await live(page) === 0, 'kayıt modu: konuşma ekranı açıldığında mikrofon hâlâ kapalı');
  await page.click('.speak [data-mic]');
  await page.waitForFunction(() => window.__liveTracks() > 0);
  check(true, 'kayıt modu: 🎤 basınca mikrofon açıldı');
  await page.click('.speak [data-mic]'); // kaydı durdur
  await page.waitForSelector('[data-rate]');
  check(await live(page) === 0, 'kayıt modu: kayıt bitince mikrofon kapandı');

  await page.click('.speak [data-mic]');
  await page.waitForFunction(() => window.__liveTracks() > 0);
  await page.evaluate(() => { location.hash = '#/ana'; });
  await page.waitForSelector('text=BUGÜNÜN GÖREVİ');
  await page.waitForTimeout(200);
  check(await live(page) === 0, 'kayıt modu: kayıt sırasında ekran değişince mikrofon kapandı');

  await toSpeak(page);
  await page.click('.speak [data-mic]');
  await page.waitForFunction(() => window.__liveTracks() > 0);
  await page.evaluate(() => {
    Object.defineProperty(document, 'visibilityState', { value: 'hidden', configurable: true });
    document.dispatchEvent(new Event('visibilitychange'));
  });
  await page.waitForTimeout(200);
  check(await live(page) === 0, 'kayıt modu: uygulama arka plana geçince mikrofon kapandı');
  await ctx.close();
}

// --- Konuşma tanıma modu ---
{
  const { ctx, page } = await setup(true);
  await toSpeak(page);
  check(await recLive(page) === 0, 'tanıma: ekran açılınca dinleme başlamadı');
  await page.click('.speak [data-mic]');
  await page.waitForSelector('.speak-result .score');
  check(await recLive(page) === 0, 'tanıma: cevap gelince dinleme durdu');
  check(await live(page) === 0, 'tanıma: ek mikrofon akışı yok');

  await page.evaluate(() => { window.__delay = 60000; });
  await page.click('.speak [data-mic]');
  check(await recLive(page) === 1, 'tanıma: 🎤 basınca dinleme başladı');
  await page.click('.speak [data-mic]');
  await page.waitForTimeout(100);
  check(await recLive(page) === 0, 'tanıma: 🎤 tekrar basınca dinleme durdu');

  await page.click('.speak [data-mic]');
  await page.click('[data-skip]'); // sonraki alıştırmaya geç
  await page.waitForTimeout(100);
  check(await recLive(page) === 0, 'tanıma: sonraki alıştırmaya geçince dinleme durdu');

  await page.click('.speak [data-mic]');
  await page.evaluate(() => { location.hash = '#/ayarlar'; });
  await page.waitForSelector('text=Yedek');
  check(await recLive(page) === 0, 'tanıma: ekran değişince dinleme durdu');

  await toSpeak(page);
  await page.click('.speak [data-mic]');
  await page.evaluate(() => {
    Object.defineProperty(document, 'visibilityState', { value: 'hidden', configurable: true });
    document.dispatchEvent(new Event('visibilitychange'));
  });
  check(await recLive(page) === 0, 'tanıma: uygulama arka plana geçince dinleme durdu');
  await ctx.close();
}

await browser.close();
if (failures.length) { console.error(`\n✗ ${failures.length} başarısız`); process.exit(1); }
console.log('\n✓ Mikrofon testi geçti');
