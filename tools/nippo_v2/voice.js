/* ===== 🎤：録音して、サーバーのAIで文字にする（2026-12-17） =====
   iPadのホーム画面から開いたアプリでは、ブラウザの音声認識（webkitSpeechRecognition）が「聞き取り中」のまま
   文字が入らないことがあるので、🎤はアプリで録音して（WAV・16kHz・モノラル）、/api/nippo_voice で文字にする。
   1回押すと録音、もう1回押すと止めて文字にする（1分半で自動で止める）。音はどこにも保存しない。
   どの欄の🎤も同じ（document で先に受けて、前の聞き取りの処理は動かさない）
   12/17：話しているあいだも、数秒ごとに区切って文字にし、🎤の下に出す（静かなところで区切る）。
   止めたら、録音の全体をもう一度送って、日報に書ける文に軽く整えてから欄に入れる（失敗したら途中の文字を入れる） */
var VOICE_API=TIDY_API.replace('nippo_tidy','nippo_voice');
const VOICE_MAX=90,VOICE_RATE=16000;
let voiceRec=null; // {btn,el,live,ctx,stream,proc,bufs,len,rate,t0,tm, cut,parts,busy}
const VOICE_CHUNK=5; // 何秒ごとに文字にするか（12/22 3→5秒。短く切るほど前後の言葉が分からず、間違えやすい）
const VOICE_QUIET=0.008; // これより小さい音しか無ければ、無音とみなす（12/22 0.02→0.008。離れて話した声も送る）
// 録音の a〜b サンプル目を取り出す
function voiceSlice(r,a,b){const out=new Float32Array(Math.max(0,b-a));let o=0,w=0;
  for(const x of r.bufs){const s=o,e=o+x.length;o=e;if(e<=a)continue;if(s>=b)break;const i0=Math.max(a,s)-s,i1=Math.min(b,e)-s;out.set(x.subarray(i0,i1),w);w+=i1-i0}return out}
const voicePeak=f=>{let p=0;for(let i=0;i<f.length;i+=8){const v=Math.abs(f[i]);if(v>p)p=v}return p};
// 12/22 声が小さい録音は、送る前に大きくする（最大8倍。一瞬の物音に引っ張られないよう、大きい方から0.5%の所を基準にする）
function voiceGain(f){const a=[];for(let i=0;i<f.length;i+=16)a.push(Math.abs(f[i]));if(!a.length)return f;a.sort((x,y)=>x-y);
  const p=a[Math.floor((a.length-1)*0.995)],g=p>0?Math.min(8,0.6/p):1;if(g<=1.1)return f;
  const o=new Float32Array(f.length);for(let i=0;i<f.length;i++)o[i]=Math.max(-1,Math.min(1,f[i]*g));return o}
async function voiceAsk(f,rate,final){f=voiceGain(f);
  const ctl=new AbortController(),tm=setTimeout(()=>ctl.abort(),final?45000:20000);
  try{const res=await fetch(VOICE_API,{method:'POST',signal:ctl.signal,headers:{'Content-Type':'application/json','X-App-Token':ls.get('nippov2_sqkey','')},
      body:JSON.stringify({store:typeof SYNC_STORE!=='undefined'?SYNC_STORE:'',audio:wavB64([f],f.length,rate),mime:'audio/wav',final:!!final})});
    const j=await res.json().catch(()=>({}));if(!res.ok||!j.ok)throw new Error(j.error||('エラー '+res.status));return (j.text||'').trim()}
  finally{clearTimeout(tm)}}
// 話している途中：前に区切ったところから、静かなところまでを文字にする
function voiceChunk(r,force){if(r.busy)return;const min=r.rate*VOICE_CHUNK;if(!force&&r.len-r.cut<min)return;
  let b=r.len;if(!force){const win=Math.floor(r.rate*0.05),from=Math.max(r.cut+Math.floor(min*0.6),r.len-r.rate);let best=Infinity;
    for(let s=from;s+win<=r.len;s+=win){const f=voiceSlice(r,s,s+win);let e=0;for(let i=0;i<f.length;i+=4)e+=f[i]*f[i];if(e<best){best=e;b=s+(win>>1)}}}
  const f=voiceSlice(r,r.cut,b);r.cut=b;if(f.length<r.rate*0.4||voicePeak(f)<VOICE_QUIET)return;
  r.busy=true;const p=voiceAsk(f,r.rate,false).then(t=>{if(t)r.parts.push(t)}).catch(()=>{}).finally(()=>{r.busy=false;voiceShow(r)});r.wait=p}
