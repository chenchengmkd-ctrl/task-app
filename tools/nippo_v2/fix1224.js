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
$('btnCommit').addEventListener('click',e=>{try{if(!revMust()||dAskN>0||dNoAsk||!Object.keys(qSrcs).length)return;e.stopImmediatePropagation();e.preventDefault();
  const s=$('revSec');let p=s;while(p&&p!==document.body){if(getComputedStyle(p).display==='none')p.style.display='';p=p.parentNode}
  s.scrollIntoView({block:'center',behavior:'smooth'});s.classList.add('need');setTimeout(()=>s.classList.remove('need'),1600);
  toast('海外の方です。口コミを「お願いした／お願いできなかった」のどちらか選んでください')}catch(x){}},true);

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
