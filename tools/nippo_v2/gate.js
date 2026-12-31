/* ===== 合言葉で開く（2026-12-17） =====
   リンクを知っているだけでは使えないように、この端末に合言葉（NIPPO_TOKEN）が無ければ、最初に合言葉の画面を出す。
   合言葉はサーバーに聞いて確かめる（違えば開かない）。一度入れればこの端末では次から聞かない。
   合言葉が変わった（サーバーが「違う」と返した）ときは、もう一度この画面を出す。電波が無いだけのときは閉じない。
   ※ 日報・常連などのお店のデータは、もともとサーバー側で合言葉が無いと読めない。これは画面の入口の鍵。
   ※ 手元のファイル（file:）で開いたときは出さない（テスト用） */
const GATE_KEY='nippov2_sqkey';
async function gateCheck(key){try{const r=await fetch(SYNC_API,{method:'POST',headers:{'Content-Type':'application/json','X-App-Token':key},
    body:JSON.stringify({store:SYNC_STORE,op:'pull',since:Date.now()+864e5})});return r.status===401?'bad':r.ok?'ok':'net'}catch(e){return 'net'}}
function gateShow(msg){if($('gate'))return;document.body.classList.add('gate-on');
  const g=document.createElement('div');g.id='gate';
  g.innerHTML=`<div class="gate-box"><div class="gate-t">合言葉を入れてください</div>
    <div class="hint">お店の人だけが使えるようにしています。合言葉は店長に聞いてください。</div>
    <input type="password" id="gateIn" autocomplete="current-password" placeholder="合言葉">
    <div class="gate-err" id="gateErr">${msg||''}</div>
    <button class="commit" id="gateGo">開く</button></div>`;
  document.body.appendChild(g);const inp=$('gateIn'),go=$('gateGo'),er=$('gateErr');
  const run=async()=>{const k=inp.value.trim();if(!k){er.textContent='合言葉を入れてください';return}
    go.disabled=true;go.textContent='確かめています…';er.textContent='';const r=await gateCheck(k);go.disabled=false;go.textContent='開く';
    if(r==='ok'){ls.set(GATE_KEY,k);go.textContent='開いています…';location.reload()}
    else er.textContent=r==='bad'?'合言葉が違います':'つながりません。電波を確かめて、もう一度押してください'};
  go.onclick=run;inp.onkeydown=e=>{if(e.key==='Enter')run()};setTimeout(()=>inp.focus(),400)}
if(location.protocol!=='file:'){const k=ls.get(GATE_KEY,'');
  if(!k)gateShow();else gateCheck(k).then(r=>{if(r==='bad'){ls.set(GATE_KEY,'');gateShow('合言葉が変わりました。新しい合言葉を入れてください')}})}
