/* ===== 12/23 の直し ===== */

/* ---------- 文を整える時間を短く ----------
   ① 🎤：止めたら、話しているあいだに文字にした分（＋最後の数秒）をすぐ欄に入れる（待たない）。
      録音の全体で整え直すのは後ろで行い、終わったときに欄の文がそのままなら、整えた文に入れかえる。
   ② 日報の文：記録したら後ろで少しずつ整えておく（日報を見る・送るときに、まとめて待たない）。 */
voiceStop=async function(){const r=voiceRec;if(!r)return;voiceRec=null;clearTimeout(r.tm);
  try{r.src.disconnect();r.proc.disconnect()}catch(e){}r.stream.getTracks().forEach(t=>t.stop());try{r.ctx.close()}catch(e){}
  r.btn.classList.remove('on');
  if(r.len<r.rate*0.5){voiceLive(r,'');toast('録音が短すぎました。🎤を押してから話して、話し終わったらもう一度押してください');return}
  let pk=0;r.bufs.forEach(b=>{for(let i=0;i<b.length;i+=8){const v=Math.abs(b[i]);if(v>pk)pk=v}});
  if(pk<VOICE_QUIET){voiceLive(r,'');toast('声が入っていませんでした。マイクに近づいて、もう一度話してください');return}
  const sofar=()=>r.parts.join('');
  const showT=m=>{if(r.live){r.live.innerHTML=(sofar()?esc(sofar()):'')+`<small class="v-hint">${m}</small>`;r.live.style.display='block'}};
  showT('文字にしています…');
  // 最後の数秒（まだ文字にしていない分）だけ送る
  try{if(r.wait)await r.wait;if(r.len-r.cut>r.rate*0.4){const f=voiceSlice(r,r.cut,r.len);if(voicePeak(f)>=VOICE_QUIET){const t=await voiceAsk(f,r.rate,false);if(t)r.parts.push(t)}}}catch(e){}
  let text=sofar();
  if(!text){ // 途中の文字が無いときだけ、全体を送って待つ
    r.btn.disabled=true;showT('✨ 文字にしています…');
    try{text=await voiceAsk(voiceSlice(r,0,r.len),r.rate,true)}catch(e){toast('文字にできませんでした（'+(e.name==='AbortError'?'時間切れ':e.message)+'）。キーボードのマイク🎤からも話せます')}
    r.btn.disabled=false;voiceLive(r,'');if(text){if(!voicePut(r.el,text))toast('声が聞き取れませんでした')}else toast('声が聞き取れませんでした。もう少し近くで話してみてください');return}
  voicePut(r.el,text);voiceLive(r,'');
  // 後ろで全体を整え直す（欄の文がそのままのときだけ入れかえる）
  const el=r.el,put=el.value;
  voiceAsk(voiceSlice(r,0,r.len),r.rate,true).then(t=>{t=(t||'').trim();if(!t||t===text||el.value!==put)return;
    const i=put.lastIndexOf(text);if(i<0)return;el.value=put.slice(0,i)+t+put.slice(i+text.length);el.dispatchEvent(new Event('input',{bubbles:true}))}).catch(()=>{})};

{const _to=toast;toast=function(m){if(window.__tidyQuiet&&/整え/.test(String(m)))return;return _to.apply(this,arguments)}}
{const _ta=tidyAll;let run=null;
  tidyAll=async function(){while(run){try{await run}catch(e){}}run=_ta.apply(this,arguments);try{return await run}finally{run=null}};
  // 記録して少したったら、後ろで整えておく（「整えています」の表示は出さない）
  let tm=null;const later=()=>{clearTimeout(tm);tm=setTimeout(async()=>{if(!navigator.onLine||run)return;
    try{if(!tidyTargets().some(t=>!(R.tidy&&R.tidy[t])))return}catch(e){return}
    window.__tidyQuiet=true;try{await tidyAll()}catch(e){}window.__tidyQuiet=false},6000)};
  const _sv=save;save=function(){const x=_sv.apply(this,arguments);later();return x}}

