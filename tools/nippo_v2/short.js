/* ===== 日報を短く・見やすく（2026-12-18） =====
   LINEで見たときに字のかたまりにならないよう、同じ中身を短い書き方にする。入力したデータは変えない（日報の文を作るときだけ）
   ・1組の1行目：「17時 男女2名／近所／ご夫婦」＝ 時間は何時かだけ、性別＋人数、違う種類の間は「／」、同じ種類の中は「・」
   ・よく使う言葉は短い形に（押すボタンの名前はそのまま）。手で書いた言葉の最後の「です。」は取る
   ・注文の「×1」は書かない（2つ以上のときだけ数を書く）
   ・来店経緯は0人の行を出さず、多い順。インバウンド・口コミは2〜3行にまとめる
   ・AIで整える文も、ていねいな文ではなく短いメモの文にする（サーバーへ style=short を送る）
   設定「日報の書き方」で、いつでも前の形に戻せる（お店の全部の端末で同じ）。
   整えた文は書き方ごとに別に持つ：R.tidy＝いま使う書き方の分、R.tidyAlt＝もう片方の分、R.tidyStyle＝R.tidyの書き方 */
const repStyle=()=>ls.get('nippov2_repstyle','short')==='full'?'full':'short';
if(typeof SHARED_KEYS!=='undefined'&&!SHARED_KEYS.includes('nippov2_repstyle'))SHARED_KEYS.push('nippov2_repstyle');
function tidyFit(){const st=repStyle();if((R.tidyStyle||'full')===st)return;const cur=R.tidy||{};R.tidy=R.tidyAlt||{};R.tidyAlt=cur;R.tidyStyle=st}
{const _ta=tidyAll;tidyAll=function(){tidyFit();return _ta.apply(this,arguments)}}
// 組の言葉は1行で出す（AIが行を分けて返したときは、つなげる）
const oneLine=s=>(s||'').split('\n').map(x=>x.replace(/^[・\-]\s*/,'').trim()).filter(Boolean).map((x,i,a)=>i<a.length-1&&!/[。．！？!?」]$/.test(x)?x+'。':x).join('')
const WHO_SHORT={'近所にお住まい':'近所','近隣の会社':'近隣勤務','仕事でこの辺りに来られる方':'仕事で近く','出張の方':'出張','観光の方':'観光','鰻好きの方':'鰻好き','以前から気になっていた':'前から気になってた'};
function shortLabel(l){let ps=oneLine(TT(l)).split('・').map(s=>s.trim()).filter(Boolean)
    .map(s=>WHO_SHORT[s]||s.replace(/[。．\s]+$/,'').replace(/(方|かた)(です|でした)$/,'方')
      .replace(/^(.{1,8}?丁目)(に|の)?(住んでる|住んでいる|お住まいの?|在住の?)?(方|かた)?$/,'$1在住'));
  if(ps.some(s=>/丁目在住$/.test(s)))ps=ps.filter(s=>s!=='近所');
  return ps.join('・')}
function shortWho(c){const n=+c.n||1,sx=[...new Set(c.sex||[])],ag=[...new Set(c.age||[])];
  return (sx.length>=2?'男女':sx[0]||'')+n+'名'+(ag.length?'（'+ag.join('・')+'）':'')}
function shortCtx(c){const w=normW(c.with),WS={'上司・先輩・取引先':'目上の方','恋人・夫婦':'パートナー','同期・同僚':'同僚'};
  let wt=!w||w==='同伴'||(w==='おひとり'&&(+c.n||1)<=1)?'':w==='おひとり'?w:w==='夫婦'?'ご夫婦':(WS[w]||w).replace(/、/g,'・')+(w==='家族'&&c.withSub?'（'+c.withSub+'）':'')+'と';
  const p=c.purpose?c.purpose+(c.purposeSub?'（'+c.purposeSub+'）':''):'';
  if(p&&c.purpose==='デート'&&/^(恋人|パートナー)と$/.test(wt))wt='';
  return (wt+p)||relText(c)}
