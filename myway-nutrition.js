/* Nutrition, minimal. Meals are logged by telling Claude what you ate (the
   MyWay connector's log_food tool); this page only shows the day.
   Data stays in NUT[date] = [{id, desc, time, cal, p, c, f}] and BURNS[date],
   the same shapes the app has always used, so older days still show. */

function nutTotals(list) {
  return (list || []).reduce((a, e) => ({ cal: a.cal + (+e.cal || 0), p: a.p + (+e.p || 0), c: a.c + (+e.c || 0), f: a.f + (+e.f || 0) }), { cal: 0, p: 0, c: 0, f: 0 });
}

function renderNut() {
  const el = document.getElementById("pg-nutrition"); if (!el) return;
  const t = todayStr(), day = selDate > t ? t : selDate, list = (NUT[day] || []).slice().sort((a, b) => (a.time || "").localeCompare(b.time || ""));
  const tot = nutTotals(list), target = +PROFILE.target || 2000, burn = +BURNS[day] || 0;
  const left = target + burn - tot.cal, over = left < 0;
  const col = DL_COLORS;

  let h = dlIntro("NUTRITION", "תזונה", "מה אכלת היום, מול היעדים שלך.");

  h += '<section class="card dl-nut-hero">';
  h += '<div class="dl-nut-day"><button onclick="nutChangeDay(-1)" aria-label="יום קודם">›</button><span>' + (day === t ? 'היום' : esc(dlFmtDate(day, { weekday: "long", day: "numeric", month: "short" }))) + '</span><button onclick="nutChangeDay(1)" aria-label="יום הבא" ' + (day >= t ? 'disabled' : '') + '>‹</button></div>';
  h += '<div class="dl-nut-big"><b class="num">' + dlFmt(tot.cal) + '</b><span>/ ' + dlFmt(target) + ' קל׳</span></div>';
  h += '<div class="dl-bar dl-bar-lg"><i style="width:' + Math.min(100, tot.cal / (target + burn) * 100) + '%;background-color:' + (over ? 'var(--coral)' : col[2]) + '"></i></div>';
  h += '<p class="dl-nut-left">' + (over ? 'עברת ב־<b class="num">' + dlFmt(-left) + '</b> קל׳' : 'נשארו <b class="num">' + dlFmt(left) + '</b> קל׳') + (burn ? ' · כולל שריפה של ' + dlFmt(burn) : '') + '</p>';
  h += '<div class="dl-nut-macros">';
  [["חלבון", tot.p, +PROFILE.protein || 0, col[1]], ["פחמימות", tot.c, +PROFILE.carbs || 0, col[0]], ["שומן", tot.f, +PROFILE.fat || 0, col[3]]].forEach(([l, v, g, c]) => {
    h += '<div><div class="dl-nut-m"><span>' + l + '</span><b class="num">' + Math.round(v) + (g ? '<small>/' + g + 'g</small>' : 'g') + '</b></div><div class="dl-bar"><i style="width:' + (g ? Math.min(100, v / g * 100) : 0) + '%;background-color:' + c + '"></i></div></div>';
  });
  h += '</div></section>';

  h += '<section class="card"><div class="dl-card-head"><h2>מה אכלתי</h2><button class="btn btn-p dl-magnet" onclick="nutAddSheet(this)">+ ארוחה</button></div>';
  if (!list.length) h += '<p class="dl-empty">עוד לא נרשם כלום.<br>לחץ על ״+ ארוחה״ כדי להוסיף.</p>';
  else h += '<ul class="dl-nut-list">' + list.map(e => '<li><span class="dl-nut-time num">' + esc(e.time || '') + '</span><div class="dl-nut-desc"><b>' + esc(e.desc || '') + '</b><small class="num">ח ' + Math.round(+e.p || 0) + ' · פ ' + Math.round(+e.c || 0) + ' · ש ' + Math.round(+e.f || 0) + '</small></div><b class="num dl-nut-cal">' + dlFmt(+e.cal || 0) + '</b><button class="dl-nut-x dl-hold" data-hold="nutDelById" data-arg="' + esc(String(e.id)) + '" data-tip="החזק כדי למחוק" aria-label="מחק"><span>✕</span></button></li>').join('') + '</ul>';
  h += '</section>';

  // Last 7 days, calories against the target
  const days = [...Array(7)].map((_, i) => addDaysStr(t, i - 6)), vals = days.map(d => nutTotals(NUT[d]).cal);
  if (vals.some(v => v > 0)) {
    const max = Math.max(target * 1.2, ...vals);
    h += '<section class="card"><div class="dl-card-head"><h2>7 ימים אחרונים</h2><span class="dl-count">יעד ' + dlFmt(target) + '</span></div><div class="dl-nut-week" style="--goal:' + (target / max).toFixed(3) + '">';
    h += days.map((d, i) => '<button class="' + (d === day ? 'on' : '') + '" onclick="selDate=\'' + d + '\';renderNut()" aria-label="' + esc(dlFmtDate(d, { weekday: "long" })) + ': ' + Math.round(vals[i]) + ' קלוריות"><i style="height:' + (vals[i] / max * 100) + '%;background-color:' + (vals[i] > target ? 'var(--coral)' : col[2]) + '"></i><small>' + esc(dlFmtDate(d, { weekday: "narrow" })) + '</small></button>').join('');
    h += '</div></section>';
  }
  el.innerHTML = h;
}

