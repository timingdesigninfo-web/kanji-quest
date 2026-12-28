// かんじクエスト・ひっさんクエスト・地名クエスト で いっしょに 使う 部分（英語クエストは ポイントが ないので、上の教科ボタンだけ）
//   教科の一覧／ポイントのルール／財布（教科の連携）／連続ボーナス／ガチャけん／教科どうしの つながり
// 使いかた：各アプリの <script> の前に 読みこむ。アプリの中で APP・APP_NAME・DEFAULT_SHOP・S・save を 決めてから startWallet() を よぶ。
// 新しい教科を たすときは、SUBJECTS に 1行 たす（上の教科ボタン・連携・連続・ガチャけんに そのまま 入る）。noPt:1＝まだ ポイントが ない教科（ボタンだけ）。
const SUBJECTS={
  kanji:{name:'かんじ',full:'かんじクエスト',path:'/',key:'kanjiQuest4.v1'},
  hissan:{name:'ひっさん',full:'ひっさんクエスト',path:'/hissan/',key:'hissanQuest.v1'},
  eigo:{name:'えいご',full:'英語クエスト',path:'/eigo/',isNew:1,noPt:1},
  chimei:{name:'ちめい',full:'地名クエスト',path:'/chimei/',key:'chimeiQuest.v1',isNew:1}};
const NAV_IDS=Object.keys(SUBJECTS),SUBJ_IDS=NAV_IDS.filter(id=>!SUBJECTS[id].noPt); // NAV_IDS＝上のボタン、SUBJ_IDS＝ポイントのある教科
const APP_KEYS=Object.fromEntries(SUBJ_IDS.map(id=>[id,SUBJECTS[id].key]));

/* ===== ポイントのルール（2026-12-28〜。ポイントのある教科は ぜんぶ同じ） =====
   1教科の1日の最大＝今日の問題30＋チャレンジ15＋復習10＝55pt（ゲーム1時間＝50pt が めやす）
   前のルール（50／20／10×5回、連携中は 教科の数で わって ×1.5）は 教科が ふえると 1教科が へりすぎるので やめた */
const PTS=[30,24,18,12,6];        // 今日の問題：一発合格・書き直し1回・2回・3回・4回以上
const CH_PTS=[15,12,9,6,3];       // チャレンジ（合格のあとに 1日1回）
const REV_PT=10, BONUS_MAX=1;     // 復習：80点以上で+10pt（1日1回。2回目からは ポイントなしで 練習できる）
const STREAK_DAYS=15, STREAK_PT=150; // 15日連続（連携中は ぜんぶの教科で 1つ。どれか1教科に 合格した日を 数える）

/* ===== 財布（教科の連携） =====
   連携は 自分で選ぶ。連携すると「財布」が1つになる：
   W = {v,linked,points,total,tickets,shop,shopV,reqs,pin, apps:{kanji:{name,last,days,joined}}, days:{日付:{アプリ:{earned,cleared}, bonus（12/27までの 連携ボーナス）}}}
   もらえるポイントは 連携しても へらない・ふえない。ごほうびの値段も かえない。
   つながるとき：ポイント・チケット・おねがいは足し合わせる。ごほうびの一覧は 長く使っていた教科のものを使い、もう一方にしかないものを下に足す */
const WKEY='questWallet.v1',LINK_DAYS=14,WF=['points','total','tickets','shop','shopV','reqs','pin'];
const FUNDS=()=>({points:0,total:0,tickets:[],shop:[],shopV:0,reqs:[],pin:''});
function emptyW(){return {v:1,linked:false,...FUNDS(),apps:{},days:{},offerOff:{}}}
function readW(){try{const w=JSON.parse(localStorage.getItem(WKEY));if(w&&w.v===1){const e=emptyW();
  for(const k in e)if(w[k]===undefined)w[k]=e[k];return w}}catch(e){}return null}
const isDefaultShop=sh=>JSON.stringify((sh||[]).map(x=>[x.name,x.cost]))===JSON.stringify(DEFAULT_SHOP.map(x=>[x.name,x.cost]));
let W=emptyW(),Wsnap=''; // Wsnap：さいごに 保存・読みこみ した 財布の中身
function bindWallet(){WF.forEach(k=>{delete S[k];Object.defineProperty(S,k,{get:()=>W[k],set:v=>{W[k]=v},configurable:true,enumerable:false})})}
// この教科のポイント・チケット・ごほうびを 財布にまぜる
function joinWallet(){
  const mine={points:S.points||0,total:S.total||0,tickets:Array.isArray(S.tickets)?S.tickets:[],shop:Array.isArray(S.shop)?S.shop:DEFAULT_SHOP.map(x=>({...x})),
    shopV:S.shopV||0,reqs:Array.isArray(S.reqs)?S.reqs:[],pin:S.pin||''};
  W.points+=mine.points;W.total+=mine.total;W.tickets=W.tickets.concat(mine.tickets);W.reqs=W.reqs.concat(mine.reqs);
  if(!W.shop.length)W.shop=mine.shop;
  else{const myDays=Object.keys(S.days||{}).length,others=Math.max(0,...Object.entries(W.apps).filter(([id,a])=>id!==APP&&a.joined).map(([,a])=>a.days||0));
    let base=W.shop,add=mine.shop;if((myDays>others||isDefaultShop(W.shop))&&!isDefaultShop(mine.shop)){base=mine.shop;add=W.shop} // 自分で決めた一覧があれば そちらを優先
    if(isDefaultShop(add)&&!isDefaultShop(base))add=[]; // 何も変えていない一覧は まぜない
    const names=new Set(base.map(x=>x.name));W.shop=base.concat(add.filter(x=>!names.has(x.name)))}
  W.shopV=Math.max(W.shopV||0,mine.shopV);if(!W.pin)W.pin=mine.pin;
  S.walletJoined=true;W.apps[APP]={...(W.apps[APP]||{}),name:APP_NAME,joined:true};bindWallet()}