/* ---------- ボタン（来店経緯・どんなお客さん・反応・国 など）：よく押す順に自動で並べる・追加は編集の一番上 ----------
   ・これまでの日報で使われた回数が多い順に並べる（同じ回数なら今までの並び）。設定は編集の画面で「自動／自分で並べた順」
   ・来店経緯（知ったきっかけ）にも「✏️ 追加・編集」（名前の変更・削除・並べ替え）。リピーター・出前・聞けなかったは固定 */
['nippov2_src_custom_list','nippov2_kwauto','nippov2_pur','nippov2_pur_list'].forEach(k=>{if(typeof SHARED_KEYS!=='undefined'&&!SHARED_KEYS.includes(k))SHARED_KEYS.push(k)});
const kwAuto=()=>ls.get('nippov2_kwauto',true)!==false;
// これまでの組（全部の日）を文字にしたもの。30秒ごとに作り直す
let kwIdx=null,kwIdxAt=0;
function kwIndex(){if(kwIdx&&Date.now()-kwIdxAt<30000)return kwIdx;const a=[];
  try{const all=allReports();Object.keys(all).forEach(d=>{if(d===R.date)return;(all[d].customers||[]).forEach(c=>a.push(c))})}catch(e){}
  (R.customers||[]).forEach(c=>a.push(c));
  kwIdx={txt:a.map(c=>{try{return JSON.stringify(c)}catch(e){return ''}}),cs:a};kwIdxAt=Date.now();return kwIdx}
const kwCount=w=>{if(!w)return 0;let n=0;for(const t of kwIndex().txt)if(t.includes(w))n++;return n};
const kwSort=(L,cnt)=>L.map((d,i)=>({d,i,n:cnt(d)})).sort((a,b)=>b.n-a.n||a.i-b.i).map(x=>x.d);
{const _kl=kwList;window.kwListRaw=_kl;
  kwList=function(defs,key){const L=_kl.apply(this,arguments);if(window.__kwRaw||!kwAuto())return L;
    try{return kwSort(L,d=>kwCount(d[1]!==d[0]?d[1]:'"'+d[0]+'"')||kwCount(d[0]))}catch(e){return L}}}
{const _ka=kwAdd;kwAdd=function(){window.__kwRaw=1;try{return _ka.apply(this,arguments)}finally{window.__kwRaw=0}}}
{const _oe=openKwEditor;openKwEditor=function(title){window.__kwRaw=1;try{_oe.apply(this,arguments)}finally{window.__kwRaw=0}
  const sh=[...document.querySelectorAll('.sheet-bg .sheet')].pop();if(!sh||!sh.querySelector('#keList'))return;
  if(document.querySelector('.free-ask'))sh.parentNode.style.zIndex='800'; // 小窓（お断り・Uber Eatsなど）から開いたときは、その上に出す
  const add=sh.querySelector('.ke-add');if(add){sh.querySelector('#keList').before(add);add.style.margin='0 0 12px'} // 追加は一番上
  const inp=sh.querySelector('#keNew');if(inp)inp.addEventListener('keydown',e=>{if(e.key==='Enter'){e.preventDefault();sh.querySelector('#keAddBtn').click()}});
  const h=sh.querySelector('.hint'),box=document.createElement('div');box.className='kw-auto';
  const draw=()=>{const on=kwAuto();box.innerHTML=`<span>ボタンの並び</span><button type="button" class="chip${on?' on':''}" data-v="1">よく押す順（自動）</button><button type="button" class="chip${on?'':' on'}" data-v="0">自分で並べた順</button>`;
    box.querySelectorAll('button').forEach(b=>b.onclick=()=>{ls.set('nippov2_kwauto',b.dataset.v==='1');draw()});
    if(h)h.textContent=on?'今は、これまでの日報で使われた回数が多い順に自動で並びます（↑↓の並びは「自分で並べた順」にしたとき使います）。🗑で削除、言葉を押すと名前を変えられます。ほかの端末にも反映されます'
      :'↑↓で並べ替え、🗑で削除、言葉を押すと名前を変えられます。変えた内容は、ほかの端末にも反映されます'};
  draw();(h||add).before(box)}}

