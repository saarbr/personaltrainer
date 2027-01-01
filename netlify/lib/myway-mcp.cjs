'use strict';
// MyWay connector for Claude: a small MCP (Model Context Protocol) server.
// Claude's main chat calls these tools to add things to the user's MyWay data.
// The tools can add entries and mark progress; none of them delete or rewrite
// what is already there. All writes go to users/{uid}, the same document the
// app saves to, in the same shapes the app itself writes.

const TZ = 'Asia/Jerusalem';
const PROTOCOLS = ['2025-06-18', '2025-03-26', '2024-11-05'];
const CATS = { food: 'מזון וסופר', home: 'בית וחשבונות', transport: 'תחבורה', fun: 'בילויים', health: 'בריאות', shopping: 'קניות', other: 'אחר' };

class ToolError extends Error {}

const clean = (v, max = 300) => String(v ?? '').replace(/[<>]/g, '').replace(/\s+/g, ' ').trim().slice(0, max);
const num = v => { const n = typeof v === 'number' ? v : parseFloat(v); return Number.isFinite(n) ? n : NaN; };
const newId = now => now.toString(36) + Math.random().toString(36).slice(2, 6);

function localDate(now, offsetDays = 0) {
  const parts = new Intl.DateTimeFormat('en-CA', { timeZone: TZ, year: 'numeric', month: '2-digit', day: '2-digit' }).format(new Date(now));
  if (!offsetDays) return parts;
  const d = new Date(parts + 'T12:00:00Z'); d.setUTCDate(d.getUTCDate() + offsetDays);
  return d.toISOString().slice(0, 10);
}
function localTime(now) {
  return new Intl.DateTimeFormat('he-IL', { timeZone: TZ, hour: '2-digit', minute: '2-digit', hour12: false }).format(new Date(now));
}
function resolveDate(v, now) {
  if (v === undefined || v === null || v === '' || v === 'today') return localDate(now);
  if (v === 'tomorrow') return localDate(now, 1);
  if (v === 'yesterday') return localDate(now, -1);
  if (typeof v === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(v) && !isNaN(new Date(v + 'T12:00:00Z'))) return v;
  throw new ToolError('Invalid date "' + v + '". Use YYYY-MM-DD, "today", "tomorrow" or "yesterday".');
}
const hm = m => String(Math.floor(m / 60) % 24).padStart(2, '0') + ':' + String(m % 60).padStart(2, '0');

const dateProp = { type: 'string', description: 'YYYY-MM-DD, "today", "tomorrow" or "yesterday". Defaults to today (Israel time).' };
const add = { readOnlyHint: false, destructiveHint: false, idempotentHint: false, openWorldHint: false };

