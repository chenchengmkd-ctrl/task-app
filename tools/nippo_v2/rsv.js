/* ---------- 今日の予約（2026-12-21） ----------
   いまは TimeTree で予約を見ているので、「TimeTreeから取り込む」でサーバーが TimeTree の予約カレンダーを読み（/api/nippo_timetree）、AIが「お名前・人数・予約元・メモ」に分ける。
   スクショ・写真から読むこともできる（「画像から」。/api/nippo_rsv）。
   読んだ一覧は人が確かめてから取り込む。手で足す・直すこともできる。あとで TableCheck から入れられるようになったら、取り込み口だけ替える。
   持ち方：R.rsvs={id:{t:'19:00',name:'山田',n:4,src:'TableCheck',memo:'',cid:記録した組のid,no:来店なし,_del:消した}}（日報と一緒に2台の端末で同期）
   ・記録の画面の「ご予約」に、今日の予約から選ぶボタン（時間の近い順）。入店の時間の前後40分に予約が1件だけなら、はじめから選んでおく
   ・日報：来店経緯の下に「▼ご予約」（予約の組数・人数、来店／来店なし、予約元、直前電話の組数） */
var RSV_API=TIDY_API.replace('nippo_tidy','nippo_rsv'),TT_API=TIDY_API.replace('nippo_tidy','nippo_timetree');
var dRsvPick=null,rsvAuto=false,rsvShowAll=false;
const rsvAll=()=>R.rsvs&&typeof R.rsvs==='object'&&!Array.isArray(R.rsvs)?R.rsvs:{};
const rsvKey=t=>t?(t<DAY_START?'1':'0')+t:'2';
const rsvMin=t=>{const b=bizT(t||'');if(!b)return null;const [h,m]=b.split(':');return +h*60+(+m)};
const rsvDone=v=>v.cid!=null&&R.customers.some(c=>c.id===v.cid);
const rsvOff=v=>!rsvDone(v)&&(v.no||v.cx); // 12/21 キャンセル：v.cx＝事前に連絡あり、v.no＝連絡なし（来店なし）
const rsvArr=()=>Object.entries(rsvAll()).filter(([,v])=>v&&!v._del).map(([id,v])=>Object.assign({},v,{id})).sort((a,b)=>rsvKey(a.t).localeCompare(rsvKey(b.t))||(a.name||'').localeCompare(b.name||''));
const rsvName=v=>v.name?rsvNm(v.name):'お名前なし'; // 苗字だけ（deep.js の rsvShort）
const rsvLabel=v=>[v.t||'時間なし',rsvName(v),v.n?v.n+'名':''].filter(Boolean).join(' ');
function rsvPut(id,v){if(!R.rsvs||typeof R.rsvs!=='object'||Array.isArray(R.rsvs))R.rsvs={};R.rsvs[id]=v;save();drawRsvCard()}
const rsvNewId=()=>'r'+Date.now().toString(36)+Math.random().toString(36).slice(2,6);

