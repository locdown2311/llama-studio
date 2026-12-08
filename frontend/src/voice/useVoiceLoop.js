import { reactive } from 'vue';
import { encodeWav16k } from './wav.js';

/**
 * Conversa por voz contínua: o microfone fica ligado, a detecção de fala (energia do sinal com piso de ruído que
 * se adapta) corta cada frase sua, ela é transcrita e enviada; a resposta é falada frase por frase. Se você falar
 * enquanto a voz fala, ela se cala e escuta (interrupção).
 *
 * services:
 *   transcribe(wav) → Promise<string>      ouvir (Whisper local ou NVIDIA)
 *   utterance(text)                        o que fazer com a frase ouvida (enviar no chat)
 *   synth(text) → Promise<string|null>     URL de áudio da frase (NVIDIA) ou null para a voz do sistema
 *   lang()                                  idioma da voz do sistema ("pt-BR")
 */
export function useVoiceLoop(services) {
  const state = reactive({ status: 'off', level: 0, heard: '', error: '', speaking: '' });
  let ctx = null, stream = null, node = null;
  let floor = 0.006, voiced = 0, silent = 0, chunks = [], pre = [], capturing = false, startAt = 0;
  const queue = [];
  let playing = null, audio = null, speakGen = 0, prefetch = null;

  const FRAME_SPEECH = 2;     // ~170 ms acima do limiar para começar
  const FRAME_SILENCE = 10;   // ~850 ms de silêncio para terminar a frase
  const MAX_MS = 30000;

  function threshold() {
    // a voz do sistema não passa pelo cancelamento de eco: falando, exige mais energia para interromper
    const k = state.status === 'speaking' ? 4.5 : 3;
    return Math.max(floor * k, state.status === 'speaking' ? 0.03 : 0.015);
  }

  function onAudio(e) {
    const data = new Float32Array(e.inputBuffer.getChannelData(0));
    let sum = 0;
    for (let i = 0; i < data.length; i++) sum += data[i] * data[i];
    const rms = Math.sqrt(sum / data.length);
    state.level = Math.min(1, rms * 12);
    const busy = state.status === 'transcribing';
    if (!capturing) {
      pre.push(data); if (pre.length > 3) pre.shift();
      if (rms > threshold() && !busy) {
        if (++voiced >= FRAME_SPEECH) {
          capturing = true; silent = 0; startAt = Date.now(); chunks = [...pre];
          if (state.status === 'speaking') stopSpeaking();
          state.status = 'hearing';
        }
      } else {
        voiced = 0;
        floor = floor * 0.95 + Math.min(rms, 0.05) * 0.05;
      }
      return;
    }
    chunks.push(data);
    silent = rms > threshold() * 0.7 ? 0 : silent + 1;
    if (silent >= FRAME_SILENCE || Date.now() - startAt > MAX_MS) finishUtterance();
  }

  async function finishUtterance() {
    capturing = false; voiced = 0;
    const wav = encodeWav16k(chunks, ctx.sampleRate, 0.4);
    chunks = [];
    if (!wav) { state.status = 'listening'; return; }
    state.status = 'transcribing';
    try {
      const text = String(await services.transcribe(wav) || '').trim();
      if (state.status === 'off') return;
      // ruído virou "Obrigado." ou pontuação solta: ignora
      if (!text || text.replace(/[^\p{L}\p{N}]/gu, '').length < 2) { state.status = 'listening'; return; }
      state.heard = text;
      state.status = 'waiting';
      services.utterance(text);
    } catch (err) {
      state.error = err.message || String(err);
      if (state.status !== 'off') state.status = 'listening';
    }
  }

  async function start() {
    if (state.status !== 'off') return;
    state.error = '';
    try {
      stream = await navigator.mediaDevices.getUserMedia({ audio: { channelCount: 1, echoCancellation: true, noiseSuppression: true, autoGainControl: true } });
    } catch (err) { state.error = err.message || String(err); return false; }
    ctx = new (window.AudioContext || window.webkitAudioContext)();
    const src = ctx.createMediaStreamSource(stream);
    node = ctx.createScriptProcessor(4096, 1, 1);
    node.onaudioprocess = onAudio;
    src.connect(node); node.connect(ctx.destination);
    floor = 0.006; voiced = 0; capturing = false; pre = [];
    state.status = 'listening';
    return true;
  }

  function stop() {
    stopSpeaking();
    try { node?.disconnect(); } catch { /* já desligado */ }
    stream?.getTracks().forEach((t) => t.stop());
    ctx?.close().catch(() => {});
    ctx = stream = node = null;
    capturing = false; chunks = [];
    state.status = 'off'; state.level = 0; state.speaking = '';
  }

  /** Põe uma frase na fila da voz. */
  function speak(text) {
    if (state.status === 'off' || !text) return;
    queue.push(text);
    if (!playing) playNext(speakGen);
    else if (!prefetch && queue.length === 1) prefetch = fetchAudio(queue[0]);
  }

  function fetchAudio(text) {
    return Promise.resolve(services.synth(text)).catch(() => null);
  }

  async function playNext(gen) {
    if (gen !== speakGen) return;
    const text = queue.shift();
    if (!text) { playing = null; state.speaking = ''; if (state.status === 'speaking') state.status = 'listening'; return; }
    playing = text;
    const url = await (prefetch || fetchAudio(text));
    prefetch = queue.length ? fetchAudio(queue[0]) : null;
    if (gen !== speakGen || state.status === 'off') return;
    if (!capturing) state.status = 'speaking';
    state.speaking = text;
    await new Promise((done) => {
      if (url) {
        audio = new Audio(url);
        audio.onended = audio.onerror = done;
        audio.play().catch(done);
      } else if ('speechSynthesis' in window) {
        const u = new SpeechSynthesisUtterance(text);
        u.lang = services.lang();
        const v = speechSynthesis.getVoices().find((x) => x.lang?.toLowerCase().startsWith(u.lang.slice(0, 2).toLowerCase()));
        if (v) u.voice = v;
        u.onend = u.onerror = done;
        speechSynthesis.speak(u);
      } else done();
    });
    audio = null;
    playNext(gen);
  }

  /** Cala a voz e esvazia a fila (interrupção ou fim). */
  function stopSpeaking() {
    speakGen++;
    queue.length = 0; prefetch = null; playing = null; state.speaking = '';
    try { audio?.pause(); } catch { /* já parado */ }
    audio = null;
    if ('speechSynthesis' in window) speechSynthesis.cancel();
    if (state.status === 'speaking') state.status = 'listening';
  }

  /** A resposta terminou e não há nada a falar: volta a escutar. */
  function idle() {
    if (state.status === 'waiting' && !playing && !queue.length) state.status = 'listening';
  }

  return { state, start, stop, speak, stopSpeaking, idle };
}