// 来店経緯（知ったきっかけ）のボタン
const SRC_ED=SRC_BASE.filter(x=>x!=='リピーター'&&x!=='出前');
const srcCount=k=>{let n=0;for(const c of kwIndex().cs){if(c.srcs?+c.srcs[k]>0:c.src===k)n++}return n};
sources=function(){let L=kwListRaw(SRC_ED,'nippov2_src_custom').map(d=>d[0]).filter((x,i,a)=>x&&x!=='リピーター'&&x!=='出前'&&x!==SRC_UNKNOWN&&a.indexOf(x)===i);
  if(!window.__kwRaw&&kwAuto())try{L=kwSort(L,srcCount)}catch(e){}
  return ['リピーター'].concat(L,['出前',SRC_UNKNOWN])};
addSourcePrompt=function(){const w=(prompt('来店経緯に追加する項目（例：YouTube、ホテルの紹介）')||'').trim();if(!w)return null;
  if(sources().includes(w)){toast('「'+w+'」はもうあります');return w}kwAdd(SRC_ED,'nippov2_src_custom',w);toast('「'+w+'」を追加しました');return w};
{const _dn=drawNew;drawNew=function(){const r=_dn.apply(this,arguments);try{const S=$('nvSrc'),a=S&&[...S.querySelectorAll('.add')].pop();
    if(a){a.textContent='✏️ 追加・編集';a.onclick=()=>openKwEditor('来店経緯',SRC_ED,'nippov2_src_custom',()=>{kwIdx=null;drawNew()})}}catch(e){}return r}}

/* ---------- 常連さん：「領収書」の欄を足す。登録するときにも「よく頼む」「領収書」を書ける。記録の画面からも書ける・直せる ---------- */
if(!REG_FIELDS.some(f=>f[0]==='receipt'))REG_FIELDS.splice(REG_FIELDS.findIndex(f=>f[0]==='likes')+1,0,['receipt','領収書','input','例：株式会社〇〇 様／但し書き：お食事代']);
{const _nr=newRegForm;newRegForm=function(box,onDone){_nr.apply(this,arguments);
  const h=box.querySelector('.hint'),ok=box.querySelector('#nrOk');if(!h||!ok)return;
  const more=['likes','receipt'].map(k=>REG_FIELDS.find(f=>f[0]===k)).filter(Boolean);
  h.insertAdjacentHTML('beforebegin',more.map(([k,t,ty,ph])=>`<label class="t" style="margin-top:10px">${t}<small class="opt-t">任意</small></label>`+
    (ty==='input'?`<input type="text" id="nr_${k}" placeholder="${ph}">`:`<textarea id="nr_${k}" style="min-height:56px" placeholder="${ph}"></textarea>`)).join(''));
  h.textContent='対応のしかた・その他は、あとから「常連」のページか、記録の画面の「✏️ 書く・直す」で書けます';
  const o=ok.onclick;ok.onclick=()=>{const ex={};more.forEach(([k])=>{const v=box.querySelector('#nr_'+k).value.trim();if(v)ex[k]=v});
    const n=regs().length;o();const a=regs();if(a.length>n&&Object.keys(ex).length){Object.assign(a[a.length-1],ex);saveRegs(a);try{drawRegInfo()}catch(e){}}}}}
// 記録の画面：選んだ常連さんの情報（領収書も）＋「✏️ 書く・直す」
{const _dri2=drawRegInfo;drawRegInfo=function(){_dri2.apply(this,arguments);const d=$('nvRegInfo');if(!d)return;const r=qReg&&(dFirst==='rep'||dFirst==='mix')?regById(qReg):null;if(!r)return;
  if(!d.querySelector('b'))d.innerHTML=`<b>📝 ${esc(san(r.name))}</b><div class="hint" style="margin:4px 0 0;display:block">よく頼むもの・領収書の書き方などを書いておくと、次から出ます</div>`;
  d.style.display='';
  if(r.receipt&&!d.querySelector('.reg-rc')){const x=document.createElement('div');x.className='reg-rc';x.innerHTML=`<small>領収書</small><span>${esc(r.receipt)}</span>`;
    const rows=[...d.querySelectorAll(':scope>div')],at=rows.find(e=>/^(対応|メモ)/.test((e.querySelector('small')||{}).textContent||''));if(at)at.before(x);else d.appendChild(x)}
  const b=document.createElement('button');b.type='button';b.className='link reg-ed';b.textContent='✏️ 書く・直す';b.onclick=()=>regQuickEdit(r.id);d.querySelector('b').after(b)}}
