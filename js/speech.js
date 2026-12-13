// Ses sentezi (TTS), konuşma tanıma (STT) ve kayıt yedeği.

const synth = typeof window !== 'undefined' ? window.speechSynthesis : null;
let voices = [];

function loadVoices() {
  if (synth) voices = synth.getVoices();
}
if (synth) {
  loadVoices();
  synth.addEventListener?.('voiceschanged', loadVoices);
}

// Yüksek kaliteli sesleri öne al (iOS'ta "Enhanced"/"Premium" sesler daha doğaldır).
function rankVoice(v) {
  let s = 0;
  if (/premium|enhanced|natural|neural/i.test(v.name)) s += 10;
  if (v.localService) s += 2;
  if (/novelty|whisper|bells|bubbles|cellos|organ|zarvox|trinoids|bad news|good news|boing|jester|superstar|wobble|bahh|albert|fred|junior|ralph|kathy|grandma|grandpa|eddy|flo|reed|rocko|sandy|shelley/i.test(v.name)) s -= 20;
  return s;
}

export function voicesFor(langTag) {
  const base = langTag.split('-')[0];
  const exact = voices.filter((v) => v.lang.replace('_', '-').toLowerCase() === langTag.toLowerCase());
  const loose = voices.filter((v) => v.lang.toLowerCase().startsWith(base));
  const list = (exact.length ? exact : loose).slice().sort((a, b) => rankVoice(b) - rankVoice(a));
  return list;
}

export function ttsAvailable() {
  return !!synth;
}

export function stopSpeaking() {
  if (synth) synth.cancel();
}

// Metni seslendirir; bitince çözülen bir Promise döner.
// speaker: 0/1 — diyalogda iki farklı ses (yoksa farklı ton).
export function speak(text, { lang = 'en-US', rate = 1, speaker = 0 } = {}) {
  return new Promise((resolve) => {
    if (!synth) return resolve();
    const u = new SpeechSynthesisUtterance(text);
    u.lang = lang;
    u.rate = rate;
    const list = voicesFor(lang);
    if (list.length) {
      u.voice = list[speaker % list.length] || list[0];
      if (list.length < 2 && speaker === 1) u.pitch = 1.25;
    } else if (speaker === 1) u.pitch = 1.25;
    let done = false;
    const finish = () => { if (!done) { done = true; clearTimeout(timer); resolve(); } };
    u.onend = finish;
    u.onerror = finish;
    // Bazı cihazlarda onend gelmez — süre tahminiyle güvenlik zamanlayıcısı
    const est = (text.split(/\s+/).length * 450) / rate + 1500;
    const timer = setTimeout(finish, est);
    synth.speak(u);
  });
}

// ---------- Konuşma tanıma ----------
const Recognition = typeof window !== 'undefined' ? window.SpeechRecognition || window.webkitSpeechRecognition : null;

export function sttSupported() {
  return !!Recognition;
}

export function isStandalone() {
  return (typeof window !== 'undefined') &&
    (window.matchMedia?.('(display-mode: standalone)').matches || window.navigator.standalone === true);
}

export function isIOS() {
  const ua = navigator.userAgent;
  return /iPhone|iPad|iPod/.test(ua) || (ua.includes('Mac') && 'ontouchend' in document);
}

let active = null;

// Dinler ve {alternatives:[{transcript, confidence}]} döner. Hata kodu ile reddeder.
export function listen(lang = 'en-US', { maxMs = 9000 } = {}) {
  return new Promise((resolve, reject) => {
    if (!Recognition) return reject(Object.assign(new Error('unsupported'), { code: 'unsupported' }));
    stopSpeaking();
    const rec = new Recognition();
    active = rec;
    rec.lang = lang;
    rec.interimResults = false;
    rec.maxAlternatives = 4;
    rec.continuous = false;
    let got = null;
    let settled = false;
    const end = (fn, val) => { if (!settled) { settled = true; clearTimeout(t); active = null; fn(val); } };
    rec.onresult = (e) => {
      const res = e.results[0];
      const alts = [];
      for (let i = 0; i < res.length; i++) alts.push({ transcript: res[i].transcript, confidence: res[i].confidence || 0 });
      got = alts;
      end(resolve, { alternatives: alts });
    };
    rec.onerror = (e) => end(reject, Object.assign(new Error(e.error || 'error'), { code: e.error || 'error' }));
    rec.onend = () => {
      if (got) end(resolve, { alternatives: got });
      else end(reject, Object.assign(new Error('no-speech'), { code: 'no-speech' }));
    };
    const t = setTimeout(() => { try { rec.stop(); } catch { /* yoksay */ } }, maxMs);
    try { rec.start(); } catch (e) { end(reject, Object.assign(e, { code: 'start-failed' })); }
  });
}

export function stopListening() {
  if (active) { try { active.stop(); } catch { /* yoksay */ } }
}

// Tanıma hatası, kalıcı bir "bu ortamda çalışmıyor" durumu mu?
export function isFatalSttError(code) {
  return ['not-allowed', 'service-not-allowed', 'unsupported', 'start-failed', 'audio-capture', 'language-not-supported'].includes(code);
}

// ---------- Kayıt yedeği (konuşma tanıma yoksa) ----------
export function recorderSupported() {
  return typeof window !== 'undefined' && !!window.MediaRecorder && !!navigator.mediaDevices?.getUserMedia;
}

let stream = null;

export async function record(maxMs = 6000, onStart) {
  if (!stream) stream = await navigator.mediaDevices.getUserMedia({ audio: true });
  const mime = ['audio/mp4', 'audio/webm', ''].find((m) => m === '' || MediaRecorder.isTypeSupported?.(m));
  const mr = new MediaRecorder(stream, mime ? { mimeType: mime } : undefined);
  const chunks = [];
  mr.ondataavailable = (e) => e.data.size && chunks.push(e.data);
  const stopped = new Promise((r) => { mr.onstop = r; });
  mr.start();
  onStart?.(() => mr.state === 'recording' && mr.stop());
  const t = setTimeout(() => mr.state === 'recording' && mr.stop(), maxMs);
  await stopped;
  clearTimeout(t);
  return URL.createObjectURL(new Blob(chunks, { type: mr.mimeType || 'audio/mp4' }));
}

export function releaseMic() {
  if (stream) { stream.getTracks().forEach((t) => t.stop()); stream = null; }
}
