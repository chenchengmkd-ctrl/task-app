/* ===== 12/24 画面の見直し（選んでもらった12件） ===== */

// ボタンが多い列：よく使う分だけ出して、残りは「ほか ▾」を押すと出る（選んであるものはいつも出す）
function foldChips(box,keep,key){if(!box)return;const open=box.dataset.foldOpen==='1';[...box.querySelectorAll('.fold-more')].forEach(x=>x.remove());
  const cs=[...box.children].filter(c=>!c.classList.contains('add'));let hid=0;
  cs.forEach((c,i)=>{const show=open||(typeof keep==='function'?keep(c,i):i<keep)||c.classList.contains('on')||c.classList.contains('sel');c.style.display=show?'':'none';if(!show)hid++});
  if(!hid&&!open)return;const m=document.createElement('button');m.type='button';m.className='chip add fold-more';m.textContent=open?'少なく ▴':`ほか ${hid} ▾`;
  m.onclick=()=>{box.dataset.foldOpen=open?'':'1';foldChips(box,keep,key)};const tail=[...box.children].find(c=>c.classList.contains('add')&&!c.classList.contains('fold-more'));if(tail)tail.before(m);else box.appendChild(m)}

/* 1 海外：国が分からないときは7つ（欧米系・中国系・韓国系・東南アジア系・インド系・中東系・その他）（前に入れた「ヨーロッパ系」などの記録はそのまま残る） */
CTY_ROUGH.splice(0,CTY_ROUGH.length,'欧米系','中国系','韓国系','東南アジア系','インド系','中東系','その他'); // 12/24 3つは少なすぎたので7つに
{const _dc=drawCountry;drawCountry=function(){const r=_dc.apply(this,arguments);try{document.querySelectorAll('#ctyRough .chip').forEach(c=>{
    const t=[...c.childNodes].filter(n=>n.nodeType===3).map(n=>n.textContent).join('').trim();if(!CTY_ROUGH.includes(t)&&!c.classList.contains('on'))c.remove()})}catch(e){}return r}}

/* 2 年代を、ご予約・海外より上に */
function ageUp(){try{const a=$('ageSec'),r=document.querySelector('#dpBody .rsv-sec');if(a&&r&&a.previousElementSibling!==r.previousElementSibling&&r.previousElementSibling!==a)r.before(a);if(typeof renumber==='function')renumber()}catch(e){}}

/* 3 お客さんの反応：よく押す6個だけ出す */
const foldReact=()=>{try{foldChips($('reactRow'),6)}catch(e){}};
{const _pc=panelChips;panelChips=function(el){const r=_pc.apply(this,arguments);if(el&&el.id==='reactRow')foldReact();return r}}

