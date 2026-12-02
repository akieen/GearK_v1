import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import vm from 'node:vm';

const source = fs.readFileSync(new URL('../src/api/client.js', import.meta.url), 'utf8')
  .replaceAll('import.meta.env.VITE_API_URL', 'undefined')
  .replace('export async function request', 'async function request')
  .replace('export default request;', 'globalThis.request = request;');

function client(fetch) {
  const context = vm.createContext({ fetch, URL, FormData, window: { location: { origin: 'https://shop.example.test', protocol: 'https:' } },
    localStorage: { getItem: (key) => key === 'geark_token' ? 'private-token' : 'guest', setItem() {} } });
  vm.runInContext(source, context);
  return context.request;
}

test('network failure sends credentials once; no localhost fallback', async () => {
  const calls = [];
  const request = client(async (...args) => { calls.push(args); throw new TypeError('Failed to fetch'); });
  await assert.rejects(request('/auth/login', { method: 'POST', body: '{"password":"private"}' }), { status: 0 });
  assert.equal(calls.length, 1);
  assert.equal(calls[0][0], '/api/auth/login');
  assert.equal(calls[0][1].redirect, 'error');
});

test('HTML 200 and invalid JSON fail instead of masquerading as success', async () => {
  for (const contentType of ['text/html', 'application/json']) {
    const request = client(async () => ({ ok: true, status: 200, headers: new Headers({ 'content-type': contentType }), json: async () => { throw new SyntaxError(); } }));
    await assert.rejects(request('/orders'), { status: 502 });
  }
});

test('HTTP errors preserve status and payload; abort does not retry', async () => {
  const request = client(async () => new Response(JSON.stringify({ message: 'Denied' }), { status: 403, headers: { 'content-type': 'application/json' } }));
  await assert.rejects(request('/orders'), (err) => err.status === 403 && err.data.message === 'Denied');
  const aborted = client(async () => { throw new DOMException('Cancelled', 'AbortError'); });
  await assert.rejects(aborted('/orders'), { name: 'AbortError' });
});

test('absolute/external endpoints are rejected before sending a token', async () => {
  let calls = 0;
  const request = client(async () => { calls++; });
  for (const endpoint of ['https://evil.example.test', '//evil.example.test', 'orders']) await assert.rejects(request(endpoint));
  assert.equal(calls, 0);
});