// ---- 記録の画面の上：今日の予約のカード ----
function drawRsvCard(){const sc=$('slipCard');if(!sc)return;let c=$('rsvCard');
  if(!c){c=document.createElement('div');c.className='card rsv-card';c.id='rsvCard';
    c.innerHTML='<h2>今日の予約 <span class="sub" id="rsvCnt"></span><span class="r"><button class="link" id="rsvImp">TimeTreeから取り込む</button><button class="link" id="rsvImg">画像から</button><button class="link" id="rsvAdd">＋手で足す</button></span></h2><div id="rsvList"></div><input type="file" id="rsvFile" accept="image/*" multiple style="display:none">';
    sc.before(c);$('rsvImp').onclick=()=>rsvFromTT();$('rsvImg').onclick=()=>$('rsvFile').click();$('rsvAdd').onclick=()=>rsvEdit(null);
    $('rsvFile').onchange=e=>{const fs=[...e.target.files];e.target.value='';if(fs.length)rsvImport(fs)}}
  c.style.display=feat('rsv')?'':'none';
  const a=rsvArr(),L=$('rsvList'),done=a.filter(rsvDone).length,no=a.filter(v=>v.no&&!rsvDone(v)).length,cx=a.filter(v=>v.cx&&!v.no&&!rsvDone(v)).length;
  $('rsvCnt').textContent=a.length?`${a.length}組${a.reduce((s,v)=>s+(+v.n||0),0)}名`+(done?`・来店${done}`:'')+(cx?`・キャンセル（連絡あり）${cx}`:'')+(no?`・キャンセル（連絡なし）${no}`:''):'';
  if(!a.length){L.innerHTML='<div class="hint rsv-empty">「TimeTreeから取り込む」を押すと、TimeTreeの予約カレンダーから今日の予約を読んで、ここに並べます（スクショは「画像から」）</div>';return}
  // 来店した・来店なしの予約は、たたんでおく（伝票の一覧が下に押し出されないように）
  const open=a.filter(v=>!rsvDone(v)&&!rsvOff(v)),fin=a.length-open.length;
  L.innerHTML='';(rsvShowAll?a:open).forEach(v=>{const d=document.createElement('button');d.type='button';const ok=rsvDone(v);d.className='rsv-row'+(ok?' done':rsvOff(v)?' no':'');
    const sub=[v.src,v.memo].filter(Boolean).join('・');
    d.innerHTML=`<b class="rt">${esc(v.t||'—')}</b><span class="rn">${esc(rsvName(v))}<small>${esc(sub)}</small></span><span class="rp">${v.n?v.n+'名':''}</span><em class="rs">${ok?'来店 ✓':v.no?'キャンセル（連絡なし）':v.cx?'キャンセル（連絡あり）':''}</em>`;
    d.onclick=()=>rsvEdit(v.id);L.appendChild(d)});
  if(!open.length&&!rsvShowAll){const h=document.createElement('div');h.className='hint rsv-empty';h.textContent='まだ来店していない予約はありません';L.appendChild(h)}
  if(fin){const t=document.createElement('button');t.type='button';t.className='link rsv-more';t.textContent=rsvShowAll?'来店した・キャンセルの予約をたたむ':`来店した・キャンセルの予約 ${fin}組を見る`;
    t.onclick=()=>{rsvShowAll=!rsvShowAll;drawRsvCard()};L.appendChild(t)}}

// ---- 1件を直す・足す ----
function rsvModal(html){const w=document.createElement('div');w.className='free-ask rsv-modal';w.innerHTML=`<div class="fa-card">${html}</div>`;document.body.appendChild(w);w.onclick=e=>{if(e.target===w)w.remove()};return w}
function rsvEdit(id){const v=id?Object.assign({},rsvAll()[id]):{t:'',name:'',n:0,src:'',memo:''};const ok=id&&rsvDone(v);
  const cu=ok?R.customers.find(c=>c.id===v.cid):null;
  const w=rsvModal(`<div class="fa-q">${id?'予約を直す':'予約を足す'}</div>
    <div class="rsv-f"><label>時間<input id="rsT" type="time" value="${esc(v.t||'')}"></label><label>人数<input id="rsN" type="text" inputmode="numeric" value="${v.n||''}" placeholder="例：4"></label></div>
    <label class="rsv-l">お名前<input id="rsNm" type="text" value="${esc(v.name||'')}" placeholder="例：山田"></label>
    <label class="rsv-l">予約元<select id="rsS"><option value="">（分からない）</option>${[...new Set(rsvList().filter(k=>k!=='予約'&&k!=='出前').concat(v.src?[v.src]:[]))].map(k=>`<option${k===v.src?' selected':''}>${esc(k)}</option>`).join('')}</select></label>
    <label class="rsv-l">メモ<input id="rsM" type="text" value="${esc(v.memo||'')}" placeholder="コース・お祝い・席の希望など"></label>
    ${cu?`<div class="hint">記録した組：${esc(cu.time||'')} ${esc(custTitle?custTitle(cu).replace(/^【|】$/g,''):'')} <button type="button" class="link" id="rsUn">つながりを外す</button></div>`:''}
    ${id&&!ok?`<div class="rsv-l">この予約は</div><div class="rsv-st" id="rsSt">${[['','来店予定'],['cx','キャンセル（連絡あり）'],['no','キャンセル（連絡なし）']].map(([k,t])=>`<button type="button" class="chip${(v.no?'no':v.cx?'cx':'')===k?' on':''}" data-k="${k}">${t}</button>`).join('')}</div>`:''}
    <div class="rsv-btns">${id?'<button type="button" class="rsv-del" id="rsDel">消す</button>':''}<button type="button" class="rsv-cancel" id="rsX">閉じる</button><button type="button" class="rsv-ok" id="rsOk">${id?'保存':'足す'}</button></div>`);
  $('rsX').onclick=()=>w.remove();
  if($('rsUn'))$('rsUn').onclick=()=>{const x=rsvAll()[id];delete x.cid;rsvPut(id,x);w.remove();toast('記録した組とのつながりを外しました')};
  if($('rsDel'))$('rsDel').onclick=()=>{if(!confirm(`${rsvLabel(v)} の予約を消します。よろしいですか？`))return;rsvPut(id,{_del:true});w.remove()};
  $('rsOk').onclick=()=>{const n=+($('rsN').value.replace(/[^\d]/g,''))||0,x=Object.assign({},id?rsvAll()[id]:{},{t:$('rsT').value,name:$('rsNm').value.trim().replace(/\s*(様|さま|さん)$/,''),n,src:$('rsS').value,memo:$('rsM').value.trim()});
    if(!x.t&&!x.name&&!x.n){toast('時間・お名前・人数のどれかを入れてください');return}
    const sb=w.querySelector('#rsSt .chip.on');if(sb){const k=sb.dataset.k;delete x.no;delete x.cx;if(k)x[k]=true}rsvPut(id||rsvNewId(),x);w.remove()}
  w.querySelectorAll('#rsSt .chip').forEach(b=>b.onclick=()=>{w.querySelectorAll('#rsSt .chip').forEach(y=>y.classList.toggle('on',y===b))})}