const voiceTime=r=>{const s=Math.floor((Date.now()-r.t0)/1000);return `${Math.floor(s/60)}:${String(s%60).padStart(2,'0')}`};
function voiceShow(r){if(!r.live)return;const t=r.parts.join('');
  if(voiceRec===r)r.live.innerHTML=`<span class="v-rec">🔴 ${voiceTime(r)}</span>${t?esc(t):'<span class="v-dim">話すと、ここに文字が出ます</span>'}${r.busy?'<span class="v-dot">…</span>':''}<small class="v-hint">話し終わったら🎤をもう一度押す</small>`;
  r.live.style.display='block'}
function voiceLive(r,txt){if(!r.live)return;r.live.textContent=txt;r.live.style.display=txt?'block':'none'}
function voicePut(el,t){t=(t||'').trim();if(!t)return false;const v=el.value.replace(/\s+$/,'');
  el.value=v?(/[。！？」]$/.test(v)?v+t:v+(el.tagName==='TEXTAREA'?'。':'・')+t):t;el.dispatchEvent(new Event('input',{bubbles:true}));return true}
function wavB64(bufs,len,rate){
  // 16kHzに間引いて、16bitのWAVにする
  const ratio=rate/VOICE_RATE,n=Math.floor(len/ratio),pcm=new Int16Array(n);const all=new Float32Array(len);let o=0;bufs.forEach(b=>{all.set(b,o);o+=b.length});
  for(let i=0;i<n;i++){const s=Math.floor(i*ratio),e=Math.min(len,Math.floor((i+1)*ratio));let sum=0;for(let j=s;j<e;j++)sum+=all[j];const v=Math.max(-1,Math.min(1,sum/Math.max(1,e-s)));pcm[i]=v<0?v*0x8000:v*0x7fff}
  const buf=new ArrayBuffer(44+pcm.length*2),dv=new DataView(buf),ws=(p,s)=>{for(let i=0;i<s.length;i++)dv.setUint8(p+i,s.charCodeAt(i))};
  ws(0,'RIFF');dv.setUint32(4,36+pcm.length*2,true);ws(8,'WAVE');ws(12,'fmt ');dv.setUint32(16,16,true);dv.setUint16(20,1,true);dv.setUint16(22,1,true);
  dv.setUint32(24,VOICE_RATE,true);dv.setUint32(28,VOICE_RATE*2,true);dv.setUint16(32,2,true);dv.setUint16(34,16,true);ws(36,'data');dv.setUint32(40,pcm.length*2,true);
  new Int16Array(buf,44).set(pcm);
  const u8=new Uint8Array(buf);let bin='';for(let i=0;i<u8.length;i+=0x8000)bin+=String.fromCharCode.apply(null,u8.subarray(i,i+0x8000));return btoa(bin)}
