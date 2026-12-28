# かんじクエスト

小学生のための漢字練習アプリ。1〜6年の漢字（学年別漢字配当表・1026字）に対応し、学年と学期（光村図書の順番）でテストの範囲を選べます。毎日10問、指で書いてAIが丸つけします。まちがえた漢字は書けるようになるまで練習し、ポイントをためて、ごほうびと交換できます。

- `index.html`：アプリ本体（ビルド不要の静的ページ）
- `hissan/`：ひっさんクエスト（計算・文章題）
- `chimei/`：地名クエスト（日本地図・47都道府県）。`prefs.js`＝県名・よみ・ヒント、`facts.js`＝土地の とくちょう、`map.js`＝地図の形
- `quest.js`：3教科で いっしょに使う部分（教科の一覧・ポイントのルール・財布・連続ボーナス・ガチャけん）
- `api/kanji.js`：AI丸つけ（Vercel Functions → Claude API。かんじ・地名）
- `eigo/`：英語クエスト（中1の英語。問題は `eigo/questions.js`）
- `api/eigo.js`：英語クエストのAI丸つけ（環境変数 `EIGO_AI_PER_DAY`・`EIGO_MODEL` は任意）

## Vercel の環境変数

| 名前 | 必須 | 内容 |
|---|---|---|
| `ANTHROPIC_API_KEY` | ○ | Claude の APIキー |
| `KANJI_AI_PER_DAY` | | サイト全体で1日に使えるAI丸つけの回数（省略時 40） |
| `KANJI_MODEL` | | 使うモデル（省略時 claude-sonnet-5-5） |

Upstash Redis をつなぐと、1日の回数制限が働きます（つながっていなければ、Anthropic の月の上限金額だけで止まります）。

## 使いすぎ防止

- アプリ側：AI丸つけは 教科ごとに 1日15回まで（テスト＋れんしゅう）（各 `index.html` の `AI_PER_DAY`）
- サーバー側：サイト全体で1日40回まで（`KANJI_AI_PER_DAY`、Redis接続時）
- Anthropic の管理画面で月の上限金額（Spend limit）を設定しておく

## 地図のデータ

「国土数値情報（行政区域データ 2025年版）」（国土交通省・CC BY 4.0）を加工して作成。びわ湖は Natural Earth（パブリックドメイン）。出典は 地名クエストのホームの下に 出しています（消さないこと）。

## チェック

```
node tools/check-kanji.js   # 漢字の問題
node tools/check-words.js   # 文章題
node tools/check-prefs.js   # 都道府県・ヒント・とくちょう
```