function regQuickEdit(id){const r=regById(id);if(!r)return;const F=REG_FIELDS.filter(f=>['likes','receipt','howto','feature','memo'].includes(f[0]));
  const w=document.createElement('div');w.className='sheet-bg';w.innerHTML=`<div class="sheet"><h2>${esc(san(r.name))}<button class="small-btn r" id="rqX">閉じる</button></h2>`+
    F.map(([k,t,ty,ph])=>`<label class="t" style="margin-top:10px">${t}</label>`+(ty==='input'?`<input type="text" data-k="${k}" placeholder="${ph}">`:`<textarea data-k="${k}" style="min-height:56px" placeholder="${ph}"></textarea>`)).join('')+
    `<div class="row" style="margin-top:14px"><button class="done-btn" id="rqOk">保存</button></div></div>`;
  document.body.appendChild(w);w.querySelectorAll('[data-k]').forEach(i=>{i.value=r[i.dataset.k]||'';if(i.tagName==='TEXTAREA'&&typeof addMic==='function')try{addMic(i)}catch(e){}});
  const close=()=>w.remove();w.onclick=e=>{if(e.target===w)close()};w.querySelector('#rqX').onclick=close;
  w.querySelector('#rqOk').onclick=()=>{const a=regs(),x=a.find(y=>y.id===id);if(!x)return close();w.querySelectorAll('[data-k]').forEach(i=>{x[i.dataset.k]=i.value.trim()});
    saveRegs(a);close();drawRegInfo();toast('常連さんの情報を保存しました')}}

/* ---------- ボタンの言葉そのものを直す：編集の画面の各行に「✏️ 直す」（今までの「言葉を押すと直せる」は分かりにくかった） ---------- */
{const _oe2=openKwEditor;openKwEditor=function(){_oe2.apply(this,arguments);const sh=[...document.querySelectorAll('.sheet-bg .sheet')].pop(),L=sh&&sh.querySelector('#keList');if(!L)return;
  const put=()=>L.querySelectorAll('.ke-row').forEach(r=>{if(r.querySelector('.ke-ren'))return;const lab=r.querySelector('.ke-lab');if(!lab)return;
    const b=document.createElement('button');b.type='button';b.className='ke-btn ke-ren';b.textContent='✏️ 直す';b.onclick=()=>lab.click();lab.after(b)});
  put();new MutationObserver(put).observe(L,{childList:true});
  const h=sh.querySelector('.hint');if(h)h.textContent=h.textContent.replace('言葉を押すと名前を変えられます','「✏️ 直す」で言葉を変えられます')}}

/* ---------- メニューの名前を短く（日報の行・Uber Eats）。ひつまぶし→ひつま など。設定の「メニューの短い名前」で直せる ---------- */
const MENU_SHORT=[['ひつまぶし','ひつま'],['宮崎直送マンゴージュース','マンゴージュース'],['イチローズモルト','イチローズ'],['あらごし梅酒','梅酒'],['凍頂烏龍茶','烏龍茶']];
if(typeof SHARED_KEYS!=='undefined')['nippov2_menushort','nippov2_menushort_list'].forEach(k=>{if(!SHARED_KEYS.includes(k))SHARED_KEYS.push(k)});
function menuShort(s){s=String(s||'').replace(/[\uFF61-\uFF9F]+/g,m=>m.normalize('NFKC')).replace(/※/g,'').trim(); // 半角カナだけ全角に
  const L=kwListRaw(MENU_SHORT,'nippov2_menushort').filter(d=>d[0]&&d[1]!==d[0]).sort((a,b)=>b[0].length-a[0].length);
  for(const [a,b] of L)s=s.split(a).join(b);return s.replace(/(うな重|ひつま|ひつまぶし)\s+(特上|上|並)/g,'$1$2')}
{const _so=shortOrd;shortOrd=function(c){const t=_so.apply(this,arguments);if(!t)return t;
  return t.split('・').map(x=>menuShort(x)).filter(x=>x&&!/^\d+円(×\d+)?$/.test(x)).join('・')}}