async function voiceStart(btn){
  const wrap=btn.closest('.mic-wrap'),el=wrap&&wrap.querySelector('textarea,input');if(!el)return;
  const live=wrap.nextElementSibling&&wrap.nextElementSibling.classList.contains('mic-live')?wrap.nextElementSibling:null;
  if(!ls.get('nippov2_sqkey','')){toast('🎤を使うには、設定の「USENレジ連携」の合言葉が必要です。キーボードのマイクからも話せます');el.focus();return}
  if(!navigator.mediaDevices||!navigator.mediaDevices.getUserMedia){toast('この端末では録音できません。キーボードのマイク🎤から話してください');el.focus();return}
  let stream;try{stream=await navigator.mediaDevices.getUserMedia({audio:{echoCancellation:true,noiseSuppression:true,autoGainControl:true}})}
  catch(e){toast(e&&e.name==='NotAllowedError'?'マイクの使用が許可されていません（設定→アプリ→Safari→マイク を「許可」に）':'マイクを使えませんでした（'+((e&&e.name)||e)+'）');return}
  const AC=window.AudioContext||window.webkitAudioContext,ctx=new AC();try{await ctx.resume()}catch(e){}
  const src=ctx.createMediaStreamSource(stream),proc=ctx.createScriptProcessor(4096,1,1);
  const r={btn,el,live,ctx,stream,proc,src,bufs:[],len:0,rate:ctx.sampleRate,t0:Date.now(),cut:0,parts:[],busy:false,wait:null};voiceRec=r;
  proc.onaudioprocess=e=>{if(voiceRec!==r)return;const d=e.inputBuffer.getChannelData(0);r.bufs.push(new Float32Array(d));r.len+=d.length};
  src.connect(proc);proc.connect(ctx.destination);
  btn.classList.add('on');
  const tick=()=>{if(voiceRec!==r)return;voiceChunk(r,false);voiceShow(r);
    if(Date.now()-r.t0>=VOICE_MAX*1000){voiceStop();return}r.tm=setTimeout(tick,500)};tick()}
async function voiceStop(){const r=voiceRec;if(!r)return;voiceRec=null;clearTimeout(r.tm);
  try{r.src.disconnect();r.proc.disconnect()}catch(e){}r.stream.getTracks().forEach(t=>t.stop());try{r.ctx.close()}catch(e){}
  r.btn.classList.remove('on');
  if(r.len<r.rate*0.5){voiceLive(r,'');toast('録音が短すぎました。🎤を押してから話して、話し終わったらもう一度押してください');return}
  // ほとんど無音なら送らない（AIが無い言葉を作らないように）
  let pk=0;r.bufs.forEach(b=>{for(let i=0;i<b.length;i+=8){const v=Math.abs(b[i]);if(v>pk)pk=v}});
  if(pk<VOICE_QUIET){voiceLive(r,'');toast('声が入っていませんでした。マイクに近づいて、もう一度話してください');return}
  r.btn.disabled=true;
  const sofar=()=>r.parts.join('');
  const showT=m=>{if(r.live){r.live.innerHTML=(sofar()?esc(sofar()):'')+`<small class="v-hint">${m}</small>`;r.live.style.display='block'}};
  showT('✨ 文を整えています…');
  let text='';
  try{text=await voiceAsk(voiceSlice(r,0,r.len),r.rate,true)}
  catch(e){ // 整えられなかったら、途中で文字にした分を使う（残りも文字にする）
    try{if(r.wait)await r.wait;if(r.len-r.cut>r.rate*0.4){const f=voiceSlice(r,r.cut,r.len);if(voicePeak(f)>=VOICE_QUIET){const t=await voiceAsk(f,r.rate,false);if(t)r.parts.push(t)}}}catch(e2){}
    text=sofar();if(!text)toast('文字にできませんでした（'+(e.name==='AbortError'?'時間切れ':e.message)+'）。キーボードのマイク🎤からも話せます')}
  if(text){if(!voicePut(r.el,text))toast('声が聞き取れませんでした。もう少し近くで話してみてください')}
  else if(!sofar())toast('声が聞き取れませんでした。もう少し近くで話してみてください');
  r.btn.disabled=false;voiceLive(r,'')}
/* ===== 🎤の方式（12/19）：はじめは「端末の聞き取り」（話すそばから文字が出る。いちばん最初の方式）に戻す =====
   ・端末の聞き取り（webkitSpeechRecognition）が動く端末では、それを使う（通信もAIも待たない）
   ・動かない端末（押しても文字が入らない・止まらない）では、その端末だけ自動で「録音してAIで文字にする」に切り替える
   ・設定の「🎤の方式」で、端末ごとに選び直せる（自動／話すそばから文字／録音してAI） */