function shortOrd(c){const a=MENU.filter(m=>+(c.ord||{})[m]).map(m=>m+(+c.ord[m]>1?'×'+c.ord[m]:''));
  const o=(c.other||'').replace(/[×x]1(?!\d)/g,'').trim(),t=a.concat(o?[o]:[]).join('・');return c.takeout?('TO'+(t?' '+t:'')):t}
const shortTime=t=>t?(+t.slice(0,2))+'時 ':'';
{const _rl=repLine;repLine=function(c,src){if(repStyle()!=='short')return _rl.apply(this,arguments);const s=[],ks=Object.keys(c.srcs||{}),rg=c.regId&&regById(c.regId);
  const v=rsvText(c);if(v)s.push(v); // 予約の組は、予約を一番前に（12/18）
  if(rg)s.push(san(rg.name));
  s.push(shortWho(c));
  if(ks.length>1)s.push(ks.map(k=>k+c.srcs[k]).join('＋'));
  const lb=c.label?shortLabel(c.label):'';if(lb)s.push(lb);
  if(c.country&&!(c.label||'').includes(c.country))s.push(c.country);
  const x=shortCtx(c);if(x)s.push(x);
  const m=c.purpose==='同伴'||c.rel==='同伴'?'':memText(c);
  const o=shortOrd(c),body=(oneLine(TT(c.comment))+(o?`（${o}）`:'')).trim();
  return ['・'+shortTime(c.time)+s.join('／')+(m?'｜内訳：'+m:'')].concat(body?['　'+body]:[])}}
{const _rtS=reportText;reportText=function(){tidyFit();let t=_rtS.apply(this,arguments);if(repStyle()!=='short')return t;
  // 来店経緯：0人の行は出さず、多い順に
  t=t.replace(/(▼来店経緯\n)((?:[^\n＝▼]*[:：]\s*(?:\d+組)?\d+人\n)+)/,(m,h,b)=>{const rows=b.trim().split('\n').map((l,i)=>({l,i,n:+(l.match(/(\d+)人$/)||[0,0])[1]}));
    const z=rows.filter(r=>r.n>0).sort((a,b)=>b.n-a.n||a.i-b.i);return h+(z.length?z.map(r=>r.l).join('\n'):'記録なし')+'\n'});
  // インバウンド：合計と国を2行に
  t=t.replace(/▼インバウンド\nインバウンド合計：([^\n]+)\nご来店：([^\n]+)/,(m,a,b)=>`▼インバウンド：${a}\n${b.replace(/\s+(\d+組)/g,'$1')}`);
  // 口コミ：3行のまま、言葉を短く
  t=t.replace(/依頼できた方：([^\n]+)\n獲得できた方：(\d+)件[^\n]*\n今月の口コミ累計：(\d+)件/,(m,a,g,mg)=>`▼Google口コミ\n依頼：${a}\n獲得：今日${g}件／今月${mg}件`);
  return t}}
// 設定：日報の書き方（「営業報告の並び」の下）。前の形にいつでも戻せる
(()=>{const rs=$('repSortSel');if(!rs)return;const c=document.createElement('div');c.className='card';
  c.innerHTML='<h2>日報の書き方<span class="sub">「短い形」は、LINEで読みやすいように言葉を短くします。「前の形」を押すと、12/17までの書き方に戻ります（お店の全部の端末で同じになります）</span></h2><div class="chips" id="repStyleSel"></div>';rs.closest('.card').after(c)})();
function drawRepStyle(){const el=$('repStyleSel');if(!el)return;el.innerHTML='';
  [['short','短い形'],['full','前の形']].forEach(([v,t])=>{const b=document.createElement('button');b.className='chip'+(repStyle()===v?' on':'');b.textContent=t;
    b.onclick=()=>{ls.set('nippov2_repstyle',v);tidyFit();save();drawRepStyle();toast(v==='short'?'日報を短い形で出します':'日報を前の形で出します')};el.appendChild(b)})}
drawRepStyle();