// ---- TimeTreeのスクショから取り込む ----
function rsvShrink(f){return new Promise((ok,ng)=>{const img=new Image(),u=URL.createObjectURL(f);
  img.onload=()=>{const M=1600,s=Math.min(1,M/Math.max(img.width,img.height)),cv=document.createElement('canvas');cv.width=Math.round(img.width*s);cv.height=Math.round(img.height*s);
    cv.getContext('2d').drawImage(img,0,0,cv.width,cv.height);URL.revokeObjectURL(u);ok(cv.toDataURL('image/jpeg',0.82).split(',')[1])};
  img.onerror=()=>{URL.revokeObjectURL(u);ng(new Error('画像を開けませんでした'))};img.src=u})}
async function rsvImport(files){const key=ls.get('nippov2_sqkey','');if(!key){toast('合言葉が入っていません（設定）');return}
  if(files.length>4){toast('一度に4枚までです');files=files.slice(0,4)}
  const b=$('rsvImg');b.disabled=true;b.textContent='読み取り中…';
  try{const images=[];for(const f of files)images.push({data:await rsvShrink(f),mime:'image/jpeg'});
    const ctl=new AbortController(),tm=setTimeout(()=>ctl.abort(),55000);
    const res=await fetch(RSV_API,{method:'POST',signal:ctl.signal,headers:{'Content-Type':'application/json','X-App-Token':key},
      body:JSON.stringify({store:typeof SYNC_STORE!=='undefined'?SYNC_STORE:'',date:R.date,images,srcs:rsvList().filter(k=>k!=='予約'&&k!=='出前')})});clearTimeout(tm);
    const j=await res.json().catch(()=>({}));if(!res.ok||!j.ok)throw new Error(j.error||('通信エラー '+res.status));
    rsvReview(j.items||[])}
  catch(e){toast('読み取れませんでした：'+(e.name==='AbortError'?'時間がかかりすぎました':e.message))}
  finally{b.disabled=false;b.textContent='画像から'}}
