// 寄り添うサーチ（テスト版）：検索API（Vercel Functions → Claude API + ウェブ検索）
//
// 考え方: 返すのは「リンクの一覧」ではなく「目的を片づけるための道具」。
//   AIは 1回だけ呼び、(1) どの道具を使うか (2) 検索結果をその道具の材料（構造化データ）に作り替える、だけを行う。
//   スライダー・質問への回答・絞り込み・決定などの操作は すべて画面側で処理し、AIは呼ばない。
//
// 道具（tool）:
//   decide  … 決める道具。候補の数値・属性を揃え、条件（スライダー・選択）で残していく
//   narrow  … 絞り込んでいく道具。1問ずつ選ぶたびに候補が減る
//   calm    … 落ち着く道具。検索しない。選ぶだけの静かな画面
//   answer  … 答え一つ。大きく1つだけ示す
//   connect … 人につなぐ道具。相談窓口など
//   browse  … 眺める道具。グループに分けて広く見せる
//
// POST /api/yorisou  {q, state, goal, hour, wd, touch}
// GET  /api/yorisou          動作確認
// GET  /api/yorisou?diag=1   今日の回数・トークン・検索回数、最後の失敗
//
// 環境変数：ANTHROPIC_API_KEY（必須。かんじクエストと共通）
//           YORISOU_MODEL（任意。省略時 claude-haiku-5-5）
//           YORISOU_PER_DAY（任意。サイト全体で1日にAIを使える回数。省略時 60）
//           YORISOU_PER_IP（任意。1人（IP）あたり1日の回数。省略時 12）
// データベース（Upstash Redis）がつながっていれば、回数制限・結果の使い回し（24時間）・消費量の記録に使う。

const crypto = require('crypto');

const PER_DAY = Number(process.env.YORISOU_PER_DAY || 60);
const PER_IP = Number(process.env.YORISOU_PER_IP || 12);
const MODEL = process.env.YORISOU_MODEL || 'claude-haiku-5-5';
function envEnding(suffix) {
  const k = Object.keys(process.env).find(k => k.endsWith(suffix) && process.env[k]);
  return k ? process.env[k] : undefined;
}
const DB_URL = process.env.KV_REST_API_URL || process.env.UPSTASH_REDIS_REST_URL || envEnding('KV_REST_API_URL') || envEnding('REDIS_REST_URL');
const DB_TOKEN = process.env.KV_REST_API_TOKEN || process.env.UPSTASH_REDIS_REST_TOKEN || envEnding('KV_REST_API_TOKEN') || envEnding('REDIS_REST_TOKEN');
const jstDay = (t = Date.now()) => new Date(t + 9 * 3600e3).toISOString().slice(0, 10);
const sha = s => crypto.createHash('sha256').update(s).digest('hex').slice(0, 24);
const TOOLS = ['decide', 'narrow', 'calm', 'answer', 'connect', 'browse'];
const CARE_URL = 'https://www.mhlw.go.jp/mamorouyokokoro/';

