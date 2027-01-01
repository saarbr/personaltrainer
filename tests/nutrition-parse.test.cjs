const { test } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const vm = require('node:vm');

test('reads calories and macros from a pasted Claude answer', () => {
  const ctx = vm.createContext({});
  vm.runInContext(fs.readFileSync(require.resolve('../myway-nutrition.js'), 'utf8'), ctx);
  const p = t => ({ ...ctx.nutParse(t) });
  assert.deepEqual(p('• קלוריות: כ-380\n• חלבון: 18 גרם\n• פחמימות: 30 גרם\n• שומן: 20 גרם'), { 'nut-cal': 380, 'nut-p': 18, 'nut-c': 30, 'nut-f': 20 });
  assert.deepEqual(p('2 ביצים: 140 קלוריות, 12 גרם חלבון\nסה״כ: 220 קלוריות | חלבון 15g | פחמימות 16g | שומן 10g'), { 'nut-cal': 220, 'nut-p': 15, 'nut-c': 16, 'nut-f': 10 });
  assert.deepEqual(p('Approximately 450-500 calories, 35g protein, 40g carbs, 18g fat'), { 'nut-cal': 475, 'nut-p': 35, 'nut-c': 40, 'nut-f': 18 });
  assert.deepEqual(p('בערך 600 קק"ל. חלבונים ~40 ג׳, פחמימות 55, שומנים 22'), { 'nut-cal': 600, 'nut-p': 40, 'nut-c': 55, 'nut-f': 22 });
  assert.deepEqual(p('סתם טקסט בלי מספרים'), {});
});
