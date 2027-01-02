/* ===== 屋台うなぎ：丸いボタンで次の手順へ（2027-01-02 依頼者。make_v2.py の yatai だけ） =====
   右の丸いボタン＝次の手順、左＝一つ前。③ 締め → ④ 鰻と米 → ⑤ 在庫（棚卸・発注）。在庫の画面の切り替えと同じ順（2027-01-02 依頼者）。上の流れのボタンを押したのと同じ動き（使わない機能の手順は飛ばす）。
   会計の記録（②）の「締め ›」と、締めの「‹ 記録」「日報」は今までのまま。 */
(()=>{const stepBtn=k=>{const b=document.querySelector(`#flow [data-step="${k}"]`);return b&&b.style.display!=='none'?b:null};
  const stSub=()=>ls.get('nippov2_stseg','eel')==='stock'?'inv':'eel';
  const mk=(id,cls)=>{const f=document.createElement('button');f.id=id;f.className=cls;document.body.appendChild(f);return f};
  const nx=mk('ysNextFab','to-end-fab'),bk=mk('ysBackFab','to-end-fab to-form-fab');
  const L={end:'締め',inv:'在庫',eel:'鰻・米'};
  function plan(){if(page==='end')return {next:stepBtn('eel')?'eel':stepBtn('inv')?'inv':null,back:null};
    if(page!=='stock')return {};
    const cur=stSub(),order=['end','eel','inv'].filter(k=>k==='end'||stepBtn(k)),i=order.indexOf(cur);
    return {next:i>=0?order[i+1]||null:null,back:i>0?order[i-1]:null}}
  function goStep(k){if(k==='end'){go('end');scrollTo(0,0);return}const b=stepBtn(k);if(b)b.click()}
  // 素早く2回押しても1つずつ進むよう、押した直後は少し受け付けない
  let lock=0;const once=f=>()=>{if(Date.now()<lock)return;lock=Date.now()+600;f()};
  nx.onclick=once(()=>{const p=plan();if(p.next)goStep(p.next)});bk.onclick=once(()=>{const p=plan();if(p.back)goStep(p.back)});
  function upd(){const a=document.activeElement,typing=a&&/^(TEXTAREA|INPUT|SELECT)$/.test(a.tagName);
    const free=R.started&&!typing&&!(typeof sending!=='undefined'&&sending)&&!document.querySelector('.sheet-bg,#peSheet,#newBuildLock,.free-ask,#memoSheet');
    const p=free?plan():{};
    // 中身は変わった時だけ入れ替える（押している最中に入れ替えると、押したことにならない）
    const set=(el,h,lab,on)=>{if(el.dataset.h!==h){el.dataset.h=h;el.innerHTML=h;el.setAttribute('aria-label',lab)}el.classList.toggle('show',on)};
    set(nx,p.next?`${L[p.next]}<i>›</i>`:'',p.next?L[p.next]+'へ':'',!!p.next);
    set(bk,p.back?`<i>‹</i>${L[p.back]}`:'',p.back?L[p.back]+'に戻る':'',!!p.back);
    // 締めの画面は下の「日報を確認する」の上に出す（左の「‹ 記録」と同じ高さ）
    if(page==='end'){const bar=$('bar'),on=bar&&getComputedStyle(bar).display!=='none',r=on&&$('btnShare')?$('btnShare').getBoundingClientRect():null;nx.style.bottom=r&&r.height?Math.round(innerHeight-r.top+10)+'px':''}else nx.style.bottom=''}
  {const _go=go;go=function(){const r=_go.apply(this,arguments);upd();return r}}
  addEventListener('focusin',upd);addEventListener('focusout',()=>setTimeout(upd,50));setInterval(upd,300);upd()})();