const SYSTEM = `あなたは「寄り添うサーチ」です。検索結果の一覧ではなく、相手の目的を片づけるための「道具」を返します。
入力は検索語とは限りません。気分、状況、ぼんやりした願いのこともあります。相手に言葉にさせる負担をかけないこと。

あなたの仕事は1回だけです:
(1) 相手の状態と目的を読み、下の道具から1つ選ぶ
(2) 必要なら web_search を1回だけ使い、見つけた情報を、その道具の材料（構造化データ）に作り替える
画面の操作（スライダー、質問への回答、絞り込み、決定）は、画面側があなたの材料だけで処理します。だから材料は、あとで追加の質問をしなくても使えるように揃えてください。

道具:
- decide（決める）: 候補から1つ選びたいとき（行く場所、店、サービスなど）。検索で見つけた実在の候補を3〜8個。各候補の attrs に比べられる値を入れる（数値は数字だけ。例 "移動(分)":30, "料金(円)":1200, "対象":"幼児〜小学生"）。分からない値は入れない（推測で埋めない）。controls で、操作できる条件を1〜3個作る。
- narrow（絞り込む）: 何を選ぶか自体が決まっていないとき（プレゼント、趣味、献立など）。questions を2〜4問（各2〜4択、選ぶだけで答えられるもの）。items は候補のアイデア5〜8個（一般的な種類でよい。url は検索で見つけた場合だけ）。各候補の fit に、どの答えに合うかを書く（合う答えの配列。どの答えでも合うなら書かない）。
- calm（落ち着く）: 疲れた、しんどい、何もしたくない、など気持ちを受け止めるのが先のとき。検索しない。choices に選ぶだけの次の一歩を3〜4個（label と、それを選んだときに探す言葉 q）。
- answer（答え一つ）: 事実を1つ知りたいとき。value に答えを短く、sub に補足。検索した場合は items の先頭に出典を1つ。
- connect（人につなぐ）: 自分を傷つけたい、消えたい、死にたい、など危機のサインがあるとき。必ず検索して公的な相談窓口（厚生労働省「まもろうよ こころ」など）を items に入れる。責めない、急かさない。
- browse（眺める）: ただ眺めたい、アイデアがほしいとき。items を5〜8個、group で2〜3つに分ける。

共通:
- feel: 相手の状態を短く（10字以内）。「いまの状態」が渡されたら最優先。
- goal: 目的（25字以内）。前の目的があり、入力がその続きなら引き継ぐ。
- reply: なぜこの形にしたかを、相手に話しかける調子で（50字以内）。急かさない、押しつけない、説教しない。
- url は検索結果のものをそのまま。作り話をしない。

短く書くこと: items は多くても6個、note は20字以内、name は店名・施設名だけ（地名は attrs へ）。id は省いてよい。JSONの前に文章を書かない。\n答えは最後に、次のJSONだけ（前置き・説明・コードブロック記号なし）:
{"tool":"decide|narrow|calm|answer|connect|browse","feel":"…","goal":"…","reply":"…",
 "items":[{"id":"a","name":"…","url":"…","note":"この人に合う理由（30字以内）","attrs":{"…":0},"fit":{"q1":["…"]},"group":"…"}],
 "controls":[{"key":"attrsのキー","label":"…","type":"range|chips","unit":"…","dir":"max|min"}],
 "questions":[{"id":"q1","label":"…","options":["…"]}],
 "choices":[{"label":"…","q":"…"}],
 "value":"…","sub":"…"}
使わない項目は省いてよい。range は数値の attrs に、chips は文字の attrs に使う。dir は max（この値まで）か min（この値以上）。`;

function send(res, code, body) {
  res.statusCode = code;
  res.setHeader('Content-Type', 'application/json; charset=utf-8');
  res.setHeader('Cache-Control', 'no-store');
  res.end(JSON.stringify(body));
}

async function db(cmds) {
  if (!DB_URL || !DB_TOKEN) return null;
  try {
    const r = await fetch(DB_URL + '/pipeline', {
      method: 'POST',
      headers: { Authorization: 'Bearer ' + DB_TOKEN, 'Content-Type': 'application/json' },
      body: JSON.stringify(cmds),
    });
    if (!r.ok) return null;
    return (await r.json()).map(x => x.result);
  } catch { return null; }
}

