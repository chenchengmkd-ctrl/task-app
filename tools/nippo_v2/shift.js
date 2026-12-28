/* ===== 入った時間帯で日報を作る（2026-12-16） =====
   ① 開始で「入った時間帯」（昼・夜・深夜）を選ぶ。全部なら今までどおりの【日報】（1日分）。
   一部だけなら【深夜日報】【夜・深夜日報】のように、その時間帯の売上・客数・組（来店経緯・営業報告・インバウンド）だけで作り、
   本日の合計を「└本日売上」「└本日客数」で添える（アームズが本日の数として読めるように、この言葉にしている）。
   時間帯の分け方は SLOTS（入店の時刻）。選んだ時間帯は R.slots（SLOTS の番号の並び）。全部のときは持たない。
   この端末で前に選んだ時間帯を、次の日の始めに使う（nippov2_slots_last） */
if(typeof SLOTS!=='undefined'&&SLOTS&&SLOTS.length>1){
const SL_N=SLOTS.length;
const slotOfT=t=>{const b=bizT(t||'');if(!b)return -1;let k=0;for(let i=SL_N-1;i>=0;i--)if(b>=SLOTS[i][1]){k=i;break}return k};
const normSl=s=>Array.isArray(s)?[...new Set(s.filter(i=>i>=0&&i<SL_N))].sort():null;
window.repSlots=()=>{const s=normSl(R.slots);return s&&s.length&&s.length<SL_N?s:null};
const inSl=window.inSl=(t,sl)=>{const k=slotOfT(t);return k<0||sl.includes(k)};
const slName=sl=>sl.map(i=>SLOTS[i][0]).join('・');
const regOrders=()=>{const sq=SQ&&SQ.date===R.date?SQ:(typeof csvStore==='function'?csvStore()[R.date]:null);const os=sq&&sq.orders||null;if(!os)return os;return freeOrders(os)}; // 無償のご招待の伝票は金額0で数える（free.js）
// 日報の文
// 客数はレジの人数に合わせる（12/17）。1日分の【日報】の③もレジの合計客数。レジを読めていない日は記録した組の人数
// 実績の内訳（12/18）：ランチ／ディナー／21時以降 の売上・客数・組数。組数はレジの伝票の数（まとめて1組にした伝票は1組）
const BAND=SLOTS.map(s=>s[0]==='昼'?'ランチ':s[0]==='夜'?'ディナー':s[0]==='深夜'?(+s[1].slice(0,2))+'時以降':s[0]);
function bandRows(os,custs,show){const own={};custs.forEach(c=>(c.sqIds||[]).forEach(id=>{own[id]=c.id}));
  const rows=SLOTS.map((_,i)=>({i,name:BAND[i],y:0,n:0,g:0,has:false})),first={};
  os.forEach(o=>{let k=slotOfT(o.time);if(k<0)k=show?show[0]:0;const r=rows[k],key=own[o.id]||o.id;r.y+=+o.total||0;r.n+=+o.guests||0;r.has=true;
    if(!(key in first)||k<first[key])first[key]=k}); // 伝票をまとめた組は、早いほうの時間帯で1組
  Object.values(first).forEach(k=>{rows[k].g++});return rows}
const grpAll=(os,custs)=>{const own={};custs.forEach(c=>(c.sqIds||[]).forEach(id=>{own[id]=c.id}));return new Set(os.map(o=>own[o.id]||o.id)).size};
// 実績の行をそろえる（12/19）：内訳の行は「全角の空白＋半角の空白」で始める（「① 」と同じ幅。「└」は端末によって幅が変わるのでやめた）。名前は全角4文字ぶんにそろえて、「：」と数字の始まりを縦にそろえる
const txtW=t=>{let n=0;for(const ch of String(t))n+=/[ -~｡-ﾟ]/.test(ch)?0.5:1;return n};
const padW=(t,w)=>t+'　'.repeat(Math.max(0,Math.round((w||4)-txtW(t))));
const subL=(name,v,w)=>`\n　 ${padW(name,w)}：${v}`;
function bandText(t,os,custs,show,hasG,label){const rows=bandRows(os,custs,show).filter(r=>(show&&show.includes(r.i))||r.has),ng=grpAll(os,custs),dn=os.reduce((a,o)=>a+(+o.guests||0),0);
  const many=rows.length>1;
  if(many)t=t.replace(/^① 本日売上：(.*)$/m,(m,v)=>`① 本日売上：${v}`+rows.map(r=>subL(r.name,yen(r.y))).join(''));
  return t.replace(/^③ 客数：.*$/m,`③ ${label}：${ng}組`+(hasG?`${dn}人`:'')+(many?rows.map(r=>subL(r.name,`${r.g}組`+(hasG?`${r.n}人`:''))).join(''):''))} // 組数が先・人数が後、間の「・」はなし（12/19）
// 日報の文
// 客数はレジの人数に合わせる（12/17）。1日分の【日報】の③もレジの合計客数。レジを読めていない日は記録した組の人数
{const _rt5=reportText;reportText=function(){const sl=repSlots();
  if(!sl){const t=_rt5.apply(this,arguments),os=regOrders();
    if(!(os&&os.length))return t.replace(/^③ 客数：(.*人)$/m,`③ 本日客数：${R.customers.length}組$1`);
    const hasG=os.some(o=>+o.guests);
    const u=bandText(t,os,R.customers,null,hasG,'本日客数'); // 1日分は、お客さんがいた時間帯だけ出す
    return hasG?u:u.replace(/^③ 本日客数：(\d+組)/m,(m,g)=>`③ 本日客数：${g}${guestTotal()}人`)}
  const all=R.customers;let t,recN;
  R.customers=all.filter(c=>inSl(c.time,sl));
  try{recN=guestTotal();t=_rt5.apply(this,arguments)}finally{R.customers=all}
  const lb=slName(sl),os=regOrders(),mine=os?os.filter(o=>inSl(o.time,sl)):null;
  const sy=mine?mine.reduce((a,o)=>a+(+o.total||0),0):null;
  const hasG=os&&os.some(o=>+o.guests);
  const sn=hasG?mine.reduce((a,o)=>a+(+o.guests||0),0):recN,dn=hasG?os.reduce((a,o)=>a+(+o.guests||0),0):all.reduce((a,c)=>a+(+c.n||0),0);
  t=t.replace('【日報】',`【${lb}日報】`);
  if(os&&os.length){ // 12/22 深夜だけ・夜だけでも同じ形に（前は「① 深夜売上」が一番上で内訳なし）。夜・深夜など2つ以上：本日を一番上に、その下に ランチ／ディナー／21時以降（12/18。前は「21時まで／21時以降」）
    t=bandText(t,os,all,sl,hasG,'本日客数');if(!hasG)t=t.replace(/^③ 本日客数：(\d+組)/m,(m,g)=>`③ 本日客数：${g}${dn}人`);
  }else{
  const lw=Math.max(4,txtW(lb+'売上'));const sg=os?grpAll(mine,all):R.customers.filter(c=>inSl(c.time,sl)).length,dg=os?grpAll(os,all):all.length;
  t=t.replace(/^① 本日売上：(.*)$/m,(m,v)=>`① ${padW(lb+'売上')}：${sy==null?'（レジを読めていません）':yen(sy)}`+subL('本日売上',v,lw));
  t=t.replace(/^③ 客数：.*$/m,`③ ${padW(lb+'客数')}：${sg}組${sn}人`+subL('本日客数',`${dg}組${dn}人`,lw));}
  return t}}
// ① 開始：入った時間帯を選ぶ
(()=>{const w=$('weather');if(!w)return;
  const lab=document.createElement('div');lab.className='q-label';lab.style.marginTop='18px';lab.innerHTML='入った時間帯<span class="req">必須</span>（複数選べます）';
  const box=document.createElement('div');box.className='chips';box.id='slotSel';
  const hint=document.createElement('div');hint.className='hint';hint.id='slotHint';hint.style.marginTop='6px';
  w.after(lab,box,hint)})();
/* 時間（2026-12-16）：日報の題の横に「21:00〜3:00」のように出す。R.hours={from,to}。
   時間は選ばない（12/16 入力欄を消した）。時間帯の組み合わせで下の決まった時間を出す */
const H_START=['11:00','17:00','21:00'],H_END=['16:00','21:00','03:00']; // 深夜は21時から（12/17）
const H_FIXED={'2':['21:00','03:00'],'1,2':['17:00','03:00'],'1':['17:00','21:00'],'0,1,2':['11:00','21:00']};
const hKey=()=>slotsNow().join(',');
function hDefault(){const k=hKey();if(H_FIXED[k])return {from:H_FIXED[k][0],to:H_FIXED[k][1]};
  const c=slotsNow();return {from:H_START[c[0]]||'',to:H_END[c[c.length-1]]||''}}
const hFmt=t=>(t||'').replace(/^0(\d)/,'$1');
const hText=()=>{const h=R.hours;return h&&h.from&&h.to?`${hFmt(h.from)}〜${hFmt(h.to)}`:''};
// 日報の題の横に時間（1日分の【日報】にも）
{const _rt6=reportText;reportText=function(){const t=_rt6.apply(this,arguments),h=hText();return h?t.replace(/^(【[^】\n]*日報】)/,'$1'+h):t}}
const slotsNow=()=>normSl(R.slots)||SLOTS.map((_,i)=>i);
let slPickD='';const slPicked=()=>!!R.started||slPickD===R.date;
function renderSlotSel(){const box=$('slotSel');if(!box)return;
  // 12/28 入った時間帯は必須：はじめる前は何も選んでいない状態から、毎回自分で選ぶ（前の日の選び方を引き継がない）
  const pick=slPicked(),cur=pick?slotsNow():[];box.innerHTML='';
  SLOTS.forEach(([nm,st],i)=>{const b=document.createElement('button');b.className='chip'+(cur.includes(i)?' on':'');
    const end=i+1<SL_N?SLOTS[i+1][1]:'';b.innerHTML=`${nm}<small style="opacity:.7;margin-left:4px">${i===0?'〜'+end:st+'〜'}</small>`;
    b.onclick=()=>{let s=pick?slotsNow():[];s=s.includes(i)?s.filter(x=>x!==i):s.concat(i);if(!s.length){toast('1つは選んでください');return}
      s=normSl(s);slPickD=R.date;R.slots=s.length<SL_N?s:null;ls.set('nippov2_slots_last',s);R.hours=hDefault();if(R.started)save();renderSlotSel();try{updBegin()}catch(e){}if(typeof renderFlow==='function')renderFlow()};
    box.appendChild(b)});
  const sl=repSlots(),h=$('slotHint');
  if(!R.sent){const d=hDefault();if(!R.hours||R.hours.from!==d.from||R.hours.to!==d.to){R.hours=d;if(R.started)save()}}
  if(h&&!pick){h.textContent='入った時間帯を選んでください（昼・夜・深夜。通しのときは全部）';return}
  if(h)h.textContent=sl?`日報は【${slName(sl)}日報】${hText()}になります（${slName(sl)}の売上・客数・組だけ。本日の合計も添えます）`:`日報は【日報】${hText()}（1日分）になります`;
}
{const _rs=renderStart;renderStart=function(){_rs.apply(this,arguments);renderSlotSel()}}
// 開始したとき、選んでいた時間帯を日報に残す
{const _ub=updBegin;updBegin=function(){const r=_ub.apply(this,arguments);try{if(R.who&&R.weather&&!slPicked()){const b=$('btnBegin');b.classList.add('off');b.textContent='入った時間帯を選んでください'}}catch(e){}return r}}
{const bb=$('btnBegin'),_oc=bb.onclick;bb.onclick=function(e){if(R.who&&R.weather&&!slPicked()){toast('入った時間帯を選んでください');try{$('slotSel').scrollIntoView({block:'center',behavior:'smooth'})}catch(e){}return}const r=_oc.apply(this,arguments);if(R.started&&R.slots!=null)save();return r}}
// 上の流れの「① 開始」に時間帯も出す
{const _rf=renderFlow;renderFlow=function(){_rf.apply(this,arguments);const sl=repSlots(),e=$('flStart');if(sl&&e&&R.started)e.textContent+='・'+slName(sl)}}
// 締めの画面：今の日報の形を出す（押すと ① 開始 で変えられる）
(()=>{const ck=$('chkCard');if(!ck)return;const d=document.createElement('div');d.id='slotNote';d.className='hint slot-note';ck.before(d)})();
function drawSlotNote(){const d=$('slotNote');if(!d)return;const sl=repSlots();
  d.innerHTML=sl?`この日報は【${slName(sl)}日報】です（${slName(sl)}の分だけ）。<button class="link" id="slotChg">時間帯を変える</button>`:'';
  d.style.display=sl?'':'none';const b=$('slotChg');if(b)b.onclick=()=>go('start')}
{const _go3=go;go=function(p){const r=_go3.apply(this,arguments);if(p==='end')drawSlotNote();return r}}
renderSlotSel(); // 読み込んだ時点で開始の画面が出ていることがあるので、ここでも描く
}