const LiveRec=window.SpeechRecognition||window.webkitSpeechRecognition||null;
const MIC_KEY='nippov2_micmode',MIC_BAD='nippov2_micbad'; // 端末ごと（同期しない）
const micMode=()=>{const m=localStorage.getItem(MIC_KEY);return m==='live'||m==='rec'?m:'auto'};
const micUse=()=>{const m=micMode();if(m==='rec'||!LiveRec)return 'rec';if(m==='live')return 'live';return localStorage.getItem(MIC_BAD)?'rec':'live'};
const micAlone=()=>!!(navigator.standalone||(window.matchMedia&&matchMedia('(display-mode: standalone)').matches)); // ホーム画面から開いたアプリ
let liveRec=null; // {btn,el,live,r,fin,tmp,got,t0,done,resolve}
function liveBad(why){if(micMode()!=='auto')return false;localStorage.setItem(MIC_BAD,why||'1');if(typeof drawMicMode==='function')drawMicMode();return true}
function liveFinish(x,forced){if(x.done)return;x.done=true;clearTimeout(x.tm);clearTimeout(x.tm2);if(liveRec===x)liveRec=null;
  x.btn.classList.remove('on');if(x.live){x.live.style.display='none';x.live.textContent=''}
  const text=(x.base+x.fin+x.tmp).trim(),sec=(Date.now()-x.t0)/1000;if(text)voicePut(x.el,text);
  if(forced){try{x.r.onend=null;x.r.onresult=null;x.r.abort()}catch(e){}
    if(liveBad('stuck'))toast('この端末では聞き取りが動かないので、録音の方式に切り替えました。もう一度🎤を押してください')}
  else if(!text&&!x.err&&sec>=3){ // 話したのに何も入らなかった：ホーム画面のアプリは1回、ほかは2回続いたら録音の方式へ
    const n=(+sessionStorage.getItem('nippov2_micmiss')||0)+1;sessionStorage.setItem('nippov2_micmiss',n);
    if(n>=(micAlone()?1:2)&&liveBad('empty'))toast('聞き取れなかったので、録音の方式に切り替えました。もう一度🎤を押してください');
    else toast('声が聞き取れませんでした。もう一度🎤を押して、すぐに話してください')}
  else if(text)sessionStorage.removeItem('nippov2_micmiss');
  if(x.resolve)x.resolve()}
function liveStop(){const x=liveRec;if(!x)return Promise.resolve();x.user=true;return new Promise(res=>{x.resolve=res;try{x.r.stop()}catch(e){}
  x.tm2=setTimeout(()=>liveFinish(x,true),1500)})} // 止めても終わらない端末がある（12/16のiPad）
function liveStart(btn){const wrap=btn.closest('.mic-wrap'),el=wrap&&wrap.querySelector('textarea,input');if(!el)return;
  const live=wrap.nextElementSibling&&wrap.nextElementSibling.classList.contains('mic-live')?wrap.nextElementSibling:null;
  const r=new LiveRec();r.lang='ja-JP';r.interimResults=true;r.continuous=true;
  const x={btn,el,live,r,base:'',fin:'',tmp:'',got:false,t0:Date.now(),done:false,err:'',user:false,again:0};liveRec=x;btn.classList.add('on');
  const show=()=>{if(!live||x.done)return;const t=x.base+x.fin+x.tmp;live.innerHTML=`<span class="v-rec">🔴</span>${t?esc(t):'<span class="v-dim">話すと、ここに文字が出ます</span>'}<small class="v-hint">話し終わったら🎤をもう一度押す</small>`;live.style.display='block'};show();
  r.onstart=r.onaudiostart=()=>{x.started=true};
  r.onresult=e=>{x.started=true;x.fin='';x.tmp='';for(let i=0;i<e.results.length;i++){const y=e.results[i];if(y.isFinal)x.fin+=y[0].transcript;else x.tmp+=y[0].transcript}x.got=true;show()};
  r.onerror=e=>{x.err=e.error||'error';if(e.error==='aborted')return;
    if(e.error==='not-allowed'||e.error==='service-not-allowed'||e.error==='audio-capture'||e.error==='network'||e.error==='language-not-supported'){
      const sw=liveBad(e.error);toast(sw?'端末の聞き取りが使えないので、録音の方式に切り替えました。もう一度🎤を押してください'
        :({'not-allowed':'マイクの使用を許可してください（設定→Safari→マイク）','service-not-allowed':'音声入力がオフです（設定→一般→キーボード→音声入力）','audio-capture':'マイクが使えません','network':'通信できず、聞き取れませんでした'}[e.error]||'音声入力のエラー：'+e.error))}
    else if(e.error==='no-speech'){x.err='';} // 下の「何も入らなかった」で知らせる
    else toast('音声入力のエラー：'+e.error)};
  // 12/21 iPadでは、少し黙ると聞き取りが勝手に終わる（押していないのに🔴が消える）。🎤を押して止めるまでは、続けて聞き取り直す（文字はつなげる）
  r.onend=()=>{if(!x.done&&!x.user&&!x.err&&x.started&&x.again<30&&Date.now()-x.t0<VOICE_MAX*1000){x.base+=x.fin+x.tmp;x.fin='';x.tmp='';x.again++;
      try{r.start();return}catch(e){}}
    liveFinish(x,false)};
  try{r.start()}catch(e){x.err='start';liveFinish(x,false);if(liveBad('start'))toast('端末の聞き取りを始められないので、録音の方式に切り替えました。もう一度🎤を押してください');else toast('音声入力を始められませんでした');return}
  x.tm=setTimeout(()=>{if(!x.done&&!x.started)liveFinish(x,true)},4000)} // 4秒たっても始まらない
