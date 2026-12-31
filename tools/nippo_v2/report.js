/* ===== 日報の「営業報告」を、種類ごとにまとめて並べる =====
   【新規】の中は知ったきっかけごと（組の多い順、「聞けなかった」は最後）、次に【リピーター】【新規＋リピーター】【出前】
   それぞれの中は時間の早い順。設定「営業報告の並び」で、前の「時間順（1組ずつ）」にも戻せる（お店の全部の端末で同じ） */
const repSort=()=>ls.get('nippov2_repsort','group')==='time'?'time':'group';
if(typeof SHARED_KEYS!=='undefined'&&!SHARED_KEYS.includes('nippov2_repsort'))SHARED_KEYS.push('nippov2_repsort');
function repKind(c){const ks=Object.keys(c.srcs||(c.src?{[c.src]:1}:{}));
  if(ks.length===1&&ks[0]==='出前')return 'del';if(ks.length&&ks.every(k=>k==='リピーター'))return 'rep';if(ks.includes('リピーター'))return 'mix';return 'new'}
const grpHead=(t,cs)=>`【${t} ${cs.length}組${cs.reduce((a,c)=>a+(+c.n||1),0)}名】`;
// 日報の文では、1組を1行にする（12/19：感想・注文を改行しないで、お客さんの情報の後ろにつなげる。「短い形」のときだけ）
// 記録の一覧・入力画面の「日報ではこう出ます」は、今までどおり repLine の1行目・2行目を別々に使う
function repOut(c,src){const r=repLine(c,src);if(!(typeof repStyle==='function'&&repStyle()==='short')||r.length<2)return r;
  const b=r[1].replace(/^[　\s]+/,'');return [r[0]+(b?(b[0]==='（'?'':'　')+b:'')].concat(r.slice(2))}
function repLine(c,src){let t=custTitle(c).replace(/^[^｜]*｜/,'');
  if(src)t=t.replace(new RegExp('^'+src.replace(/[.*+?^${}()|[\]\\]/g,'\\$&')+'(経由)?(・|$)'),'');
  const o=ordLine(c),body=(TT(c.comment)+(o?`（${o}）`:'')).trim();
  return [`・${c.time?c.time+' ':''}${t}`].concat(body?['　'+body]:[])}
function repSection(){const only=ls.get('nippov2_repmode','all')==='detail';
  const cs=R.customers.filter(c=>!only||(c.comment||'').trim()||c.label||(c.sex||[]).length||(c.age||[]).length||c.regId)
    .slice().sort((a,b)=>bizT(a.time||'').localeCompare(bizT(b.time||'')));
  const out=[],by=k=>cs.filter(c=>repKind(c)===k);
  const nw=by('new');if(nw.length){out.push('',grpHead('新規',nw));const g={};nw.forEach(c=>{const s=mainSrc(c.srcs||{[c.src]:1})||c.src||SRC_UNKNOWN;(g[s]=g[s]||[]).push(c)});
    Object.keys(g).sort((a,b)=>(a===SRC_UNKNOWN)-(b===SRC_UNKNOWN)||g[b].length-g[a].length).forEach(s=>{out.push(`〈${s}　${g[s].length}組〉`);g[s].forEach(c=>out.push(...repOut(c,s)))})}
  [['rep','リピーター'],['mix','新規＋リピーター'],['del','出前']].forEach(([k,t])=>{const a=by(k);if(!a.length)return;out.push('',grpHead(t,a));a.forEach(c=>out.push(...repOut(c,k==='del'?'出前':'')))});
  return out}
const repSectionR=()=>{const w=inReport;inReport=true;try{return repSection()}finally{inReport=w}};
{const _rt4=reportText;reportText=function(){const t=_rt4.apply(this,arguments);if(repSort()!=='group')return t;
  const h='▼営業報告（お客様の反応）',e='\n\n▼申し送り事項',i=t.indexOf(h),j=t.indexOf(e);if(i<0||j<0)return t;
  return t.slice(0,i+h.length)+repSectionR().join('\n')+t.slice(j)}}
// 設定：営業報告の並び（「営業報告に載せる組」の下）
(()=>{const rm=$('repMode');if(!rm)return;const c=document.createElement('div');c.className='card';
  c.innerHTML='<h2>営業報告の並び<span class="sub">日報の「営業報告」の並べ方（お店の全部の端末で同じになります）</span></h2><div class="chips" id="repSortSel"></div>';rm.closest('.card').after(c)})();
function drawRepSort(){const el=$('repSortSel');if(!el)return;el.innerHTML='';
  [['group','種類ごと（新規はきっかけ別）'],['time','時間順（1組ずつ）']].forEach(([v,t])=>{const b=document.createElement('button');b.className='chip'+(repSort()===v?' on':'');b.textContent=t;
    b.onclick=()=>{ls.set('nippov2_repsort',v);drawRepSort()};el.appendChild(b)})}
drawRepSort();
// ▼来店経緯：人数の前に組数も書く「グーグル：6組13人」（12/19）。1組に2つの経緯があれば、それぞれで1組
{const _rtS=reportText;reportText=function(){const t=_rtS.apply(this,arguments),g={};
  R.customers.forEach(c=>{const ks=c.srcs?Object.keys(c.srcs).filter(k=>+c.srcs[k]>0):c.src?[c.src]:[];ks.forEach(k=>{g[k]=(g[k]||0)+1})});
  const zen=x=>x.replace(/[!-~]/g,ch=>String.fromCharCode(ch.charCodeAt(0)+0xFEE0)).replace(/ /g,'　'),gz={};Object.keys(g).forEach(k=>{gz[zen(k)]=gz[k]=g[k]}); // 12/22 英字は半角のまま出すので、半角の名前でも引く
  return t.replace(/(▼来店経緯\n)((?:[^\n＝▼]*：\d+人\n)+)/,(m,h,b)=>h+b.replace(/^([^\n：]*?)([　 \u2002\u2009\u200a]*)：(\d+)人$/gm,(l,name,pad,n)=>`${name}${pad}：${gz[name]||0}組${n}人`))}}