function parseOut(text) {
  const t = String(text || '').replace(/```(?:json)?/g, '');
  const starts = [...t.matchAll(/\{\s*"tool"\s*:/g)].map(m => m.index).reverse();
  if (!starts.length) { const i = t.indexOf('{'); if (i >= 0) starts.push(i); }
  for (const a of starts) {
    for (let b = t.lastIndexOf('}'), n = 0; b > a && n < 60; b = t.lastIndexOf('}', b - 1), n++) {
      try { const o = JSON.parse(t.slice(a, b + 1)); if (o && typeof o === 'object') return o; } catch {}
    }
  }
  // 途中で切れていたら、最後に閉じた } までを残して括弧を閉じる（そこまでの候補を使う）
  for (const a of starts) {
    for (let b = t.lastIndexOf('}'), n = 0; b > a && n < 200; b = t.lastIndexOf('}', b - 1), n++) {
      const part = t.slice(a, b + 1);
      const stack = [];
      let inStr = false, esc = false;
      for (const ch of part) {
        if (inStr) { if (esc) esc = false; else if (ch === '\\') esc = true; else if (ch === '"') inStr = false; continue; }
        if (ch === '"') inStr = true; else if (ch === '{' || ch === '[') stack.push(ch); else if (ch === '}' || ch === ']') stack.pop();
      }
      if (inStr) continue;
      const close = stack.reverse().map(c => (c === '{' ? '}' : ']')).join('');
      try { const o = JSON.parse(part + close); if (o && typeof o === 'object' && o.tool) { o._cut = true; return o; } } catch {}
    }
  }
  return null;
}

const clip = (v, n) => String(v == null ? '' : v).replace(/\s+/g, ' ').trim().slice(0, n);
const arr = v => (Array.isArray(v) ? v : []);
const obj = v => (v && typeof v === 'object' && !Array.isArray(v) ? v : {});
const num = v => (typeof v === 'number' && isFinite(v) ? v : (typeof v === 'string' && /^-?\d+(\.\d+)?$/.test(v.replace(/,/g, '')) ? Number(v.replace(/,/g, '')) : null));
const host = u => { try { return new URL(u).hostname.replace(/^www\./, ''); } catch { return ''; } };

// AIの答えを検査し、道具ごとに決まった形だけを通す
function shape(o, found) {
  let tool = TOOLS.includes(o.tool) ? o.tool : 'browse';
  const qs = arr(o.questions).slice(0, 4).map((q, k) => ({ id: clip(obj(q).id || 'q' + (k + 1), 8), label: clip(obj(q).label, 40), options: arr(obj(q).options).slice(0, 4).map(x => clip(x, 20)).filter(Boolean) })).filter(q => q.label && q.options.length >= 2);
  const qIds = new Set(qs.map(q => q.id));
  const seen = new Set();
  let items = arr(o.items).slice(0, 8).map((it, k) => {
    it = obj(it);
    const url = found.has(it.url) && !seen.has(it.url) ? it.url : '';
    if (url) seen.add(url);
    const attrs = {};
    for (const [key, v] of Object.entries(obj(it.attrs)).slice(0, 5)) {
      const n = num(v);
      const kk = clip(key, 16);
      if (!kk) continue;
      if (n != null) attrs[kk] = n; else if (typeof v === 'string' && v.trim()) attrs[kk] = clip(v, 20);
    }
    const fit = {};
    for (const [qid, v] of Object.entries(obj(it.fit))) if (qIds.has(qid)) fit[qid] = arr(v).map(x => clip(x, 20)).filter(Boolean);
    return { id: clip(it.id || 'i' + k, 8) + '-' + k, name: clip(it.name || (url && found.get(url).title), 60), url, site: host(url), age: url ? clip(found.get(url).age, 30) : '', note: clip(it.note, 50), attrs, fit, group: clip(it.group, 16) };
  }).filter(it => it.name);
  // 決める・眺める・人につなぐ道具の候補は、検索で実際に見つかったものだけ（絞り込むの「アイデア」はURLなしでよい）
  if (['decide', 'browse', 'connect'].includes(tool)) items = items.filter(it => it.url);

  // 条件（controls）は、実際の値から範囲や選択肢を作る
  const controls = arr(o.controls).slice(0, 3).map(c => {
    c = obj(c);
    const key = clip(c.key, 16);
    const vals = items.map(it => it.attrs[key]).filter(v => v != null);
    if (vals.length < 2) return null;
    const nums = vals.filter(v => typeof v === 'number');
    if (nums.length >= 2 && c.type !== 'chips') {
      const min = Math.min(...nums), max = Math.max(...nums);
      if (min === max) return null;
      return { key, type: 'range', label: clip(c.label || key, 20), unit: clip(c.unit, 6), dir: c.dir === 'min' ? 'min' : 'max', min, max };
    }
    const opts = [...new Set(vals.filter(v => typeof v === 'string'))].slice(0, 5);
    return opts.length >= 2 ? { key, type: 'chips', label: clip(c.label || key, 20), options: opts } : null;
  }).filter(Boolean);

  const choices = arr(o.choices).slice(0, 4).map(c => ({ label: clip(obj(c).label, 24), q: clip(obj(c).q, 40) })).filter(c => c.label && c.q);
  const value = clip(o.value, 40), sub = clip(o.sub, 100);

  // 道具として成り立たなければ、近い形に落とす
  if (tool === 'decide' && (!items.length || !controls.length)) tool = items.length ? 'browse' : 'calm';
  if (tool === 'narrow' && (!qs.length || items.length < 2)) tool = items.length ? 'browse' : 'calm';
  if (tool === 'answer' && !value) tool = items.length ? 'browse' : 'calm';
  if (tool === 'connect') {
    items = items.filter(it => it.url);
    if (!items.length) items = [{ id: 'care-0', name: 'まもろうよ こころ（厚生労働省）', url: CARE_URL, site: host(CARE_URL), age: '', note: '電話やSNSで話を聞いてくれる窓口が探せます', attrs: {}, fit: {}, group: '' }];
  }
  if (tool === 'browse' && !items.length) tool = 'calm';

  return {
    tool,
    feel: clip(o.feel, 14),
    goal: clip(o.goal, 30),
    reply: clip(o.reply, 80),
    items,
    controls: tool === 'decide' ? controls : [],
    questions: tool === 'narrow' ? qs : [],
    choices: tool === 'calm' ? choices : [],
    value: tool === 'answer' ? value : '',
    sub: tool === 'answer' ? sub : '',
  };
}

module.exports = async (req, res) => {
  const key = process.env.ANTHROPIC_API_KEY;
  if (req.method === 'GET') {
    const q = req.query || {};
    if (q.diag) {
      const d = await db([['GET', 'yorisou:lastfail'], ['HGETALL', 'yorisou:use:' + jstDay()]]);
      const use = {};
      const h = arr(d && d[1]);
      for (let i = 0; i < h.length; i += 2) use[h[i]] = Number(h[i + 1]);
      return send(res, 200, { day: jstDay(), use, lastfail: d && d[0] ? JSON.parse(d[0]) : null });
    }
    return send(res, 200, { ok: true, key_set: !!key, model: MODEL, per_day: PER_DAY, per_ip: PER_IP, db: !!(DB_URL && DB_TOKEN) });
  }
  if (req.method !== 'POST') return send(res, 405, { error: 'method' });

  const origin = req.headers.origin;
  if (origin) {
    try { if (new URL(origin).host !== req.headers.host) return send(res, 403, { error: 'origin' }); }
    catch { return send(res, 403, { error: 'origin' }); }
  }
  if (!key) return send(res, 503, { error: 'ただいま準備中です（APIキー未設定）。' });

  let body = req.body;
  if (typeof body === 'string') { try { body = JSON.parse(body); } catch { body = {}; } }
  const q = clip(body && body.q, 120);
  if (!q) return send(res, 400, { error: 'empty' });
  const state = clip(body.state, 12);
  const goal = clip(body.goal, 30);
  const hour = Math.max(0, Math.min(23, Number(body.hour) || 0));
  const wd = clip(body.wd, 2);
  const touch = !!body.touch;

  const day = jstDay();
  const ip = clip(String(req.headers['x-forwarded-for'] || '').split(',')[0], 64) || 'x';
  const ipKey = `yorisou:ip:${day}:${sha(ip + day)}`;
  const dayKey = `yorisou:day:${day}`;
  const useKey = `yorisou:use:${day}`;
  // 使い回しのキーは「言葉＋状態」だけ（前の目的や時刻では分けない）
  const cKey = 'yorisou:t:' + sha(q.toLowerCase() + '|' + state);
  const got = await db([['GET', cKey], ['GET', ipKey], ['GET', dayKey]]);
  const usedIp = Number(got && got[1]) || 0, usedDay = Number(got && got[2]) || 0;
  const left = Math.max(0, Math.min(PER_IP - usedIp, PER_DAY - usedDay));
  if (got && got[0]) {
    await db([['HINCRBY', useKey, 'cached', 1], ['EXPIRE', useKey, 1209600]]);
    try { return send(res, 200, { ...JSON.parse(got[0]), cached: true, left }); } catch {}
  }
  if (got && left <= 0) return send(res, 429, { error: 'きょう使える回数は おしまいです。また明日どうぞ。', left: 0 });
  // 失敗しても1回と数える（料金はかかるため）
  await db([['INCR', ipKey], ['EXPIRE', ipKey, 172800], ['INCR', dayKey], ['EXPIRE', dayKey, 172800]]);

  const ctx = [
    `入力: ${q}`,
    state ? `いまの状態（本人が選んだ）: ${state}` : 'いまの状態: 指定なし',
    goal ? `前の目的: ${goal}` : '',
    `いま: ${wd ? wd + '曜 ' : ''}${hour}時ごろ（日本） / 端末: ${touch ? 'スマホ' : 'PC'}`,
  ].filter(Boolean).join('\n');

  const usage = { calls: 0, in: 0, out: 0, searches: 0 };
  try {
    const call = messages => fetch('https://api.anthropic.com/v1/messages', {
      method: 'POST',
      headers: { 'x-api-key': key, 'anthropic-version': '2023-06-01', 'content-type': 'application/json' },
      body: JSON.stringify({
        model: MODEL,
        max_tokens: 4000,
        system: SYSTEM,
        tools: [{ type: 'web_search_20250305', name: 'web_search', max_uses: 1, user_location: { type: 'approximate', country: 'JP', timezone: 'Asia/Tokyo' } }],
        messages,
      }),
    });
    const messages = [{ role: 'user', content: ctx }];
    const content = [];
    let data = null;
    for (let turn = 0; turn < 2; turn++) {
      const r = await call(messages);
      usage.calls++;
      if (!r.ok) {
        console.error('anthropic', r.status, (await r.text()).slice(0, 300));
        await logUse(useKey, usage, 'fail');
        return send(res, 502, { error: 'いまは探せませんでした。少しあとでもう一度どうぞ。', left: Math.max(0, left - 1) });
      }
      data = await r.json();
      const u = data.usage || {};
      usage.in += u.input_tokens || 0;
      usage.out += u.output_tokens || 0;
      content.push(...(data.content || []));
      if (data.stop_reason !== 'pause_turn') break;
      messages.push({ role: 'assistant', content: data.content });
    }
    const found = new Map();
    for (const c of content) {
      if (c.type === 'server_tool_use') usage.searches++;
      if (c.type === 'web_search_tool_result' && Array.isArray(c.content)) {
        for (const w of c.content) if (w && w.url) found.set(w.url, { title: w.title || '', age: w.page_age || '' });
      }
    }
    const text = content.filter(c => c.type === 'text').map(c => c.text).join('');
    const o = parseOut(text);
    if (!o) {
      console.error('parse_failed', data.stop_reason, text.slice(-400));
      await logUse(useKey, usage, 'fail');
      await db([['SET', 'yorisou:lastfail', JSON.stringify({ t: Date.now(), stop: data.stop_reason, usage, head: text.slice(0, 300), tail: text.slice(-500) }), 'EX', 604800]]);
      return send(res, 502, { error: 'うまくまとめられませんでした。言い方を少し変えて、もう一度どうぞ。', left: Math.max(0, left - 1) });
    }
    const out = { ...shape(o, found), searches: usage.searches, tokens: usage.in + usage.out };
    console.log('yorisou', JSON.stringify({ tool: out.tool, ...usage }));
    await logUse(useKey, usage, 'ok');
    await db([['SET', cKey, JSON.stringify(out), 'EX', 86400]]);
    return send(res, 200, { ...out, cached: false, left: Math.max(0, left - 1) });
  } catch (e) {
    console.error(e);
    await logUse(useKey, usage, 'fail');
    return send(res, 502, { error: 'いまは探せませんでした。少しあとでもう一度どうぞ。', left: Math.max(0, left - 1) });
  }
};

async function logUse(useKey, u, result) {
  await db([
    ['HINCRBY', useKey, result, 1],
    ['HINCRBY', useKey, 'calls', u.calls],
    ['HINCRBY', useKey, 'in_tokens', u.in],
    ['HINCRBY', useKey, 'out_tokens', u.out],
    ['HINCRBY', useKey, 'web_searches', u.searches],
    ['EXPIRE', useKey, 1209600],
  ]);
}
