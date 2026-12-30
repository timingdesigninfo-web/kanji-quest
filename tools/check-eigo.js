// 英語の セットの 点検：150語が 1回ずつ・文に その単語が 入っている・よけいなカードで 正しい文が できないか など。 node tools/check-eigo.js
const fs=require('fs'),d=__dirname+'/../eigo/';const m={exports:{}};
new Function('module',['questions.js','words.js','sets.js'].map(f=>fs.readFileSync(d+f,'utf8')).join('\n'))(m);const {SETS,SET,LEVELS}=m.exports;let ng=0;const bad=(...a)=>{ng++;console.log('NG',...a)};
const ids=SET.flatMap(s=>s.w),forms={cat:'cats',apple:'apples',cap:'caps',animal:'animals',cookie:'cookies',carrot:'carrots',weekend:'weekends',like:'likes',study:'studies',teach:'teaches',practice:'practices',walk:'walks',want:'wants',have:'has',cook:'cooking',read:'reading',watch:'watching',snow:'snowing',talk:'talking'};
if(SETS.length!==30)bad('セットの数',SETS.length);if(ids.length!==150||new Set(ids).size!==150)bad('単語の数',ids.length,new Set(ids).size);ids.forEach(i=>{if(i.endsWith('--1'))bad('単語が 見つからない',i)});
const ja=new Set(),out=[];let none=0;
for(const s of SET)s.t.forEach((ti,j)=>{const [jp,ans,ex,end,pt]=LEVELS[s.lv-1].t[ti],as=ans.split('/').map(a=>a.split('|')),w=SETS[s.n][2],txt=' '+as[0].join(' ')+' ';
  if(ja.has(jp))bad('同じ 日本語',jp);ja.add(jp);if(!jp||!pt||!['.','?','!'].includes(end)||ex.length!==2)bad('形',jp);
  if((end==='?')!==/か。$/.test(jp))bad('？と「か」',jp,end);
  if(!w.some(x=>new RegExp('\\b('+x+(forms[x]?'|'+forms[x]:'')+')\\b').test(txt)))bad('セットの単語が 文に ない',jp,ans);
  for(const a of as)if([...a].sort().join('|')!==[...as[0]].sort().join('|'))bad('別の答えの カードが ちがう',ans);
  if(as[0].length<3||as[0].length>5)bad('カードの数',ans);if(ex.some(e=>as[0].includes(e)))bad('よけいなカードが 答えと 同じ',ans,ex);
  const all=[...as[0],...ex].filter(c=>/^[A-Z]/.test(c)&&!/^(I|Ken|Ms\. Brown|Wednesday|English|Japanese)$/.test(c));if(all.length)bad('大文字',all);
  out.push(`${s.lv} ${s.name}｜${as.map(a=>a.join(' ')+end).join(' ／ ')}｜${jp}｜よけい：${ex.join(', ')}｜${pt}`)});
for(const s of SET){const t=s.t.map(i=>LEVELS[s.lv-1].t[i][1]).join(' ');const no=SETS[s.n][2].filter(x=>!new RegExp('\\b('+x+(forms[x]?'|'+forms[x]:'')+')\\b').test(t));if(no.length>2)bad('文に 出ない 単語が 3つ以上',s.name,no);none+=no.length}
if(process.argv[2]==='-l')console.log(out.join('\n'));console.log(ng?ng+'件 NG':`OK 30セット・150語・文${out.length}こ（文に 出ない単語 ${none}こ＝「書く」で 出す）`);process.exit(ng?1:0);