function startWallet(){W=readW()||emptyW();Wsnap=JSON.stringify(W);
  if(W.linked){if(S.walletJoined)bindWallet();else{joinWallet();save()}} // まぜたら すぐ保存（このあと読みなおしても 消えないように）
  else if(S.walletJoined&&S.points===undefined){S.walletJoined=false;S.points=0;S.total=0} // 検証中の前の版のデータ
  if(!S.rule2)S.rule2=Object.keys(S.days||{}).length?todayKey():'0'; // この教科が 新しいポイントのルールに かわった日（restoreLost で 使う）
  W.apps[APP]={...(W.apps[APP]||{}),name:APP_NAME}}
function saveW(){try{const cur=readW();if(cur&&cur.gacha&&(+cur.gacha.rev||0)>(+(W.gacha&&W.gacha.rev)||0))W.gacha=cur.gacha; // ガチャは 新しいほうを のこす（別のタブの 古い中身で 上書きしない）
  const j=JSON.stringify(W);localStorage.setItem(WKEY,j);Wsnap=j}catch(e){}}
// ほかのタブで 変わっているかもしれないので 読みなおす。まだ保存していない ポイントは 消さない（2026-12-18）
function freshW(){const cur=readW();if(!cur)return;const cj=JSON.stringify(cur);
  if(JSON.stringify(W)!==Wsnap){let s=null;try{s=JSON.parse(Wsnap)}catch(e){}
    if(cj===Wsnap||!s)return; // 保存先は そのまま → 手元の 新しい中身を つかう
    const dp=(+W.points||0)-(+s.points||0),dt=(+W.total||0)-(+s.total||0),md=W.days||{};W=cur; // 両方 かわった → 保存先に 手元の ふえた分を たす
    W.points=(+W.points||0)+dp;W.total=(+W.total||0)+dt;W.days=W.days||{};
    for(const t in md){const a=md[t]&&md[t][APP];if(a&&typeof a==='object'){const x=W.days[t]||(W.days[t]={bonus:0});x[APP]=a;x.bonus=Math.max(+x.bonus||0,+md[t].bonus||0)}}
    saveW();return}
  W=cur;Wsnap=cj}
// 財布に 入らなかった ポイントを、その日の記録から もどす（連携中だけ・1回ずつ。はじまりは 12/17〜12/18 の不具合）
// ルールが かわる前の日は 前の計算（復習は 半分の5pt・両方クリアで ×1.5）で くらべる。かわった日は 2つの計算が まざるので くらべない
function restoreLost(){if(!W.linked||!S.days)return 0;let add=0;const t0='2026-12-17',today=todayKey(),r2=S.rule2||'0';
  for(const t of Object.keys(S.days)){if(t<t0||t>today||t<=(W.linkAt||'')||t===r2)continue;const d=S.days[t]||{},old=t<r2;
    const exp=(+d.earned||0)+(+d.streakBonus||0)+(+(d.ch&&d.ch.earned)||0)+(old?Math.min(+d.bonus||0,5)*5:Math.min(+d.bonus||0,BONUS_MAX)*REV_PT);
    W.days=W.days||{};const x=W.days[t]||(W.days[t]={bonus:0}),me=x[APP]||(x[APP]={earned:0,cleared:false});
    if(d.passed)me.cleared=true;const diff=exp-(+me.earned||0);if(diff>0){me.earned=exp;add+=diff}
    if(!old)continue;
    const apps=Object.keys(x).filter(k=>k!=='bonus'&&x[k]&&typeof x[k]==='object'),k=apps.filter(a=>x[a].cleared).length,sum=apps.reduce((q,a)=>q+(+x[a].earned||0),0);
    const want=Math.round(sum*.5*Math.max(0,k-1)),b=want-(+x.bonus||0);if(b>0&&linkN()>1){x.bonus=want;add+=b}}
  if(add>0){W.points=(+W.points||0)+add;W.total=(+W.total||0)+add;W.restoreMsg=(+W.restoreMsg||0)+add;saveW()}return add}
function restoreNotice(){if(!(+W.restoreMsg>0))return;if([...document.querySelectorAll('.modal')].some(m=>!m.hidden&&m.offsetParent))return;
  const n=+W.restoreMsg;W.restoreMsg=0;saveW();linkModal(`<p style="font-size:20px;font-weight:800;margin:0">ポイントを もどしたよ</p><p style="font-size:30px;font-weight:900;margin:6px 0;color:#E8A317">+${n}pt</p><p style="font-size:14px;font-weight:500;margin:0;line-height:1.7">アプリの まちがいで、さいきん がんばった ポイントが ふえていなかったよ。ごめんね。ぜんぶ もどしたよ！</p>`,[{t:'OK'}])}
addEventListener('storage',e=>{if(e.key===WKEY){freshW();if(W.linked&&!S.walletJoined){joinWallet();save()}try{if(typeof onWalletChange==='function')onWalletChange()}catch(_){}}});
function touchApp(){W.apps[APP]={...(W.apps[APP]||{}),name:APP_NAME,last:todayKey(),days:Object.keys(S.days||{}).length};save()}
const recent=a=>{const lim=new Date();lim.setDate(lim.getDate()-LINK_DAYS);return (a.last||'')>=dkey(lim)};
// 連携している教科（自分をふくむ）。連携していなければ 自分だけ
function linkedApps(){if(!W.linked)return [{id:APP,name:APP_NAME}];
  return Object.entries(W.apps).filter(([id,a])=>id===APP||(a.joined&&recent(a))).map(([id,a])=>({id,name:a.name||id}))}