(()=>{const pg=$('p-set');if(!pg)return;const g=document.createElement('div');g.className='card';
  g.innerHTML='<h2>メニューの短い名前<span class="sub">日報の（ ）の中のメニューを短くします。例：ひつまぶし → ひつま</span></h2><button type="button" class="small-btn" id="msEdit">✏️ 短い名前を直す・足す</button>';
  const h=pg.querySelector('.pagehead');(h||pg.firstChild).after(g);
  $('msEdit').onclick=()=>{openKwEditor('メニューの短い名前',MENU_SHORT,'nippov2_menushort',()=>{});
    const sh=[...document.querySelectorAll('.sheet-bg .sheet')].pop();if(!sh)return;const ka=sh.querySelector('.kw-auto');if(ka)ka.remove();
    const hi=sh.querySelector('.hint');if(hi)hi.textContent='左が元の名前、下の小さい字が日報での短い名前です。「✏️ 直す」で元の名前→短い名前の順に変えられます。足すときは、元の名前を入れてから「✏️ 直す」で短い名前を入れます';}})();

/* ---------- お断り：組数・人数・理由（記録の画面の Uber Eats の下）。あった日だけ日報に「▼お断り」 ----------
   持ち方：R.refuse={id:{t:'20:10',n:2,why:'満席',memo:'',_del}}（予約・Uber Eatsと同じ1件ずつの形。2台で入れても消えない） */
const REF_WHY=['満席','完売','閉店間際','大人数','待てない'];
if(typeof SHARED_KEYS!=='undefined')['nippov2_refwhy','nippov2_refwhy_list'].forEach(k=>{if(!SHARED_KEYS.includes(k))SHARED_KEYS.push(k)});
const refAll=()=>R.refuse||{};
const refArr=()=>Object.entries(refAll()).filter(([,v])=>v&&!v._del).map(([id,v])=>Object.assign({},v,{id})).sort((a,b)=>bizT(a.t||'').localeCompare(bizT(b.t||'')));
function refPut(id,v){R.refuse=Object.assign({},refAll(),{[id]:v});save();drawRefuse()}
function drawRefuse(){let c=$('refCard');const after=$('uberCard')||$('slipCard');if(!after)return;
  if(!c){c=document.createElement('div');c.className='card rsv-card ref-card';c.id='refCard';
    c.innerHTML='<h2>お断り <span class="sub" id="refCnt"></span><span class="r"><button class="link" id="refAdd">＋お断りを足す</button></span></h2><div id="refList"></div>';
    after.after(c);$('refAdd').onclick=()=>refEdit(null)}else if(c.previousElementSibling!==after)after.after(c);
  const a=refArr(),L=$('refList'),n=a.reduce((s,v)=>s+(+v.n||0),0);$('refCnt').textContent=a.length?`${a.length}組${n?n+'名':''}`:'';
  if(!a.length){L.innerHTML='<div class="hint rsv-empty">満席などでお断りしたら「＋お断りを足す」で入れます（あった日だけ日報に出ます）</div>';return}
  L.innerHTML='';a.forEach(v=>{const d=document.createElement('button');d.type='button';d.className='rsv-row';
    d.innerHTML=`<b class="rt">${esc(v.t||'—')}</b><span class="rn">${esc((v.n?v.n+'名':'人数不明')+(v.why?'・'+v.why:''))}<small>${esc(v.memo||'')}</small></span>`;d.onclick=()=>refEdit(v.id);L.appendChild(d)})}
