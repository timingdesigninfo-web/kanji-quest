// 寄り添うサーチ（テスト版）：困りごとの「形」を見立てて、その場で専用のUIを組み立てる
//
// 検索ではない。AIは 1回だけ呼ばれ、
//   (1) 困りごとの形（shape）を見立てる
//   (2) その形のUIに必要な中身（spec）を埋める
// だけを行う。UIの操作（ずらす・選ぶ・動かす・めくる・書き直す）は すべて画面側で処理し、AIは呼ばない。
// 事実が必要なとき（運賃・相場など）だけ、ウェブ検索を最大1回使う。
//
// 形（shape）:
//   timeline … 時間の問題。到着から逆算する時間の帯
//   combine  … 手元のもので何ができるか。選ぶと、できるものが入れ替わる
//   calc     … 量・お金の問題。つまみで動く計算機
//   steps    … 順番・取りかかれない問題。タイマーと1枚ずつめくるカード
//   draft    … 書く問題。下書きと、温度のつまみ
//   calm     … 気持ちの問題。暗く、遅く、何も選ばせない
//   answer   … どれにも当てはまらない短い答え
//
// POST /api/yorisou {q, hour, wd, touch}
// GET  /api/yorisou          動作確認
// GET  /api/yorisou?diag=1   今日の回数・トークン・検索回数、最後の失敗
//
// 環境変数：ANTHROPIC_API_KEY（必須。かんじクエストと共通）
//           YORISOU_MODEL（任意。省略時 claude-haiku-5-5）
//           YORISOU_PER_DAY（任意。省略時 60） / YORISOU_PER_IP（任意。省略時 15）

const crypto = require('crypto');

const PER_DAY = Number(process.env.YORISOU_PER_DAY || 60);
const PER_IP = Number(process.env.YORISOU_PER_IP || 15);
const MODEL = process.env.YORISOU_MODEL || 'claude-haiku-5-5';
function envEnding(suffix) {
  const k = Object.keys(process.env).find(k => k.endsWith(suffix) && process.env[k]);
  return k ? process.env[k] : undefined;
}
const DB_URL = process.env.KV_REST_API_URL || process.env.UPSTASH_REDIS_REST_URL || envEnding('KV_REST_API_URL') || envEnding('REDIS_REST_URL');
const DB_TOKEN = process.env.KV_REST_API_TOKEN || process.env.UPSTASH_REDIS_REST_TOKEN || envEnding('KV_REST_API_TOKEN') || envEnding('REDIS_REST_TOKEN');
const jstDay = (t = Date.now()) => new Date(t + 9 * 3600e3).toISOString().slice(0, 10);
const sha = s => crypto.createHash('sha256').update(s).digest('hex').slice(0, 24);
const SHAPES = ['timeline', 'combine', 'calc', 'steps', 'draft', 'calm', 'answer'];

