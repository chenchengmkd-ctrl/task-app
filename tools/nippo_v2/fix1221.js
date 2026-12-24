/* ===== 12/21 の直し（まとめ） =====
   ・自分の入った時間帯ではない伝票（昼など、別の人が入っている時間帯）は、伝票の一覧に出さない（「表示」で出せる）
   ・上の日付・履歴に曜日
   ・どなたと一緒「家族」のとき：親子・兄弟姉妹・三世代・親戚（日報では「家族（親子）と」）
   ・「日報を見る」を、記録の画面の左下にも（上は押しにくい）
   ・天気の横に気温（その日の六本木の気温を自動で入れる。手で直せる）。日報は「天気：晴（12℃）」 */

// ---- 自分の時間帯ではない伝票を隠す ----
var slipFilt=false,slipOthers=false;
{const _ua=unassigned;unassigned=function(){const a=_ua.apply(this,arguments);if(!slipFilt||slipOthers)return a;const sl=typeof repSlots==='function'?repSlots():null;
  return sl?a.filter(o=>inSl(o.time||o.in,sl)):a}}
{const _rs=renderSlips;renderSlips=function(){slipFilt=true;let r;try{r=_rs.apply(this,arguments)}finally{slipFilt=false}
  try{const sl=typeof repSlots==='function'?repSlots():null,L=$('slipList');let t=$('slipOther');if(t)t.remove();
    if(sl&&L&&SQ&&editId==null){slipFilt=true;let mine;try{const k=slipOthers;slipOthers=false;mine=unassigned().length;slipOthers=k}finally{slipFilt=false}
      const all=unassigned().length,hid=all-mine;
      if(hid>0){t=document.createElement('button');t.type='button';t.id='slipOther';t.className='link slip-other';
        const nm=SLOTS.map((s,i)=>i).filter(i=>!sl.includes(i)).map(i=>SLOTS[i][0]).join('・');
        t.textContent=slipOthers?`${nm}の伝票を隠す`:`${nm}の伝票 ${hid}件（ほかの方の時間帯）を表示`;
        t.onclick=()=>{slipOthers=!slipOthers;renderSlips()};L.after(t)}}}catch(e){}
  return r}}

// ---- 曜日 ----
const wdOf=d=>'日月火水木金土'[new Date(d+'T00:00').getDay()];
const mdw=d=>d?md(d)+'（'+wdOf(d)+'）':'';
{const _ra=renderAll;renderAll=function(){const r=_ra.apply(this,arguments);try{$('hDate').textContent=mdw(R.date)}catch(e){}return r}}
try{$("hDate").textContent=mdw(R.date)}catch(e){}
{const _rh=renderHist;renderHist=function(){const r=_rh.apply(this,arguments);
  try{document.querySelectorAll('#histList .h-item .d>b').forEach(b=>{const m=b.textContent.match(/^(\d{4})\/(\d{2})\/(\d{2})$/);if(m)b.textContent=`${m[1]}/${m[2]}/${m[3]}（${wdOf(m[1]+'-'+m[2]+'-'+m[3])}）`})}catch(e){}return r}}

// ---- 家族の内訳 ----
var dWSub='';const FAM=['親子','兄弟・姉妹','三世代','親戚'];
function drawWSub(){const w=$('nvWith');if(!w)return;let s=$('nvWithSub');
  if(!s){s=document.createElement('div');s.id='nvWithSub';s.className='scroll-row wsub-row';w.after(s)}
  if(dWith!=='家族'){dWSub='';s.style.display='none';s.innerHTML='';return}
  s.style.display='';s.innerHTML='<span class="wsub-l">どんな家族？</span>';
  FAM.forEach(k=>{const b=document.createElement('button');b.type='button';b.className='chip'+(dWSub===k?' on':'');b.textContent=k;b.onclick=()=>{dWSub=dWSub===k?'':k;drawWSub();if(typeof drawRegTx==='function')try{drawRegTx()}catch(e){}};s.appendChild(b)})}
{const _dn=drawNew;drawNew=function(){const r=_dn.apply(this,arguments);try{drawWSub()}catch(e){}return r}}
{const _rp=resetPanel;resetPanel=function(){_rp.apply(this,arguments);dWSub=''}}
{const _od=openDeep;openDeep=function(orderId,custId){const r=_od.apply(this,arguments);const c=custId!=null?R.customers.find(x=>x.id===custId):null;dWSub=c&&c.withSub||'';try{drawWSub()}catch(e){}return r}}
{const _dr=doRecord;doRecord=function(){const ws=dWith==='家族'?dWSub:'',ids=qSqs.slice(),eid=editId;const r=_dr.apply(this,arguments);
  const c=(eid!=null&&R.customers.find(x=>x.id===eid))||R.customers.find(x=>ids.length&&(x.sqIds||[]).length===ids.length&&ids.every(i=>(x.sqIds||[]).includes(i)))||R.customers[0];
  if(c&&(ws||c.withSub)){if(ws&&c.with==='家族')c.withSub=ws;else delete c.withSub;save();if(typeof renderCustomers==='function')renderCustomers()}return r}}