function nutDelById(id) {
  const day = selDate, list = NUT[day] || [];
  const i = list.findIndex(e => String(e.id) === String(id)); if (i < 0) return;
  list.splice(i, 1); save("nut", NUT); renderNut();
}

// ── Add a meal ──
// You can paste Claude's answer into the box at the top: the calories and
// macros in it fill the fields, and you check them before saving.
const NUT_HINT = "כמה קלוריות, חלבון, פחמימות ושומן יש ב: ";
function nutNowHM() { const d = new Date(); return String(d.getHours()).padStart(2, "0") + ":" + String(d.getMinutes()).padStart(2, "0"); }
function nutAddSheet(btn) {
  const f = (id, label, ph) => '<label class="dl-lbl">' + label + '<input id="' + id + '" type="number" min="0" step="any" inputmode="decimal" class="inp" placeholder="' + ph + '"/></label>';
  dlSheet("ארוחה חדשה",
    '<label class="dl-lbl">הדבקה מ־Claude (לא חובה)<textarea id="nut-paste" class="inp" rows="3" placeholder="הדבק כאן את התשובה, והמספרים יתמלאו לבד" oninput="nutFromText(this.value)"></textarea></label>' +
    '<p class="dl-nut-tip" id="nut-paste-msg">טיפ: שאל את Claude ״' + NUT_HINT + '…״</p>' +
    '<div class="dl-row2"><label class="dl-lbl" style="flex:2">מה אכלת<input id="nut-d" class="inp" maxlength="120" placeholder="חביתה ופרוסת לחם"/></label><label class="dl-lbl">שעה<input id="nut-t" type="time" class="inp" value="' + nutNowHM() + '"/></label></div>' +
    f("nut-cal", "קלוריות", "380") +
    '<div class="dl-nut-3">' + f("nut-p", "חלבון (g)", "0") + f("nut-c", "פחמימות (g)", "0") + f("nut-f", "שומן (g)", "0") + '</div>' +
    '<div class="dl-actions"><button class="btn btn-p" onclick="dlWithProgress(this,nutSave)">שמור</button></div>', btn);
  setTimeout(() => document.getElementById("nut-d")?.focus(), 60);
}
// Reads Claude's answer: every number is matched to the nearest label on its
// line ("חלבון: 25" or "25 גרם חלבון"), a range like "300–350" counts as its
// middle, and a total line ("סה״כ") wins over the per-item lines above it.
const NUT_WORDS = {
  "nut-cal": ["קלוריות", "קלוריה", "קלורי", "קק\"ל", "קק״ל", "קל׳", "קל'", "kcal", "calories", "calorie", "cal"],
  "nut-p": ["חלבונים", "חלבון", "protein"],
  "nut-c": ["פחמימות", "פחמימה", "פחמ׳", "carbohydrates", "carbs", "carb"],
  "nut-f": ["שומנים", "שומן", "fats", "fat"]
};
function nutParse(text) {
  const words = [];
  for (const id in NUT_WORDS) for (const w of NUT_WORDS[id]) words.push([id, w]);
  words.sort((x, y) => y[1].length - x[1].length);
  const re = new RegExp(words.map(([, w]) => w.replace(/["']/g, m => "\\" + m)).join("|"), "gi"), labels = [];
  let m;
  while ((m = re.exec(text))) { const hit = words.find(([, w]) => w.toLowerCase() === m[0].toLowerCase()); labels.push({ id: hit[0], s: m.index, e: m.index + m[0].length }); }
  const nums = [], nre = /(\d+(?:[.,]\d+)?)(?:\s*[-–]\s*(\d+(?:[.,]\d+)?))?/g;
  while ((m = nre.exec(text))) { const a = parseFloat(m[1].replace(",", ".")), b = m[2] ? parseFloat(m[2].replace(",", ".")) : NaN; nums.push({ v: isNaN(b) ? a : (a + b) / 2, s: m.index, e: m.index + m[0].length }); }
  const cost = gap => /\n/.test(gap) ? Infinity : gap.replace(/\s/g, "").length + (/[,|;•·.]/.test(gap) ? 10 : 0);
  const totalAt = text.search(/סה["״׳']?כ|סך הכל|total/i), out = {};
  for (const n of nums) {
    let best = null, bc = 13;
    for (const l of labels) {
      const gap = l.s >= n.e ? text.slice(n.e, l.s) : l.e <= n.s ? text.slice(l.e, n.s) : null;
      if (gap === null) continue;
      const c = cost(gap.replace(/^\s*(?:g|גרם|גר׳|גר'|ג׳|ג'|גר)\b/, ""));
      if (c < bc) { bc = c; best = l; }
    }
    if (!best) continue;
    const inTotal = totalAt >= 0 && n.s >= totalAt, prev = out[best.id];
    if (!prev || inTotal || !prev.total) out[best.id] = { v: Math.round(n.v * 10) / 10, total: inTotal };
  }
  return Object.fromEntries(Object.entries(out).map(([k, o]) => [k, o.v]));
}
function nutFromText(text) {
  const got = nutParse(text);
  let filled = 0;
  for (const id in got) { const el = document.getElementById(id); if (el) { el.value = got[id]; filled++; } }
  const msg = document.getElementById("nut-paste-msg");
  if (msg) msg.textContent = !text.trim() ? "טיפ: שאל את Claude ״" + NUT_HINT + "…״" : filled ? "✓ מילאתי " + filled + " מתוך 4 ערכים. בדוק לפני שמירה." : "לא מצאתי מספרים בטקסט. אפשר למלא ידנית.";
}
function nutSave() {
  const desc = dlVal("nut-d").replace(/[<>]/g, "").trim().slice(0, 120), cal = dlNum(dlVal("nut-cal"));
  if (!desc) { toast("מה אכלת?"); return; }
  if (cal <= 0 && !dlNum(dlVal("nut-p")) && !dlNum(dlVal("nut-c")) && !dlNum(dlVal("nut-f"))) { toast("הזן קלוריות"); return; }
  const g = id => Math.max(0, Math.round(dlNum(dlVal(id)) * 10) / 10);
  const p = g("nut-p"), c = g("nut-c"), f = g("nut-f");
  const day = selDate > todayStr() ? todayStr() : selDate;
  (NUT[day] = NUT[day] || []).push({ id: Date.now(), desc, time: dlVal("nut-t") || nutNowHM(), cal: Math.round(cal > 0 ? cal : p * 4 + c * 4 + f * 9), p, c, f });
  return dlCommit("nut", () => { dlCloseSheet(); toast("✓ נרשם"); renderNut(); });
}