const SYSTEM = `あなたは、困りごとを「その場で使える道具（UI）」に変える係です。チャットで答えるのではありません。
相手の言葉から、困りごとの「形」を見立て、その形のUIに入れる中身を作ります。画面の操作はすべて画面側が処理するので、あとから質問しなくても使えるように、中身を最初から揃えてください。

形を選ぶ:
- timeline: 時間の問題（何時に出る、間に合う、段取りの時刻）。到着など決まった時刻から逆算する。
  {"shape":"timeline","arrive":{"label":"新宿に着く","time":"09:00"},"steps":[{"label":"支度","min":30},{"label":"駅まで歩く","min":10},{"label":"電車","min":30}],"buffer":10}
  steps は実際の順番で2〜6個。分からない所要時間はふつうの目安で入れ、note に「目安」と書く。
- combine: 手元のもので何ができるか（冷蔵庫の残り、手持ちの服、持ち物で遊ぶ）。
  {"shape":"combine","have_label":"冷蔵庫にあるもの","have":["卵","キャベツ"],"pool":["玉ねぎ","ごはん"],"results":[{"name":"お好み焼き風","needs":["卵","キャベツ"],"min":20,"note":"…"}]}
  have は相手が言ったもの、pool は「あるかも」の候補を4〜8個。results は5〜8個、needs は have と pool の語だけを使う。
  results のうち少なくとも3つは have だけで作れる（できる）ものにする。塩・醤油・油などどの家にもある基本の調味料は needs にも pool にも入れない。
- calc: 量やお金の見積もり（いくらかかる、何個いる、何日かかる）。
  {"shape":"calc","inputs":[{"key":"n","label":"人数","min":1,"max":10,"step":1,"value":3,"unit":"人"}],"lines":[{"label":"宿泊","expr":"n*nights*15000"}],"unit":"円","per":"n"}
  inputs は2〜4個（key は英小文字）。lines は2〜5行、expr は inputs の key・数字・+ - * / ( ) だけで書く。per は1人あたりを出すときの key（なければ省く）。単価は相場の目安でよいが note に「目安」と書く。
- steps: 取りかかれない、順番が分からない（片付け、準備、手続き）。
  {"shape":"steps","minutes":15,"cards":[{"text":"床にある物を1か所に集める","hint":"仕分けはあとで"}]}
  cards は4〜8枚、1枚で1つの小さな動作。最初の1枚は30秒でできるくらい軽く。
- draft: 文章が書けない（お祝い、お礼、お詫び、断り）。
  {"shape":"draft","tones":["かしこまった","ふつう","くだけた"],"texts":["…","…","…"]}
  同じ内容を3つの温度で書く。それぞれ2〜4文。宛名が分からなければ「○○さん」。
- calm: 気持ちの問題（眠れない、しんどい、不安、イライラ）。
  {"shape":"calm","lines":["…","…","…"]}
  lines はゆっくり1行ずつ見せる短い言葉を3〜5個（各20字以内）。助言や説教をしない。
- answer: どれにも当てはまらない、短い答えで済むもの。{"shape":"answer","value":"…","sub":"…"}

続きのやり取り:
- 「これまでの流れ」が渡されたら、それは同じ人との続きです。前の道具で何をしたか（操作した結果）を踏まえ、一歩先に進める道具を返す。同じ形をくり返すのは、中身を直すときだけ。
- next: この道具のあとに自然に続く次の一歩を2〜3個。{"label":"ボタンの文字（12字以内）","q":"それを選んだときの相談の言葉"}。たいていは別の形になる一歩（例: 時間の帯 → 前の晩の準備の手順カード、計算機 → 予算を抑える組み合わせ、静かな場所 → 頭の中を書き出す下書き）。

共通:
- title: 画面の見出し（20字以内、相手の言葉に寄せる）
- why: なぜこの形にしたか（30字以内、話しかける調子）
- pace: 相手の様子から "slow"（疲れ・不安・夜遅い）/ "quick"（急ぎ）/ "normal"
- note: 補足（30字以内、任意）。時刻・金額・合計などの数字は書かない（画面が操作に合わせて計算するので、食い違うため）
- 自分を傷つけたい、消えたい、死にたいなどの言葉があれば shape は calm にし、lines の最後を「話を聞いてくれる場所があります」にする。
- 事実（運賃、所要時間、相場など）が必要で、目安では足りないときだけ web_search を1回使ってよい。たいていは使わない。

JSONの前に文章を書かない。答えは次のJSONだけ（コードブロック記号なし）。`;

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

