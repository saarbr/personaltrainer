'use strict';
// HTTPS endpoint for the MyWay connector in Claude (MCP, Streamable HTTP, stateless JSON).
// The connector URL is https://<site>/mcp/<key>. The key is created in MyWay's profile
// screen; only its SHA-256 hash is stored, on the owner's users/{uid} document.
const crypto = require('node:crypto');
const { handleMessage } = require('../lib/myway-mcp.cjs');

const headers = { 'Content-Type': 'application/json; charset=utf-8', 'Cache-Control': 'no-store', 'X-Content-Type-Options': 'nosniff' };
const reply = (statusCode, body, extra) => ({ statusCode, headers: { ...headers, ...extra }, body: body === null ? '' : JSON.stringify(body) });
const rpcError = (statusCode, code, message) => reply(statusCode, { jsonrpc: '2.0', id: null, error: { code, message } });

function keyFrom(event, h) {
  const seg = String(event.path || '').split('/').filter(Boolean).pop() || '';
  if (/^[A-Za-z0-9_-]{32,128}$/.test(seg)) return seg;
  const q = event.queryStringParameters?.key;
  if (typeof q === 'string' && /^[A-Za-z0-9_-]{32,128}$/.test(q)) return q;
  const m = /^Bearer ([A-Za-z0-9_-]{32,128})$/.exec(h.authorization || '');
  return m ? m[1] : null;
}

function createHandler({ runtime = () => require('../lib/jarvis-firebase.cjs').runtime(), now = Date.now } = {}) {
  return async event => {
    const h = Object.fromEntries(Object.entries(event.headers || {}).map(([k, v]) => [k.toLowerCase(), v]));
    if (event.httpMethod === 'OPTIONS') return reply(204, null, { Allow: 'POST' });
    if (event.httpMethod !== 'POST') return reply(405, { error: 'Use POST.' }, { Allow: 'POST' });
    const key = keyFrom(event, h);
    if (!key) return rpcError(401, -32001, 'Missing or invalid connector key.');
    const raw = event.isBase64Encoded ? Buffer.from(event.body || '', 'base64').toString('utf8') : event.body;
    if (typeof raw !== 'string' || Buffer.byteLength(raw) > 65536) return rpcError(413, -32600, 'Request too large.');
    let body; try { body = JSON.parse(raw); } catch { return rpcError(400, -32700, 'Parse error'); }
    let store, uid;
    try {
      ({ store } = runtime());
      uid = await store.findUidByField('mcp_key_hash', crypto.createHash('sha256').update(key).digest('hex'));
    } catch {
      console.error('myway_mcp_setup_failed');
      return rpcError(503, -32002, 'MyWay server is not configured for the connector.');
    }
    if (!uid) return rpcError(401, -32001, 'This connector link is not valid. Create a new one in MyWay → profile.');
    try {
      const batch = Array.isArray(body);
      const msgs = batch ? body.slice(0, 20) : [body];
      const out = (await Promise.all(msgs.map(m => handleMessage(m, { store, uid, now })))).filter(Boolean);
      if (!out.length) return reply(202, null);
      return reply(200, batch ? out : out[0]);
    } catch {
      console.error('myway_mcp_failed');
      return rpcError(500, -32603, 'Saving to MyWay failed. Try again.');
    }
  };
}
exports.createHandler = createHandler;
exports.handler = createHandler();