document.addEventListener('click',e=>{const b=e.target.closest&&e.target.closest('.mic-btn');if(!b)return;
  e.preventDefault();e.stopPropagation();e.stopImmediatePropagation();if(b.disabled)return;
  if(liveRec){const same=liveRec.btn===b;liveStop();if(same)return}
  if(voiceRec){const same=voiceRec.btn===b;voiceStop();if(same)return}
  if(micUse()==='live')liveStart(b);else voiceStart(b)},true);
// どちらの方式でも、止めて文字が入るまで待つ（メモの保存などで使う）
function micStop(){return liveRec?liveStop():voiceRec?voiceStop():Promise.resolve()}
const micOn=el=>!!((liveRec&&(!el||liveRec.el===el))||(voiceRec&&(!el||voiceRec.el===el)));
// 途中で画面を離れたら止める（文字にはする）
document.addEventListener('visibilitychange',()=>{if(document.hidden)micStop()});
// 設定：🎤の方式（この端末だけ）
(()=>{const rs=$('repStyleSel')||$('repSortSel');if(!rs)return;const c=document.createElement('div');c.className='card';
  c.innerHTML='<h2>🎤の方式<span class="sub">この端末だけの設定です。「自動」は、話すそばから文字が出る方式を使い、動かない端末では録音の方式に切り替えます</span></h2><div class="chips" id="micModeSel"></div><div class="hint" id="micModeNow"></div>';rs.closest('.card').after(c)})();
function drawMicMode(){const el=$('micModeSel');if(!el)return;el.innerHTML='';const m=micMode();
  [['auto','自動'],['live','話すそばから文字（端末の聞き取り）'],['rec','録音してAIで文字にする']].forEach(([v,t])=>{const b=document.createElement('button');b.className='chip'+(m===v?' on':'');b.textContent=t;
    b.onclick=()=>{if(v==='auto')localStorage.removeItem(MIC_KEY);else localStorage.setItem(MIC_KEY,v);localStorage.removeItem(MIC_BAD);sessionStorage.removeItem('nippov2_micmiss');drawMicMode();toast('🎤の方式を変えました')};el.appendChild(b)});
  $('micModeNow').textContent='今この端末で使う方式：'+(micUse()==='live'?'話すそばから文字':'録音してAIで文字にする')+(!LiveRec?'（この端末には、端末の聞き取りがありません）':m==='auto'&&localStorage.getItem(MIC_BAD)?'（聞き取りが動かなかったので切り替えました。「自動」を押し直すと、もう一度試します）':'')}
drawMicMode();
