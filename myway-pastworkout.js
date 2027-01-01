/* Log a workout you already did, by hand, for any past day (or today).
   Saves to the same places the app already reads for a day's history:
   runs → RUNS, strength → STR_LOG, other activities → COMP[date-workout-id].
   Entries made here carry manual:true so today's column can show them too. */

const PW_RUN_TYPES = [["", "ללא"], ["easy", "קלה"], ["tempo", "טמפו"], ["intervals", "אינטרוולים"], ["long", "ארוכה"]];
let pwEx = [];

function pwTypeOptions(sel) {
  return Object.entries(WORKOUT_TYPES).filter(([k]) => k !== "rest")
    .map(([k, t]) => '<option value="' + k + '" ' + (k === sel ? 'selected' : '') + '>' + t.icon + ' ' + esc(t.title) + '</option>').join("");
}

function openPastWorkout(date, btn) {
  const t = todayStr(), d = date && date <= t ? date : addDaysStr(t, -1);
  pwEx = [{ name: "", sets: 3, reps: 10, weight: "" }];
  dlSheet("אימון שעשיתי",
    '<div class="dl-row2"><label class="dl-lbl">תאריך<input id="pw-date" type="date" class="inp" max="' + t + '" value="' + d + '"/></label>' +
    '<label class="dl-lbl">סוג<select id="pw-type" class="inp" onchange="pwRenderFields()">' + pwTypeOptions("run") + '</select></label></div>' +
    '<div id="pw-fields"></div>' +
    '<label class="dl-lbl">הערות<textarea id="pw-notes" class="inp" rows="2" maxlength="300" placeholder="איך היה?"></textarea></label>' +
    '<div class="dl-actions"><button class="btn btn-p" onclick="dlWithProgress(this,pwSave)">שמור</button></div>', btn);
  pwRenderFields();
}

function pwNum(id, label, ph, extra) {
  return '<label class="dl-lbl">' + label + '<input id="' + id + '" type="number" min="0" step="any" inputmode="decimal" class="inp" placeholder="' + ph + '"' + (extra || '') + '/></label>';
}

function pwRenderFields() {
  const box = document.getElementById("pw-fields"); if (!box) return;
  const type = dlVal("pw-type");
  let h = '';
  if (type === "run") {
    h += '<div class="dl-row2">' + pwNum("pw-km", "מרחק (ק״מ)", "5") + pwNum("pw-min", "זמן (דקות)", "30") + '</div>';
    h += '<div class="dl-row2">' + pwNum("pw-hr", "דופק ממוצע", "150") + '<label class="dl-lbl">סוג ריצה<select id="pw-rt" class="inp">' + PW_RUN_TYPES.map(([v, l]) => '<option value="' + v + '">' + l + '</option>').join("") + '</select></label></div>';
  } else if (type === "strength") {
    h += pwNum("pw-min", "משך (דקות)", "45");
    h += '<div class="dl-lbl">תרגילים</div><div id="pw-ex"></div><button type="button" class="btn dl-add" onclick="pwKeepEx();pwEx.push({name:\'\',sets:3,reps:10,weight:\'\'});pwRenderEx()">+ תרגיל</button>';
  } else {
    h += pwNum("pw-min", "משך (דקות)", "60");
  }
  box.innerHTML = h;
  if (type === "strength") pwRenderEx();
}

function pwRenderEx() {
  const box = document.getElementById("pw-ex"); if (!box) return;
  box.innerHTML = '<div class="pw-ex-head"><span>תרגיל</span><span>סטים</span><span>חזרות</span><span>ק״ג</span><span></span></div>' +
    pwEx.map((e, i) => '<div class="pw-ex-row">' +
      '<input class="inp" data-i="' + i + '" data-k="name" value="' + esc(e.name) + '" placeholder="סקוואט" maxlength="60" list="pw-ex-names"/>' +
      '<input class="inp" data-i="' + i + '" data-k="sets" type="number" min="1" inputmode="numeric" value="' + esc(String(e.sets)) + '"/>' +
      '<input class="inp" data-i="' + i + '" data-k="reps" type="number" min="0" inputmode="numeric" value="' + esc(String(e.reps)) + '"/>' +
      '<input class="inp" data-i="' + i + '" data-k="weight" type="number" min="0" step="any" inputmode="decimal" value="' + esc(String(e.weight)) + '"/>' +
      '<button type="button" class="pw-ex-x" aria-label="הסר תרגיל" onclick="pwKeepEx();pwEx.splice(' + i + ',1);pwRenderEx()" ' + (pwEx.length < 2 ? 'disabled' : '') + '>✕</button></div>').join("") +
    '<datalist id="pw-ex-names">' + pwExerciseNames().map(n => '<option value="' + esc(n) + '">').join("") + '</datalist>';
}
// Names you have used before, so the list suggests them as you type.
function pwExerciseNames() {
  const s = new Set();
  (STR_LOG || []).forEach(l => (l.exercises || []).forEach(e => e.name && s.add(e.name)));
  Object.values(USER_PLAN || {}).forEach(d => (Array.isArray(d) ? d : []).forEach(w => (w.exercises || []).forEach(e => e.name && s.add(e.name))));
  return [...s].slice(0, 80);
}
function pwKeepEx() {
  document.querySelectorAll("#pw-ex input[data-i]").forEach(inp => { const e = pwEx[+inp.dataset.i]; if (e) e[inp.dataset.k] = inp.value; });
}

