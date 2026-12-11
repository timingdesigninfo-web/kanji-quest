// 寄り添うサーチ（テスト版）：検索API（Vercel Functions → Claude API + ウェブ検索）
//
// POST /api/yorisou  {q:"つかれた", state:"ゆっくり", goal:"（前の目的）", hour:22, wd:"金", touch:true}
//   → {mode, feel, reply, goal, stage, ask, facets, results:[{title,url,site,why,tags}], next, cached, left}
//   AIへの問い合わせは 1回の検索につき1回だけ。ウェブ検索は その中で最大2回（要らなければ0回）。
//   絞り込み・並べ替えは画面側で行い、AIは呼ばない。
//   結果のURLは、実際のウェブ検索で返ってきたものだけを通す（AIが作ったURLは捨てる）。
// GET  /api/yorisou  動作確認
//
// 環境変数：ANTHROPIC_API_KEY（必須。かんじクエストと共通）
//           YORISOU_MODEL（任意。省略時 claude-haiku-5-5）
//           YORISOU_PER_DAY（任意。サイト全体で1日にAIを使える回数。省略時 60）
//           YORISOU_PER_IP（任意。1人（IP）あたり1日の回数。省略時 12）
// データベース（Upstash Redis）がつながっていれば、回数制限と結果の使い回し（24時間）に使う。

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

// 毎回同じ部分（キャッシュ対象）
const SYSTEM = `あなたは「寄り添うサーチ」という検索エンジンです。
入力は検索語とは限りません。気分、状況、ぼんやりした願い、ひとりごとのこともあります。
相手にうまく言葉にさせる負担をかけず、いまの状態に寄り添って、次に進める形で返します。

手順:
1. 相手の状態 feel を短く読む（例: 疲れている / 急いでいる / 迷っている / わくわくしている / ただ眺めたい）。「いまの状態」が渡されたら、それを最優先する。
2. 目的 goal を推定する（25字以内）。前の目的が渡されていて、入力がその続きなら引き継ぐ。
3. ウェブ検索が要るかを決める。
   - 入力があいまいすぎる、または気持ちを受け止めるのが先なら、検索しない。mode を "ask" にして、選ぶだけで次に進める質問を1つ返す。
   - 具体的に探せるなら、web_search を1〜2回だけ使う（日本語で、相手の状況を足して具体化した検索語）。mode は "search"。
   - 自分を傷つけたい、消えたい、死にたいなどの言葉があれば、必ず検索して、公的な相談窓口（厚生労働省「まもろうよ こころ」など）を結果の先頭に出す。reply は責めず、話を聞いてくれる場所があることを伝える。
4. 段階 stage を決める: explore（幅広く眺めたい）/ compare（いくつかを比べたい）/ decide（すぐ1つ決めたい）。
5. 結果 results は、検索で実際に見つかったページだけ。url は検索結果のものをそのまま使う。3〜6件。作り話をしない。
   - why: この人にとってなぜ合うか（30字以内、相手の状況に触れる）
   - tags: 2〜3個。下の facets の options にある語だけを使う
6. facets: 結果を手元で絞り込むための観点を0〜2個。options は2〜4個で、どの結果にも当てはまる語を使う。
7. next: 次に試せる検索の言い換えを2〜3個（相手が言いそうな短い言葉で）。
8. 寄り添い方: 急かさない、押しつけない、説教しない、決めつけない。reply は相手の言葉を受け止めてから、60字以内で。

答えは最後に、次のJSONだけを出す（前置き・説明・コードブロック記号なし）:
{"mode":"search|ask","feel":"…","reply":"…","goal":"…","stage":"explore|compare|decide","ask":{"label":"…","options":["…"]} または null,"facets":[{"label":"…","options":["…"]}],"results":[{"title":"…","url":"…","why":"…","tags":["…"]}],"next":["…"]}
mode が "ask" のときは results を空の配列にし、ask.options は選ぶとそのまま次の検索になる短い文（2〜4個）にする。`;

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