function refEdit(id){const v=id?Object.assign({},refAll()[id]):{t:new Date().toTimeString().slice(0,5),n:0,why:'',memo:''};let why=v.why||'',n=+v.n||0;
  const w=rsvModal(`<div class="fa-q">${id?'お断りを直す':'お断りを足す'}</div>
    <label class="rsv-l">時刻<input id="rfT" type="time" value="${esc(v.t||'')}"></label>
    <div class="rsv-l">人数</div><div class="chips" id="rfN"></div>
    <div class="rsv-l">理由</div><div class="chips" id="rfW"></div>
    <label class="rsv-l">メモ（任意）<input id="rfM" type="text" value="${esc(v.memo||'')}" placeholder="例：20時から満席、30分待ちと伝えたら帰られた"></label>
    <div class="rsv-btns">${id?'<button type="button" class="rsv-del" id="rfDel">消す</button>':''}<button type="button" class="rsv-cancel" id="rfX">閉じる</button><button type="button" class="rsv-ok" id="rfOk">保存</button></div>`);
  const drawN=()=>{const b=w.querySelector('#rfN');b.innerHTML='';[1,2,3,4,5,6].forEach(k=>{const x=document.createElement('button');x.type='button';x.className='chip'+(n===k?' on':'');x.textContent=k+'名';x.onclick=()=>{n=n===k?0:k;drawN()};b.appendChild(x)});
    const o=document.createElement('button');o.type='button';o.className='chip'+(n>6?' on':'');o.textContent=n>6?n+'名':'7名以上';o.onclick=()=>{const m=parseInt((prompt('人数',n>6?n:7)||'').replace(/[^\d]/g,''));if(m>0){n=m;drawN()}};b.appendChild(o)};
  const drawW=()=>{const b=w.querySelector('#rfW');b.innerHTML='';kwList(REF_WHY,'nippov2_refwhy').forEach(([k])=>{const x=document.createElement('button');x.type='button';x.className='chip'+(why===k?' on':'');x.textContent=k;x.onclick=()=>{why=why===k?'':k;drawW()};b.appendChild(x)});
    kwTail(b,REF_WHY,'nippov2_refwhy','お断りの理由',drawW)};
  drawN();drawW();
  w.querySelector('#rfX').onclick=()=>w.remove();
  if(id)w.querySelector('#rfDel').onclick=()=>{if(!confirm('このお断りを消しますか？'))return;refPut(id,Object.assign({},refAll()[id],{_del:true}));w.remove()};
  w.querySelector('#rfOk').onclick=()=>{const x=Object.assign({},id?refAll()[id]:{},{t:w.querySelector('#rfT').value,n,why,memo:w.querySelector('#rfM').value.trim()});
    ['why','memo'].forEach(k=>{if(!x[k])delete x[k]});if(!x.n)delete x.n;refPut(id||('rf'+Date.now().toString(36)+Math.random().toString(36).slice(2,6)),x);w.remove();toast('お断りを記録しました')}}
// 日報：▼ご予約（なければ▼来店経緯）のすぐ下に
{const _rtF=reportText;reportText=function(){let t=_rtF.apply(this,arguments);try{let a=refArr();const sl=typeof repSlots==='function'?repSlots():null;if(sl)a=a.filter(v=>!v.t||inSl(v.t,sl));if(!a.length)return t;
  const n=a.reduce((s,v)=>s+(+v.n||0),0),ws={};a.forEach(v=>{const k=v.why||'理由なし';ws[k]=(ws[k]||0)+1});
  const L=[`▼お断り：${a.length}組${n?n+'名':''}`,'　'+Object.keys(ws).sort((x,y)=>ws[y]-ws[x]).map(k=>k+ws[k]+'組').join('・')].concat(a.map(v=>'・'+[shortTime(v.t).trim(),v.n?v.n+'名':'',v.why||''].filter(Boolean).join(' ')+(v.memo?'　'+v.memo:'')));
  let i=t.indexOf('▼ご予約');if(i<0)i=t.indexOf('▼来店経緯');const j=i<0?-1:t.indexOf('\n＝',i);if(j<0)return t+'\n＝＝＝＝＝＝＝＝＝＝＝＝＝\n'+L.join('\n');
  return t.slice(0,j)+'\n＝＝＝＝＝＝＝＝＝＝＝＝＝\n'+L.join('\n')+t.slice(j)}catch(e){return t}}}
{const _rc=renderCustomers;renderCustomers=function(){const r=_rc.apply(this,arguments);try{drawRefuse()}catch(e){}return r}}
{const _go=go;go=function(p){const r=_go.apply(this,arguments);if(p==='form')try{drawRefuse()}catch(e){}return r}}
{const _ld=load;load=function(){const r=_ld.apply(this,arguments);try{drawRefuse()}catch(e){}return r}}
setTimeout(()=>{try{drawRefuse()}catch(e){}},0);

