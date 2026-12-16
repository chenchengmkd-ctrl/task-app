/* ===== 🎤：録音して、サーバーのAIで文字にする（2026-12-17） =====
   iPadのホーム画面から開いたアプリでは、ブラウザの音声認識（webkitSpeechRecognition）が「聞き取り中」のまま
   文字が入らないことがあるので、🎤はアプリで録音して（WAV・16kHz・モノラル）、/api/nippo_voice で文字にする。
   1回押すと録音、もう1回押すと止めて文字にする（1分半で自動で止める）。音はどこにも保存しない。
   どの欄の🎤も同じ（document で先に受けて、前の聞き取りの処理は動かさない） */
var VOICE_API=TIDY_API.replace('nippo_tidy','nippo_voice');
const VOICE_MAX=90,VOICE_RATE=16000;
let voiceRec=null; // {btn,el,live,ctx,stream,proc,bufs,len,rate,t0,tm}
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
  let stream;try{stream=await navigator.mediaDevices.getUserMedia({audio:{echoCancellation:true,noiseSuppression:true}})}
  catch(e){toast(e&&e.name==='NotAllowedError'?'マイクの使用が許可されていません（設定→アプリ→Safari→マイク を「許可」に）':'マイクを使えませんでした（'+((e&&e.name)||e)+'）');return}
  const AC=window.AudioContext||window.webkitAudioContext,ctx=new AC();try{await ctx.resume()}catch(e){}
  const src=ctx.createMediaStreamSource(stream),proc=ctx.createScriptProcessor(4096,1,1);
  const r={btn,el,live,ctx,stream,proc,src,bufs:[],len:0,rate:ctx.sampleRate,t0:Date.now()};voiceRec=r;
  proc.onaudioprocess=e=>{if(voiceRec!==r)return;const d=e.inputBuffer.getChannelData(0);r.bufs.push(new Float32Array(d));r.len+=d.length};
  src.connect(proc);proc.connect(ctx.destination);
  btn.classList.add('on');
  const tick=()=>{if(voiceRec!==r)return;const s=Math.floor((Date.now()-r.t0)/1000);voiceLive(r,`🔴 録音中 ${Math.floor(s/60)}:${String(s%60).padStart(2,'0')}（話し終わったら🎤をもう一度押す）`);
    if(s>=VOICE_MAX){voiceStop();return}r.tm=setTimeout(tick,500)};tick()}
async function voiceStop(){const r=voiceRec;if(!r)return;voiceRec=null;clearTimeout(r.tm);
  try{r.src.disconnect();r.proc.disconnect()}catch(e){}r.stream.getTracks().forEach(t=>t.stop());try{r.ctx.close()}catch(e){}
  r.btn.classList.remove('on');
  if(r.len<r.rate*0.5){voiceLive(r,'');toast('録音が短すぎました。🎤を押してから話して、話し終わったらもう一度押してください');return}
  // ほとんど無音なら送らない（AIが無い言葉を作らないように）
  let pk=0;r.bufs.forEach(b=>{for(let i=0;i<b.length;i+=8){const v=Math.abs(b[i]);if(v>pk)pk=v}});
  if(pk<0.02){voiceLive(r,'');toast('声が入っていませんでした。マイクに近づいて、もう一度話してください');return}
  r.btn.disabled=true;voiceLive(r,'⏳ 文字にしています…');
  try{
    const ctl=new AbortController(),tm=setTimeout(()=>ctl.abort(),45000);
    const res=await fetch(VOICE_API,{method:'POST',signal:ctl.signal,headers:{'Content-Type':'application/json','X-App-Token':ls.get('nippov2_sqkey','')},
      body:JSON.stringify({store:typeof SYNC_STORE!=='undefined'?SYNC_STORE:'',audio:wavB64(r.bufs,r.len,r.rate),mime:'audio/wav'})});clearTimeout(tm);
    const j=await res.json().catch(()=>({}));
    if(!res.ok||!j.ok)throw new Error(j.error||('エラー '+res.status));
    if(!voicePut(r.el,j.text))toast('声が聞き取れませんでした。もう少し近くで話してみてください');
  }catch(e){toast('文字にできませんでした（'+(e.name==='AbortError'?'時間切れ':e.message)+'）。キーボードのマイク🎤からも話せます')}
  r.btn.disabled=false;voiceLive(r,'')}
document.addEventListener('click',e=>{const b=e.target.closest&&e.target.closest('.mic-btn');if(!b)return;
  e.preventDefault();e.stopPropagation();e.stopImmediatePropagation();if(b.disabled)return;
  if(voiceRec){const same=voiceRec.btn===b;voiceStop();if(same)return}
  voiceStart(b)},true);
// 録音中に画面を離れたら止める（文字にはする）
document.addEventListener('visibilitychange',()=>{if(document.hidden&&voiceRec)voiceStop()});
