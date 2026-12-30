// 今日の セット：なかまの 5語 ＋ その5語を 使った 文 3つ（ならべる問題）。1レベル 6セット、ぜんぶで 30セット・150語
// [レベル, 名前, [単語5つ], [文3つ]]。文の形は questions.js の t と 同じ [日本語, 答え(「|」がカードの区切り。「/」で別の答え), よけいなカード, 文の終わり, ポイント]
// 文は questions.js の t の うしろに たす（チャレンジの 10問にも 出る）。順番を変えると「出した記録」がずれるので、足すときは いちばん後ろへ
const SETS=[
[1,'どうぶつ',['cat','dog','big','small','like'],[
["わたしは ねこが 好きです。","I|like|cats",["am","cat"],".","「〜が 好き」は like。ねこ ぜんぶの ことなので cats"],
["わたしは 大きい 犬を かっています。","I|have|a|big|dog",["am","small"],".","big は dog の 前に おく。a big dog"],
["わたしの ねこは 小さいです。","my cat|is|small",["am","are"],".","「〜は …です」。my cat は ひとつなので is"]]],
[1,'学校の もちもの',['book','pencil','notebook','bag','green'],[
["これは わたしの かばんです。","this|is|my|bag",["are","I"],".","「わたしの」は my。my bag"],
["わたしの ノートは 緑色です。","my notebook|is|green",["am","are"],".","色も is の あとに おける"],
["わたしは えんぴつと 本を 持っています。","I|have|a pencil|and|a book/I|have|a book|and|a pencil",["am","is"],".","「AとB」は A and B"]]],
[1,'スポーツと 音楽',['play','soccer','tennis','piano','music'],[
["わたしは サッカーを します。","I|play|soccer",["am","swim"],".","スポーツを「する」は play"],
["あなたは ピアノを ひきますか。","do|you|play|the piano",["are","is"],"?","楽器を「ひく」も play。楽器には the が つく"],
["わたしは 音楽と テニスが 好きです。","I|like|music|and|tennis/I|like|tennis|and|music",["am","is"],".","「〜が 好き」は like。am は いらない"]]],
[1,'学校の 人',['school','class','teacher','student','friend'],[
["かれは わたしの 友だちです。","he|is|my|friend",["am","are"],".","he の ときは is"],
["わたしは この 学校の 生徒です。","I|am|a student|at|this school",["is","are"],".","I の ときは am。「この学校の」は at this school"],
["あなたは 先生ですか。","are|you|a|teacher",["do","is"],"?","「〜ですか」は are を 前に 出す"]]],
[1,'食べもの・飲みもの',['breakfast','curry','tea','good','Wednesday'],[
["この カレーは おいしいです。","this curry|is|good",["are","am"],".","good は 食べもの なら「おいしい」の 意味にも なる"],
["あなたは お茶が 好きですか。","do|you|like|tea",["are","is"],"?","「好きですか」は do を 前に 出す"],
["今日は 水曜日です。","today|is|Wednesday",["am","are"],".","曜日の 最初は 大文字"]]],
[1,'できること',['swim','fast','busy','homework','seven'],[
["わたしは 速く 泳ぐことが できます。","I|can|swim|fast",["am","is"],".","「できる」は can。すぐ あとに swim"],
["わたしは いそがしくありません。","I|am|not|busy",["do","don't"],".","am の あとに not"],
["あなたは 7時に しゅくだいを しますか。","do|you|do|your homework|at seven",["are","in"],"?","2つめの do は「する」。「7時に」は at seven"]]],

[2,'たずねる ことば',['what','where','who','when','how'],[
["これは 何ですか。","what|is|this",["who","are"],"?","「何」は what。文の いちばん 前"],
["あなたの 学校は どこですか。","where|is|your school",["what","are"],"?","「どこ」は where"],
["あの 生徒は だれですか。","who|is|that|student",["what","are"],"?","「だれ」は who"]]],
[2,'教室',['desk','chair','under','box','window'],[
["その箱は つくえの 下に あります。","the box|is|under|the desk",["on","are"],".","「〜の 下に」は under"],
["そのいすは まどの そばに あります。","the chair|is|by|the window",["under","are"],".","「〜の そばに」は by"],
["あなたの つくえの 下に 何が ありますか。","what|is|under|your desk",["where","are"],"?","「何が ある？」は what is 〜"]]],
[2,'家の 中',['kitchen','room','door','open','floor'],[
["ドアを 開けて ください。","please|open|the door/open|the door|please",["opens","you"],".","「〜して」は 動きの ことばから。ていねいに please"],
["わたしの 部屋は 2階に あります。","my room|is|on|the second floor",["in","are"],".","「〜階に」は on"],
["あなたの お母さんは 台所に いますか。","is|your mother|in|the kitchen",["does","are"],"?","「いますか」は is を 前に 出す"]]],
[2,'行きかた',['bus','bike','library','live','man'],[
["あなたは どうやって 図書館に 行きますか。","how|do|you|go|to the library",["what","are"],"?","「どうやって」は how"],
["わたしは 図書館の 近くに 住んでいます。","I|live|near|the library",["am","lives"],".","「住んでいる」は live。am は いらない"],
["わたしは バスで 学校に 行きます。","I|go|to school|by bus",["on","am"],".","「バスで」は by bus"]]],
[2,'好きな もの',['sport','basketball','season','apple','lunch'],[
["あなたは 何の 季節が 好きですか。","what|season|do|you|like",["are","how"],"?","「何の 季節」は what season。まとめて 前に"],
["あなたは いつ バスケットボールを しますか。","when|do|you|play|basketball",["who","are"],"?","「いつ」は when"],
["あなたは 昼ごはんに 何を 食べますか。","what|do|you|eat|for lunch",["are","when"],"?","「昼ごはんに」は for lunch"]]],
[2,'数と カレンダー',['five','six','Thursday','birthday','cap'],[
["わたしの 誕生日は 木曜日です。","my birthday|is|on Thursday",["are","in"],".","「〜曜日に」は on"],
["あなたは ぼうしを いくつ 持っていますか。","how many|caps|do|you|have",["cap","what"],"?","「いくつ」は how many。あとは caps（s が つく）"],
["わたしは りんごを 5つ 持っています。","I|have|five|apples",["apple","am"],".","2つ以上は apples（s が つく）"]]],

[3,'家族',['father','mother','brother','sister','family'],[
["わたしの 姉は 牛にゅうが 好きです。","my sister|likes|milk",["like","is"],".","my sister の ときは likes（s が つく）"],
["あなたの お母さんは ピアノを ひきますか。","does|your mother|play|the piano",["do","plays"],"?","does を 使うと、play に s は つかない"],
["わたしの 兄は サッカーを しません。","my brother|doesn't|play|soccer",["don't","plays"],".","「しない」は doesn't。あとは play"]]],
[3,'教科',['study','English','Japanese','math','science'],[
["かのじょは 理科が 好きです。","she|likes|science",["like","is"],".","she の ときは likes"],
["かれは 毎日 数学を 勉強します。","he|studies|math|every day/every day|he|studies|math",["study","is"],".","study は he の とき studies"],
["かれは 日本語を 話しますか。","does|he|speak|Japanese",["speaks","is"],"?","does を 使うと、speak に s は つかない"]]],
[3,'仕事と 練習',['teach','work','know','practice','weekend'],[
["ブラウン先生は 英語を 教えています。","Ms. Brown|teaches|English",["teach","is"],".","teach は teaches（es が つく）"],
["わたしは かれの お父さんを 知っています。","I|know|his|father",["he","am"],".","「かれの」は his"],
["かのじょは 週末に テニスを 練習します。","she|practices|tennis|on weekends/on weekends|she|practices|tennis",["practice","is"],".","「週末に」は on weekends"]]],
[3,'ふだんの こと',['usually','often','early','walk','wash'],[
["かれは ふだん 早く 起きます。","he|usually|gets up|early/usually|he|gets up|early",["get up","is"],".","usually は 動きの ことばの 前"],
["わたしの 兄は よく 学校まで 歩きます。","my brother|often|walks|to school/often|my brother|walks|to school",["walk","is"],".","often は 動きの ことばの 前"],
["かのじょは 車を 洗いません。","she|doesn't|wash|the car",["washes","don't"],".","doesn't の あとは wash（es は つかない）"]]],
[3,'食事',['dinner','milk','carrot','want','people'],[
["かれは にんじんを 食べません。","he|doesn't|eat|carrots",["eats","don't"],".","doesn't の あとは eat"],
["かのじょは 牛にゅうが ほしいです。","she|wants|some milk",["want","is"],".","「ほしい」は want。she の ときは wants"],
["あなたの 家族は 何時に 夕ごはんを 食べますか。","what time|does|your family|eat|dinner",["do","eats"],"?","「何時に」は what time。まとめて 前に"]]],
[3,'もちもの',['have','new','car','umbrella','blue'],[
["かれは 青い かさを 持っています。","he|has|a blue|umbrella",["have","is"],".","have は he の とき has"],
["あなたの お父さんは 新しい 車が ほしいですか。","does|your father|want|a new|car",["wants","do"],"?","does を 使うと、want に s は つかない"],
["かのじょは かさを 持っていません。","she|doesn't|have|an umbrella",["has","don't"],".","doesn't の あとは have"]]],

[4,'今 している',['running','writing','swimming','pool','picture'],[
["かれは 今 走っています。","he|is|running|now/now|he|is|running",["runs","are"],".","「今 〜している」は is と 〜ing"],
["かのじょは プールで 泳いでいます。","she|is|swimming|in the pool",["swims","are"],".","「プールで」は in the pool"],
["ケンは メールを 書いています。","Ken|is|writing|an email",["writes","are"],".","write は writing（e を とって ing）"]]],
[4,'しょうらいの ゆめ',['dream','doctor','player','animal','help'],[
["わたしは 医者に なりたいです。","I|want to|be|a doctor",["am","wants"],".","「〜に なりたい」は want to be"],
["わたしは 動物を 助けたいです。","I|want to|help|animals",["am","helps"],".","help は「手伝う・助ける」。want to の あとは もとの形"],
["かれは テニスの 選手に なりたいですか。","does|he|want to|be|a tennis player",["is","wants"],"?","does を 使うと、want に s は つかない"]]],
[4,'おばあさんの 家',['house','grandmother','cook','visit','together'],[
["わたしの おばあさんは 今 料理を しています。","my grandmother|is|cooking|now/now|my grandmother|is|cooking",["cooks","are"],".","「今 〜している」は is と 〜ing"],
["わたしは おばあさんを たずねたいです。","I|want to|visit|my grandmother",["am","visiting"],".","want to の あとは もとの形 visit"],
["いっしょに 料理しましょう。","let's|cook|together",["cooking","to"],".","「〜しましょう」は let's。あとは もとの形"]]],
[4,'楽しむ',['read','comic','game','watch','sing'],[
["かのじょは まんがを 読んでいます。","she|is|reading|a comic",["reads","are"],".","「〜している」は is と 〜ing"],
["わたしたちは 試合を 見ています。","we|are|watching|the game",["watch","is"],".","we の ときは are"],
["あなたは 歌いたいですか。","do|you|want to|sing",["are","singing"],"?","「〜したいですか」は do you want to"]]],
[4,'おいしい もの',['pizza','cake','cookie','delicious','happy'],[
["この ピザは とても おいしいです。","this pizza|is|delicious",["are","look"],".","delicious だけで「とても おいしい」"],
["かのじょは クッキーを 作っています。","she|is|making|cookies",["makes","are"],".","make は making（e を とって ing）"],
["あなたは うれしそうに 見えます。","you|look|happy",["looks","is"],".","「〜に 見える」は look"]]],
[4,'ようすを 言う',['snow','high','tired','sleep','talk'],[
["今 雪が ふっています。","it|is|snowing|now/now|it|is|snowing",["snows","are"],".","snow は「雪が ふる」の 意味にも なる。天気は it から"],
["あなたは つかれていますか。","are|you|tired",["do","is"],"?","tired は ようすの ことばなので are を 使う"],
["かれらは 先生と 話しています。","they|are|talking|to the teacher",["talk","is"],".","「〜と 話す」は talk to"]]],

[5,'動物園',['went','yesterday','zoo','saw','great'],[
["わたしは きのう 動物園に 行きました。","I|went|to the zoo|yesterday/yesterday|I|went|to the zoo",["go","was"],".","go の 過去は went"],
["わたしは 動物園で ライオンを 見ました。","I|saw|a lion|at the zoo/at the zoo|I|saw|a lion",["see","was"],".","see の 過去は saw"],
["それは すばらしかったです。","it|was|great",["is","did"],".","is の 過去は was"]]],
[5,'海',['sea','swam','summer','fish','trip'],[
["わたしたちは 海で 泳ぎました。","we|swam|in the sea",["swim","were"],".","swim の 過去は swam"],
["わたしは この前の 夏に 海へ 行きました。","I|went|to the sea|last summer/last summer|I|went|to the sea",["go","was"],".","「この前の 夏に」は last summer"],
["あなたの 旅行は どうでしたか。","how|was|your trip",["is","did"],"?","「どうでしたか」は how was"]]],
[5,'パーティー',['ate','food','made','party','night'],[
["わたしたちは パーティーで ピザを 食べました。","we|ate|pizza|at the party",["eat","were"],".","eat の 過去は ate"],
["わたしの お母さんは ケーキを 作りました。","my mother|made|a cake",["make","was"],".","make の 過去は made"],
["かれは きのうの 夜 何を 食べましたか。","what|did|he|eat|last night",["ate","does"],"?","did を 使うと、eat は もとの形"]]],
[5,'天気と 山',['mountain','rainy','was','afternoon','home'],[
["きのうは 雨でした。","it|was|rainy|yesterday/yesterday|it|was|rainy",["is","did"],".","天気は it から。過去なので was"],
["わたしは 午後 家に いました。","I|was|at home|in the afternoon/in the afternoon|I|was|at home",["am","did"],".","「家に いた」は was at home"],
["その 山は 高かったです。","the mountain|was|high",["is","were"],".","ひとつの 山なので was"]]],
[5,'先週',['last','week','movie','enjoyed','came'],[
["わたしたちは 先週 映画を 見ました。","we|saw|a movie|last week/last week|we|saw|a movie",["see","were"],".","「先週」は last week"],
["わたしは その映画を 楽しみました。","I|enjoyed|the movie",["enjoy","was"],".","enjoy の 過去は enjoyed（ed が つく）"],
["わたしの 友だちが 先週 家に 来ました。","my friend|came|to my house|last week/last week|my friend|came|to my house",["come","was"],".","come の 過去は came"]]],
[5,'したこと',['did','wrote','bought','key','space'],[
["かのじょは 新しい ノートを 買いました。","she|bought|a new|notebook",["buy","was"],".","buy の 過去は bought"],
["あなたは 手紙を 書きましたか。","did|you|write|a letter",["wrote","do"],"?","did を 使うと、write は もとの形"],
["かぎは どこに ありましたか。","where|was|the key",["did","were"],"?","「どこに あった？」は where was"]]],
];
// 単語を "レベル-番号" に、文を t の番号に おきかえる → SET[i]={n:番号, lv, name, w:[ID], t:[番号]}
const SET=SETS.map(([lv,name,ws,ts],n)=>{const L=LEVELS[lv-1],t0=L.t.length;L.t.push(...ts);
  return {n,lv,name,w:ws.map(w=>lv+'-'+L.w.findIndex(d=>d[1].split('/')[0]===w)),t:ts.map((_,j)=>t0+j)}});
if(typeof module!=='undefined')module.exports={SETS,SET,LEVELS};
