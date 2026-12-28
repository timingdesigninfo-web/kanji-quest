// 地名クエストの データの チェック：node tools/check-prefs.js
//  - 47こ・同じ名前が ない・よみは ひらがな・地方が ある・地図の形が ある
//  - ヒントに 答えの漢字（山・川・大 などの よくある字は のぞく）や よみが 出ていない
//  - とくちょう（facts.js）：47こ・漢字には よみ・よみは かな
//  - かんじクエストの 問題に、県名の漢字が ぜんぶ ある（まちがえた漢字を かんじの練習に つなげるため）
const fs=require('fs'),path=require('path'),root=path.join(__dirname,'..');
const {PREFS,REGIONS}=require(path.join(root,'chimei/prefs.js'));
const map=fs.readFileSync(path.join(root,'chimei/map.js'),'utf8'),html=fs.readFileSync(path.join(root,'index.html'),'utf8');
const st=html.indexOf('const BANK_SRC = `')+18,bank=html.slice(st,html.indexOf('`',st)).split('\n').map(l=>(l.split('|')[1]||'').trim());
const pk=/PREF_KANJI='([^']+)'/.exec(fs.readFileSync(path.join(root,'quest.js'),'utf8'))[1];
const E=[];const COMMON='山川大島';
if(PREFS.length!==47)E.push('47こ ない：'+PREFS.length);
if(new Set(PREFS.map(p=>p[0])).size!==PREFS.length)E.push('同じ名前が ある');
PREFS.forEach(([n,s,y,r,h],i)=>{const e=m=>E.push(`${i+1} ${n}：${m}`);
  if(!/^[ぁ-ゖ]+$/.test(y))e('よみが ひらがなでない');if(!REGIONS[r])e('地方が ない');if(!['','都','府','県'].includes(s))e('うしろの字が おかしい');
  if(!map.includes(`\n${i+1}:{b:`))e('地図の形が ない');if(!h||h.length>32)e('ヒントが ない・長い');
  for(const c of n)if(h.includes(c)&&!COMMON.includes(c))e('ヒントに 答えの字「'+c+'」');if(h.includes(y))e('ヒントに よみ');
  for(const c of n){if(!bank.some(a=>a.includes(c)))e('かんじの問題に ない字「'+c+'」');if(!pk.includes(c))e('PREF_KANJI に ない字「'+c+'」')}});
const {FACTS}=require(path.join(root,'chimei/facts.js'));let nf=0;
PREFS.forEach(([n],i)=>{const x=FACTS[i+1];if(!x||!x.c||!x.f||!x.p||!x.n||!x.k){E.push(n+'：とくちょうが たりない');return}
  for(const k of ['c','f','p','n','k'])for(const t of [].concat(x[k])){nf++;const [w,y,z]=t.split('|');if(z!==undefined||(/[一-鿿々]/.test(w)&&!y)||(y&&!/^[ぁ-ゖァ-ヶー]+$/.test(y)))E.push(`${n}：よみが おかしい「${t}」`)}});
E.forEach(x=>console.log(x));console.log(E.length?E.length+'件 おかしい':`OK：都道府県 ${PREFS.length}こ・とくちょう ${nf}こ`);process.exit(E.length?1:0);
