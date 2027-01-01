/* MyWay live sync + the Claude connector card.
   Claude (through the connector in netlify/functions/mcp.js) writes to the same
   users/{uid} document the app saves to. This listens to that document and brings
   changes made elsewhere into the open app, so an entry Claude adds shows up here
   right away, and the next save in the app does not write over it. */

const LIVE_KEYS = ["tasks", "habit_log", "quick_notes", "goals", "habits_def", "nut", "burns", "runs", "comp", "str_log"];
let liveSync = { unsubscribe: null, pending: false, timer: null };

function liveApply(d) {
  let changed = false;
  LIVE_KEYS.concat(typeof DL_KEYS !== "undefined" ? DL_KEYS : []).forEach(k => {
    if (d[k] === undefined) return;
    const v = JSON.stringify(d[k]);
    let cur = null; try { cur = localStorage.getItem("tr_" + k); } catch (e) {}
    if (v !== cur) { try { localStorage.setItem("tr_" + k, v); } catch (e) {} changed = true; }
  });
  if (!changed) return false;
  TASKS = load("tasks", {}); HABIT_LOG = load("habit_log", {}); NOTES = load("quick_notes", []);
  GOALS = load("goals", {}); HABITS_DEF = load("habits_def", []);
  NUT = load("nut", {}); BURNS = load("burns", {});
  RUNS = load("runs", []); COMP = load("comp", {}); STR_LOG = load("str_log", []);
  if (typeof dlReload === "function") dlReload();
  return true;
}

// Re-render only when the person is not in the middle of typing or editing.
function liveBusy() {
  const a = document.activeElement;
  if (a && /^(INPUT|TEXTAREA|SELECT)$/.test(a.tagName)) return true;
  if (document.querySelector("#dl-sheet.open, .dragging")) return true;
  return false;
}
function liveRender() {
  clearTimeout(liveSync.timer);
  if (liveBusy()) { liveSync.timer = setTimeout(liveRender, 1500); return; }
  liveSync.pending = false;
  try { if (typeof renderPage === "function") renderPage(currentPg); } catch (e) { console.error(e); }
}

function startLiveSync(user) {
  stopLiveSync();
  liveSync.unsubscribe = db.collection("users").doc(user.uid).onSnapshot(snap => {
    if (!snap.exists || snap.metadata.hasPendingWrites) return;
    if (currentUser?.uid !== user.uid) return;
    if (liveApply(snap.data())) { liveSync.pending = true; liveRender(); }
  }, () => {});
}
function stopLiveSync() {
  liveSync.unsubscribe?.(); clearTimeout(liveSync.timer);
  liveSync = { unsubscribe: null, pending: false, timer: null };
}

// ── Claude connector card (profile screen) ──
function claudeConnectorCard() {
  return '<div class="card mw-claude" style="margin-bottom:11px"><div style="font-size:13px;font-weight:800;margin-bottom:6px">חיבור ל־Claude</div>' +
    '<p style="font-size:12px;color:var(--muted);margin:0 0 10px;line-height:1.6">מאפשר לצ׳אט של Claude להוסיף ל־MyWay ארוחות, הוצאות, הליכות, משימות, בלוקים ביום, מים, הרגלים, קריאה, ספרים, יעדים והערות. Claude יכול רק להוסיף, לא למחוק.</p>' +
    '<div id="mw-claude-box"><p style="font-size:12px;color:var(--muted)">בודק…</p></div></div>';
}
async function claudeConnectorRefresh() {
  const box = document.getElementById("mw-claude-box"); if (!box || !currentUser) return;
  let created = null;
  try { const s = await db.collection("users").doc(currentUser.uid).get(); created = s.data()?.mcp_key_hash ? (s.data().mcp_key_created || 1) : null; } catch (e) {}
  if (!document.getElementById("mw-claude-box")) return;
  box.innerHTML = created
    ? '<p style="font-size:12px;margin:0 0 10px">✅ מחובר' + (created > 1 ? ' מאז ' + new Date(created).toLocaleDateString("he-IL") : '') + '</p>' +
      '<div style="display:flex;gap:8px"><button type="button" class="btn" style="flex:1" onclick="claudeConnectorCreate()">קישור חדש</button><button type="button" class="btn" style="flex:1" onclick="claudeConnectorRemove()">ניתוק</button></div>'
    : '<button type="button" class="btn btn-p" style="width:100%" onclick="claudeConnectorCreate()">צור קישור חיבור</button>';
}
async function claudeConnectorCreate() {
  if (!currentUser) return;
  const bytes = crypto.getRandomValues(new Uint8Array(32));
  const key = btoa(String.fromCharCode(...bytes)).replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/, "");
  const digest = await crypto.subtle.digest("SHA-256", new TextEncoder().encode(key));
  const hash = [...new Uint8Array(digest)].map(b => b.toString(16).padStart(2, "0")).join("");
  try { await db.collection("users").doc(currentUser.uid).set({ mcp_key_hash: hash, mcp_key_created: Date.now() }, { merge: true }); }
  catch (e) { toast("השמירה נכשלה, נסה שוב"); return; }
  const url = location.origin + "/mcp/" + key;
  const box = document.getElementById("mw-claude-box"); if (!box) return;
  box.innerHTML = '<p style="font-size:12px;margin:0 0 6px;font-weight:700">הקישור שלך (מוצג פעם אחת בלבד):</p>' +
    '<div style="display:flex;gap:8px;margin-bottom:8px"><input id="mw-claude-url" class="inp" readonly dir="ltr" value="' + url + '" style="flex:1;font-size:11px" onclick="this.select()"/>' +
    '<button type="button" class="btn btn-p" onclick="claudeConnectorCopy()">העתק</button></div>' +
    '<ol style="font-size:12px;color:var(--muted);line-height:1.7;margin:0 0 8px;padding-inline-start:18px"><li>ב־Claude: הגדרות ← מחברים (Connectors) ← הוספת מחבר מותאם אישית.</li><li>שם: MyWay. כתובת: הקישור הזה.</li><li>בצ׳אט, כתוב למשל: ״אכלתי חביתה ושתי פרוסות לחם״.</li></ol>' +
    '<p style="font-size:11px;color:var(--coral);margin:0">שמור עליו כמו על סיסמה. מי שיש לו את הקישור יכול להוסיף דברים ל־MyWay שלך. קישור חדש מבטל את הקודם.</p>';
}
function claudeConnectorCopy() {
  const inp = document.getElementById("mw-claude-url"); if (!inp) return;
  (navigator.clipboard ? navigator.clipboard.writeText(inp.value) : Promise.reject()).then(() => toast("✓ הקישור הועתק"), () => { inp.select(); document.execCommand("copy"); toast("✓ הקישור הועתק"); });
}
async function claudeConnectorRemove() {
  if (!currentUser) return;
  try { await db.collection("users").doc(currentUser.uid).update({ mcp_key_hash: firebase.firestore.FieldValue.delete(), mcp_key_created: firebase.firestore.FieldValue.delete() }); }
  catch (e) { toast("הניתוק נכשל, נסה שוב"); return; }
  toast("Claude נותק"); claudeConnectorRefresh();
}