// 返答から {"shape": … } を取り出す。途中で切れていたら、閉じられる所まで救う
function parseOut(text) {
  const t = String(text || '').replace(/```(?:json)?/g, '');
  const starts = [...t.matchAll(/\{\s*"shape"\s*:/g)].map(m => m.index).reverse();
  if (!starts.length) { const i = t.indexOf('{'); if (i >= 0) starts.push(i); }
  for (const a of starts) {
    for (let b = t.lastIndexOf('}'), n = 0; b > a && n < 60; b = t.lastIndexOf('}', b - 1), n++) {
      try { const o = JSON.parse(t.slice(a, b + 1)); if (o && typeof o === 'object') return o; } catch {}
    }
  }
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
      try { const o = JSON.parse(part + close); if (o && typeof o === 'object' && o.shape) return o; } catch {}
    }
  }
  return null;
}

const clip = (v, n) => String(v == null ? '' : v).replace(/\s+/g, ' ').trim().slice(0, n);
const arr = v => (Array.isArray(v) ? v : []);
const obj = v => (v && typeof v === 'object' && !Array.isArray(v) ? v : {});
const int = (v, lo, hi, d) => { const n = Math.round(Number(v)); return isFinite(n) ? Math.max(lo, Math.min(hi, n)) : d; };
const fnum = (v, d) => { const n = Number(v); return isFinite(n) ? n : d; };

// 計算式は、許された文字だけ・定義された変数だけを通す
function safeExpr(e, keys) {
  const s = String(e || '').replace(/\s+/g, '');
  if (!s || s.length > 120 || !/^[a-z0-9_.+\-*/()]+$/.test(s)) return '';
  const names = s.match(/[a-z_][a-z0-9_]*/g) || [];
  if (names.some(n => !keys.has(n))) return '';
  let depth = 0;
  for (const ch of s) { if (ch === '(') depth++; if (ch === ')' && --depth < 0) return ''; }
  return depth === 0 ? s : '';
}

function shape(o) {
  let sh = SHAPES.includes(o.shape) ? o.shape : 'answer';
  const base = { title: clip(o.title, 24), why: clip(o.why, 40), note: clip(o.note, 40), pace: ['slow', 'quick'].includes(o.pace) ? o.pace : 'normal' };
  let spec = null;
  if (sh === 'timeline') {
    const a = obj(o.arrive);
    const time = /^([01]?\d|2[0-3]):[0-5]\d$/.test(String(a.time || '')) ? a.time : '';
    const steps = arr(o.steps).slice(0, 6).map(s => ({ label: clip(obj(s).label, 16), min: int(obj(s).min, 1, 600, 10) })).filter(s => s.label);
    if (time && steps.length) spec = { arrive: { label: clip(a.label, 16) || '到着', time }, steps, buffer: int(o.buffer, 0, 60, 10) };
  } else if (sh === 'combine') {
    const have = [...new Set(arr(o.have).map(x => clip(x, 12)).filter(Boolean))].slice(0, 10);
    const pool = [...new Set(arr(o.pool).map(x => clip(x, 12)).filter(x => x && !have.includes(x)))].slice(0, 10);
    const all = new Set([...have, ...pool]);
    const results = arr(o.results).slice(0, 8).map(r => ({ name: clip(obj(r).name, 24), needs: [...new Set(arr(obj(r).needs).map(x => clip(x, 12)).filter(x => all.has(x)))], min: int(obj(r).min, 0, 600, 0), note: clip(obj(r).note, 30) })).filter(r => r.name && r.needs.length);
    if (have.length + pool.length >= 2 && results.length >= 2) spec = { have_label: clip(o.have_label, 16) || '手元にあるもの', have, pool, results };
  } else if (sh === 'calc') {
    const inputs = arr(o.inputs).slice(0, 4).map(i => {
      i = obj(i);
      const key = /^[a-z][a-z0-9_]{0,11}$/.test(String(i.key || '')) ? i.key : '';
      const min = fnum(i.min, 0), max = fnum(i.max, 10);
      if (!key || max <= min) return null;
      const step = Math.max(fnum(i.step, 1), (max - min) / 200);
      return { key, label: clip(i.label, 12) || key, min, max, step, value: Math.max(min, Math.min(max, fnum(i.value, min))), unit: clip(i.unit, 6) };
    }).filter(Boolean);
    const keys = new Set(inputs.map(i => i.key));
    const lines = arr(o.lines).slice(0, 5).map(l => ({ label: clip(obj(l).label, 16), expr: safeExpr(obj(l).expr, keys) })).filter(l => l.label && l.expr);
    if (inputs.length && lines.length) spec = { inputs, lines, unit: clip(o.unit, 6), per: keys.has(o.per) ? o.per : '' };
  } else if (sh === 'steps') {
    const cards = arr(o.cards).slice(0, 8).map(c => ({ text: clip(obj(c).text, 40), hint: clip(obj(c).hint, 30) })).filter(c => c.text);
    if (cards.length >= 2) spec = { minutes: int(o.minutes, 1, 60, 15), cards };
  } else if (sh === 'draft') {
    const tones = arr(o.tones).slice(0, 3).map(x => clip(x, 10));
    const texts = arr(o.texts).slice(0, 3).map(x => String(x == null ? '' : x).trim().slice(0, 400));
    if (texts.filter(Boolean).length >= 2) spec = { tones: texts.map((_, k) => tones[k] || ['かしこまった', 'ふつう', 'くだけた'][k]), texts };
  } else if (sh === 'calm') {
    const lines = arr(o.lines).slice(0, 5).map(x => clip(x, 24)).filter(Boolean);
    spec = { lines: lines.length ? lines : ['いまは、何もしなくて大丈夫です。', '息を、ゆっくり吐いてみましょう。'] };
  }
  if (!spec) {
    if (sh !== 'answer') sh = 'answer';
    spec = { value: clip(o.value || base.title || 'うまく形にできませんでした', 60), sub: clip(o.sub || base.why, 120) };
  }
  const next = arr(o.next).slice(0, 3).map(n => ({ label: clip(obj(n).label, 16), q: clip(obj(n).q, 60) })).filter(n => n.label && n.q);
  return { shape: sh, ...base, spec, next };
}

module.exports = async (req, res) => {
  const key = process.env.ANTHROPIC_API_KEY;
  if (req.method === 'GET') {
    const q = req.query || {};
    if (q.diag) {
      const d = await db([['GET', 'yorisou:k:lastfail'], ['HGETALL', 'yorisou:k:use:' + jstDay()]]);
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
  const q = clip(body && body.q, 140);
  if (!q) return send(res, 400, { error: 'empty' });
  const hour = Math.max(0, Math.min(23, Number(body.hour) || 0));
  const wd = clip(body.wd, 2);
  const touch = !!body.touch;

  const day = jstDay();
  const ip = clip(String(req.headers['x-forwarded-for'] || '').split(',')[0], 64) || 'x';
  const ipKey = `yorisou:k:ip:${day}:${sha(ip + day)}`;
  const dayKey = `yorisou:k:day:${day}`;
  const useKey = `yorisou:k:use:${day}`;
  const cKey = 'yorisou:k:c3:' + sha(q.toLowerCase() + '|' + JSON.stringify(arr(body.thread).slice(-4)));
  const got = await db([['GET', cKey], ['GET', ipKey], ['GET', dayKey]]);
  const usedIp = Number(got && got[1]) || 0, usedDay = Number(got && got[2]) || 0;
  const left = Math.max(0, Math.min(PER_IP - usedIp, PER_DAY - usedDay));
  if (got && got[0]) {
    await db([['HINCRBY', useKey, 'cached', 1], ['EXPIRE', useKey, 1209600]]);
    try { return send(res, 200, { ...JSON.parse(got[0]), cached: true, left }); } catch {}
  }
  if (got && left <= 0) return send(res, 429, { error: 'きょう使える回数は おしまいです。また明日どうぞ。', left: 0 });
  await db([['INCR', ipKey], ['EXPIRE', ipKey, 172800], ['INCR', dayKey], ['EXPIRE', dayKey, 172800]]);

  const thread = arr(body.thread).slice(-4).map(t => ({ q: clip(obj(t).q, 80), shape: SHAPES.includes(obj(t).shape) ? obj(t).shape : '', title: clip(obj(t).title, 30), did: clip(obj(t).did, 160) })).filter(t => t.q);
  const ctx = [
    thread.length ? 'これまでの流れ（古い順）:\n' + thread.map((t, k) => `${k + 1}. 相談「${t.q}」→ ${t.shape}「${t.title}」${t.did ? ' / した操作: ' + t.did : ''}`).join('\n') : '',
    `${thread.length ? '続けての' : ''}困りごと: ${q}`,
    `いま: ${wd ? wd + '曜 ' : ''}${hour}時ごろ（日本） / 端末: ${touch ? 'スマホ' : 'PC'}`,
  ].filter(Boolean).join('\n');
  const usage = { calls: 0, in: 0, out: 0, searches: 0 };
  try {
    const call = messages => fetch('https://api.anthropic.com/v1/messages', {
      method: 'POST',
      headers: { 'x-api-key': key, 'anthropic-version': '2023-06-01', 'content-type': 'application/json' },
      body: JSON.stringify({
        model: MODEL,
        max_tokens: 2500,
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
        return send(res, 502, { error: 'いまは形にできませんでした。少しあとでもう一度どうぞ。', left: Math.max(0, left - 1) });
      }
      data = await r.json();
      const u = data.usage || {};
      usage.in += u.input_tokens || 0;
      usage.out += u.output_tokens || 0;
      content.push(...(data.content || []));
      if (data.stop_reason !== 'pause_turn') break;
      messages.push({ role: 'assistant', content: data.content });
    }
    for (const c of content) if (c.type === 'server_tool_use') usage.searches++;
    const text = content.filter(c => c.type === 'text').map(c => c.text).join('');
    const o = parseOut(text);
    if (!o) {
      console.error('parse_failed', data.stop_reason, text.slice(-400));
      await logUse(useKey, usage, 'fail');
      await db([['SET', 'yorisou:k:lastfail', JSON.stringify({ t: Date.now(), q, stop: data.stop_reason, usage, head: text.slice(0, 300), tail: text.slice(-400) }), 'EX', 604800]]);
      return send(res, 502, { error: 'うまく形にできませんでした。言い方を少し変えて、もう一度どうぞ。', left: Math.max(0, left - 1) });
    }
    const out = { ...shape(o), searches: usage.searches };
    console.log('yorisou', JSON.stringify({ shape: out.shape, ...usage }));
    await logUse(useKey, usage, 'ok');
    await db([['SET', cKey, JSON.stringify(out), 'EX', 86400]]);
    return send(res, 200, { ...out, cached: false, left: Math.max(0, left - 1) });
  } catch (e) {
    console.error(e);
    await logUse(useKey, usage, 'fail');
    return send(res, 502, { error: 'いまは形にできませんでした。少しあとでもう一度どうぞ。', left: Math.max(0, left - 1) });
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
