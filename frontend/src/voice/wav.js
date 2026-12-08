/** Float32 na taxa do microfone → WAV PCM 16 bits, 16 kHz, mono (média simples por janela). `null` se curto demais. */
export function encodeWav16k(chunks, rate, minSeconds = 0.3) {
  const total = chunks.reduce((n, c) => n + c.length, 0);
  if (total < rate * minSeconds) return null;
  const ratio = rate / 16000;
  const n = Math.floor(total / ratio);
  const out = new Int16Array(n);
  let ci = 0, off = 0, acc = 0, cnt = 0, oi = 0, pos = 0, next = ratio;
  while (ci < chunks.length && oi < n) {
    const c = chunks[ci];
    acc += c[off]; cnt++; pos++;
    if (pos >= next) { const v = Math.max(-1, Math.min(1, acc / cnt)); out[oi++] = v < 0 ? v * 0x8000 : v * 0x7fff; acc = 0; cnt = 0; next += ratio; }
    if (++off >= c.length) { off = 0; ci++; }
  }
  const buf = new ArrayBuffer(44 + oi * 2);
  const dv = new DataView(buf);
  const w = (o, s) => { for (let i = 0; i < s.length; i++) dv.setUint8(o + i, s.charCodeAt(i)); };
  w(0, 'RIFF'); dv.setUint32(4, 36 + oi * 2, true); w(8, 'WAVE'); w(12, 'fmt ');
  dv.setUint32(16, 16, true); dv.setUint16(20, 1, true); dv.setUint16(22, 1, true); dv.setUint32(24, 16000, true);
  dv.setUint32(28, 32000, true); dv.setUint16(32, 2, true); dv.setUint16(34, 16, true); w(36, 'data'); dv.setUint32(40, oi * 2, true);
  new Int16Array(buf, 44, oi).set(out.subarray(0, oi));
  return buf;
}