const otherApps=()=>Object.entries(W.apps).filter(([id,a])=>id!==APP&&recent(a)).map(([id,a])=>({id,name:a.name||id}));
const linkN=()=>Math.max(1,linkedApps().length);
const wesc=s=>String(s).replace(/[&<>"]/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;'}[c]));
function wDay(){const t=todayKey();return W.days[t]||(W.days[t]={bonus:0})}
// ポイントをもらう（連携中は 財布へ。教科の数で わったりは しない）
function earn(e){if(!W.linked){S.points+=e;S.total+=e;return e}
  freshW();const d=wDay(),me=d[APP]||(d[APP]={earned:0,cleared:false});me.earned+=e;W.points+=e;W.total+=e;return e}
function markCleared(){try{gachaClear()}catch(e){}if(!W.linked)return;const d=wDay();(d[APP]||(d[APP]={earned:0,cleared:false})).cleared=true}
// 今日のポイントの内わけ（結果の画面・連携中だけ）
const todayRows=()=>{const d=W.days[todayKey()]||{},ap=linkedApps();return {ap,d,sum:ap.reduce((s,a)=>s+((d[a.id]||{}).earned||0),0)+(+d.bonus||0)}};
function daySummary(){if(!W.linked||linkN()<2)return '';const {ap,d,sum}=todayRows();
  return `<div class="link-sum"><div class="ls-h">今日のポイント</div><div class="ls-row">${ap.map(a=>{const r=d[a.id]||{};return `<span>${wesc(a.name)} ${r.cleared?'✓':'まだ'} <b>${r.earned||0}</b>pt</span>`}).join('<span>＋</span>')}<span>＝ <b>${sum}</b>pt</span></div><div class="ls-r">${gachaTail()}</div></div>`}
function renderLink(){const box=document.getElementById('linkBox');if(!box)return;
  if(!W.linked||linkN()<2){box.hidden=true;return}
  const {ap,d,sum}=todayRows();box.hidden=false;box.className='linkbox';
  box.innerHTML=`<div class="link-row">${ap.map(a=>{const r=d[a.id]||{};return `<span class="lk ${r.cleared?'done':''}">${wesc(a.name)}${r.cleared?' ✓':''}</span>`}).join('')}</div>${sum?`<div class="link-note">今日のポイント：<b>${sum}pt</b></div>`:''}`}
function linkModal(html,btns){const m=document.createElement('div');m.className='modal link-intro';
  m.innerHTML=`<div class="panel">${html}<div class="row">${btns.map((b,i)=>`<button class="btn ${b.cls||'green'}" data-i="${i}">${b.t}</button>`).join('')}</div></div>`;
  m.addEventListener('click',e=>{const b=e.target.closest('[data-i]');if(!b)return;m.remove();btns[+b.dataset.i].on&&btns[+b.dataset.i].on()});
  document.body.appendChild(m)}
const LINK_TEXT=`<p style="font-size:15px;font-weight:500;line-height:1.7;text-align:left;margin:0">・ポイント・ごほうび・チケットを、ぜんぶの教科で いっしょに使います。<br>・もらえるポイントは、どの教科も そのままです。<br>・連続の日数も いっしょに数えます。どれか1つに合格した日が つながります。</p>
  <div class="link-warn"><b>ご注意</b><br>・ごほうびの一覧は 1つに まとまります。連携したあとに、一度 確認してください。<br>・連携は あとからでも できます。</div>`;
const appName=id=>(SUBJECTS[id]||{}).name||(W.apps[id]&&W.apps[id].name)||id;
// 上の教科ボタン（SUBJECTS から 作る）：連携していない教科は うすい表示。押すと「連携しますか？」
function renderNav(){const nav=document.querySelector('.subjects');if(!nav)return;const seen=W.seenRelease||{};
  nav.innerHTML=NAV_IDS.map(id=>`<a href="${SUBJECTS[id].path}" data-app="${id}"${id===APP?' aria-current="page"':''}>${SUBJECTS[id].name}${SUBJECTS[id].isNew&&id!==APP&&!seen[id]&&!(W.apps[id]&&W.apps[id].last)?'<i class="nv">NEW</i>':''}</a>`).join('');
  nav.querySelectorAll('a[data-app]').forEach(a=>{const id=a.dataset.app,off=id!==APP&&!W.linked;a.classList.toggle('off',off);
    a.onclick=e=>{if(SUBJECTS[id].isNew&&!seen[id]){W.seenRelease={...seen,[id]:todayKey()};saveW();const n=a.querySelector('.nv');if(n)n.remove()} // NEW は 1回 おしたら 消す
      if(off){e.preventDefault();e.stopPropagation();openLinkOffer(id)}}})}
const EIGO_NOTE=id=>id==='eigo'?'<p style="font-size:14px;font-weight:500;margin:0;line-height:1.6">えいごの ポイントは、いま 準備中です。</p>':'';
function openLinkOffer(id){
  if(W.linked){linkModal(`<p style="font-size:20px;font-weight:800;margin:0">${linkedApps().length}教科 連携中</p>${LINK_TEXT}`,[{t:'とじる'}]);return}
  id=id&&id!==APP?id:SUBJ_IDS.find(k=>k!==APP);
  linkModal(`<p style="font-size:20px;font-weight:800;margin:0">教科を 連携しますか？</p><p style="font-size:15px;font-weight:500;margin:0;line-height:1.6">連携すると、上の 教科を ぜんぶ 切りかえて 使えます。</p>${LINK_TEXT}${EIGO_NOTE(id)}`,
    [{t:'今はしない',cls:'white'},...(APP_KEYS[id]?[{t:'別々で ひらく',cls:'white',on:()=>goApp(id)}]:[]),{t:'連携する',on:()=>startLink(id)}])}
function goApp(id){const a=document.querySelector(`.subjects a[data-app="${id}"]`);if(a){a.classList.remove('off');a.onclick=null;a.click()}}
function startLink(id){freshW();if(!W.linked){Object.assign(W,FUNDS());W.linked=true;W.linkAt=todayKey()}
  if(!S.walletJoined)joinWallet();W.apps[APP].introSeen=true;
  if(id)W.apps[id]={...(W.apps[id]||{}),introSeen:true}; // 自分で選んで つないだので、相手の教科でも 説明は出さない
  save();try{if(typeof onWalletChange==='function')onWalletChange()}catch(_){}renderNav();
  const nm=id?appName(id):'';
  linkModal(`<p style="font-size:20px;font-weight:800;margin:0">連携しました！</p><p style="font-size:15px;font-weight:500;margin:0">上の ボタンで、いつでも 教科を 切りかえられます。</p><p style="font-size:14px;font-weight:500;margin:0">ごほうびの中身と ひつようなポイントを、「ごほうび」から 一度 確認してください。</p>`,
    id?[{t:'あとで',cls:'white'},{t:`${wesc(nm)}へ`,on:()=>goApp(id)}]:[{t:'OK'}])}
// あとから つながった教科で 1回だけ 知らせる
function linkIntro(){if(!W.linked||!S.walletJoined||W.apps[APP].introSeen)return;W.apps[APP].introSeen=true;saveW();
  if(linkN()<2)return;
  linkModal(`<p style="font-size:20px;font-weight:800;margin:0">${wesc(linkedApps().map(a=>a.name).join('と'))}が つながりました！</p>${LINK_TEXT}`,[{t:'わかった！'}])}
function resetWallet(){if(W.linked){Object.assign(W,FUNDS());W.shop=DEFAULT_SHOP.map(x=>({...x}));S.walletJoined=true;W.apps[APP]={...(W.apps[APP]||{}),joined:true};bindWallet()}
  else S.walletJoined=false;saveW()}
// 連携を切る（管理メニューから）：ポイント・チケット・おねがいは 選んだ教科に のこす。ごほうびの一覧と PIN は どの教科にも。そのあとは 教科ごとに 別々
const joinedApps=()=>{const ids=Object.keys(W.apps).filter(id=>id!==APP&&W.apps[id].joined&&APP_KEYS[id]&&localStorage.getItem(APP_KEYS[id]));return [APP,...ids]};
function unlinkWallet(keep){freshW();if(!W.linked)return;
  const f={points:W.points,total:W.total,tickets:W.tickets,reqs:W.reqs},sh={shop:W.shop,shopV:W.shopV,pin:W.pin};
  const give=id=>JSON.parse(JSON.stringify({...(id===keep?f:{points:0,total:0,tickets:[],reqs:[]}),...sh}));
  for(const id of joinedApps()){if(id===APP)continue;try{const o=JSON.parse(localStorage.getItem(APP_KEYS[id]));Object.assign(o,give(id),{walletJoined:false});localStorage.setItem(APP_KEYS[id],JSON.stringify(o))}catch(e){}}
  const mine=give(APP);WF.forEach(k=>{delete S[k];S[k]=mine[k]});S.walletJoined=false;
  Object.assign(W,FUNDS());W.linked=false;W.unlinkAt=todayKey();
  for(const id in W.apps)W.apps[id]={...W.apps[id],joined:false,introSeen:false};
  save();try{if(typeof onWalletChange==='function')onWalletChange()}catch(_){}renderNav()}
// ほかのタブで 連携が切られたら 読みなおす（古い財布で上書きしないように）
addEventListener('storage',e=>{if(e.key===WKEY&&!W.linked&&S.walletJoined)location.reload()});
function renderLinkAdm(){const b=document.getElementById('linkAdm');if(!b)return;freshW();
  if(!W.linked){b.hidden=true;return}b.hidden=false;
  b.innerHTML=`<h3>教科の連携</h3><p>${wesc(joinedApps().map(appName).join('・'))}が 連携中です。連携を切ると、ポイント・ごほうびは 教科ごとに 別々になります。</p><button class="btn white" id="unlinkBtn">連携を切る</button>`;
  document.getElementById('unlinkBtn').onclick=openUnlink}
function openUnlink(){freshW();const ids=joinedApps(),pt=W.points||0;
  const done=id=>{unlinkWallet(id);renderLinkAdm();
    linkModal(`<p style="font-size:20px;font-weight:800;margin:0">連携を切りました</p><p style="font-size:15px;font-weight:500;line-height:1.7;margin:0">${wesc(appName(id))}に ${pt}pt を のこしました。<br>これからは 教科ごとに ポイントが たまります。</p>`,[{t:'OK'}])};
  if(ids.length<2){linkModal(`<p style="font-size:20px;font-weight:800;margin:0">連携を切りますか？</p>`,[{t:'やめる',cls:'white'},{t:'連携を切る',on:()=>done(APP)}]);return}
  linkModal(`<p style="font-size:20px;font-weight:800;margin:0">連携を切りますか？</p>
    <p style="font-size:15px;font-weight:500;line-height:1.7;text-align:left;margin:0">今の <b>${pt}pt</b> と、交換したチケット・ごほうびのおねがいを、どの教科に のこしますか？ ほかの教科は <b>0pt</b> から はじまります。</p>
    <div class="link-warn">・ごほうびの一覧と PIN は どの教科にも のこります。<br>・家族と共有は そのままで、どの教科の記録も 見られます。<br>・あとで また 連携できます（そのときは ポイントを 足し合わせます）。</div>`,
    [{t:'やめる',cls:'white'},...ids.map(id=>({t:wesc(appName(id)),on:()=>done(id)}))])}

/* ===== 連続ボーナス ===== 連携中は ぜんぶの教科で 1つ（どれか1教科でも 合格した日を 数える）。別々のときは その教科だけ */
let pdCache={t:0,v:[]};
function streakDays(){const own=S.days||{};if(!W.linked)return [own];
  if(Date.now()-pdCache.t>3000)pdCache={t:Date.now(),v:SUBJ_IDS.filter(id=>id!==APP&&W.apps[id]&&W.apps[id].joined).map(id=>{try{return (JSON.parse(localStorage.getItem(APP_KEYS[id]))||{}).days||{}}catch(e){return {}}})};
  return [own,...pdCache.v]}
function streakNow(){const D=streakDays(),ok=k=>D.some(d=>d[k]&&d[k].passed);let st=0;const dt=new Date();if(!ok(todayKey()))dt.setDate(dt.getDate()-1);
  while(ok(dkey(dt))){st++;dt.setDate(dt.getDate()-1)}return st}
// 今日の問題に 合格したときに よぶ（1日1回だけ。2つめの教科では もう もらえない）
function streakAward(d){const st=streakNow(),t=todayKey();if(!(st>0&&st%STREAK_DAYS===0)||d.streakBonus)return 0;
  if(W.linked&&(W.streakPaid===t||streakDays().some(x=>x!==S.days&&x[t]&&x[t].streakBonus)))return 0;
  const e=earn(STREAK_PT);if(W.linked)W.streakPaid=t;d.streakBonus=e;return e}
// 15日カレンダーの しるし。連携中に ほかの教科だけ 合格した日は うすい しるし
function stampRow(){const row=[],now=new Date(),D=streakDays();
  for(let i=14;i>=0;i--){const dt=new Date(now);dt.setDate(now.getDate()-i);const k=dkey(dt),r=(S.days||{})[k];
    const cls=r&&r.passed?((r.passRw??(r.tries-1))===0?'gold':'silver'):D.some(d=>d[k]&&d[k].passed)?'oth':'';row.push(`<div class="st ${cls} ${i===0?'today':''}" title="${k}">${dt.getDate()}</div>`)}
  return row.join('')}
function renderStreak(){$('stampRow').innerHTML=stampRow();const st=streakNow();
  $('streak').innerHTML=`${st?`${st}日連続！ `:''}あと${STREAK_DAYS-st%STREAK_DAYS}日で <b>+${STREAK_PT}pt</b>`;
  const lg=document.querySelector('#home .legend');if(lg&&W.linked&&linkN()>1&&!lg.querySelector('.oth'))lg.insertAdjacentHTML('beforeend','<span><i class="st oth"></i>ほかの教科で合格</span>')}

/* ===== ガチャけん =====
   同じ日に 2教科の テストに 合格すると ガチャけん 1まい、3教科なら もう1まい（1日2まいまで）。教科が ふえても ぜんぶ やる必要は ない。
   1回ひくと あたり +20pt／はずれ +5pt（半々）。連携していなくても 同じサイトの財布（questWallet.v1）の W.gacha で 数える。
   ポイントを使って ひくことは できない */
const GACHA_HIT=20,GACHA_MISS=5,GACHA_P=.5,GACHA_RARE=.05,GACHA_P_R=.45; // レアがあるとき：+5 50%／+20 45%／レア 5%。レアがないとき：+5 50%／+20 50%
let gachaJust=0; // 今 もらった まい数（結果の画面で 知らせる）
// ガチャは ほかのタブの 新しい中身だけ 読みこむ（freshW だと まだ保存していない ポイントが 消える）
function gSync(){const cur=readW();if(cur&&cur.gacha&&(+cur.gacha.rev||0)>(+(W.gacha&&W.gacha.rev)||0))W.gacha=cur.gacha}
function gSave(){const g=gW();g.rev=(+g.rev||0)+1;saveW()}
// 今日 その教科の テストに 合格したか（それぞれの アプリの 記録を 見る。同じサイトなので 読める）
function passedToday(app){const t=todayKey();if(app===APP)return !!(S.days&&S.days[t]&&S.days[t].passed);
  try{const o=JSON.parse(localStorage.getItem(APP_KEYS[app])||'null');return !!(o&&o.days&&o.days[t]&&o.days[t].passed)}catch(e){return false}}
// もれていたら 数えなおす（古い画面のまま合格した・別のタブで上書きされた とき）。ホームを開くたびに よぶ。d.got＝その日 もらった まい数
function gachaCheck(){gSync();const g=gW(),t=todayKey(),d=g.days[t]||(g.days[t]={});let ch=false;
  for(const a of SUBJ_IDS)if(!d[a]&&passedToday(a)){d[a]=1;ch=true}
  const k=SUBJ_IDS.filter(a=>d[a]).length,want=k>=3?2:k>=2?1:0,add=Math.max(0,want-(+d.got||0));
  if(add){d.got=want;g.n+=add;ch=true}
  if(ch)gSave();return add}
function gW(){if(!W.gacha||typeof W.gacha!=='object')W.gacha={n:0,days:{},log:[]};const g=W.gacha;g.days=g.days||{};g.log=g.log||[];g.n=g.n||0;return g}
function gachaClear(){gSync();const g=gW(),t=todayKey(),d=g.days[t]||(g.days[t]={});d[APP]=1;
  const old=dkey(new Date(Date.now()-14*864e5));for(const k of Object.keys(g.days))if(k<old)delete g.days[k];
  gSave();gachaJust=gachaCheck()}
function drawGacha(){gSync();const g=gW();if(!(g.n>0))return null;const x=Math.random(),rare=(g.rare||'').trim();
  g.n--;g.drawn=(g.drawn||0)+1;
  if(rare&&x<GACHA_RARE){g.log=g.log.concat({t:Date.now(),pt:0,rare,app:APP}).slice(-30);save();gSave();try{syncSoon()}catch(e){}return {rare,pt:0}} // レア：ポイントではなく おうちの人が わたす
  const hit=rare?x<GACHA_RARE+GACHA_P_R:x<GACHA_P,pt=hit?GACHA_HIT:GACHA_MISS;
  g.log=g.log.concat({t:Date.now(),pt,app:APP}).slice(-30);S.points+=pt;S.total=(S.total||0)+pt;save();gSave();return {hit,pt}}
// 「あと1教科で ガチャけん」の ことば
function gachaTail(){const d=gW().days[todayKey()]||{},k=SUBJ_IDS.filter(a=>d[a]).length;
  return k>=3?'今日の ガチャけんは ぜんぶ もらったよ！':k===2?'もう1教科 合格すると、ガチャけんが もう1まい！':k===1?'あと1教科 合格すると、ガチャけん 1まい！':'2教科 合格すると、ガチャけん 1まい！'}
const gachaGot=()=>{if(!gachaJust)return '';const n=gachaJust,k=SUBJ_IDS.filter(a=>(gW().days[todayKey()]||{})[a]).length;gachaJust=0;setTimeout(()=>sfx('clear'),400);return `<div class="gacha-got">${k}教科 合格！ ガチャけん ${n}まい ゲット！</div>`};
// ポイントを なおす（管理する人が 数を 決める。2026-12-20）。連携中は 財布に 1回だけ（W.psetAt）、べつべつなら その教科に（S.psetAt）
function applyPset(x){if(!x||typeof x!=='object')return false;const at=+x.at||0,pt=Math.floor(+x.points);if(!(pt>=0))return false;if(x.app&&!W.linked&&x.app!==APP)return false; // 財布が べつべつなら その教科だけ
  const box=W.linked?W:S;if(at<=(+box.psetAt||0))return false;box.psetAt=at;const was=S.points;S.points=pt;save();
  if(was!==pt)setTimeout(()=>{try{linkModal(`<p style="font-size:20px;font-weight:800;margin:0">ポイントを なおしたよ</p><p style="font-size:30px;font-weight:900;margin:6px 0;color:#E8A317">${pt}pt</p><p style="font-size:14px;font-weight:500;margin:0;line-height:1.7">アプリの まちがいで ポイントが おかしく なっていたので、おうちの人が 正しい数に なおしたよ。</p>`,[{t:'OK'}])}catch(e){}},500);return true}
function applyGachaRare(x){if(!x||typeof x!=='object')return false;gSync();const g=gW();if((+x.at||0)<=(g.rareAt||0))return false;
  const nt=String(x.txt||'').slice(0,30).trim();if(nt&&nt!==(g.rare||'').trim())g.rareNew=1;else if(!nt)g.rareNew=0; // 新しく決まった／かわった → 子どもに 1回 しらせる
  g.rare=nt;g.rareAt=+x.at||Date.now();gSave();return true}
const gachaSum=()=>{const g=gW();return {n:g.n||0,rare:g.rare||'',wins:g.log.filter(x=>x.rare).slice(-10)}};
const GACHA_BALL='<svg class="gb-ic" viewBox="0 0 100 100" aria-hidden="true"><path d="M8,50 A42,42 0 0 0 92,50 Z" fill="#FF9F43" stroke="#1B2A4A" stroke-width="6"/><path d="M8,50 A42,42 0 0 1 92,50 Z" fill="#fff" stroke="#1B2A4A" stroke-width="6"/><ellipse cx="36" cy="30" rx="10" ry="5" fill="#E8EEF5" transform="rotate(-25 36 30)"/></svg>';
function renderGachaBox(){const b=$('gachaBox');if(!b)return;try{gachaCheck()}catch(e){}gSync();const g=gW(),d=g.days[todayKey()]||{},rare=(g.rare||'').trim();
  if(g.n>0){b.className='gachabox has';b.hidden=false;
    b.innerHTML=`${GACHA_BALL}<div class="gb-t">${(g.drawn||0)<1?'<span class="gb-new">NEW</span>':''}<span class="nw">ガチャけん ×${g.n}</span><small>${rare?`<span class="nw">${wesc(rare)}が</span> <span class="nw">当たる！</span>`:'<span class="nw">ポイントが もらえる！</span>'}</small></div><button class="btn gb-go" id="gachaGo">ガチャを ひく！</button>`;
    $('gachaGo').onclick=openGacha;return}
  const oth=SUBJ_IDS.filter(a=>a!==APP);
  if(!oth.some(a=>d[a]||(W.apps&&W.apps[a]&&recent(W.apps[a])))){b.hidden=true;return} // ほかの教科を 使っていなければ 出さない
  b.className='gachabox hint';b.hidden=false;
  b.innerHTML=`${GACHA_BALL}<div class="gb-t">${gachaTail()}<small>${W.linked?'':SUBJ_IDS.map(a=>`<span class="nw">${SUBJECTS[a].name} ${d[a]?'✓':'まだ'}</span>`).join('／')}${rare?`${W.linked?'':'<br>'}<span class="nw">${wesc(rare)}が</span> <span class="nw">当たるかも！</span>`:''}</small></div>`}
function openGacha(){const ov=document.createElement('div');ov.className='gacha-ov';
  const cols=['#FF6B6B','#FFCF1F','#7FC8FF','#7BD88F','#C59BFF','#FF9F43','#FF8FC8','#5ED1C4'];
  const pos=[[10,84],[42,94],[76,86],[110,96],[132,78],[24,56],[60,60],[96,54],[124,44],[46,28],[84,24]];
  const caps=pos.map(([x,y],i)=>`<i class="cp" style="background:${cols[i%cols.length]};left:${x}px;top:${y}px;animation-delay:${-i*.31}s"></i>`).join('');
  const g=gW();
  ov.innerHTML=`<div class="gacha-pn"><h3>ガチャ</h3>
    <div class="gstage" id="gst"><div class="grays" id="grays"></div>
      <div class="gm" id="gm"><div class="dome">${caps}</div><div class="body"></div><div class="knob"></div><div class="chute"></div></div>
      <div class="gcap" id="gcap"><svg viewBox="0 0 100 100"><defs><linearGradient id="gRainbow" x1="0" y1="0" x2="1" y2="0"><stop offset="0" stop-color="#FF6B6B"/><stop offset=".25" stop-color="#FFCF1F"/><stop offset=".5" stop-color="#7BD88F"/><stop offset=".75" stop-color="#7FC8FF"/><stop offset="1" stop-color="#C59BFF"/></linearGradient></defs><path class="bot" id="gcapB" d="M3,50 A47,47 0 0 0 97,50 Z" stroke="#1B2A4A" stroke-width="6" stroke-linejoin="round"/><path class="top" d="M3,50 A47,47 0 0 1 97,50 Z" fill="#fff" stroke="#1B2A4A" stroke-width="6" stroke-linejoin="round"/><ellipse cx="34" cy="28" rx="11" ry="6" fill="#fff" opacity=".8" transform="rotate(-25 34 28)"/></svg></div>
      <div class="g-res" id="gRes"></div><div class="gflash" id="gfl"></div></div>
    <div class="g-msg" id="gMsg">ガチャけん ×${g.n}・ハンドルを まわそう！</div>
    <div class="g-btns" id="gBtns"><button class="btn" id="gTurn">まわす！</button></div></div>`;
  document.body.appendChild(ov);
  let busy=false;const close=()=>{ov.remove();renderHome()};
  const T=(ms,f)=>setTimeout(f,matchMedia('(prefers-reduced-motion: reduce)').matches?Math.min(ms,150):ms);
  const stars=(n,col)=>{const st=$('gst');for(let i=0;i<n;i++){const s=document.createElement('span');s.className='gstar';const a=Math.random()*6.283,r=70+Math.random()*80;
    s.style.left='113px';s.style.top='112px';s.style.background=col;s.style.setProperty('--dx',Math.cos(a)*r+'px');s.style.setProperty('--dy',Math.sin(a)*r+'px');st.appendChild(s);setTimeout(()=>s.remove(),1000)}};
  const turn=()=>{if(busy)return;const r=drawGacha();if(!r){close();return}busy=true;
    $('gTurn').disabled=true;$('gMsg').textContent='ぐるぐる…';
    const gm=$('gm'),cap=$('gcap');gm.classList.add('turn');sfx('reveal');
    const cc=cols[Math.floor(Math.random()*cols.length)];if(r.rare){cap.classList.add('g-rare');$('gcapB').setAttribute('fill','url(#gRainbow)')}else $('gcapB').setAttribute('fill',cc);
    T(1150,()=>{gm.classList.remove('turn');cap.classList.add('roll');$('gMsg').textContent='コロン！';
      T(950,()=>{gm.classList.add('dim');cap.classList.remove('roll');cap.style.transform='';cap.classList.add('big');$('gMsg').textContent='なにが でるかな…？';
        T(600,()=>{cap.classList.add('wig');
          T(1250,()=>{cap.classList.remove('wig');cap.classList.add('open');$('gfl').classList.add('on');
            const rays=$('grays');rays.classList.add('on');if(r.rare)rays.classList.add('g-rare');else if(!r.hit)rays.classList.add('g-miss');
            $('gRes').className='g-res '+(r.rare?'g-rare':r.hit?'g-hit':'g-miss');/* .miss は まちがいの一覧で使っているので g- をつける */$('gRes').innerHTML=r.rare?`<span class="rl">レア</span><br>レアが でた！<b>${wesc(r.rare)}</b>`:`${r.hit?'あたり！':'はずれ'}<b>+${r.pt}pt</b>`;
            requestAnimationFrame(()=>$('gRes').classList.add('on'));
            if(r.rare){['#FF6B6B','#FFCF1F','#7BD88F','#7FC8FF','#C59BFF'].forEach(c=>stars(8,c))}else stars(r.hit?22:8,r.hit?'#FFCF1F':'#7FC8FF');
            if(r.rare||r.hit){sfx('clear');rain();if(r.rare)setTimeout(()=>{sfx('clear');rain()},700)}else sfx('reveal');
            const n=gW().n;$('gMsg').textContent=r.rare?'おうちの人に 見せてね！':r.hit?`やったね！ ${S.points}pt に なったよ`:`つぎは あたるかも！ ${S.points}pt`;
            $('gBtns').innerHTML=`${n>0?`<button class="btn" id="gMore">もう1回（のこり${n}）</button>`:''}<button class="btn ${n>0?'white':'green'}" id="gOk">OK</button>`;
            $('gOk').onclick=close;if($('gMore'))$('gMore').onclick=()=>{ov.remove();openGacha()};busy=false})})})})};
  $('gTurn').onclick=turn;
  ov.addEventListener('click',e=>{if(e.target===ov&&!busy&&!$('gTurn'))close();else if(e.target===ov&&!busy&&$('gTurn')&&!$('gTurn').disabled)close()})}
let giT=0;
function gachaIntro(){if($('home').hidden||[...document.querySelectorAll('.modal,.gacha-ov')].some(m=>!m.hidden&&getComputedStyle(m).display!=='none'))return; // ほかの まどが 出ているときは 出さない
gSync();const g=gW(),rare=(g.rare||'').trim();
  if(g.intro){if(g.rareNew&&rare){g.rareNew=0;gSave();rareNotice(rare)}return}
  g.intro=1;g.rareNew=0;gSave();
  const m=document.createElement('div');m.className='modal link-intro gintro';
  m.innerHTML=`<div class="panel" style="text-align:center"><p style="font-size:13px;font-weight:900;color:#E5484D;letter-spacing:.1em">NEW</p>
    <p style="font-size:22px;font-weight:900">ガチャが できたよ！</p><svg class="gi-m" viewBox="0 0 180 200" aria-hidden="true"><rect x="16" y="104" width="148" height="90" rx="12" fill="#E5484D" stroke="#1B2A4A" stroke-width="5"/><path d="M12,108 V70 A78,70 0 0 1 168,70 V108 Z" fill="#DDF2FF" stroke="#1B2A4A" stroke-width="5"/><circle cx="50" cy="84" r="15" fill="#FFCF1F" stroke="#1B2A4A" stroke-width="4"/><circle cx="88" cy="90" r="15" fill="#7FC8FF" stroke="#1B2A4A" stroke-width="4"/><circle cx="126" cy="82" r="15" fill="#FF6B6B" stroke="#1B2A4A" stroke-width="4"/><circle cx="70" cy="56" r="15" fill="#7BD88F" stroke="#1B2A4A" stroke-width="4"/><circle cx="108" cy="52" r="15" fill="#C59BFF" stroke="#1B2A4A" stroke-width="4"/><circle cx="90" cy="148" r="22" fill="#FFCF1F" stroke="#1B2A4A" stroke-width="5"/><rect x="86" y="128" width="8" height="40" rx="4" fill="#1B2A4A"/><rect x="128" y="160" width="26" height="20" rx="4" fill="#3A1D1D" stroke="#1B2A4A" stroke-width="4"/></svg>
    <p style="font-size:15px;font-weight:600;line-height:1.8;text-align:left">同じ日に <b>2つの教科</b>の テストに 合格すると、<b>ガチャけん</b>が 1まい もらえるよ。<b>3つ</b>なら もう1まい！<br>ガチャを まわすと <b>ポイントが もらえる！</b>${rare?`<br>おうちの人が きめた レア <b>「${wesc(rare)}」</b>が 当たることも！`:''}</p>
    <div class="row"><button class="btn green" id="giOk">わかった！</button></div></div>`;
  document.body.appendChild(m);$('giOk').onclick=()=>m.remove()}
// おうちの人が レアを 決めた／かえたときの おしらせ（1回だけ）
function rareNotice(rare){const m=document.createElement('div');m.className='modal link-intro gintro';
  m.innerHTML=`<div class="panel" style="text-align:center"><p style="margin:0"><span class="rl-b">レア</span></p>
    <p style="font-size:21px;font-weight:900">おうちの人が レアを きめたよ！</p>
    <svg class="gi-m" style="width:96px;height:96px" viewBox="0 0 100 100" aria-hidden="true"><defs><linearGradient id="gRnN" x1="0" y1="0" x2="1" y2="0"><stop offset="0" stop-color="#FF6B6B"/><stop offset=".25" stop-color="#FFCF1F"/><stop offset=".5" stop-color="#7BD88F"/><stop offset=".75" stop-color="#7FC8FF"/><stop offset="1" stop-color="#C59BFF"/></linearGradient></defs><path d="M6,50 A44,44 0 0 0 94,50 Z" fill="url(#gRnN)" stroke="#1B2A4A" stroke-width="6"/><path d="M6,50 A44,44 0 0 1 94,50 Z" fill="#fff" stroke="#1B2A4A" stroke-width="6"/><ellipse cx="34" cy="30" rx="10" ry="5" fill="#E8EEF5" transform="rotate(-25 34 30)"/></svg>
    <p style="font-size:22px;font-weight:900;color:#7C4DFF;word-break:keep-all;overflow-wrap:anywhere">「${wesc(rare)}」</p>
    <p style="font-size:15px;font-weight:600;line-height:1.8">ガチャで 当たるかも！<br>2つの教科に 合格して、ガチャけんを ゲットしよう。</p>
    <div class="row"><button class="btn green" id="giOk">わかった！</button></div></div>`;
  document.body.appendChild(m);sfx('reveal');$('giOk').onclick=()=>m.remove()}

/* ===== 教科どうしの つながり =====
   地名で まちがえた 漢字 → かんじの にがて（次の 問題に 先に出る）。かんじで まちがえた 県名の漢字 → 地名の 問題に 出やすく。
   questLink.v1 = {kanji:[{c:字,w:県名}], chimei:[字]}。受けとった側が 読んで 消す */
const PREF_KANJI='北海道青森岩手宮城秋田山形福島茨栃木群馬埼玉千葉東京神奈川新潟富石井梨長野岐阜静岡愛知三重滋賀都大阪兵庫良和歌鳥取根広口徳香媛高佐崎熊本分鹿児沖縄'; // 都道府県の名前に 出てくる漢字
const LINKQ='questLink.v1';
const linkqRead=()=>{try{return JSON.parse(localStorage.getItem(LINKQ))||{}}catch(e){return {}}};
function linkqPut(to,list){if(!list.length)return;const q=linkqRead(),a=q[to]||[],seen=new Set(a.map(x=>JSON.stringify(x)));
  for(const x of list)if(!seen.has(JSON.stringify(x)))a.push(x);q[to]=a.slice(-60);try{localStorage.setItem(LINKQ,JSON.stringify(q))}catch(e){}}
function linkqTake(to){const q=linkqRead(),a=q[to]||[];if(a.length){delete q[to];try{localStorage.setItem(LINKQ,JSON.stringify(q))}catch(e){}}return a}

/* ===== 地名クエストと 新しいルールの おしらせ（前から 使っている人に 1回だけ） ===== */
function ruleNotice(){if(W.rule===2)return;const busy=[...document.querySelectorAll('.modal,.gacha-ov')].some(m=>!m.hidden&&getComputedStyle(m).display!=='none');
  if($('home').hidden||busy)return;
  const old=SUBJ_IDS.some(id=>{try{const o=id===APP?S:JSON.parse(localStorage.getItem(APP_KEYS[id])||'null');return o&&Object.keys(o.days||{}).some(k=>k<todayKey()&&o.days[k].tries)}catch(e){return false}});
  W.rule=2;saveW();if(!old)return;
  linkModal(`<p style="font-size:13px;font-weight:900;color:#E5484D;letter-spacing:.1em;margin:0;text-align:center">NEW</p>
    <img src="/chimei/logo.png" alt="地名クエスト" width="1000" height="215" style="width:88%;height:auto;margin:0 auto;display:block">
    <p style="font-size:15px;font-weight:600;line-height:1.7;margin:0">日本地図を見て、都道府県の名前を 漢字で書く「地名クエスト」が できたよ！</p>
    <div class="link-warn" style="font-size:14px;text-align:left"><b>ポイントが かわったよ</b><br>・かんじ・ひっさん・ちめいは おなじ点に なったよ。<br>　今日の問題 <b>+${PTS[0]}</b>／チャレンジ <b>+${CH_PTS[0]}</b>／復習 <b>+${REV_PT}</b>（1日1回）<br>・2教科 合格で ガチャけん 1まい、3教科なら もう1まい！<br>・ためた ポイントは そのままだよ。</div>`,
    APP==='chimei'?[{t:'わかった！'}]:[{t:'わかった！',cls:'white'},{t:'やってみる',on:()=>goApp('chimei')}])}