// TimeTreeの予約カレンダーから読む（サーバーがTimeTreeにログインして読む。/api/nippo_timetree）
async function rsvFromTT(){const key=ls.get('nippov2_sqkey','');if(!key){toast('合言葉が入っていません（設定）');return}
  const b=$('rsvImp');b.disabled=true;b.textContent='TimeTreeを読み取り中…';
  try{const ctl=new AbortController(),tm=setTimeout(()=>ctl.abort(),55000);
    const res=await fetch(TT_API,{method:'POST',signal:ctl.signal,headers:{'Content-Type':'application/json','X-App-Token':key},
      body:JSON.stringify({store:typeof SYNC_STORE!=='undefined'?SYNC_STORE:'',date:R.date,srcs:rsvList().filter(k=>k!=='予約'&&k!=='出前')})});clearTimeout(tm);
    const j=await res.json().catch(()=>({}));if(!res.ok||!j.ok)throw new Error(j.error||('通信エラー '+res.status));
    if(!(j.items||[]).length){toast(`TimeTree（${j.calendar||'予約'}）に${md(R.date)}の予約はありませんでした`);return}
    rsvReview(j.items,'TimeTree「'+(j.calendar||'')+'」')}
  catch(e){toast('TimeTreeから読めませんでした：'+(e.name==='AbortError'?'時間がかかりすぎました':e.message))}
  finally{b.disabled=false;b.textContent='TimeTreeから取り込む'}}
// 読み取った一覧を確かめる：今日の分だけ。すでにある予約（時間とお名前が同じ）は外しておく
function rsvReview(items,from){const have=rsvArr(),nm=x=>String(x||'').replace(/\s|(様|さま|さん)$/g,''),same=x=>have.some(v=>(x.ext&&v.ext===x.ext)||((v.t||'')===(x.time||'')&&nm(v.name)===nm(x.name)));
  const today=items.filter(x=>!x.date||x.date===R.date),other=items.length-today.length;
  if(!today.length){toast(other?`今日（${md(R.date)}）の予約が見つかりませんでした（ほかの日の予約が${other}件）`:'予約が見つかりませんでした');return}
  const known=new Set(rsvList());
  const rows=today.map((x,i)=>{const dup=same(x);return `<label class="rsv-pick${dup?' dup':''}"><input type="checkbox" data-i="${i}"${dup?'':' checked'}><span><b>${esc(x.time||'時間なし')}</b> ${esc(x.name?x.name+'様':'お名前なし')} ${x.n?x.n+'名':''}<small>${esc([x.src&&!known.has(x.src)?x.src+'（一覧にない予約元）':x.src,x.memo].filter(Boolean).join('・'))}${dup?' すでに取り込み済み':''}</small></span></label>`}).join('');
  const w=rsvModal(`<div class="fa-t">${md(R.date)}の予約（${from?esc(from)+'から':'読み取った内容'}）</div><div class="fa-q">これで合っていますか？</div><div class="rsv-picks">${rows}</div>
    ${other?`<div class="hint">ほかの日の予約 ${other}件は取り込みません（その日に取り込んでください）</div>`:''}<div class="hint">違うところは、取り込んだあとに予約を押して直せます</div>
    <div class="rsv-btns"><button type="button" class="rsv-cancel" id="rsX">やめる</button><button type="button" class="rsv-ok" id="rsOk">取り込む</button></div>`);
  const cnt=()=>{const n=w.querySelectorAll('.rsv-picks input:checked').length;$('rsOk').textContent=n?`${n}件を取り込む`:'取り込む';$('rsOk').disabled=!n};
  w.querySelectorAll('.rsv-picks input').forEach(x=>x.onchange=cnt);cnt();$('rsX').onclick=()=>w.remove();
  $('rsOk').onclick=()=>{const pick=[...w.querySelectorAll('.rsv-picks input:checked')].map(x=>today[+x.dataset.i]);if(!R.rsvs||typeof R.rsvs!=='object'||Array.isArray(R.rsvs))R.rsvs={};
    pick.forEach(x=>{R.rsvs[rsvNewId()]=Object.assign({t:x.time||'',name:x.name||'',n:+x.n||0,src:x.src||'',memo:x.memo||''},x.ext?{ext:x.ext}:{})});save();drawRsvCard();w.remove();toast(`予約を${pick.length}件取り込みました`)}}

// ---- 記録の画面の「ご予約」：今日の予約から選ぶ ----
function rsvSlipT(){if(editId!=null){const c=R.customers.find(x=>x.id===editId);if(c&&c.time)return c.time}
  const os=((SQ&&SQ.orders)||[]).concat(typeof seatList==='function'?seatList():[]);
  return qSqs.map(id=>os.find(o=>o.id===id)).filter(Boolean).map(o=>o.time||o.in||'').filter(Boolean).sort((a,b)=>rsvKey(a).localeCompare(rsvKey(b)))[0]||''}
