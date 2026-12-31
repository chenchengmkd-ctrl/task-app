/* ===== 12/28 口コミの欄 =====
   ・海外の方がいる組では、「海外のお客さん？」のすぐ下に出す（必須なので、下のほうに置くと見落とす）。日本の方だけの組は今までの場所（お客さんの反応の下）
   ・見出しと2つのボタンを1行に（見出しの行・ボタンの行・説明の行で3行使っていた）。「お願いできなかった」は「できなかった」に短く */
(()=>{const rev=$('revSec');if(!rev)return;const home=document.createComment('rev-home');rev.before(home);rev.classList.add('rev-row');
  const lab=rev.querySelector('.sec');if(lab)lab.innerHTML='⭐ 口コミ<small class="opt-t">海外の方のときだけ</small>'; // 見出しは短く（右の「必須／海外の方のときだけ」は fix1224.js が書きかえる）
  const place=()=>{try{const inb=$('inbSec');if(revMust()&&inb){if(inb.nextElementSibling!==rev)inb.after(rev)}else if(home.nextSibling!==rev)home.after(rev)}catch(e){}};
  const _dr=drawRev;drawRev=function(){const r=_dr.apply(this,arguments);try{const nb=$('revNo');if(nb)nb.textContent=nb.classList.contains('on')?'✓ できなかった':'できなかった';place()}catch(e){}return r};
  // 国はあとから入る（レジから自動・直す画面を開いたとき）ので、画面を開いている間は「海外かどうか」と、いま出ている形（必須の印）を見比べて、違えば出し直す。
  // 前の状態は覚えない（組を続けて開いたとき、前の組の状態が残って動かないことがあった）
  const sync=()=>{try{if(!$('deep').classList.contains('on'))return;const shown=!!rev.querySelector('.sec .req');if(revMust()!==shown)drawRev();else place()}catch(e){}};
  setInterval(sync,250);
  // 開いた直後にも合わせる（待たずに上へ出す）
  {const _od=openDeep;openDeep=function(){const r=_od.apply(this,arguments);sync();setTimeout(sync,0);setTimeout(sync,80);return r}}})();