function pwSave() {
  const t = todayStr(), date = dlVal("pw-date"), type = dlVal("pw-type"), notes = dlVal("pw-notes").replace(/[<>]/g, "").trim().slice(0, 300);
  if (!/^\d{4}-\d{2}-\d{2}$/.test(date) || date > t) { toast("בחר תאריך עד היום"); return; }
  const min = Math.max(0, dlNum(dlVal("pw-min"))), id = Date.now();
  let key;
  if (type === "run") {
    const km = dlNum(dlVal("pw-km"));
    if (km <= 0 || km > 300) { toast("הזן מרחק"); return; }
    const run = { id, date, km: Math.round(km * 100) / 100, type: dlVal("pw-rt") || undefined, notes, source: "manual", manual: true };
    if (min > 0) { run.durationSec = Math.round(min * 60); run.paceSec = Math.round(min * 60 / km); }
    const hr = Math.round(dlNum(dlVal("pw-hr"))); if (hr > 30 && hr < 250) run.avgHr = hr;
    RUNS.push(run); key = "runs";
  } else if (type === "strength") {
    pwKeepEx();
    const exercises = pwEx.map(e => ({ name: String(e.name || "").replace(/[<>]/g, "").trim().slice(0, 60), n: Math.min(20, Math.max(1, Math.round(dlNum(e.sets)) || 1)), reps: Math.round(dlNum(e.reps)) || "", weight: dlNum(e.weight) || "" }))
      .filter(e => e.name).map(e => ({ name: e.name, sets: Array.from({ length: e.n }, () => ({ reps: e.reps, weight: e.weight, done: true })) }));
    if (!exercises.length) { toast("הוסף לפחות תרגיל אחד"); return; }
    STR_LOG.push({ id, date, day: DAYS[(new Date(date + "T12:00:00").getDay())] || "", duration: Math.round(min * 60), exercises, notes, manual: true }); key = "str_log";
  } else {
    const w = { id: "m" + id.toString(36), type: Object.hasOwn(WORKOUT_TYPES, type) ? type : "other", manual: true };
    if (min > 0) w.durationMin = Math.round(min);
    if (notes) w.activityNotes = notes;
    COMP[date + "-workout-" + w.id] = w; key = "comp";
  }
  fitWeekKey = weekKeyOf(date);
  return dlCommit(key, () => { dlCloseSheet(); toast("✓ האימון נשמר"); if (currentPg === "fitness") renderFitness(); else if (currentPg === "dash") renderDash(); });
}

// Manual entries for today (the today column shows the plan, not history).
function pwTodayManual(dateStr) {
  let h = '';
  RUNS.filter(r => r.manual && r.date === dateStr).forEach(r => { h += renderHistRunCard(r); });
  STR_LOG.filter(s => s.manual && s.date === dateStr).forEach(s => { h += renderHistStrengthCard(s); });
  Object.entries(COMP).filter(([k, v]) => k.startsWith(dateStr + "-workout-") && v && v.manual).forEach(([k, w]) => { h += pwActivityCard(k, w); });
  return h;
}
function pwActivityCard(key, w) {
  const { icon, title, color } = workoutDisplay(w);
  return '<div style="border:1px solid var(--border);border-radius:8px;padding:8px;margin-bottom:6px"><div style="display:flex;align-items:center;gap:6px"><div style="color:' + color + ';font-size:12px;font-weight:700;flex:1">' + icon + ' ' + esc(title) + '</div>' +
    (w.manual ? '<button onclick="pwDelActivity(\'' + esc(key) + '\')" aria-label="מחק" style="background:transparent;border:none;color:var(--muted2);cursor:pointer;font-size:12px;padding:2px">✕</button>' : '') + '</div>' + renderActivityDetails(w) + '</div>';
}
function pwDelActivity(key) {
  if (!COMP[key] || !COMP[key].manual || !confirm("למחוק?")) return;
  delete COMP[key]; save("comp", COMP); renderFitness();
}