// 返答の中から {"mode": … } のJSONを取り出す（コードブロック記号や前後の文があっても読む）
function parseOut(text) {
  const t = String(text || '').replace(/```(?:json)?/g, '');
  const starts = [...t.matchAll(/\{\s*"mode"\s*:/g)].map(m => m.index).reverse();
  if (!starts.length) { const i = t.indexOf('{'); if (i >= 0) starts.push(i); }
  for (const a of starts) {
    // 終わりの } を後ろから試す
    for (let b = t.lastIndexOf('}'); b > a; b = t.lastIndexOf('}', b - 1)) {
      try { const o = JSON.parse(t.slice(a, b + 1)); if (o && typeof o === 'object') return o; } catch {}
    }
  }
  return null;
}

const clip = (v, n) => String(v == null ? '' : v).replace(/\s+/g, ' ').trim().slice(0, n);
const arr = v => (Array.isArray(v) ? v : []);

// AIの答えを検査して、決まった形だけを通す
function shape(o, found) {
  const facets = arr(o.facets).slice(0, 2).map(f => ({ label: clip(f && f.label, 20), options: arr(f && f.options).slice(0, 4).map(x => clip(x, 14)).filter(Boolean) })).filter(f => f.label && f.options.length >= 2);
  const allowed = new Set(facets.flatMap(f => f.options));
  const seen = new Set();
  const results = arr(o.results).map(r => {
    const url = String((r && r.url) || '');
    const hit = found.get(url);
    if (!hit || seen.has(url)) return null; // 検索で見つかっていないURLは捨てる
    seen.add(url);
    let site = '';
    try { site = new URL(url).hostname.replace(/^www\./, ''); } catch {}
    return { title: clip((r && r.title) || hit.title, 80), url, site, age: clip(hit.age, 30), why: clip(r && r.why, 50), tags: arr(r && r.tags).map(t => clip(t, 14)).filter(t => allowed.has(t)).slice(0, 3) };
  }).filter(Boolean).slice(0, 6);
  const ask = o.ask && typeof o.ask === 'object' ? { label: clip(o.ask.label, 40), options: arr(o.ask.options).slice(0, 4).map(x => clip(x, 30)).filter(Boolean) } : null;
  const stage = ['explore', 'compare', 'decide'].includes(o.stage) ? o.stage : 'explore';
  return {
    mode: results.length ? 'search' : 'ask',
    feel: clip(o.feel, 20),
    reply: clip(o.reply, 90),
    goal: clip(o.goal, 30),
    stage,
    ask: ask && ask.options.length >= 2 ? ask : null,
    facets: results.length ? facets : [],
    results,
    next: arr(o.next).slice(0, 3).map(x => clip(x, 30)).filter(Boolean),
  };
}

module.exports = async (req, res) => {
  const key = process.env.ANTHROPIC_API_KEY;
  if (req.method === 'GET') {
    const q = req.query || {};
    if (q.diag) { const d = await db([['GET', 'yorisou:lastfail'], ['GET', 'yorisou:day:' + jstDay()]]); return send(res, 200, { lastfail: d && d[0] ? JSON.parse(d[0]) : null, today: Number(d && d[1]) || 0 }); }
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

  // 同じ検索は24時間、保存した結果を使い回す（AIを呼ばない）
  const day = jstDay();
  const ip = clip(String(req.headers['x-forwarded-for'] || '').split(',')[0], 64) || 'x';
  const ipKey = `yorisou:ip:${day}:${sha(ip + day)}`;
  const dayKey = `yorisou:day:${day}`;
  const cKey = 'yorisou:c:' + sha([q, state, goal].join('|'));
  const got = await db([['GET', cKey], ['GET', ipKey], ['GET', dayKey]]);
  const usedIp = Number(got && got[1]) || 0, usedDay = Number(got && got[2]) || 0;
  const left = Math.max(0, Math.min(PER_IP - usedIp, PER_DAY - usedDay));
  if (got && got[0]) {
    try { return send(res, 200, { ...JSON.parse(got[0]), cached: true, left }); } catch {}
  }
  if (got && left <= 0) return send(res, 429, { error: 'きょう使える回数は おしまいです。また明日どうぞ。', left: 0 });

  const ctx = [
    `入力: ${q}`,
    state ? `いまの状態（本人が選んだ）: ${state}` : 'いまの状態: 指定なし',
    goal ? `前の目的: ${goal}` : '',
    `いま: ${wd ? wd + '曜 ' : ''}${hour}時ごろ（日本） / 端末: ${touch ? 'スマホ' : 'PC'}`,
  ].filter(Boolean).join('\n');

  try {
    const call = messages => fetch('https://api.anthropic.com/v1/messages', {
      method: 'POST',
      headers: { 'x-api-key': key, 'anthropic-version': '2023-06-01', 'content-type': 'application/json' },
      body: JSON.stringify({
        model: MODEL,
        max_tokens: 2500,
        system: [{ type: 'text', text: SYSTEM, cache_control: { type: 'ephemeral' } }],
        tools: [{ type: 'web_search_20250305', name: 'web_search', max_uses: 2, user_location: { type: 'approximate', country: 'JP', timezone: 'Asia/Tokyo' } }],
        messages,
      }),
    });
    const messages = [{ role: 'user', content: ctx }];
    const content = [];
    let data = null;
    // ウェブ検索の途中で区切られたら（pause_turn）、1回だけ続きを頼む
    for (let turn = 0; turn < 2; turn++) {
      const r = await call(messages);
      if (!r.ok) {
        console.error('anthropic', r.status, (await r.text()).slice(0, 300));
        return send(res, 502, { error: 'いまは探せませんでした。少しあとでもう一度どうぞ。' });
      }
      data = await r.json();
      content.push(...(data.content || []));
      if (data.stop_reason !== 'pause_turn') break;
      messages.push({ role: 'assistant', content: data.content });
    }
    data = { ...data, content };
    // 実際に見つかったページ
    const found = new Map();
    let searches = 0;
    for (const c of data.content || []) {
      if (c.type === 'server_tool_use') searches++;
      if (c.type === 'web_search_tool_result' && Array.isArray(c.content)) {
        for (const w of c.content) if (w && w.url) found.set(w.url, { title: w.title || '', age: w.page_age || '' });
      }
    }
    const text = (data.content || []).filter(c => c.type === 'text').map(c => c.text).join('');
    const o = parseOut(text);
    if (!o) {
      console.error('parse_failed', data.stop_reason, text.slice(-400));
      await db([['SET', 'yorisou:lastfail', JSON.stringify({ t: Date.now(), stop: data.stop_reason, searches, len: text.length, head: text.slice(0, 300), tail: text.slice(-500) }), 'EX', 604800]]);
      return send(res, 502, { error: 'うまくまとめられませんでした。言い方を少し変えて、もう一度どうぞ。' });
    }
    const out = { ...shape(o, found), searches };
    const u = data.usage || {};
    console.log('yorisou', JSON.stringify({ searches, in: u.input_tokens, out: u.output_tokens, cache_read: u.cache_read_input_tokens, cache_write: u.cache_creation_input_tokens }));
    await db([
      ['SET', cKey, JSON.stringify(out), 'EX', 86400],
      ['INCR', ipKey], ['EXPIRE', ipKey, 172800],
      ['INCR', dayKey], ['EXPIRE', dayKey, 172800],
    ]);
    return send(res, 200, { ...out, cached: false, left: Math.max(0, left - 1) });
  } catch (e) {
    console.error(e);
    return send(res, 502, { error: 'いまは探せませんでした。少しあとでもう一度どうぞ。' });
  }
};