// Each tool: fields it touches, JSON schema, and apply(doc, args, now) → { set, text }.
const TOOLS = [
  {
    name: 'myway_overview', title: 'MyWay overview',
    description: 'Read the user\'s MyWay for a date: timeline blocks, tasks, habits, water, steps walked, books being read, goals, and this month\'s spending. Call this first to find habit names, book titles and expense categories.',
    inputSchema: { type: 'object', properties: { date: dateProp }, additionalProperties: false },
    annotations: { readOnlyHint: true, openWorldHint: false },
    apply(doc, a, now) {
      const date = resolveDate(a.date, now), month = date.slice(0, 7);
      const blocks = (doc.dl_blocks?.[date] || []).slice().sort((x, y) => x.s - y.s).map(b => hm(b.s) + '–' + hm(b.s + b.d) + ' ' + b.t);
      const tasks = (doc.tasks?.[date] || []).map(t => (t.done ? '[x] ' : '[ ] ') + t.text + (t.top ? ' (top 3)' : ''));
      const habits = (doc.habits_def || []).map(h => (doc.habit_log?.[date]?.[h.id] ? '[x] ' : '[ ] ') + h.label);
      const walks = (doc.dl_walks || []).filter(w => w.date === date);
      const money = doc.dl_money || {};
      const spent = (money.exp || []).filter(e => (e.date || '').startsWith(month)).reduce((s, e) => s + (+e.amt || 0), 0);
      const books = (doc.dl_books || []).filter(b => b.status === 'reading').map(b => b.title + ' — page ' + (b.cur || 0) + (b.pages ? '/' + b.pages : ''));
      const goals = (doc.dl_goals || []).map(g => g.title + (g.due ? ' (due ' + g.due + ')' : '') + ': ' + (g.ms || []).filter(m => m.done).length + '/' + (g.ms || []).length + ' milestones');
      const meals = (doc.nut?.[date] || []);
      const eaten = meals.reduce((t, e) => ({ cal: t.cal + (+e.cal || 0), p: t.p + (+e.p || 0), c: t.c + (+e.c || 0), f: t.f + (+e.f || 0) }), { cal: 0, p: 0, c: 0, f: 0 });
      const pr = doc.profile || {};
      const out = {
        date, timeline: blocks, tasks, habits,
        nutrition: {
          meals: meals.map(e => (e.time ? e.time + ' ' : '') + e.desc + ' — ' + e.cal + ' kcal, P' + e.p + ' C' + e.c + ' F' + e.f),
          eaten: { kcal: Math.round(eaten.cal), protein_g: Math.round(eaten.p), carbs_g: Math.round(eaten.c), fat_g: Math.round(eaten.f) },
          targets: { kcal: pr.target ?? null, protein_g: pr.protein ?? null, carbs_g: pr.carbs ?? null, fat_g: pr.fat ?? null },
          burned_kcal: doc.burns?.[date] || 0
        },
        water_glasses: doc.dl_water?.[date] || 0,
        walks_logged: walks.map(w => (w.steps || 0) + ' steps, ' + (w.km || 0) + ' km'),
        books_reading: books, goals,
        spending_this_month: { total: spent, budget: money.budget ?? null },
        savings_jar: money.jar ? money.jar.name + ': ' + money.jar.saved + '/' + money.jar.goal : null,
        expense_categories: CATS
      };
      return { text: JSON.stringify(out, null, 1) };
    }
  },
  {
    name: 'log_food', title: 'Log food', annotations: add,
    description: 'Log something the user ate or drank. Estimate calories and macros yourself from what they describe (portion sizes included), in grams. Log one entry per meal or item group; say what you logged with the numbers.',
    inputSchema: { type: 'object', required: ['description', 'calories'], additionalProperties: false, properties: {
      description: { type: 'string', description: 'Short Hebrew description, e.g. "חביתה משתי ביצים ולחם".' },
      calories: { type: 'number', minimum: 0, maximum: 10000 },
      protein_g: { type: 'number', minimum: 0, maximum: 1000 }, carbs_g: { type: 'number', minimum: 0, maximum: 2000 }, fat_g: { type: 'number', minimum: 0, maximum: 1000 },
      time: { type: 'string', description: 'HH:MM when eaten. Defaults to now (Israel time).' }, date: dateProp } },
    apply(doc, a, now) {
      const desc = clean(a.description, 120); if (!desc) throw new ToolError('description is required.');
      const cal = num(a.calories); if (!(cal >= 0) || cal > 10000) throw new ToolError('calories must be 0–10000.');
      const g = v => { const n = num(v); return n >= 0 && n <= 2000 ? Math.round(n * 10) / 10 : 0; };
      let time = localTime(now);
      if (a.time !== undefined) { const m = /^(\d{1,2}):(\d{2})$/.exec(a.time || ''); if (!m || +m[1] > 23 || +m[2] > 59) throw new ToolError('time must be HH:MM.'); time = m[1].padStart(2, '0') + ':' + m[2]; }
      const date = resolveDate(a.date, now), nut = Object.assign({}, doc.nut), list = [...(nut[date] || [])];
      list.push({ id: now + list.length, desc, time, cal: Math.round(cal), p: g(a.protein_g), c: g(a.carbs_g), f: g(a.fat_g) });
      nut[date] = list;
      const total = list.reduce((t, e) => t + (+e.cal || 0), 0), target = doc.profile?.target;
      return { set: { nut }, text: 'Logged "' + desc + '" (' + Math.round(cal) + ' kcal) on ' + date + '. Total that day: ' + Math.round(total) + ' kcal' + (target ? ' of ' + target : '') + '.' };
    }
  },
  {
    name: 'set_calories_burned', title: 'Set calories burned', annotations: { ...add, idempotentHint: true },
    description: 'Set how many calories the user burned in exercise on a day (replaces that day\'s value).',
    inputSchema: { type: 'object', required: ['calories'], additionalProperties: false, properties: { calories: { type: 'number', minimum: 0, maximum: 10000 }, date: dateProp } },
    apply(doc, a, now) {
      const cal = num(a.calories); if (!(cal >= 0) || cal > 10000) throw new ToolError('calories must be 0–10000.');
      const date = resolveDate(a.date, now), burns = Object.assign({}, doc.burns); burns[date] = Math.round(cal);
      return { set: { burns }, text: 'Burned calories on ' + date + ': ' + burns[date] + '.' };
    }
  },
  {
    name: 'add_expense', title: 'Add expense', annotations: add,
    description: 'Record money the user spent, in Israeli shekels (₪).',
    inputSchema: { type: 'object', required: ['amount'], additionalProperties: false, properties: {
      amount: { type: 'number', exclusiveMinimum: 0, description: 'Amount in ₪.' },
      category: { type: 'string', enum: Object.keys(CATS), description: 'food, home, transport, fun, health, shopping or other.' },
      note: { type: 'string', description: 'What it was for.' }, date: dateProp } },
    apply(doc, a, now) {
      const amt = num(a.amount); if (!(amt > 0) || amt > 1e7) throw new ToolError('amount must be a positive number.');
      const cat = CATS[a.category] ? a.category : 'other';
      const m = Object.assign({ exp: [], jar: { name: 'קרן חלומות', goal: 10000, saved: 0 }, budget: 5000 }, doc.dl_money);
      m.exp = [...(m.exp || []), { id: newId(now), amt: Math.round(amt * 100) / 100, cat, date: resolveDate(a.date, now), note: clean(a.note, 120) }];
      return { set: { dl_money: m }, text: 'Added expense ₪' + amt + ' (' + CATS[cat] + ').' };
    }
  },
  {
    name: 'add_savings', title: 'Add to savings jar', annotations: add,
    description: 'Deposit money (₪) into the user\'s savings jar.',
    inputSchema: { type: 'object', required: ['amount'], additionalProperties: false, properties: { amount: { type: 'number', exclusiveMinimum: 0 } } },
    apply(doc, a) {
      const amt = num(a.amount); if (!(amt > 0) || amt > 1e7) throw new ToolError('amount must be a positive number.');
      const m = Object.assign({ exp: [], budget: 5000 }, doc.dl_money);
      m.jar = Object.assign({ name: 'קרן חלומות', goal: 10000, saved: 0 }, m.jar);
      m.jar.saved = Math.round(((+m.jar.saved || 0) + amt) * 100) / 100;
      return { set: { dl_money: m }, text: 'Savings jar is now ₪' + m.jar.saved + ' of ₪' + m.jar.goal + '.' };
    }
  },
  {
    name: 'add_walk', title: 'Log a walk', annotations: add,
    description: 'Log a walk or steps. Give steps, km, or both.',
    inputSchema: { type: 'object', additionalProperties: false, properties: {
      steps: { type: 'integer', minimum: 0 }, km: { type: 'number', minimum: 0 }, minutes: { type: 'integer', minimum: 0 },
      note: { type: 'string' }, date: dateProp } },
    apply(doc, a, now) {
      const steps = Math.round(num(a.steps) || 0), km = num(a.km) || 0;
      if (!(steps > 0) && !(km > 0)) throw new ToolError('Give steps or km.');
      if (steps > 200000 || km > 300) throw new ToolError('That walk is too long to be real.');
      const w = { id: newId(now), date: resolveDate(a.date, now), steps: steps || Math.round(km * 1300), km: km || +(steps / 1300).toFixed(2), min: Math.round(num(a.minutes) || 0), note: clean(a.note, 120) };
      return { set: { dl_walks: [...(doc.dl_walks || []), w] }, text: 'Logged ' + w.steps + ' steps (' + w.km + ' km) on ' + w.date + '.' };
    }
  },
  {
    name: 'add_task', title: 'Add task', annotations: add,
    description: 'Add a task to the user\'s to-do list for a day.',
    inputSchema: { type: 'object', required: ['text'], additionalProperties: false, properties: {
      text: { type: 'string' }, top_three: { type: 'boolean', description: 'Mark it as one of the day\'s top three.' }, date: dateProp } },
    apply(doc, a, now) {
      const text = clean(a.text, 200); if (!text) throw new ToolError('text is required.');
      const date = resolveDate(a.date, now), tasks = Object.assign({}, doc.tasks), list = [...(tasks[date] || [])];
      const t = { id: now + list.length, text, done: false };
      if (a.top_three && list.filter(x => x.top && !x.done).length < 3) t.top = true;
      list.push(t); tasks[date] = list;
      return { set: { tasks }, text: 'Added task "' + text + '" for ' + date + (t.top ? ' (top 3)' : '') + '.' };
    }
  },
  {
    name: 'add_timeline_block', title: 'Add timeline block', annotations: add,
    description: 'Add a block of time to the day\'s timeline on the Today screen (for example work, a workout or reading).',
    inputSchema: { type: 'object', required: ['title', 'start'], additionalProperties: false, properties: {
      title: { type: 'string' }, start: { type: 'string', description: 'Start time, HH:MM (24h).' },
      duration_minutes: { type: 'integer', minimum: 15, maximum: 1440, description: 'Defaults to 60.' },
      color: { type: 'integer', minimum: 0, maximum: 6, description: '0 blue, 1 orange, 2 green, 3 yellow, 4 pink, 5 dark green, 6 purple.' },
      date: dateProp } },
    apply(doc, a, now) {
      const title = clean(a.title, 60); if (!title) throw new ToolError('title is required.');
      const m = /^(\d{1,2}):(\d{2})$/.exec(a.start || ''); if (!m || +m[1] > 23 || +m[2] > 59) throw new ToolError('start must be HH:MM.');
      const s = Math.min(+m[1] * 60 + +m[2], 1425), d = Math.min(Math.max(15, Math.round((num(a.duration_minutes) || 60) / 5) * 5), 1440 - s);
      const date = resolveDate(a.date, now), blocks = Object.assign({}, doc.dl_blocks);
      blocks[date] = [...(blocks[date] || []), { id: newId(now), t: title, s, d, c: Number.isInteger(a.color) && a.color >= 0 && a.color <= 6 ? a.color : 0 }];
      return { set: { dl_blocks: blocks }, text: 'Added "' + title + '" ' + hm(s) + '–' + hm(s + d) + ' on ' + date + '.' };
    }
  },
  {
    name: 'add_water', title: 'Add water', annotations: add,
    description: 'Add glasses of water the user drank.',
    inputSchema: { type: 'object', additionalProperties: false, properties: { glasses: { type: 'integer', minimum: 1, maximum: 20, description: 'Defaults to 1.' }, date: dateProp } },
    apply(doc, a, now) {
      const g = Math.round(num(a.glasses) || 1); if (g < 1 || g > 20) throw new ToolError('glasses must be 1–20.');
      const date = resolveDate(a.date, now), water = Object.assign({}, doc.dl_water);
      water[date] = (+water[date] || 0) + g;
      return { set: { dl_water: water }, text: 'Water on ' + date + ': ' + water[date] + ' glasses.' };
    }
  },
  {
    name: 'mark_habit_done', title: 'Mark habit done', annotations: { ...add, idempotentHint: true },
    description: 'Mark one of the user\'s daily habits as done. Use a habit name from myway_overview.',
    inputSchema: { type: 'object', required: ['habit'], additionalProperties: false, properties: { habit: { type: 'string' }, date: dateProp } },
    apply(doc, a, now) {
      const defs = doc.habits_def || [], q = clean(a.habit, 80).toLowerCase();
      const h = defs.find(x => x.id === a.habit) || defs.find(x => (x.label || '').toLowerCase() === q) || defs.find(x => q && (x.label || '').toLowerCase().includes(q));
      if (!h) throw new ToolError('No habit matches "' + a.habit + '". Habits: ' + (defs.map(x => x.label).join(', ') || 'none'));
      const date = resolveDate(a.date, now), log = Object.assign({}, doc.habit_log);
      log[date] = Object.assign({}, log[date], { [h.id]: true });
      return { set: { habit_log: log }, text: 'Marked "' + h.label + '" done on ' + date + '.' };
    }
  },
  {
    name: 'log_reading', title: 'Log reading', annotations: add,
    description: 'Record reading progress in a book the user has in their library. Give pages_read (pages read now) or current_page.',
    inputSchema: { type: 'object', required: ['book'], additionalProperties: false, properties: {
      book: { type: 'string', description: 'Book title (or part of it).' },
      pages_read: { type: 'integer', minimum: 1 }, current_page: { type: 'integer', minimum: 0 } } },
    apply(doc, a, now) {
      const books = (doc.dl_books || []).map(b => ({ ...b })), q = clean(a.book, 120).toLowerCase();
      const b = books.find(x => x.id === a.book) || books.find(x => (x.title || '').toLowerCase() === q) || books.find(x => q && (x.title || '').toLowerCase().includes(q));
      if (!b) throw new ToolError('No book matches "' + a.book + '". Books: ' + (books.map(x => x.title).join(', ') || 'none') + '. Use add_book first.');
      const cur = +b.cur || 0, max = +b.pages || Infinity;
      let next = a.current_page !== undefined ? Math.round(num(a.current_page)) : cur + Math.round(num(a.pages_read));
      if (!Number.isFinite(next) || next < 0) throw new ToolError('Give pages_read or current_page.');
      next = Math.min(next, max);
      const today = localDate(now);
      b.log = Object.assign({}, b.log); b.log[today] = Math.max(0, (+b.log[today] || 0) + Math.max(0, next - cur));
      b.cur = next; b.status = b.status || 'reading';
      if (b.pages && next >= b.pages && b.status !== 'done') { b.status = 'done'; b.finished = today; }
      return { set: { dl_books: books }, text: '"' + b.title + '": page ' + b.cur + (b.pages ? '/' + b.pages : '') + (b.status === 'done' ? ' — finished!' : '') + '.' };
    }
  },
  {
    name: 'add_book', title: 'Add book', annotations: add,
    description: 'Add a book to the user\'s library.',
    inputSchema: { type: 'object', required: ['title'], additionalProperties: false, properties: {
      title: { type: 'string' }, author: { type: 'string' }, total_pages: { type: 'integer', minimum: 1 },
      status: { type: 'string', enum: ['reading', 'want', 'done'], description: 'reading (default), want (want to read) or done.' } } },
    apply(doc, a, now) {
      const title = clean(a.title, 120); if (!title) throw new ToolError('title is required.');
      const status = ['reading', 'want', 'done'].includes(a.status) ? a.status : 'reading', pages = Math.max(0, Math.round(num(a.total_pages) || 0));
      const b = { id: newId(now), title, author: clean(a.author, 80), pages, cur: status === 'done' ? pages : 0, status, log: {}, finished: status === 'done' ? localDate(now) : '' };
      return { set: { dl_books: [...(doc.dl_books || []), b] }, text: 'Added "' + title + '" to the library (' + status + ').' };
    }
  },
  {
    name: 'add_goal', title: 'Add goal', annotations: add,
    description: 'Add a goal (shown as a flag on the Plans mountain) with optional milestones.',
    inputSchema: { type: 'object', required: ['title'], additionalProperties: false, properties: {
      title: { type: 'string' }, due: { type: 'string', description: 'Due date, YYYY-MM-DD.' },
      milestones: { type: 'array', items: { type: 'string' }, maxItems: 20 } } },
    apply(doc, a, now) {
      const title = clean(a.title, 100); if (!title) throw new ToolError('title is required.');
      const due = a.due ? resolveDate(a.due, now) : '';
      const ms = (Array.isArray(a.milestones) ? a.milestones : []).map(t => clean(t, 100)).filter(Boolean).slice(0, 20).map(t => ({ t, done: false }));
      return { set: { dl_goals: [...(doc.dl_goals || []), { id: newId(now), title, due, ms }] }, text: 'Added goal "' + title + '" with ' + ms.length + ' milestones.' };
    }
  },
  {
    name: 'add_note', title: 'Add quick note', annotations: add,
    description: 'Save a quick note to the user\'s notes.',
    inputSchema: { type: 'object', required: ['text'], additionalProperties: false, properties: { text: { type: 'string' } } },
    apply(doc, a, now) {
      const text = clean(a.text, 1000); if (!text) throw new ToolError('text is required.');
      return { set: { quick_notes: [{ id: now, text, date: localDate(now), time: localTime(now) }, ...(doc.quick_notes || [])] }, text: 'Note saved.' };
    }
  }
];
const BY_NAME = Object.fromEntries(TOOLS.map(t => [t.name, t]));

