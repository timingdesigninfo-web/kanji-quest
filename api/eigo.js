// 英語クエスト：AIまるつけAPI（Vercel Functions）
//
// POST /api/eigo  {items:[{ans:["father","dad"], q:"お父さん", image:"data:image/png;base64,..."}]}
//   → {results:[{n:1, read:"father", ok:true, why:""}]}
// GET  /api/eigo  動作確認（APIキーが設定されているか）
//
// 環境変数：ANTHROPIC_API_KEY（必須。かんじクエストと共通）
//           EIGO_MODEL（任意。省略時 claude-sonnet-5-5）
//           EIGO_AI_PER_DAY（任意。サイト全体で1日に使える回数＝書いた字10こで1回。省略時 100）
// データベース（Upstash Redis）がつながっていれば、1日の回数制限に使う（api/kanji.js と同じ方式）。

const DAILY = Number(process.env.EIGO_AI_PER_DAY || 100);
function envEnding(suffix) {
  const k = Object.keys(process.env).find(k => k.endsWith(suffix) && process.env[k]);
  return k ? process.env[k] : undefined;
}
const DB_URL = process.env.KV_REST_API_URL || process.env.UPSTASH_REDIS_REST_URL || envEnding('KV_REST_API_URL') || envEnding('REDIS_REST_URL');
const DB_TOKEN = process.env.KV_REST_API_TOKEN || process.env.UPSTASH_REDIS_REST_TOKEN || envEnding('KV_REST_API_TOKEN') || envEnding('REDIS_REST_TOKEN');
const jstDay = (t = Date.now()) => new Date(t + 9 * 3600e3).toISOString().slice(0, 10);

const RULES = `手順:
1. 画像の文字を左から1文字ずつ、見えたとおりに読んで read に入れる。正しい答えに合わせて読みかえない。
2. つづりが正しい答えと同じなら ok は true。1文字でもちがう・足りない・多いなら false。
- 線のふるえ、字の大きさ、きれいさは気にしない。aとu、nとh、rとvのように形が近い字は、その字だと読み取れれば正しいとする。
- 大文字と小文字だけのちがいは ok を true にして、why で教える（曜日の名前は大文字で始める）。
3. why は子ども向けのひとこと（ひらがな多め、30文字以内）。まちがいなら、どの文字がちがうかを書く。正しくて直すところがなければ空文字。

JSONの配列だけで答える: [{"n":1,"read":"...","ok":true,"why":""}]`;

function send(res, code, body) {
  res.statusCode = code;
  res.setHeader('Content-Type', 'application/json; charset=utf-8');
  res.setHeader('Cache-Control', 'no-store');
  res.end(JSON.stringify(body));
}

// サイト全体の1日の回数を数える。データベースがなければ制限なし（Anthropic側の上限金額で止まる）
async function overDailyLimit(n) {
  if (!DB_URL || !DB_TOKEN) return false;
  try {
    const key = 'eigo:ai:' + jstDay() + ':q';
    const r = await fetch(DB_URL + '/pipeline', {
      method: 'POST',
      headers: { Authorization: 'Bearer ' + DB_TOKEN, 'Content-Type': 'application/json' },
      body: JSON.stringify([['INCRBY', key, n], ['EXPIRE', key, 172800]]),
    });
    if (!r.ok) return false;
    const [count] = await r.json();
    return Number(count.result) > DAILY * 10;
  } catch { return false; }
}

module.exports = async (req, res) => {
  const key = process.env.ANTHROPIC_API_KEY;
  if (req.method === 'GET') return send(res, 200, { ok: true, key_set: !!key, daily_limit: DAILY, counter: !!(DB_URL && DB_TOKEN) });
  if (req.method !== 'POST') return send(res, 405, { error: 'method' });

  // ほかのサイトからは使わせない
  const origin = req.headers.origin;
  if (origin) {
    try { if (new URL(origin).host !== req.headers.host) return send(res, 403, { error: 'origin' }); }
    catch { return send(res, 403, { error: 'origin' }); }
  }
  if (!key) return send(res, 503, { error: 'AIまるつけの準備中です（APIキー未設定）。' });

  let body = req.body;
  if (typeof body === 'string') { try { body = JSON.parse(body); } catch { body = {}; } }
  const items = Array.isArray(body && body.items) ? body.items.slice(0, 10) : [];
  if (!items.length) return send(res, 200, { results: [] });

  const content = [], lines = [];
  for (let i = 0; i < items.length; i++) {
    const it = items[i] || {};
    const ans = (Array.isArray(it.ans) ? it.ans : []).slice(0, 3).map(String);
    const q = String(it.q || '').slice(0, 80);
    const m = /^data:image\/png;base64,([A-Za-z0-9+/=]+)$/.exec(String(it.image || ''));
    if (!ans.length || !ans.every(a => /^[A-Za-z]{1,20}$/.test(a)) || !m || m[1].length > 400000) return send(res, 400, { error: 'bad_item', index: i });
    lines.push(`画像${i + 1}: 正しい答え「${ans.join('」または「')}」（問題: ${q}）`);
    content.push({ type: 'image', source: { type: 'base64', media_type: 'image/png', data: m[1] } });
  }
  content.push({
    type: 'text',
    text: `あなたは英語の先生です。小学生がスマホやタブレットに指で書いた英単語を採点してください。画像は${items.length}枚で、順番は下のリストと同じです。4本の線は英語ノートの罫線です。

${lines.join('\n')}

${RULES}`,
  });

  if (await overDailyLimit(items.length)) return send(res, 429, { error: 'きょうのAIまるつけは おしまい' });

  try {
    const r = await fetch('https://api.anthropic.com/v1/messages', {
      method: 'POST',
      headers: { 'x-api-key': key, 'anthropic-version': '2023-06-01', 'content-type': 'application/json' },
      body: JSON.stringify({ model: process.env.EIGO_MODEL || 'claude-sonnet-5-5', max_tokens: 4000, messages: [{ role: 'user', content }] }),
    });
    if (!r.ok) {
      console.error('anthropic', r.status, (await r.text()).slice(0, 300));
      return send(res, 502, { error: 'anthropic_error', status: r.status });
    }
    const data = await r.json();
    const text = (data.content || []).filter(c => c.type === 'text').map(c => c.text).join('');
    const a = text.indexOf('['), b = text.lastIndexOf(']');
    let results = null;
    if (a >= 0 && b > a) { try { results = JSON.parse(text.slice(a, b + 1)); } catch {} }
    if (!Array.isArray(results)) { // 途中で切れていても、読める {…} だけ使う
      results = [];
      for (const m of text.matchAll(/\{[^{}]*\}/g)) { try { results.push(JSON.parse(m[0])); } catch {} }
    }
    if (!results.length) { console.error('parse_failed', data.stop_reason, text.slice(0, 300)); throw new Error('no results'); }
    return send(res, 200, { results: results.map(x => ({ n: Number(x && x.n) || 0, read: String((x && x.read) || '').slice(0, 40), ok: !!x && x.ok === true, why: String((x && x.why) || '').slice(0, 60) })) });
  } catch (e) {
    console.error(e);
    return send(res, 502, { error: 'parse_failed' });
  }
};