function rsvCands(){const st=rsvMin(rsvSlipT());
  return rsvArr().filter(v=>!v.no&&!v.cx&&(!rsvDone(v)||v.cid===editId||v.id===dRsvPick)).map(v=>Object.assign(v,{d:st==null||rsvMin(v.t)==null?9999:Math.abs(rsvMin(v.t)-st)})).sort((a,b)=>a.d-b.d)}
function rsvPickSet(v){if(!v){dRsvPick=null;rsvAuto=false;return}dRsvPick=v.id;dRsv=v.src&&rsvList().includes(v.src)?v.src:'予約';dRsvName=rsvShort(v.name)}
function drawRsvPick(){const el=$('dpRsv');if(!el)return;let p=$('rsvPick');
  if(!p){p=document.createElement('div');p.id='rsvPick';p.className='rsv-pickrow';el.after(p)} // 見出しの直前に入れると、見出しの番号を書く処理（deep.js）に上書きされるので、ボタンの下に
  const cs=rsvCands().slice(0,8);p.style.display=cs.length&&feat('rsv')?'':'none';if(!cs.length){p.innerHTML='';return}
  p.innerHTML='<div class="q-label">今日の予約から選ぶ<small>（時間の近い順）</small></div><div class="scroll-row" id="rsvPickRow"></div>';
  const row=$('rsvPickRow');cs.forEach(v=>{const b=document.createElement('button');b.type='button';const on=dRsvPick===v.id;b.className='chip rsv-chip'+(on?' on':'');
    b.innerHTML=`${esc(rsvLabel(v))}${v.src?`<small>${esc(v.src)}</small>`:''}${on&&rsvAuto?'<small>時間から自動</small>':''}`;
    b.onclick=()=>{if(dRsvPick===v.id){dRsvPick=null;rsvAuto=false;if(dRsvName===rsvShort(v.name))dRsvName='';dRsv=''}else{rsvPickSet(v);rsvAuto=false;if(v.n&&v.n!==qN)toast(`予約は${v.n}名です（この組は${qN}名）`)}
      drawRsv();if(typeof drawNew==='function')drawNew()};row.appendChild(b)})}
{const _dr=drawRsv;drawRsv=function(){_dr.apply(this,arguments);try{drawRsvPick()}catch(e){}}}
{const _rp=resetPanel;resetPanel=function(){_rp.apply(this,arguments);dRsvPick=null;rsvAuto=false}}
{const _od=openDeep;openDeep=function(orderId,custId){_od.apply(this,arguments);
  if(custId!=null){const v=rsvArr().find(x=>x.cid===custId);dRsvPick=v?v.id:null;rsvAuto=false}
  else if(feat('rsv')&&!dRsv){const st=rsvMin(rsvSlipT()),near=st==null?[]:rsvCands().filter(v=>v.d<=40&&!rsvDone(v));
    if(near.length===1){rsvPickSet(near[0]);rsvAuto=true}}
  drawRsv();if(typeof drawNew==='function')drawNew()}}
{const _dr2=doRecord;doRecord=function(){const pick=dRsvPick,ids=qSqs.slice(),eid=editId;_dr2.apply(this,arguments);
  const c=(eid!=null&&R.customers.find(x=>x.id===eid))||R.customers.find(x=>ids.length&&(x.sqIds||[]).length===ids.length&&ids.every(i=>(x.sqIds||[]).includes(i)))||R.customers[0];if(!c)return;
  let ch=false;Object.entries(rsvAll()).forEach(([id,v])=>{if(v&&v.cid===c.id&&id!==pick){delete v.cid;ch=true}});
  if(pick&&rsvAll()[pick]&&c.rsv&&c.rsv!=='出前'&&c.rsv!==RSV_NOW){const v=rsvAll()[pick];v.cid=c.id;delete v.no;delete v.cx;ch=true}
  if(ch){save();drawRsvCard()}}}

