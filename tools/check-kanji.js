// 漢字の問題（BANK_SRC）のチェック。
//   node tools/check-kanji.js            … index.html の問題をチェック（1字あたりの数も出す）
//   node tools/check-kanji.js add.txt    … add.txt の問題をチェック（まだ入れない）
//   node tools/check-kanji.js add.txt --apply … チェックを通った行を BANK_SRC の いちばん最後に たす
// ルール：
//  - 形は「文[よみ]文|答え」。よみは ひらがなだけ
//  - 答えの字は 小学校の漢字。答えの字を 文の中（[]の外）に 出さない
//  - 文の中の漢字は その問題の いちばん上の学年までに習う字だけ（それより上の字は ひらがな）
//  - 同じ文は 2回入れない
const fs = require('fs'), path = require('path');
const file = path.join(__dirname, '..', 'index.html');
const html = fs.readFileSync(file, 'utf8');
const st = html.indexOf('const BANK_SRC = `') + 'const BANK_SRC = `'.length, en = html.indexOf('`', st);
const bank = html.slice(st, en).split('\n');
const G = eval(html.match(/const GRADE_KANJI\s*=\s*(\[[\s\S]*?\]);/)[1]);
const KG = {}; G.forEach((s, i) => { for (const c of s) KG[c] = i + 1 });
const isK = c => /[\u4e00-\u9fff々]/.test(c);
function check(l, seen) {
  const e = [];
  const m = l.match(/^(.*?)\[(.+?)\](.*)\|(.+)$/);
  if (!m) return ['形がちがう'];
  // 送りがなも 書く問題（「続ける」）：よみの おわりが 同じ ひらがなのとき、漢字のところだけ 調べる
  const [, pre, yomi, post, ans0] = m, full = ans0.trim(), oku = (full.match(/[ぁ-ゖ]+$/) || [''])[0], ans = full.slice(0, full.length - oku.length);
  if (oku && (!yomi.endsWith(oku) || yomi === oku || !ans)) e.push('送りがなと よみが 合わない');
  if (!/^[ぁ-ゖー]+$/.test(yomi)) e.push('よみが ひらがなでない');
  if (![...ans].every(isK)) e.push('答えに 漢字いがいがある');
  if (![...ans].every(c => KG[c] || c === '々')) e.push('答えに 小学校で習わない字');
  const g = Math.max(...[...ans].map(c => KG[c] || 9));
  const body0 = pre + post, body = body0.replace(/[\u4e00-\u9fff々]《[^》]*》/g, '');
  if (/《(?![ぁ-ゖー]+》)/.test(body0) || /》/.test(body.replace(/[^《》]/g,''))) e.push('ふりがな《》の形がちがう');
  for (const c of ans) if (body0.includes(c)) e.push('文の中に 答えの字「' + c + '」');
  for (const c of body) if (isK(c) && !(KG[c] && KG[c] <= g)) e.push('文の中に ' + g + '年までに習わない字「' + c + '」');
  if (/[\[\]|]/.test(body)) e.push('[]が2つ');
  const key = pre + '[' + yomi + ']' + post;
  if (seen.has(key)) e.push('同じ文がある'); seen.add(key);
  return e;
}
const seen = new Set();
const args = process.argv.slice(2), addFile = args.find(a => !a.startsWith('--')), apply = args.includes('--apply');
let bad = 0;
bank.forEach((l, i) => { const e = check(l, seen); if (e.length && !addFile) { bad++; console.log('#' + i, l, '→', e.join('／')) } });
if (!addFile) {
  const cnt = {}; for (const l of bank) for (const c of new Set(l.split('|')[1].trim().replace(/[ぁ-ゖ]/g, ''))) cnt[c] = (cnt[c] || 0) + 1;
  G.forEach((s, i) => { const few = [...s].filter(c => (cnt[c] || 0) < 2); console.log((i + 1) + '年：' + s.length + '字 1問だけの字 ' + few.length + (few.length ? '（' + few.join('') + '）' : '')) });
  console.log(bad ? bad + ' 行に 問題あり' : 'OK');
  process.exit(0);
}
const add = fs.readFileSync(addFile, 'utf8').split('\n').map(s => s.trim()).filter(s => s && !s.startsWith('#'));
const ok = [];
for (const l of add) { const e = check(l, seen); if (e.length) { bad++; console.log('NG', l, '→', e.join('／')) } else ok.push(l) }
console.log('OK ' + ok.length + ' 行 ／ NG ' + bad + ' 行');
if (apply && ok.length) {
  const out = html.slice(0, en) + '\n' + ok.join('\n') + html.slice(en);
  fs.writeFileSync(file, out); console.log('BANK_SRC の最後に ' + ok.length + ' 行 たしました');
}