// ---- 「日報を見る」を左下にも ----
(()=>{const f=document.createElement('button');f.id='peekFab';f.className='to-end-fab to-form-fab peek-fab';f.setAttribute('aria-label','日報を見る');
  f.innerHTML='<svg viewBox="0 0 24 24"><path d="M6.5 3.5h7.5L18.5 8v12.5h-12z"/><path d="M14 3.5V8h4.5"/><path d="M9.5 12.5h5M9.5 16h5"/></svg>日報';
  f.onclick=()=>{const b=$('peekBtn');if(b)b.click()};document.body.appendChild(f);
  const upd=()=>{const a=document.activeElement,typing=a&&/^(TEXTAREA|INPUT|SELECT)$/.test(a.tagName);
    const show=(page==='form'||page==='end')&&R.started&&!!$('peekBtn')&&!typing&&!($('deep')&&$('deep').classList.contains('on'))&&!(typeof sending!=='undefined'&&sending)&&!document.querySelector('.sheet-bg,#peSheet,#newBuildLock,.free-ask,#memoSheet');
    if(show&&page==='end'){const g=$('toFormFab'),r=g&&g.classList.contains('show')?g.getBoundingClientRect():null;f.style.bottom=r&&r.height?Math.round(innerHeight-r.top+10)+'px':''}else f.style.bottom='';
    f.classList.toggle('show',show);document.body.classList.toggle('peek-fab-on',show)};
  {const _go=go;go=function(){const r=_go.apply(this,arguments);upd();return r}}
  addEventListener('focusin',upd);addEventListener('focusout',()=>setTimeout(upd,50));setInterval(upd,300);upd()})();

// ---- 気温 ----
const TEMP_AT=[35.6628,139.7314]; // 六本木
function tempBox(){const w=$('weather');if(!w)return;let b=$('tempBox');
  if(!b){b=document.createElement('div');b.id='tempBox';b.className='temp-box';
    b.innerHTML='<label>気温<input id="tempIn" type="text" inputmode="numeric" placeholder="—"><span>℃</span></label><button type="button" class="link" id="tempGet">今の気温を入れる</button><small id="tempNote"></small>';
    w.after(b);$('tempIn').oninput=e=>{const v=e.target.value.replace(/[^\d\-.]/g,'');R.temp=v===''?'':String(Math.round(+v));R.tempAuto=false;save();if(typeof renderSummary==='function')renderSummary()};
    $('tempGet').onclick=()=>tempFetch(true)}
  if(document.activeElement!==$('tempIn'))$('tempIn').value=R.temp!=null&&R.temp!==''?R.temp:'';
  $('tempNote').textContent=R.temp!==''&&R.temp!=null&&R.tempAuto?'（自動で入れました）':''}
let tempBusy=false;
async function tempFetch(manual){if(tempBusy)return;if(!manual&&(R.temp!==''&&R.temp!=null||R.date!==todayStr()))return;tempBusy=true;
  try{const u=`https://api.open-meteo.com/v1/forecast?latitude=${TEMP_AT[0]}&longitude=${TEMP_AT[1]}&current=temperature_2m&timezone=Asia%2FTokyo`;
    const ctl=new AbortController(),tm=setTimeout(()=>ctl.abort(),8000);const res=await fetch(u,{signal:ctl.signal});clearTimeout(tm);
    const j=await res.json();const t=j&&j.current&&j.current.temperature_2m;if(typeof t!=='number')throw new Error('no data');
    R.temp=String(Math.round(t));R.tempAuto=true;save();tempBox();if(typeof renderSummary==='function')renderSummary();if(manual)toast(`今の気温：${R.temp}℃`)}
  catch(e){if(manual)toast('気温を読めませんでした。手で入れてください')}
  finally{tempBusy=false}}
{const _rw=renderWeather;renderWeather=function(){const r=_rw.apply(this,arguments);try{tempBox();tempFetch(false)}catch(e){}return r}}
// 12/24 genReport（入力から作る文）の中で足す。前は手で直した文のあとに足していたので、直したあとに気温を変えても古い気温のままだった
{const _rtT=genReport;genReport=function(){const t=_rtT.apply(this,arguments);if(R.temp===''||R.temp==null)return t;
  return t.replace(/^天気：(.*)$/m,(m,w)=>/\d+\s*(℃|°C)/.test(w)?m:`天気：${w}${w?'（':''}${R.temp}℃${w?'）':''}`)}} // 12/22 すでに気温が入っている行には足さない（二重に出ていた）