// ---- 日報の文：来店経緯の下に「▼ご予約」 ----
// 12/23 取り込んでいなくても、記録で「予約あり」（予約元）を押した組は予約に数える（取り込んだ予約と結びついている組は二重にしない）
function rsvManual(){const tied=new Set(rsvArr().map(v=>v.cid).filter(x=>x!=null));
  return R.customers.filter(c=>c.rsv&&c.rsv!=='出前'&&c.rsv!==RSV_NOW&&!tied.has(c.id)).map(c=>({t:c.time,n:+c.n||0,src:c.rsv==='予約'||c.rsv==='予約あり'?'':c.rsv,cid:c.id,name:c.rsvName||'',manual:1}))}
{const _dc=drawRsvCard;drawRsvCard=function(){const r=_dc.apply(this,arguments);try{const m=rsvManual(),e=$('rsvCnt');if(e&&m.length){const a=rsvArr();
    const all=a.concat(m),done=all.filter(rsvDone).length,no=a.filter(v=>v.no&&!rsvDone(v)).length,cx=a.filter(v=>v.cx&&!v.no&&!rsvDone(v)).length;
    e.textContent=`${all.length}組${all.reduce((s,v)=>s+(+v.n||0),0)}名`+(done?`・来店${done}`:'')+(cx?`・キャンセル（連絡あり）${cx}`:'')+(no?`・キャンセル（連絡なし）${no}`:'')+`（記録で予約ありにした${m.length}組を含む）`}}catch(e){}return r}}
{const _rtR=reportText;reportText=function(){const t=_rtR.apply(this,arguments);if(!feat('rsv'))return t;const a=rsvArr().concat(rsvManual()),nw=R.customers.filter(c=>c.rsv===RSV_NOW);if(!a.length&&!nw.length)return t;
  const i=t.indexOf('▼来店経緯'),j=i<0?-1:t.indexOf('\n＝',i);if(j<0)return t;
  const done=a.filter(rsvDone),no=a.filter(v=>v.no&&!rsvDone(v)),cx=a.filter(v=>v.cx&&!v.no&&!rsvDone(v)),wait=a.length-done.length-no.length-cx.length,np=x=>x.reduce((s,v)=>s+(+v.n||0),0);
  // 12/22 予約と直前電話を【】で分けて、パッと見で区別できるように。連絡なしも「キャンセル（連絡なし）」と書く
  const L=['▼ご予約'];
  if(a.length){L.push(`【予約】${a.length}組${np(a)?np(a)+'名':''}`);
    // 12/23 来店の数は書かない。キャンセルがあったときだけ書く
    {const cl=[cx.length?`キャンセル（連絡あり）${cx.length}組`:'',no.length?`キャンセル（連絡なし）${no.length}組`:''].filter(Boolean);if(cl.length)L.push('　'+cl.join('・'))}
    const bs={};a.forEach(v=>{if(v.src)bs[v.src]=(bs[v.src]||0)+1});const bk=Object.keys(bs).sort((x,y)=>bs[y]-bs[x]);
    if(bk.length)L.push('　予約元：'+bk.map(k=>k+' '+bs[k]+'組').join('・'));
    if(cx.length)L.push('　キャンセル（連絡あり）：'+cx.map(rsvLabel).join('、'));
    if(no.length)L.push('　キャンセル（連絡なし）：'+no.map(rsvLabel).join('、'))}
  if(nw.length)L.push(`【${RSV_NOW}】${nw.length}組${nw.reduce((s,c)=>s+(+c.n||0),0)}名`); // 来店の直前に「今から行けますか」と電話があった組（予約には数えない）
  return t.slice(0,j)+'\n＝＝＝＝＝＝＝＝＝＝＝＝＝\n'+L.join('\n')+t.slice(j)}}

// 画面を描くたびにカードも
{const _rc=renderCustomers;renderCustomers=function(){const r=_rc.apply(this,arguments);try{drawRsvCard()}catch(e){}return r}}
{const _go=go;go=function(p){const r=_go.apply(this,arguments);if(p==='form')try{drawRsvCard()}catch(e){}return r}}
{const _ld=load;load=function(){const r=_ld.apply(this,arguments);try{drawRsvCard()}catch(e){}return r}}
setTimeout(()=>{try{drawRsvCard()}catch(e){}},0);
