// Run after cargo build --locked. Uses only local fixtures and a temporary Studio profile.
'use strict';
const assert = require('node:assert/strict');
const { spawn } = require('node:child_process');
const { mkdtempSync } = require('node:fs');
const { tmpdir } = require('node:os');
const { join, resolve } = require('node:path');
const { createServer } = require('node:http');
const { once } = require('node:events');
const { setTimeout: wait } = require('node:timers/promises');

function pdf() {
  const stream = 'BT /F1 12 Tf 36 120 Td (Studio PDF test) Tj ET';
  const objects = [
    '<< /Type /Catalog /Pages 2 0 R >>',
    '<< /Type /Pages /Count 1 /Kids [3 0 R] >>',
    '<< /Type /Page /Parent 2 0 R /MediaBox [0 0 300 300] /Resources << /Font << /F1 4 0 R >> >> /Contents 5 0 R >>',
    '<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica >>',
    '<< /Length ' + stream.length + ' >>\nstream\n' + stream + '\nendstream',
  ];
  let text = '%PDF-1.4\n', offsets = '0000000000 65535 f \n';
  objects.forEach((obj, i) => {
    offsets += String(text.length).padStart(10, '0') + ' 00000 n \n';
    text += (i + 1) + ' 0 obj\n' + obj + '\nendobj\n';
  });
  return text + 'xref\n0 6\n' + offsets + 'trailer\n<< /Size 6 /Root 1 0 R >>\nstartxref\n' + text.length + '\n%%EOF\n';
}

async function run() {
  const dir = mkdtempSync(join(tmpdir(), 'studio-reader-'));
  const calls = new Map();
  const filler = '<p>' + '介绍 do projeto. '.repeat(100) + '</p>';
  const unicode = 'á漢🍎'.repeat(12000);
  const fixtures = createServer((req, res) => {
    const path = req.url;
    calls.set(path, (calls.get(path) || 0) + 1);
    if (path === '/pdf') { res.setHeader('Content-Type', 'application/pdf'); return res.end(pdf()); }
    if (path === '/text') { res.setHeader('Content-Type', 'text/plain'); return res.end(unicode); }
    if (path === '/short') return res.end('42');
    if (path === '/private') res.setHeader('Cache-Control', 'no-store');
    res.setHeader('Content-Type', 'text/html');
    const pos = Number(path.slice(1)) || 0;
    res.end('<main>' + filler.repeat(pos) + '<h2>CUDA</h2><p>GPU-43</p>' + filler.repeat(10 - pos) + '</main>');
  });
  const free = createServer();
  await once(free.listen(0, '127.0.0.1'), 'listening');
  const port = free.address().port;
  await new Promise(resolve => free.close(resolve));
  await once(fixtures.listen(0, '127.0.0.1'), 'listening');
  const origin = 'http://127.0.0.1:' + fixtures.address().port;
  const api = 'http://127.0.0.1:' + port;
  const child = spawn(resolve('target/debug/llama-studio' + (process.platform === 'win32' ? '.exe' : '')), ['--navegador'], {
    cwd: dir, windowsHide: true, stdio: 'ignore',
    env: { ...process.env, STUDIO_DIR: dir, STUDIO_APP_DIR: dir, STUDIO_NO_OPEN: '1', STUDIO_PORT: String(port) },
  });
  try {
    await once(child, 'spawn');
    for (let i = 0; i < 100; i++) {
      if (child.exitCode !== null) throw Error('Backend stopped');
      if (await fetch(api).then(() => true, () => false)) break;
      await wait(100);
    }
    async function read(path, args = {}) {
      const res = await fetch(api + '/api/tools/call', {
        method: 'POST', headers: { 'X-Studio': '1', 'Content-Type': 'application/json' },
        body: JSON.stringify({ name: 'web_fetch', ws: dir, arguments: { url: origin + path, ...args } }),
        signal: AbortSignal.timeout(30000),
      });
      const r = await res.json();
      assert(!r.isError && r.data, JSON.stringify(r).slice(0, 250));
      return r;
    }
    await Promise.all([read('/1'), read('/1', { query: 'CUDA' }), read('/1', { mode: 'outline' })]);
    assert.equal(calls.get('/1'), 1);
    await read('/1', { refresh: true });
    assert.equal(calls.get('/1'), 2);
    await read('/private'); await read('/private');
    assert.equal(calls.get('/private'), 2);
    assert.equal((await read('/short')).data.returned_chars, 2);
    const pdfPage = await read('/pdf');
    assert.match(pdfPage.content, /Studio PDF test/);
    assert.equal(pdfPage.data.kind, 'pdf');
    let recovered = '', offset = 0;
    do {
      const { content, data } = await read('/text', { max_chars: 40000, offset });
      recovered += Array.from(content.slice(data.body_start)).slice(0, data.returned_chars).join('');
      offset = data.next_offset;
    } while (offset);
    assert.equal(recovered, unicode);
    const result = [];
    for (const mode of ['full', 'relevant']) {
      let hits = 0, chars = 0;
      for (let i = 0; i <= 10; i++) {
        const r = await read('/' + i, { mode, query: 'CUDA', max_chars: 6000 });
        if (r.content.includes('GPU-43')) hits++;
        chars += r.data.returned_chars;
      }
      result.push({ mode, hits, chars });
    }
    console.table(result);
    assert.equal(result[1].hits, 11);
    assert(result[1].chars < result[0].chars);
  } finally {
    child.kill();
    fixtures.close();
  }
}
run().catch(e => { console.error(e); process.exitCode = 1; });