/* 13 「任意」の表示は消す（「必須」だけ付ける） */
function noOpt(){try{document.querySelectorAll('.opt-t, h2 .sub, .sec small, .q-label small').forEach(e=>{const t=e.textContent;if(!/^[（(]?任意/.test(t))return;
    const n=t.replace(/^[（(]?任意[）)]?[・　 ]*/,'');if(n===t)return;if(e.children.length)return;e.textContent=n;if(!n)e.style.display='none'});
    document.querySelectorAll('#deep small, #p-end small').forEach(e=>{if(!e.children.length&&/（任意）$/.test(e.textContent))e.textContent=e.textContent.replace(/（任意）$/,'')})}catch(e){}}

{const _od=openDeep;openDeep=function(){const r=_od.apply(this,arguments);ageUp();foldReact();noOpt();return r}}
{const _dn=drawNew;drawNew=function(){const r=_dn.apply(this,arguments);ageUp();noOpt();return r}}
{const _go=go;go=function(){const r=_go.apply(this,arguments);noOpt();return r}}
setTimeout(noOpt,0);

/* 4 今日の予約：ボタンは、前に使った1つだけ出す（はじめは「＋手で足す」）。残りは「ほか ▾」 */
{const _dc=drawRsvCard;drawRsvCard=function(){const r=_dc.apply(this,arguments);try{const ids=['rsvImp','rsvImg','rsvAdd'],box=$('rsvAdd')&&$('rsvAdd').parentNode;if(!box)return r;if(box._draw){box._draw();return r}
    const main=()=>{const m=localStorage.getItem('nippov2_rsvbtn');return ids.includes(m)?m:'rsvAdd'};
    const mo=document.createElement('button');mo.type='button';mo.className='link';mo.id='rsvMore';box.appendChild(mo);
    const draw=()=>{const open=box.dataset.open==='1',m=main();ids.forEach(i=>{$(i).style.display=open||i===m?'':'none'});mo.textContent=open?'少なく ▴':'ほか ▾';
      const h=$('rsvCard')&&$('rsvCard').querySelector('.hint');if(h&&/TimeTreeから取り込む/.test(h.textContent)&&!/ほか/.test(h.textContent))h.textContent='予約があれば「＋手で足す」で入れます。「ほか ▾」から、TimeTreeの予約カレンダーやスクショの画像を読み込むこともできます'};
    ids.forEach(i=>$(i).addEventListener('click',()=>{localStorage.setItem('nippov2_rsvbtn',i);box.dataset.open='';draw()}));
    mo.onclick=()=>{box.dataset.open=box.dataset.open==='1'?'':'1';draw()};box._draw=draw;draw()}catch(e){}return r}}

/* 5 Uber Eats：注文がない日は「＋ Uber Eatsの注文」の1行だけ */
{const _du=drawUber;drawUber=function(){const r=_du.apply(this,arguments);try{const c=$('uberCard');if(c){const none=!ubArr().length;c.classList.toggle('ub-empty',none);$('ubAdd').textContent=none?'＋ Uber Eatsの注文':'＋注文を足す'}}catch(e){}return r}}

/* 6 天気：よく使う6個だけ出す（これまでの日報で多い順。まだ少ないときは 晴・曇・雨 など） */
{const _rw=renderWeather;renderWeather=function(){const r=_rw.apply(this,arguments);try{const cnt={};Object.values(allReports()).forEach(o=>{if(o&&o.weather)cnt[o.weather]=(cnt[o.weather]||0)+1});
    const base=['晴','曇','雨','快晴','小雨','曇時々晴'],top=WEATHERS.slice().sort((a,b)=>(cnt[b]||0)-(cnt[a]||0)||((base.indexOf(a)+99)%99)-((base.indexOf(b)+99)%99)).slice(0,6);
    foldChips($('weather'),c=>top.includes(c.textContent))}catch(e){}return r}}

/* 8 申し送り事項のボタン：「満席」「お断りあり」は外す（「お断り」の欄と重なるため） */
{const cut=['満席','お断りあり'];for(let i=KW_HAND.length-1;i>=0;i--)if(cut.includes(KW_HAND[i][0]))KW_HAND.splice(i,1);
  const _kl=kwList;kwList=function(defs,key){const L=_kl.apply(this,arguments);return /kw_hand$/.test(key||'')?L.filter(d=>!cut.includes(d[0])):L};
  setTimeout(()=>{try{document.querySelectorAll('#handKw .chip').forEach(c=>{if(cut.includes(c.textContent))c.remove()})}catch(e){}},0)}

/* 9 口コミ：「今日増えたGoogleの口コミ」の入力を、まとめの数字より上に */
{const _dr=drawRevSum;drawRevSum=function(){const r=_dr.apply(this,arguments);try{const e=$('revSum'),n=e&&e.querySelector('.rev-new');if(n&&e.firstElementChild!==n)e.prepend(n)}catch(e){}return r}}

/* 10〜12 履歴：人数は日報と同じ数え方（レジの人数＋Uber Eats）・何も入っていない日は出さない・削除は「︙」の中 */
{const _sv=save;save=function(){try{if(SQ&&SQ.date===R.date&&SQ.orders&&SQ.orders.some(o=>+o.guests)){R.regN=SQ.orders.reduce((s,o)=>s+(+o.guests||0),0)}}catch(e){}return _sv.apply(this,arguments)}}
function histN(o,k){const x=histN0(o,k);return (x.reg?'':'記録')+x.n+'人'}
function histN0(o,k){let n=+o.regN||0;if(!n){try{const st=csvStore()[k];if(st&&st.orders&&st.orders.some(x=>+x.guests))n=st.orders.reduce((s,x)=>s+(+x.guests||0),0)}catch(e){}}
  if(!n)n=(o.customers||[]).reduce((s,c)=>s+(+c.n||0),0);
  const reg=n>0; // レジの人数が分かる日。分からない前の日は、記録した組の人数だけなので「記録○人」と書く
  n+=Object.values(o.uber||{}).filter(v=>v&&!v._del).length;return {n,reg}}
renderHist=function(){const a=allReports();
  const keys=Object.keys(a).filter(k=>{const o=a[k];return (o.customers||[]).length||+o.sales>0||Object.values(o.uber||{}).some(v=>v&&!v._del)}).sort().reverse();
  const L=$('histList');L.innerHTML=keys.length?'':'<div class="hint">まだ保存された日報はありません</div>';
  keys.forEach(k=>{const o=a[k],r=document.createElement('div');r.className='h-item';const dn=`${k.replace(/-/g,'/')}（${wdOf(k)}）`;
    r.innerHTML=`<div class="d"><b>${dn}</b> ${esc(o.weather||'')}<small>売上 ${yen(o.sales)}・${histN(o,k)}・${esc(o.who||'')}${o.sent?'・送信済み':''}</small></div>`;
    const b=document.createElement('button');b.className='small-btn';b.textContent='開く';b.onclick=()=>{autoToday=false;SQ=null;load(o);go('form')};
    const mo=document.createElement('button');mo.className='small-btn h-more';mo.textContent='︙';mo.setAttribute('aria-label','その他');
    mo.onclick=()=>{const w=rsvModal(`<div class="fa-q">${dn} の日報</div><div class="hint" style="margin:6px 0 14px">削除すると、ほかの端末からも消えます</div>
        <div class="rsv-btns"><button type="button" class="rsv-del" id="hDel">この日の日報を削除</button><button type="button" class="rsv-cancel" id="hX">やめる</button></div>`);
      w.querySelector('#hX').onclick=()=>w.remove();
      w.querySelector('#hDel').onclick=()=>{if(!confirm(dn+' の日報を削除しますか？'))return;w.remove();
        const all=allReports();delete all[k];ls.set('nippov2_all',all);
        const dl=ls.get('nippov2_dels',{});dl[k]={date:k,_del:true,_u:Date.now()};ls.set('nippov2_dels',dl);markDirty(k);
        if(R.date===k)load(blank(k));renderHist();toast('日報を削除しました')}};
    r.appendChild(b);r.appendChild(mo);L.appendChild(r)})};

/* ===== 12/24 追加の5件 ===== */
/* (1) 新規の方でもお名前が分かれば入れられる（c.gname）。日報の行の頭に「石垣様」と出る */
let qGName='';
function drawGName(){try{const F=$('nvFirst');if(!F)return;let b=$('gnBox');
  if(!b){b=document.createElement('div');b.id='gnBox';b.innerHTML='<button type="button" class="link" id="gnOpen">＋ お名前が分かる</button><input type="text" id="gnIn" placeholder="お名前（例：石垣）" style="display:none;margin-top:8px">';
    ($('nvMix')?$('nvMix').closest('.nv-mix'):F).after(b);
    $('gnOpen').onclick=()=>{$('gnOpen').style.display='none';$('gnIn').style.display='';$('gnIn').focus()};
    $('gnIn').oninput=()=>{qGName=$('gnIn').value.trim();try{if(typeof drawPreview==='function')drawPreview()}catch(e){}}}
  b.style.display=dFirst==='new'?'':'none';const open=!!qGName||document.activeElement===$('gnIn');
  $('gnOpen').style.display=open?'none':'';$('gnIn').style.display=open?'':'none';if($('gnIn').value.trim()!==qGName)$('gnIn').value=qGName}catch(e){}}
{const _rp=resetPanel;resetPanel=function(){qGName='';return _rp.apply(this,arguments)}}
{const _od=openDeep;openDeep=function(orderId,custId){const r=_od.apply(this,arguments);try{const c=custId!=null&&R.customers.find(x=>x.id===custId);qGName=c&&c.gname||'';drawGName()}catch(e){}return r}}
{const _dn=drawNew;drawNew=function(){const r=_dn.apply(this,arguments);drawGName();return r}}
{const _dr=doRecord;doRecord=function(){const g=dFirst==='new'?qGName:'',eid=editId,ids=R.customers.map(c=>c.id);const r=_dr.apply(this,arguments);
  try{const c=(eid!=null&&R.customers.find(x=>x.id===eid))||R.customers.find(x=>!ids.includes(x.id));if(c&&(g||c.gname)){if(g)c.gname=g;else delete c.gname;save();try{renderCustomers()}catch(e){}}}catch(e){}return r}}
{const _sc=sheetCust;sheetCust=function(){const c=_sc.apply(this,arguments);if(c){if(qGName&&dFirst==='new')c.gname=qGName;else delete c.gname;
  try{const ks=Object.keys(qCtys||{});if(ks.length)c.countries=Object.assign({},qCtys);if(dWith==='家族'&&dWSub)c.withSub=dWSub}catch(e){}}return c}} // 「日報ではこう出ます」にも国ごとの人数・家族の内訳を出す

/* (2) 日報の1行：海外の方と日本の方が混ざる組は「ポーランド1名・日本1名」と人数を書く／予約名と常連さんの名前が同じなら1つだけ／新規の方のお名前 */
{const nm=x=>String(x||'').replace(/\s/g,'').replace(/(様|さん|さま|氏)$/,''),same=(a,b)=>!!a&&!!b&&(a.startsWith(b)||b.startsWith(a)),rx=s=>s.replace(/[.*+?^${}()|[\]\\]/g,'\\$&');
  const _rl=repLine;repLine=function(c,src){const L=_rl.apply(this,arguments);try{if(repStyle()!=='short'||!L||!L[0])return L;
    const rn=c.rsv&&c.rsv!=='出前'&&c.rsvName?nm(rsvNm(c.rsvName)):'',rg=c.regId&&regById(c.regId);
    if(rg&&rn&&same(nm(rg.name),rn))L[0]=L[0].replace('／'+san(rg.name)+'／','／');
    if(!rg&&c.gname&&!same(nm(c.gname),rn)){const w=shortWho(c);L[0]=L[0].replace(w,nm(c.gname)+'様／'+w)}
    if(c.withSub)L[0]=L[0].replace('（'+c.withSub+'）と','（'+c.withSub+'）'); // 「家族（親子）と」→「家族（親子）」
    const m=ctyOf(c),ks=Object.keys(m),n=+c.n||1,tot=ks.reduce((s,k)=>s+(+m[k]||0),0);
    if(c.country&&ks.length&&(ks.length>1||tot<n)){const t=ks.slice().sort((a,b)=>m[b]-m[a]).map(k=>k+m[k]+'名').concat(tot<n?['日本'+(n-tot)+'名']:[]).join('・');
      L[0]=L[0].replace(new RegExp('／'+rx(c.country)+'(?=／|｜|$)'),'／'+t)}}catch(e){}return L}}

/* (3) 海外の方がいる組は、口コミ「お願いした／お願いできなかった」のどちらかを必ず選ぶ */
const revMust=()=>{try{return feat('rev')&&Object.keys(qCtys||{}).length>0}catch(e){return false}};
{const _dr=drawRev;drawRev=function(){const r=_dr.apply(this,arguments);try{const s=$('revSec').querySelector('.sec small, .sec .req');if(s){const must=revMust();s.className=must?'req':'opt-t';s.textContent=must?'必須':'海外の方のときだけ'}}catch(e){}return r}}
{const _cc=ctyChanged;ctyChanged=function(){const r=_cc.apply(this,arguments);try{drawRev()}catch(e){}return r}}
$('btnCommit').addEventListener('click',e=>{try{if(window.__quick||!revMust()||dAskN>0||dNoAsk||!Object.keys(qSrcs).length)return;e.stopImmediatePropagation();e.preventDefault();
  const s=$('revSec');let p=s;while(p&&p!==document.body){if(getComputedStyle(p).display==='none')p.style.display='';p=p.parentNode}
  s.scrollIntoView({block:'center',behavior:'smooth'});s.classList.add('need');setTimeout(()=>s.classList.remove('need'),1600);
  toast('海外の方です。口コミを「お願いした／できなかった」のどちらか選んでください')}catch(x){}},true);

/* (4) ご予約：キャンセルは1行に（「キャンセル（連絡あり）1組：19:00 Shi様 2名」） */
{const _rt=genReport;genReport=function(){let t=_rt.apply(this,arguments);try{
  t=t.replace(/\n　(キャンセル（連絡(?:あり|なし)）\d+組(?:・キャンセル（連絡(?:あり|なし)）\d+組)?)(?=\n)([\s\S]*?)(?=\n＝|\n【|$)/,(m,sum,rest)=>{let r=rest;
    ['あり','なし'].forEach(k=>{const d=r.match(new RegExp('\\n　キャンセル（連絡'+k+'）：([^\\n]*)'));if(!d)return;r=r.replace(d[0],'');r+='\n　キャンセル（連絡'+k+'）'+(sum.match(new RegExp('連絡'+k+'）(\\d+組)'))||['',''])[1]+'：'+d[1]});
    return r===rest?m:r})}catch(e){}return t}}

/* ===== 12/24 男女がレジに入っていない組だけ、年代の上に「男性・女性」のボタンを出す ===== */
let sexMiss=false;
function drawSexQuick(){try{const ag=$('ageSec');if(!ag)return;let b=$('sexQuick');
  if(!b){b=document.createElement('div');b.id='sexQuick';b.innerHTML='<div class="kids-l">性別<small>レジに入っていなかったので、分かれば押してください（男女2名なら両方）</small></div><div class="chips" id="sexQRow"></div>';ag.before(b)}
  b.style.display=sexMiss?'':'none';if(sexMiss)toggleChips($('sexQRow'),SEXES,qSex,()=>qN)}catch(e){}}
{const _od=openDeep;openDeep=function(){const r=_od.apply(this,arguments);try{sexMiss=!qSex.length;drawSexQuick();ageUp()}catch(e){}return r}}
{const _dn=drawNew;drawNew=function(){const r=_dn.apply(this,arguments);drawSexQuick();return r}}

/* ===== 12/24 手で直した文に ▼お断り が何個も重なったのを片づける（原因は上：直した文のあとに足していた） =====
   直した文（R.edit.text）の中の重なった ▼お断り・（うちお子さん○名）を1つにする。1つも重なっていなければ何もしない */
function editDedupe(){try{const e=R.edit;if(!e||!e.text)return;let t=e.text;
  const bl=/\n＝+\n▼お断り：[^\n]*(?:\n(?!＝|▼)[^\n]*)*/g,ms=t.match(bl)||[];
  if(ms.length>1){let first=true;t=t.replace(bl,m=>{if(first){first=false;return m}return ''})}
  t=t.replace(/(（うちお子さん\d+名）)(?:（うちお子さん\d+名）)+/g,'$1');
  if(t===e.text)return;
  // 重なりを取った文が、いま入力から作る文と同じなら「直した文」は要らない。違えば、今の文を元にして残す
  const g=genReport();R.edit=t===g?null:{base:g,text:t,at:e.at||Date.now()};save()}catch(x){}}
{const _ld=load;load=function(){const r=_ld.apply(this,arguments);editDedupe();return r}}
setTimeout(editDedupe,0);

/* ===== 12/25 柔軟に直せるように ===== */
/* (1) 編集の画面：足す欄の薄い文字を「追加する国」のように、その場に合わせる */
{const _ok=openKwEditor;openKwEditor=function(title){const r=_ok.apply(this,arguments);try{const i=$('keNew');if(i)i.placeholder='追加する'+(title&&title!=='言葉'?title:'言葉')}catch(e){}return r}}

/* (2) 人数・時間を直したら、実績（①売上の時間帯・③客数）にも反映する
   ・人数：組の人数（c.n）がレジの人数と違えば、直した人数で数える
   ・時間：c.tFix のとき、その組の伝票を c.time の時間帯で数える（例：決済は深夜だが、注文はディナーのテイクアウト） */
{const _fo=freeOrders;freeOrders=function(os){const a=_fo.apply(this,arguments);if(!a)return a;try{const by={};R.customers.forEach(c=>(c.sqIds||[]).forEach(id=>{by[id]=c}));
  const seen=new Map(),sum=new Map();a.forEach(o=>{const c=by[o.id];if(c)sum.set(c,(sum.get(c)||0)+(+o.guests||0))});
  return a.map(o=>{const c=by[o.id];if(!c)return o;const x={};
    if(c.tFix&&c.time&&c.time!==o.time)x.time=c.time;
    if(+c.n>0&&sum.get(c)!==+c.n){x.guests=seen.has(c)?0:+c.n;seen.set(c,1)}
    return Object.keys(x).length?Object.assign({},o,x):o})}catch(e){return a}}}
let dTimeFix='';
/* 直していないときに出す時間：伝票があればレジの時間（いちばん早いもの）、伝票のない組は記録してある時間 */
function tfReg(){const t=selOrders().map(o=>o.time).filter(Boolean).sort()[0];if(t)return t;const c=editId!=null&&R.customers.find(x=>x.id===editId);return c&&!c.tFix?c.time||'':''}
function tfInit(custId){const c=custId!=null&&R.customers.find(x=>x.id===custId);dTimeFix=c&&c.tFix?c.time||'':''}
function drawTimeFix(){try{const fx=document.querySelector('.dp-fix');if(!fx)return;let i=$('dpTimeFix');
  if(!i){const l=document.createElement('label');l.className='t';l.innerHTML='時間<small class="opt-t">注文をもらった時間が、レジの時間と違うとき（例：決済は深夜、注文はディナー）</small>';
    const w=document.createElement('div');w.className='tf-row';w.innerHTML='<input type="time" id="dpTimeFix"><span id="dpTimeNote"></span>';
    const nr=$('nRow');(nr.nextSibling?nr.parentNode.insertBefore(l,nr.nextSibling):fx.appendChild(l));l.after(w);i=$('dpTimeFix');
    i.oninput=()=>{const v=i.value||'';dTimeFix=v&&v!==tfReg()?v:'';tfNote()};i.onblur=()=>drawTimeFix()}
  const v=dTimeFix||tfReg();if(document.activeElement!==i&&i.value!==v)i.value=v;tfNote()}catch(e){}}
/* 直した時間を、欄の横と「レジの内容」（欄を閉じていても見える所）に出す */
function tfNote(){const g=tfReg(),n=$('dpTimeNote');if(n)n.textContent=dTimeFix?(g?'レジは '+g:''):g?'レジの時間のまま':'';
  const t=$('dpRegTx');if(!t)return;let d=$('dpTimeDone');if(!dTimeFix){if(d)d.remove();return}
  if(!d){d=document.createElement('div');d.id='dpTimeDone'}if(d.parentNode!==t)t.appendChild(d);d.textContent='時間を '+dTimeFix+' に直しています'+(g?'（レジは '+g+'）':'')}
{const _rt=drawRegTx;drawRegTx=function(){const r=_rt.apply(this,arguments);drawTimeFix();return r}}
{const _rp=resetPanel;resetPanel=function(){dTimeFix='';return _rp.apply(this,arguments)}}
{const _od=openDeep;openDeep=function(orderId,custId){const r=_od.apply(this,arguments);try{drawTimeFix()}catch(e){}return r}}
{const _dr=doRecord;doRecord=function(){const tf=dTimeFix,eid=editId,ids=R.customers.map(c=>c.id);const r=_dr.apply(this,arguments);
  try{const c=(eid!=null&&R.customers.find(x=>x.id===eid))||R.customers.find(x=>!ids.includes(x.id));if(c&&(tf||c.tFix)){if(tf){c.time=tf;c.tFix=true}else delete c.tFix;save();try{renderCustomers()}catch(e){}}}catch(e){}return r}}
{const _sc=sheetCust;sheetCust=function(){const c=_sc.apply(this,arguments);if(c&&dTimeFix)c.time=dTimeFix;return c}}

/* (3) 実績にテイクアウト：①と③の時間帯の下に「└テイクアウト：¥7,000」「└テイクアウト：1組1人」（内数）
   テイクアウトの伝票＝レジでテイクアウトの席／記録で「テイクアウト」にした組／品目が全部 TO〜 */
function toOrders(){try{const sq=SQ&&SQ.date===R.date?SQ:(typeof csvStore==='function'?csvStore()[R.date]:null);let os=sq&&sq.orders?freeOrders(sq.orders):[];
  const by={};R.customers.forEach(c=>(c.sqIds||[]).forEach(id=>{by[id]=c}));const sl=null; // 時間帯だけの日報でも①③は本日の全部の時間帯を出すので、テイクアウトも全部出す
  const isTO=o=>o.takeout||(by[o.id]&&by[o.id].takeout)||((o.items||[]).length>0&&o.items.every(i=>/^[※＊*\s]*TO/.test(i.name||'')));
  os=os.filter(o=>isTO(o)&&(!sl||inSl(o.time,sl)));
  // 伝票のない記録（「伝票なしで追加」）のテイクアウトは、組数・人数だけ数える
  const ex=R.customers.filter(c=>c.takeout&&!(c.sqIds||[]).length&&(!sl||inSl(c.time,sl))).map(c=>({time:c.time,total:0,guests:+c.n||1,id:'c'+c.id}));
  return {os:os.concat(ex),by}}catch(e){return {os:[],by:{}}}}
{const _g=genReport;genReport=function(){let t=_g.apply(this,arguments);try{const {os,by}=toOrders();if(!os.length)return t;
  const y={},g={},n={},seen=new Set();os.forEach(o=>{const k=ubBand(o.time);y[k]=(y[k]||0)+(+o.total||0);n[k]=(n[k]||0)+(+o.guests||0);
    const key=by[o.id]?'c'+by[o.id].id:o.id;if(!seen.has(key)){seen.add(key);g[k]=(g[k]||0)+1}});
  const same=l=>l;
  if(Object.values(y).some(v=>v>0))t=ubBlock(t,'①',y,same,v=>yen(v),v=>yen(v),'テイクアウト');
  const gn=k=>`${g[k]||0}組${n[k]?n[k]+'人':''}`,gk={};Object.keys(g).forEach(k=>{gk[k]=g[k]});
  // ③は組数を目印に、表示は「1組1人」
  const m=t.match(/^③ [^\n]*(?:\n　 [^\n]*)*/m);if(m){const bn=ubBands(),lines=m[0].split('\n'),out=[];let any=false;
    const idx=l=>{const x=l.match(/^　 (.+?)[　 ]*：/);return x?bn.indexOf(x[1]):-1};
    lines.forEach((l,i)=>{out.push(l);const k=i===0?-1:idx(l);if(k>=0&&g[k]){out.push(`　 　└テイクアウト：${gn(k)}`);any=true}});
    if(!any){const tg=Object.values(g).reduce((a,b)=>a+b,0),tn=Object.values(n).reduce((a,b)=>a+b,0);out.splice(1,0,`　 　└テイクアウト：${tg}組${tn?tn+'人':''}`)}
    t=t.replace(m[0],out.join('\n'))}}catch(e){}return t}}

/* (4) お断り：忙しいときは記録の画面から1回押すだけ（人数を選ぶ → 1組足す）。締めの画面の数と同じもの */
function drawRefQuick(){try{const u=$('uberCard')||$('slipCard');if(!u)return;let c=$('refQuick');
  if(!c){c=document.createElement('div');c.className='card ref-quick';c.id='refQuick';u.after(c)}
  const v=refDay();c.innerHTML=`<button type="button" class="link" id="rqAdd">＋ お断りした</button><span class="rq-n">${v.g?`今日 ${v.about?'約':''}${v.g}組${v.n}名`:''}</span>`;
  $('rqAdd').onclick=()=>{const w=rsvModal(`<div class="fa-q">お断りした人数は？</div><div class="hint" style="margin:6px 0 12px">押すと1組足します。理由は、あとで「締め・送信」の画面で書けます</div>
      <div class="chips" id="rqN">${[1,2,3,4,5,6].map(k=>`<button type="button" class="chip" data-n="${k}">${k}名</button>`).join('')}<button type="button" class="chip" data-n="0">分からない</button></div>
      <div class="rsv-btns" style="margin-top:14px"><button type="button" class="rsv-cancel" id="rqX">やめる</button></div>`);
    w.querySelector('#rqX').onclick=()=>w.remove();
    w.querySelectorAll('#rqN .chip').forEach(b=>b.onclick=()=>{const x=refDay(),k=+b.dataset.n;x.g+=1;x.n+=k||1;if(!k)x.about=true;R.refuseDay=x;save();w.remove();drawRefQuick();try{drawRefuse()}catch(e){}
      toast(`お断り：今日 ${x.about?'約':''}${x.g}組${x.n}名`)})}}catch(e){}}
{const _du=drawUber;drawUber=function(){const r=_du.apply(this,arguments);drawRefQuick();return r}}
{const _go=go;go=function(p){const r=_go.apply(this,arguments);if(p==='form')drawRefQuick();return r}}
{const _rs=refSet;refSet=function(){const r=_rs.apply(this,arguments);drawRefQuick();return r}}
setTimeout(drawRefQuick,0);

/* ===== 12/25 新規とリピーターが混ざる組：「1人目・2人目…」をやめて、人数だけ選ぶ =====
   リピーター○名（−＋）・残りは新規。新規の方の来店経緯は自動で「紹介」（違うときだけ押して変える） */
drawMix=function(){const box=$('nvMixRows');if(!box)return;box.innerHTML='';box.style.display=dFirst==='mix'?'':'none';if(dFirst!=='mix')return;
  const n=Math.max(1,+qN||1),was=JSON.stringify(dMix);
  let r=dMix.filter(x=>x.t==='rep').length||1;r=Math.max(1,Math.min(r,Math.max(1,n-1)));
  const srcs=sources().filter(x=>x!=='リピーター'&&x!=='出前'),src=(dMix.find(x=>x.t==='new'&&x.src)||{}).src||(srcs.includes('紹介')?'紹介':srcs[0]||'');
  const set=(rr,ss)=>{dMix=[];for(let i=0;i<n;i++)dMix.push(i<rr?{t:'rep',src:''}:{t:'new',src:ss})};set(r,src);
  if(JSON.stringify(dMix)!==was){mixToSrcs();setTimeout(renderSrc)}
  const rg=qReg?regById(qReg):null,nw=n-r;
  box.innerHTML=`<div class="mix2"><div class="mix2-r"><b>リピーター</b><span class="ref-pmw"><button type="button" class="ref-pm" data-d="-1">−</button><b>${r}</b><button type="button" class="ref-pm" data-d="1">＋</button><i>名</i></span><button type="button" class="link" id="mixReg">${rg?esc(san(rg.name))+' ›':'名前を選ぶ ›'}</button></div>
    <div class="mix2-r"><b>新規</b><span class="mix2-n">${nw}名</span>${nw?`<label class="mix2-s">きっかけ <select id="mixSrc">${srcs.map(k=>`<option${k===src?' selected':''}>${esc(k)}</option>`).join('')}</select></label>`:''}</div></div>
    <div class="hint">${nw?`新規の方のきっかけは「${esc(src)}」にしてあります。違うときだけ変えてください`:'全員リピーターなら、上の「リピーター」を選んでください'}</div>`;
  const re=(rr,ss)=>{set(rr,ss);mixToSrcs();renderSrc();drawMix()};
  box.querySelectorAll('.ref-pm').forEach(b=>b.onclick=()=>re(Math.max(1,Math.min(Math.max(1,n-1),r+(+b.dataset.d))),src));
  const s=$('mixSrc');if(s)s.onchange=()=>re(r,s.value);
  $('mixReg').onclick=()=>openRegPicker(id=>{qReg=id;drawMix()})};

/* ===== 12/25 忙しいとき：伝票のカードから、画面を開かずに記録（新規→きっかけ／リピーター の2回押すだけ） =====
   国・年代・反応などは、あとで「締め・送信」の「詳しく入っていない組」から足せる（お試し。使ってみて変える） */
let sqOpen=null;
function quickRec(o,first,src){const n0=R.customers.length;document.body.classList.add('quick-rec');window.__quick=true;
  try{openDeep(o.id,null);dFirst=first;qReg=null;dMix=[];qSrcs={[first==='rep'?'リピーター':src]:Math.max(1,+qN||1)};try{renderSrc()}catch(e){}doRecord(Object.assign({},qSrcs),null)}catch(e){}
  finally{window.__quick=false;try{if(typeof closeDeep==='function')closeDeep();$('deep').classList.remove('on');document.body.classList.remove('dp-open')}catch(e){}document.body.classList.remove('quick-rec')}
  sqOpen=null;try{renderSlips();renderCustomers()}catch(e){}
  if(tgJoined)return; /* 別の画面の記録と1組にまとめた（お知らせは tabguard.js が出す） */
  if(R.customers.length>n0)toast(`${o.time||''} の組を記録しました（${first==='rep'?'リピーター':'新規・'+src}）。詳しくは、あとで足せます`);else toast('記録できませんでした。カードを押して入れてください')}
{const _rs=renderSlips;renderSlips=function(){const r=_rs.apply(this,arguments);try{const L=$('slipList');if(!L||!SQ||editId)return r;const list=unassigned();
  [...L.querySelectorAll('.slip-w')].forEach((w,i)=>{const o=list[i];if(!o||w.querySelector('.slip-q'))return;
    const q=document.createElement('div');q.className='slip-q';w.appendChild(q);
    const draw=()=>{q.innerHTML='';const mk=(t,cls,fn)=>{const b=document.createElement('button');b.type='button';b.className=cls;b.textContent=t;b.onclick=e=>{e.stopPropagation();fn()};q.appendChild(b);return b};
      if(sqOpen!==o.id){mk('新規','sq-b',()=>{sqOpen=o.id;L.querySelectorAll('.slip-q').forEach(x=>x._draw&&x._draw())});mk('リピーター','sq-b',()=>quickRec(o,'rep'));return}
      const l=document.createElement('div');l.className='sq-l';l.textContent='お店を知ったきっかけは？';q.appendChild(l);
      sources().filter(x=>x!=='リピーター'&&x!=='出前').slice(0,7).forEach(s=>mk(s,'sq-c',()=>quickRec(o,'new',s)));
      mk('ほか ›','sq-c sq-o',()=>{sqOpen=null;openDeep(o.id,null)});mk('やめる','sq-c sq-o',()=>{sqOpen=null;draw()})};
    q._draw=draw;draw()})}catch(e){}return r}}
