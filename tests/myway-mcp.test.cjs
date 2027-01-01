const { test } = require('node:test');
const assert = require('node:assert/strict');
const crypto = require('node:crypto');
const { createHandler } = require('../netlify/functions/mcp.js');
const { TOOLS } = require('../netlify/lib/myway-mcp.cjs');

const KEY = 'k'.repeat(43);
const HASH = crypto.createHash('sha256').update(KEY).digest('hex');
const NOW = Date.parse('2027-01-01T08:00:00Z'); // 10:00 in Israel

function setup(doc = {}) {
  const docs = { 'users/u1': { mcp_key_hash: HASH, ...doc } };
  const store = {
    async findUidByField(field, value) { return Object.entries(docs).filter(([, d]) => d[field] === value).map(([p]) => p.split('/')[1])[0] || null; },
    transaction: async fn => fn({ get: async p => structuredClone(docs[p] || null), merge: (p, d) => { docs[p] = { ...docs[p], ...structuredClone(d) }; } })
  };
  const handler = createHandler({ runtime: () => ({ store }), now: () => NOW });
  let id = 0;
  const rpc = async (method, params, key = KEY) => {
    const r = await handler({ httpMethod: 'POST', path: '/mcp/' + key, headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ jsonrpc: '2.0', id: ++id, method, params }) });
    return { status: r.statusCode, body: r.body ? JSON.parse(r.body) : null };
  };
  const call = async (name, args) => (await rpc('tools/call', { name, arguments: args })).body.result;
  return { docs, handler, rpc, call, user: () => docs['users/u1'] };
}

test('handshake, tool list and key checks', async () => {
  const { rpc, handler } = setup();
  const init = await rpc('initialize', { protocolVersion: '2025-06-18', capabilities: {}, clientInfo: { name: 'claude' } });
  assert.equal(init.status, 200);
  assert.equal(init.body.result.protocolVersion, '2025-06-18');
  assert.ok(init.body.result.capabilities.tools);
  const list = await rpc('tools/list');
  assert.deepEqual(list.body.result.tools.map(t => t.name), TOOLS.map(t => t.name));
  assert.ok(list.body.result.tools.every(t => t.inputSchema && !t.apply));
  assert.equal((await rpc('tools/list', {}, 'x'.repeat(43))).status, 401);
  assert.equal((await handler({ httpMethod: 'GET', path: '/mcp/' + KEY, headers: {} })).statusCode, 405);
  const note = await handler({ httpMethod: 'POST', path: '/mcp/' + KEY, headers: {}, body: JSON.stringify({ jsonrpc: '2.0', method: 'notifications/initialized' }) });
  assert.equal(note.statusCode, 202);
});

test('tools add entries in the shapes the app uses, without touching other data', async () => {
  const { call, user } = setup({
    tasks: { '2027-01-01': [{ id: 1, text: 'old', done: true }] },
    habits_def: [{ id: 'hab_1', icon: '💧', label: 'שתיית מים' }],
    dl_books: [{ id: 'b1', title: 'Sapiens', pages: 400, cur: 100, status: 'reading', log: {} }],
    dl_money: { exp: [{ id: 'e0', amt: 10, cat: 'food', date: '2026-12-31', note: '' }], jar: { name: 'Trip', goal: 1000, saved: 50 }, budget: 3000 },
    profile: { name: 'keep me' }
  });
  let r = await call('add_expense', { amount: 50, category: 'fun', note: '<b>coffee</b>' });
  assert.equal(r.isError, undefined);
  assert.equal(user().dl_money.exp.length, 2);
  assert.deepEqual({ ...user().dl_money.exp[1], id: 'x' }, { id: 'x', amt: 50, cat: 'fun', date: '2027-01-01', note: 'bcoffee/b' });
  assert.equal(user().dl_money.budget, 3000);
  await call('add_savings', { amount: 25 });
  assert.equal(user().dl_money.jar.saved, 75);
  await call('add_task', { text: 'Call mom', date: 'tomorrow', top_three: true });
  assert.equal(user().tasks['2027-01-02'][0].text, 'Call mom');
  assert.equal(user().tasks['2027-01-02'][0].top, true);
  assert.equal(user().tasks['2027-01-01'][0].text, 'old');
  await call('add_timeline_block', { title: 'Gym', start: '18:30', duration_minutes: 45, color: 2 });
  assert.deepEqual({ ...user().dl_blocks['2027-01-01'][0], id: 'x' }, { id: 'x', t: 'Gym', s: 1110, d: 45, c: 2 });
  await call('add_walk', { steps: 6500 });
  assert.equal(user().dl_walks[0].km, 5);
  await call('add_water', { glasses: 2 }); await call('add_water', {});
  assert.equal(user().dl_water['2027-01-01'], 3);
  await call('mark_habit_done', { habit: 'מים' });
  assert.equal(user().habit_log['2027-01-01'].hab_1, true);
  r = await call('log_reading', { book: 'sapiens', pages_read: 20 });
  assert.match(r.content[0].text, /120\/400/);
  assert.equal(user().dl_books[0].log['2027-01-01'], 20);
  await call('add_book', { title: 'Dune', total_pages: 600 });
  assert.equal(user().dl_books[1].status, 'reading');
  await call('add_goal', { title: 'Marathon', due: '2027-06-01', milestones: ['10k', 'half'] });
  assert.equal(user().dl_goals[0].ms.length, 2);
  await call('add_note', { text: 'idea' });
  assert.equal(user().quick_notes[0].text, 'idea');
  r = await call('log_food', { description: 'חביתה ולחם', calories: 380, protein_g: 18, carbs_g: 30, fat_g: 20, time: '8:15' });
  assert.match(r.content[0].text, /380 kcal/);
  assert.deepEqual({ ...user().nut['2027-01-01'][0], id: 0 }, { id: 0, desc: 'חביתה ולחם', time: '08:15', cal: 380, p: 18, c: 30, f: 20 });
  await call('log_food', { description: 'קפה', calories: 60 });
  assert.equal(user().nut['2027-01-01'][1].time, '10:00');
  await call('set_calories_burned', { calories: 450 });
  assert.equal(user().burns['2027-01-01'], 450);
  assert.deepEqual(user().profile, { name: 'keep me' });
  const o = JSON.parse((await call('myway_overview', {})).content[0].text);
  assert.equal(o.date, '2027-01-01');
  assert.equal(o.water_glasses, 3);
  assert.equal(o.spending_this_month.total, 50);
  assert.equal(o.nutrition.eaten.kcal, 440);
  assert.equal(o.nutrition.burned_kcal, 450);
});

test('bad input is reported to Claude and saves nothing', async () => {
  const { call, user } = setup();
  for (const [name, args] of [['add_expense', { amount: -5 }], ['add_task', { text: '  ' }], ['add_timeline_block', { title: 'x', start: '25:00' }],
    ['add_walk', {}], ['log_food', { description: 'x', calories: -1 }], ['log_food', { calories: 100 }], ['mark_habit_done', { habit: 'nope' }], ['log_reading', { book: 'nope', pages_read: 3 }], ['add_task', { text: 'x', date: 'someday' }], ['nope', {}]]) {
    const r = await call(name, args);
    assert.equal(r.isError, true, name);
  }
  assert.deepEqual(Object.keys(user()), ['mcp_key_hash']);
});
