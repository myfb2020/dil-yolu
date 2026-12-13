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
// Mikrofon yalnızca kullanıcı 🎤'a dokununca açılır ve cevap gelir gelmez kapanır.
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

let activeRec = null; // çalışan tanıma
let cancelListen = null; // bekleyen listen() sözünü iptal eder

function killRec(rec) {
  if (!rec) return;
  rec.onresult = rec.onerror = rec.onend = null;
  try { rec.abort(); } catch { try { rec.stop(); } catch { /* yoksay */ } }
}

// Dinler ve {alternatives:[{transcript, confidence}]} döner. Hata kodu ile reddeder.
export function listen(lang = 'en-US', { maxMs = 9000 } = {}) {
  stopListening();
  return new Promise((resolve, reject) => {
    if (!Recognition) return reject(Object.assign(new Error('unsupported'), { code: 'unsupported' }));
    stopSpeaking();
    const rec = new Recognition();
    activeRec = rec;
    rec.lang = lang;
    rec.interimResults = false;
    rec.maxAlternatives = 4;
    rec.continuous = false;
    let settled = false;
    let timer = null;
    const end = (fn, val) => {
      if (settled) return;
      settled = true;
      clearTimeout(timer);
      if (activeRec === rec) { activeRec = null; cancelListen = null; }
      killRec(rec); // cevap gelir gelmez mikrofonu kapat
      fn(val);
    };
    cancelListen = () => end(reject, Object.assign(new Error('aborted'), { code: 'aborted' }));
    rec.onresult = (e) => {
      const res = e.results[0];
      const alts = [];
      for (let i = 0; i < res.length; i++) alts.push({ transcript: res[i].transcript, confidence: res[i].confidence || 0 });
      end(resolve, { alternatives: alts });
    };
    rec.onerror = (e) => end(reject, Object.assign(new Error(e.error || 'error'), { code: e.error || 'error' }));
    rec.onend = () => end(reject, Object.assign(new Error('no-speech'), { code: 'no-speech' }));
    timer = setTimeout(() => end(reject, Object.assign(new Error('no-speech'), { code: 'no-speech' })), maxMs);
    try { rec.start(); } catch (e) { end(reject, Object.assign(e, { code: 'start-failed' })); }
  });
}

export function stopListening() {
  if (cancelListen) cancelListen();
  else if (activeRec) { killRec(activeRec); activeRec = null; }
}

export function isFatalSttError(code) {
  return ['not-allowed', 'service-not-allowed', 'unsupported', 'start-failed', 'audio-capture', 'language-not-supported'].includes(code);
}

// ---------- Kayıt yedeği (konuşma tanıma yoksa) ----------
export function recorderSupported() {
  return typeof window !== 'undefined' && !!window.MediaRecorder && !!navigator.mediaDevices?.getUserMedia;
}

let stream = null; // yalnızca kayıt sürerken açık
let recorder = null;

// Bir kayıt yapar; bittiğinde mikrofon akışını tamamen kapatır.
export async function record(maxMs = 6000, onStart) {
  stopRecording();
  const s = await navigator.mediaDevices.getUserMedia({ audio: true });
  stream = s;
  let mr;
  try {
    const mime = ['audio/mp4', 'audio/webm', ''].find((m) => m === '' || MediaRecorder.isTypeSupported?.(m));
    mr = new MediaRecorder(s, mime ? { mimeType: mime } : undefined);
  } catch (e) {
    releaseMic();
    throw e;
  }
  recorder = mr;
  const chunks = [];
  mr.ondataavailable = (e) => e.data.size && chunks.push(e.data);
  const stopped = new Promise((r) => { mr.onstop = r; mr.onerror = r; });
  mr.start();
  onStart?.(() => mr.state === 'recording' && mr.stop());
  const t = setTimeout(() => mr.state === 'recording' && mr.stop(), maxMs);
  await stopped;
  clearTimeout(t);
  if (recorder === mr) recorder = null;
  if (stream === s) releaseMic();
  else s.getTracks().forEach((tr) => tr.stop());
  return URL.createObjectURL(new Blob(chunks, { type: mr.mimeType || 'audio/mp4' }));
}

function stopRecording() {
  if (recorder && recorder.state === 'recording') { try { recorder.stop(); } catch { /* yoksay */ } }
  recorder = null;
}

export function releaseMic() {
  if (stream) { stream.getTracks().forEach((t) => t.stop()); stream = null; }
}

// Mikrofonu kullanan her şeyi kapatır: tanıma, kayıt, akış.
export function releaseAudio() {
  stopListening();
  stopRecording();
  releaseMic();
}

export function micInUse() {
  return !!(activeRec || recorder || stream);
}

// Uygulama arka plana geçince veya sayfa kapanınca mikrofonu kapat
if (typeof document !== 'undefined') {
  document.addEventListener('visibilitychange', () => {
    if (document.visibilityState === 'hidden') { releaseAudio(); stopSpeaking(); }
  });
  window.addEventListener('pagehide', () => { releaseAudio(); stopSpeaking(); });
  window.addEventListener('blur', () => { if (document.visibilityState === 'hidden') releaseAudio(); });
}
