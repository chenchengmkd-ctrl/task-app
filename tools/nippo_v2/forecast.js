/* ===== ④ 着地予想（2026-12-17） =====
   今月の売上がこのまま続いたら、月末（最後の営業日）でいくらになるか。
   着地予想 ＝ 累計売上 ÷ 今日までの日数 × 最後の営業日（例：12/17 で累計 ¥170万 → ÷17×28 ＝ ¥280万）
   最後の営業日は月ごとに店長用で決める（nippov2_lastday = {'2026-12':28}・お店の全部の端末で同じ）。決めていない月は月末 */
const LASTDAY_KEY='nippov2_lastday',LASTDAY_DEF={'2026-12':28};
if(typeof SHARED_KEYS!=='undefined'&&!SHARED_KEYS.includes(LASTDAY_KEY))SHARED_KEYS.push(LASTDAY_KEY);
const monthEnd=ym=>new Date(+ym.slice(0,4),+ym.slice(5,7),0).getDate();
const lastDay=ym=>{const m=Object.assign({},LASTDAY_DEF,ls.get(LASTDAY_KEY,{}));return Math.min(+m[ym]||monthEnd(ym),monthEnd(ym))};
function landing(){const cum=+R.cum||0,d=+R.date.slice(8,10),ym=R.date.slice(0,7),L=lastDay(ym);if(!cum||!d)return null;
  return {v:d>=L?cum:Math.round(cum/d*L),L,d}}
{const _rtL=reportText;reportText=function(){const t=_rtL.apply(this,arguments),f=landing();if(!f)return t;
  return t.replace(/^(③ [^\n]*(?:\n　[└ ][^\n]*)*)/m,`$1\n④ 着地予想：${yen(f.v)}（${f.L}日まで営業）`)}}
// 店長用：今月の最後の営業日
(()=>{const ab=$('adminBody');if(!ab)return;const c=document.createElement('div');c.className='card';
  c.innerHTML=`<h2>着地予想<span class="sub">日報の「④ 着地予想」＝累計売上 ÷ 今日までの日数 × 最後の営業日</span></h2>
    <div class="ld-row"><span id="ldMonth"></span>は <input type="number" id="ldDay" min="1" max="31" inputmode="numeric"> 日まで営業</div>
    <div class="hint" id="ldHint"></div>`;ab.appendChild(c);drawLastDay()})();
function drawLastDay(){const i=$('ldDay');if(!i)return;const ym=R.date.slice(0,7);$('ldMonth').textContent=(+ym.slice(5))+'月';i.value=lastDay(ym);
  const f=landing();$('ldHint').textContent=f?`今日（${f.d}日）の時点で ${yen(f.v)}`:'累計売上が入ると計算します';
  i.onchange=()=>{const v=Math.max(1,Math.min(monthEnd(ym),+i.value||monthEnd(ym)));const m=ls.get(LASTDAY_KEY,{});m[ym]=v;ls.set(LASTDAY_KEY,m);if(typeof syncSoon==='function')syncSoon();drawLastDay()}}
{const _goL=go;go=function(p){_goL.apply(this,arguments);if(p==='set')drawLastDay()}}