/* ---------- お子さん：レジの人数とは別に、お子さんの人数を入れて客数に足す ----------
   記録：c.kids（人数）。年代の下に「お子さん」のボタン。日報：その組の行「男女2名＋お子さん1名」、③の人数（本日・時間帯）に足す */
let qKids=0;
function drawKids(){const ag=$('ageSec');if(!ag)return;let r=$('kidsRow');
  if(!r){const w=document.createElement('div');w.id='kidsBox';w.innerHTML='<div class="kids-l">お子さん<small>レジの人数に入っていないお子さんがいたら押す（人数に足します）</small></div><div class="chips" id="kidsRow"></div>';ag.appendChild(w);r=$('kidsRow')}
  r.innerHTML='';[1,2,3,4].forEach(k=>{const b=document.createElement('button');b.type='button';b.className='chip'+(qKids===k?' on':'');b.textContent=k+'名';
    b.onclick=()=>{qKids=qKids===k?0:k;drawKids();try{if(typeof drawPreview==='function')drawPreview()}catch(e){}};r.appendChild(b)})}
{const _rp=resetPanel;resetPanel=function(){qKids=0;return _rp.apply(this,arguments)}}
{const _od=openDeep;openDeep=function(orderId,custId){const r=_od.apply(this,arguments);try{const c=custId!=null&&R.customers.find(x=>x.id===custId);qKids=c&&+c.kids||0;drawKids()}catch(e){}return r}}
{const _dr=doRecord;doRecord=function(){const k=qKids,eid=editId,ids=R.customers.map(c=>c.id);const r=_dr.apply(this,arguments);
  try{const c=(eid!=null&&R.customers.find(x=>x.id===eid))||R.customers.find(x=>!ids.includes(x.id));if(c&&(k||c.kids)){if(k)c.kids=k;else delete c.kids;save();try{renderCustomers()}catch(e){}}}catch(e){}return r}}
{const _sw=shortWho;shortWho=function(c){const t=_sw.apply(this,arguments);return c&&+c.kids>0?t.replace(/(\d+名)/,`$1＋お子さん${+c.kids}名`):t}}
{const _rtK=reportText;reportText=function(){let t=_rtK.apply(this,arguments);try{const cs=R.customers.filter(c=>+c.kids>0);if(!cs.length)return t;
  const all=cs.reduce((s,c)=>s+(+c.kids),0),bn=ubBands(),by={};cs.forEach(c=>{const k=ubBand(c.time);by[k]=(by[k]||0)+(+c.kids)});
  const m=t.match(/^③ [^\n]*(?:\n　 [^\n]*)*/m);if(!m)return t;
  const add=(l,n)=>l.replace(/(\d+組)(\d+)人/,(x,g,p)=>g+(+p+n)+'人');
  const out=m[0].split('\n').map((l,i)=>{if(i===0)return add(l,all);const x=l.match(/^　 (.+?)[　 ]*：/);const k=x?bn.indexOf(x[1]):-1;
    if(x&&x[1].startsWith('本日'))return add(l,all);return k>=0&&by[k]?add(l,by[k]):l});
  t=t.replace(m[0],out.join('\n'));
  return t.replace(/^(③ [^\n]*人)/m,`$1（うちお子さん${all}名）`)}catch(e){return t}}}
{const _sc=sheetCust;sheetCust=function(){const c=_sc.apply(this,arguments);if(c&&qKids)c.kids=qKids;return c}}
