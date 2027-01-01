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

  let h = dlIntro("NUTRITION", "תזונה", "כתוב ל־Claude מה אכלת, והנתונים יופיעו כאן.");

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

  h += '<section class="card"><div class="dl-card-head"><h2>מה אכלתי</h2><span class="dl-count">' + list.length + ' ' + (list.length === 1 ? 'רשומה' : 'רשומות') + '</span></div>';
  if (!list.length) h += '<p class="dl-empty">עוד לא נרשם כלום.<br>כתוב ל־Claude למשל: ״אכלתי חביתה משתי ביצים, פרוסת לחם וסלט״.</p>';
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