// store.transaction(fn) where fn gets { get(path), merge(path, data) }.
async function callTool(store, uid, name, args, now = Date.now()) {
  const tool = BY_NAME[name];
  if (!tool) return { content: [{ type: 'text', text: 'Unknown tool: ' + name }], isError: true };
  if (args !== undefined && (typeof args !== 'object' || args === null || Array.isArray(args))) return { content: [{ type: 'text', text: 'arguments must be an object.' }], isError: true };
  try {
    let text;
    await store.transaction(async tx => {
      const path = 'users/' + uid, doc = (await tx.get(path)) || {};
      const r = tool.apply(doc, args || {}, now);
      text = r.text;
      if (r.set) tx.merge(path, r.set);
    });
    return { content: [{ type: 'text', text }] };
  } catch (e) {
    if (e instanceof ToolError) return { content: [{ type: 'text', text: e.message }], isError: true };
    throw e;
  }
}

// Handle one JSON-RPC message. Returns a response object, or null for notifications.
async function handleMessage(msg, { store, uid, now }) {
  const isReq = msg && typeof msg === 'object' && msg.jsonrpc === '2.0' && typeof msg.method === 'string';
  if (!isReq) return { jsonrpc: '2.0', id: msg?.id ?? null, error: { code: -32600, message: 'Invalid request' } };
  if (msg.id === undefined || msg.id === null) return null; // notification
  const ok = result => ({ jsonrpc: '2.0', id: msg.id, result });
  const p = msg.params || {};
  switch (msg.method) {
    case 'initialize':
      return ok({
        protocolVersion: PROTOCOLS.includes(p.protocolVersion) ? p.protocolVersion : PROTOCOLS[0],
        capabilities: { tools: { listChanged: false } },
        serverInfo: { name: 'myway', title: 'MyWay', version: '1.0.0' },
        instructions: 'MyWay is the user\'s personal life planner (Hebrew UI). Use these tools to add things the user tells you about: food they ate (log_food — estimate calories and macros yourself), expenses, walks, tasks, timeline blocks, water, habits, reading, books, goals and notes. Call myway_overview to see what is there. Dates are in Israel time. Tell the user what you added.'
      });
    case 'ping': return ok({});
    case 'tools/list': return ok({ tools: TOOLS.map(({ apply, ...t }) => t) });
    case 'tools/call':
      if (typeof p.name !== 'string') return { jsonrpc: '2.0', id: msg.id, error: { code: -32602, message: 'Missing tool name' } };
      return ok(await callTool(store, uid, p.name, p.arguments, now ? now() : Date.now()));
    case 'resources/list': return ok({ resources: [] });
    case 'prompts/list': return ok({ prompts: [] });
    default: return { jsonrpc: '2.0', id: msg.id, error: { code: -32601, message: 'Method not found' } };
  }
}

module.exports = { TOOLS, CATS, handleMessage, callTool, localDate, ToolError };
