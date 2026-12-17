// ui.js — UI制御・パネル・iOS対策・初期化ヘルパー

// ===== 世帯タイプ（単身/夫婦）=====
// householdType は state.js で定義
function setHouseholdType(type){
  householdType=type;
  const single=type==='single';
  document.getElementById('ht-couple')?.classList.toggle('on',!single);
  document.getElementById('ht-single')?.classList.toggle('on',single);
  // wife-only 要素の表示切替
  document.querySelectorAll('.wife-only').forEach(el=>{el.style.display=single?'none':''});
  // 単身時は奥様年齢をクリア（計算に影響させない）
  const wAgeEl=document.getElementById('wife-age');
  const wDeathEl=document.getElementById('w-death-age');
  if(single){
    if(wAgeEl)wAgeEl._savedValue=wAgeEl.value;
    if(wDeathEl)wDeathEl._savedValue=wDeathEl.value;
    if(wAgeEl)wAgeEl.value='';
    if(wDeathEl)wDeathEl.value='';
  } else {
    // ★ 2026-10-09: 覚えておいた値は「欄が空のときだけ」戻し、戻したら忘れる。
    //   以前はファイル読込のあとにも戻していたため、読み込んだ奥様の年齢・想定寿命が
    //   前に単身に切り替えたときの値（前のお客様の値）で上書きされていた
    if(wAgeEl&&wAgeEl._savedValue&&!wAgeEl.value)wAgeEl.value=wAgeEl._savedValue;
    if(wDeathEl&&wDeathEl._savedValue&&!wDeathEl.value)wDeathEl.value=wDeathEl._savedValue;
    if(wAgeEl)wAgeEl._savedValue='';
    if(wDeathEl)wDeathEl._savedValue='';
  }
  // ラベル変更
  const hLabel=single?'ご本人':'ご主人様';
  const hIcon=single?'':'';
  const el=id=>document.getElementById(id);
  if(el('lbl-h-age'))el('lbl-h-age').innerHTML=`${hLabel} 現在年齢<span class="req">*</span>`;
  if(el('lbl-h-death'))el('lbl-h-death').textContent=`${hLabel} ご逝去想定`;
  if(el('lbl-h-card'))el('lbl-h-card').textContent=hLabel;
  if(el('icon-h-card'))el('icon-h-card').textContent=hIcon;
  if(el('lbl-asset-h'))el('lbl-asset-h').textContent=hLabel;
  if(el('icon-asset-h'))el('icon-asset-h').textContent=hIcon;
  if(el('lbl-cash-h'))el('lbl-cash-h').textContent=hLabel;
  if(el('mgadd-who-h'))el('mgadd-who-h').textContent=hLabel+'に';
  if(typeof syncLoanDansinUI==='function')syncLoanDansinUI(); // 単身は名義人欄を隠す
  // 単身時はペアローン無効化＆万が一はhのみ
  if(single){
    if(typeof pairLoanMode!=='undefined'&&pairLoanMode)togglePairLoan(false);
    if(typeof mgTarget!=='undefined'&&mgTarget==='w')setMGTarget('h');
  }
  if(typeof live==='function')live();
}

function togglePanel(){
  const btn=document.getElementById('btn-toggle-panel');
  // ★ CF全画面モード中: パネルの表示/非表示は cf-full-input クラスで制御
  //   （全画面のまま入力パネルを出し入れできる。通常時の開閉状態(.hidden)には触れない）
  if(document.body.classList.contains('cf-full')){
    const show=document.body.classList.toggle('cf-full-input');
    if(btn){btn.textContent=show?'◀':'▶';btn.title=show?'入力パネルを隠す（全画面のまま）':'入力パネルを表示する（全画面のまま）';}
    return;
  }
  const pl=document.querySelector('.panel-l');
  const hidden=pl.classList.toggle('hidden');
  btn.textContent=hidden?'▶':'◀';
  btn.title=hidden?'入力パネルを表示する':'入力パネルを隠す';
}

// ===== トークメモ（別ウィンドウで表示するチェックリスト）=====
let _talkMemoWin = null;
let _talkMemoCh = null;
function openTalkMemo(){
  // 既に開いていれば前面へ
  if(_talkMemoWin && !_talkMemoWin.closed){
    _talkMemoWin.focus();
    return;
  }
  const w = 340, h = Math.min(900, screen.height - 80);
  const left = screen.availWidth - w - 20;
  const top = 40;
  _talkMemoWin = window.open('talk-memo.html', 'cfTalkMemo',
    `width=${w},height=${h},left=${left},top=${top},resizable=yes,scrollbars=yes`);
  if(!_talkMemoWin){
    alert('ポップアップがブロックされました。ブラウザの設定でこのサイトのポップアップを許可してください。');
    return;
  }
  _initTalkMemoChannel();
}
function _initTalkMemoChannel(){
  if(_talkMemoCh) return;
  if(typeof BroadcastChannel === 'undefined') return;
  _talkMemoCh = new BroadcastChannel('cf-app-talk-memo');
  _talkMemoCh.onmessage = (e)=>{
    if(e.data && e.data.type === 'request-client'){
      _broadcastClientName();
    }
  };
  // クライアント名入力欄の変更を監視
  const el = document.getElementById('client-name');
  if(el){
    el.addEventListener('input', _broadcastClientName);
    el.addEventListener('change', _broadcastClientName);
  }
  // 初回ブロードキャスト
  setTimeout(_broadcastClientName, 300);
}
function _broadcastClientName(){
  if(!_talkMemoCh) return;
  const el = document.getElementById('client-name');
  const name = el ? (el.value || '').trim() : '';
  _talkMemoCh.postMessage({type:'client-changed', clientName:name});
}
// データ読込時にもトリガーしたい場合のためグローバル公開
window.notifyTalkMemoClient = _broadcastClientName;
// ページ読込時にチャンネル初期化（別ウィンドウが先に開かれた場合に備えて）
document.addEventListener('DOMContentLoaded', ()=>{ setTimeout(_initTalkMemoChannel, 500); });

// プレゼンモード: オレンジのポインタ追従
let _presenterMoveHandler=null;
function togglePresenterMode(){
  const body=document.body;
  const on=!body.classList.contains('presenter-on');
  if(on){
    body.classList.add('presenter-on');
    let pt=document.getElementById('presenter-pointer');
    if(!pt){
      pt=document.createElement('div');
      pt.id='presenter-pointer';
      document.body.appendChild(pt);
    }
    _presenterMoveHandler=(e)=>{
      pt.style.left=e.clientX+'px';
      pt.style.top=e.clientY+'px';
    };
    document.addEventListener('mousemove',_presenterMoveHandler);
  }else{
    body.classList.remove('presenter-on');
    if(_presenterMoveHandler){
      document.removeEventListener('mousemove',_presenterMoveHandler);
      _presenterMoveHandler=null;
    }
  }
}

function toggleCFPanel(){
  const pr=document.querySelector('.panel-r');
  const resizer=document.querySelector('.panel-resizer-grip');
  const pl=document.querySelector('.panel-l');
  const btn=document.getElementById('btn-toggle-cf');
  const hiding=pr.style.display!=='none';
  if(hiding){
    pr.style.display='none';
    if(resizer)resizer.style.display='none';
    pl.style.width='100%';
    pl.style.minWidth='100%';
    btn.textContent='◀ CF表示';
    btn.title='CF表を表示する';
  } else {
    pr.style.display='';
    if(resizer)resizer.style.display='';
    pl.style.width='';
    pl.style.minWidth='';
    btn.textContent='▶ 入力拡大';
    btn.title='CF表を隠して入力画面を広げる';
  }
}

// ===== 入力フィールド フォーカスハイライト（イベント委譲：1回だけ登録） =====
function initInputHighlight(){
  const panel=document.querySelector('.panel-l');
  if(!panel||panel._hlInited)return;
  panel._hlInited=true;
  panel.addEventListener('focusin', e=>{
    if(e.target.matches('.inp:not([readonly]),.sel'))e.target.classList.add('inp-active');
  },{capture:true});
  panel.addEventListener('focusout', e=>{
    if(e.target.matches('.inp,.sel'))e.target.classList.remove('inp-active');
  },{capture:true});
}

// ===== セクションインデックスナビ =====
function scrollToSec(idx){
  const shs=document.querySelectorAll('.fi .sh');
  if(!shs[idx])return;
  const sh=shs[idx];
  // セクションが閉じていたら開く
  const stog=sh.querySelector('.stog');
  if(stog&&!stog.classList.contains('on'))sh.click();
  // スクロール（.fi内でスクロール）- ヘッダーバーが上部に見える位置に
  const fi=document.querySelector('.panel-l>.fi');
  const sec=sh.closest('.sec');
  const target=sec?sec.offsetTop:sh.offsetTop;
  if(fi)fi.scrollTo({top:Math.max(0, target - fi.offsetTop - 8), behavior:'smooth'});
  // アクティブ表示を更新
  updateJumpActive(idx);
}
function updateJumpActive(idx){
  document.querySelectorAll('.sec-jump-btn').forEach((b,i)=>b.classList.toggle('active',i===idx));
}
// スクロール時に現在のセクションを検出
function initScrollSpy(){
  const fi=document.querySelector('.panel-l>.fi');
  if(!fi)return;
  fi.addEventListener('scroll',function(){
    const shs=fi.querySelectorAll('.sh');
    const scrollTop=fi.scrollTop+60;
    let activeIdx=0;
    shs.forEach((sh,i)=>{if(sh.offsetTop<=scrollTop)activeIdx=i});
    updateJumpActive(activeIdx);
  });
}

// ===== 生活費カンマフォーマット =====
function initLCComma(){
  document.querySelectorAll('.lc-m,.lc-y').forEach(inp=>{
    if(!inp._lcCommaInit){
      // IME composition ガード（Mac日本語入力対策）
      let composing=false;
      inp.addEventListener('compositionstart',()=>{composing=true});
      inp.addEventListener('compositionend',()=>{composing=false;live()});
      inp.addEventListener('focus',function(){this.value=this.value.replace(/,/g,'');this.select()});
      inp.addEventListener('blur',function(){
        const v=parseFloat(this.value.replace(/,/g,''))||0;
        this.value=v?v.toLocaleString():'';
      });
      inp.addEventListener('input',function(){
        if(composing)return;
        // 数字・カンマ・ピリオド以外を除去
        this.value=this.value.replace(/[^\d.,]/g,'');
        live();
      });
      inp._lcCommaInit=true;
    }
    // 値をカンマフォーマット（復元後にも対応）
    const raw=String(inp.value).replace(/,/g,'');
    const v=parseFloat(raw)||0;
    inp.value=v?v.toLocaleString():'';
  });
}

// ===== iOS キーボード表示時の画面押し上げ防止 =====
if(/iPad|iPhone|iPod/.test(navigator.userAgent)||(/Macintosh/.test(navigator.userAgent)&&'ontouchend' in document)){
  const _iosReset=()=>{document.documentElement.scrollTop=0;document.body.scrollTop=0;window.scrollTo(0,0)};
  // visualViewport APIで画面サイズ変更を検知
  if(window.visualViewport){
    let _vvTick=null;
    window.visualViewport.addEventListener('resize',()=>{
      _iosReset();
      clearTimeout(_vvTick);
      _vvTick=setTimeout(_iosReset,120);
    });
    window.visualViewport.addEventListener('scroll',()=>{
      if(window.visualViewport.offsetTop>0)_iosReset();
    });
  }
  // input/selectフォーカス時にbodyスクロールをリセット（連続リセットで確実に抑制）
  document.addEventListener('focusin',e=>{
    if(e.target.tagName==='INPUT'||e.target.tagName==='SELECT'||e.target.tagName==='TEXTAREA'){
      _iosReset();
      setTimeout(_iosReset,50);
      setTimeout(_iosReset,150);
      setTimeout(_iosReset,300);
      setTimeout(_iosReset,600);
    }
  });
  // スクロールイベントでもbody押し上げを検知して戻す
  document.addEventListener('scroll',e=>{
    if(e.target===document||e.target===document.documentElement||e.target===document.body){
      if(document.documentElement.scrollTop>0||document.body.scrollTop>0)_iosReset();
    }
  },true);
}

// ===== 縦積みモード（幅700px以下：iPhone Duo を開いた縦向き・閉じた画面、小型スマホ） =====
// 左右2分割だと右のCF表が1〜2年分しか見えないため、「上＝CF表／仕切り／下＝入力」の上下分割にする。
// 切替は body.stack-mode クラス（CSS側で order と flex を差し替え）。PC・iPad横向きには影響しない。
// 仕切りの位置は既定で「画面の折り目（高さのちょうど真ん中）」に合わせる（ノートPCのように
// 上の画面＝CF表、下の画面＝入力）。ドラッグで変えた高さは端末ごとに localStorage(cf_stack_top) に記憶し、
// 仕切りをダブルタップ（ダブルクリック）すると折り目の位置に戻す。
const _STACK_MQ='(max-width:700px)';
function _isStackMode(){return document.body.classList.contains('stack-mode');}
window._isStackMode=_isStackMode;
// 折り目に合わせた上段（CF表）の高さ：画面の半分 − ヘッダー − 仕切りの半分
function _stackFoldTop(){
  const hdr=document.querySelector('.hdr');
  const hh=(hdr&&getComputedStyle(hdr).display!=='none')?hdr.getBoundingClientRect().height:0;
  const vh=(window.visualViewport&&window.visualViewport.height)||window.innerHeight;
  return Math.max(90,Math.round(vh/2-hh-11));
}
function _stackApplyTop(){
  const lay=document.querySelector('.layout');
  if(!lay||!_isStackMode())return;
  let h=null;try{h=parseInt(localStorage.getItem('cf_stack_top'))||null;}catch(e){}
  lay.style.setProperty('--stack-top',(h||_stackFoldTop())+'px');
}
function _stackResetToFold(){
  try{localStorage.removeItem('cf_stack_top');}catch(e){}
  _stackApplyTop();
}
window._stackResetToFold=_stackResetToFold;
(function(){
  const mq=window.matchMedia?window.matchMedia(_STACK_MQ):null;
  if(!mq)return;
  function apply(){
    const on=mq.matches;
    const was=document.body.classList.contains('stack-mode');
    document.body.classList.toggle('stack-mode',on);
    const pl=document.querySelector('.panel-l');
    const lay=document.querySelector('.layout');
    if(on){
      // 横並び時にドラッグで付いた幅指定（inline !important）は縦積みでは邪魔なので外す
      if(pl){pl.style.removeProperty('width');pl.style.removeProperty('min-width');}
      _stackApplyTop();
    }else if(lay){
      lay.style.removeProperty('--stack-top');
    }
    if(was!==on){ try{window.dispatchEvent(new Event('resize'));}catch(e){} }
  }
  if(document.body)apply(); else document.addEventListener('DOMContentLoaded',apply);
  if(mq.addEventListener)mq.addEventListener('change',apply); else if(mq.addListener)mq.addListener(apply);
  // 開閉・回転で高さが変わったら折り目の位置を取り直す（ドラッグで決めた高さがある時はそれを優先）
  let _t=null;
  window.addEventListener('resize',()=>{ if(!_isStackMode())return; clearTimeout(_t); _t=setTimeout(_stackApplyTop,120); });
})();

// パネルリサイザー（横並び：入力パネルの幅／縦積み：上段CF表の高さ）
(function(){
  const resizer=document.querySelector('.panel-resizer-grip');
  if(!resizer)return;
  let isResizing=false,startX=0,startW=0,startY=0,startH=0,stack=false,_lastTap=0;
  function _begin(x,y){
    stack=_isStackMode();
    startX=x;startY=y;
    const pl=document.querySelector('.panel-l');
    startW=pl.getBoundingClientRect().width;
    const pr=document.querySelector('.panel-r');
    startH=pr?pr.getBoundingClientRect().height:0;
    resizer.classList.add('dragging');
    pl.style.transition='none';
  }
  function _move(x,y){
    if(stack){
      const lay=document.querySelector('.layout');
      if(!lay)return;
      const total=lay.getBoundingClientRect().height;
      const dy=y-startY;
      const newH=Math.max(90,Math.min(startH+dy,total-90-22));
      lay.style.setProperty('--stack-top',newH+'px');
      try{localStorage.setItem('cf_stack_top',String(Math.round(newH)));}catch(e){}
      return;
    }
    const pl=document.querySelector('.panel-l');
    const dx=x-startX;
    const maxW=Math.max(200,window.innerWidth-150);const newW=Math.max(200,Math.min(startW+dx,maxW));
    pl.style.setProperty('width',newW+'px','important');
    pl.style.setProperty('min-width','0','important');
  }
  resizer.addEventListener('mousedown',e=>{
    isResizing=true;_begin(e.clientX,e.clientY);
    document.body.style.cursor=stack?'row-resize':'col-resize';
    document.body.style.userSelect='none';
    e.preventDefault();
  });
  document.addEventListener('mousemove',e=>{
    if(!isResizing)return;
    _move(e.clientX,e.clientY);
  });
  document.addEventListener('mouseup',()=>{
    if(!isResizing)return;
    isResizing=false;
    document.body.style.cursor='';
    document.body.style.userSelect='';
    resizer.classList.remove('dragging');
    // ★ pl は mousedown/mousemove のローカル変数だったため未定義参照エラーになる
    //   ここで再取得して transition を戻す
    const pl=document.querySelector('.panel-l');
    if(pl)pl.style.transition='';
  });
  // タッチ対応
  resizer.addEventListener('touchstart',e=>{
    // ★ iPad修正: ◀開閉ボタンの上のタップはリサイズ扱いにしない。
    //   ここで preventDefault すると iOS がクリックを発生させず、
    //   「入力パネルを閉じられない」バグになっていた。
    if(e.target&&e.target.closest&&e.target.closest('button'))return;
    // 縦積み：仕切りをダブルタップで折り目の位置に戻す
    const now=Date.now();
    if(_isStackMode()&&now-_lastTap<350){_lastTap=0;e.preventDefault();_stackResetToFold();return;}
    _lastTap=now;
    isResizing=true;_begin(e.touches[0].clientX,e.touches[0].clientY);
    e.preventDefault();
  },{passive:false});
  resizer.addEventListener('dblclick',e=>{
    if(e.target&&e.target.closest&&e.target.closest('button'))return;
    if(_isStackMode())_stackResetToFold();
  });
  window.addEventListener('touchmove',e=>{
    if(!isResizing)return;
    e.preventDefault();
    e.stopPropagation();
    _move(e.touches[0].clientX,e.touches[0].clientY);
  },{passive:false,capture:true});
  window.addEventListener('touchend',()=>{isResizing=false;resizer.classList.remove('dragging');document.querySelector('.panel-l').style.transition='';},{passive:true});
})();

// 数字入力欄：フォーカス時にカーソルを右端に配置
function setupAmtInputs(){
  document.querySelectorAll('input[type="number"]').forEach(el=>{
    // inputmode: iOS で適切なキーボードを表示
    if(!el.hasAttribute('inputmode')){
      const step=parseFloat(el.getAttribute('step')||'1');
      el.setAttribute('inputmode', step<1 ? 'decimal' : 'numeric');
    }
    el.addEventListener('focus',function(){
      setTimeout(()=>{
        const len=String(this.value).length;
        if(this.setSelectionRange){try{this.setSelectionRange(len,len)}catch(e){}}
      },10);
    });
  });
}
// 金額入力欄にカンマ表示（フォーカス外した時に表示用に変換）
function formatAmtInputs(){
  document.querySelectorAll('.amt-inp').forEach(el=>{
    if(el._commaSetup)return;
    el._commaSetup=true;
    // blur時：カンマ付きテキストに変換
    el.addEventListener('blur',function(){
      const v=parseFloat(this.value);
      if(!isNaN(v)&&this.type==='number'){
        this.type='text';
        this.value=v.toLocaleString();
        this._rawValue=v;
      }
    });
    // focus時：数値に戻す
    el.addEventListener('focus',function(){
      if(this.type==='text'&&this._rawValue!==undefined){
        // ★ v664: 裏の値が今の表示と合っているときだけ使う。合わない（CF表の切替・読込などで
        //   表示だけ書き換わった）ときは、表示されている値をそのまま使う
        const fresh=amtRawFresh(this);
        const shown=String(this.value).replace(/,/g,'');
        this.type='number';
        this.value=(fresh!==undefined)?fresh:shown;
        delete this._rawValue;
      }
    });
  });
}
// ★ レベル2最適化: MutationObserver の throttle を 200ms → 500ms に緩和
//   入力欄の動的検知が少し遅れるが、render後の重い再スキャンが減って体感軽くなる
_amtObserver=new MutationObserver(()=>{clearTimeout(_amtObserverTimer);_amtObserverTimer=setTimeout(()=>{formatAmtInputs();setupAmtInputs();},500)});
document.addEventListener('DOMContentLoaded',()=>{
  _amtObserver.observe(document.body,{childList:true,subtree:true});
  formatAmtInputs();setupAmtInputs();
});

// ★ レベル1最適化: スクロール中は hover 効果・transition を CSS で無効化
//   body.cf-scrolling   → CF表セルの hover を無効化
//   body.panel-scrolling → 入力パネルの transition / hover / pointer-events を無効化
//   両方を1つのスクロールリスナーで判定して付与する。
(function(){
  let _scrollTimer=null;
  let _scrolling=false;
  function onScroll(e){
    // ★ 入力パネルの panel-scrolling 付与は撤去（ちらつきの原因だったため）。
    //   CF表セルの hover 無効化用 cf-scrolling のみ付与する。
    //   入力パネル(.fi)のスクロールでは何もしない。
    const t=e.target;
    if(t && t.classList && (t.classList.contains('fi') || (t.closest && t.closest('.panel-l')))) return;
    if(!_scrolling){
      _scrolling=true;
      document.body.classList.add('cf-scrolling');
    }
    clearTimeout(_scrollTimer);
    _scrollTimer=setTimeout(()=>{
      document.body.classList.remove('cf-scrolling');
      _scrolling=false;
    },150);
  }
  // CF表のスクロールを監視（入力パネルは除外）
  document.addEventListener('scroll',onScroll,{passive:true,capture:true});
})();

// ===== Undo/Redo キーボードショートカット =====
document.addEventListener('keydown',e=>{
  if((e.ctrlKey||e.metaKey)&&!e.shiftKey&&e.key==='z'){e.preventDefault();undoState();}
  if((e.ctrlKey||e.metaKey)&&(e.key==='y'||(e.shiftKey&&e.key==='z'))){e.preventDefault();redoState();}
});

// ===== CF表: マウスドラッグでスクロール（パン） =====
// .tbl-wrap（通常CF・万一CF共通）を左ボタンで掴んで動かすとスクロールする。
// - 6px 動くまではパン開始しない → 普通のクリックでのセル編集はそのまま可能
// - パン開始時は編集セルの blur と選択解除、直後の click を1回だけ吸収して誤編集を防ぐ
// - スクロールバー上のドラッグはネイティブ動作を優先（パンしない）
(function(){
  let wrap=null,sx=0,sy=0,sl=0,st=0,down=false,moved=false;
  document.addEventListener('mousedown',e=>{
    if(e.button!==0)return;
    const w=e.target.closest&&e.target.closest('.tbl-wrap');
    if(!w)return;
    const r=w.getBoundingClientRect();
    if(e.clientX>r.left+w.clientWidth||e.clientY>r.top+w.clientHeight)return; // スクロールバー上
    wrap=w;sx=e.clientX;sy=e.clientY;sl=w.scrollLeft;st=w.scrollTop;down=true;moved=false;
  });
  document.addEventListener('mousemove',e=>{
    if(!down||!wrap)return;
    const dx=e.clientX-sx,dy=e.clientY-sy;
    if(!moved&&Math.abs(dx)<6&&Math.abs(dy)<6)return;
    if(!moved){
      moved=true;
      document.body.classList.add('cf-panning');
      try{const a=document.activeElement;if(a&&(a.isContentEditable||a.tagName==='INPUT'))a.blur();}catch(_){}
      try{window.getSelection().removeAllRanges();}catch(_){}
    }
    wrap.scrollLeft=sl-dx;
    wrap.scrollTop=st-dy;
    e.preventDefault();
  },{passive:false});
  document.addEventListener('mouseup',()=>{
    if(moved){
      // ドラッグ終了直後の click でセル編集が始まらないよう1回だけ吸収
      const swallow=ev=>{ev.stopPropagation();ev.preventDefault();};
      document.addEventListener('click',swallow,true);
      setTimeout(()=>{document.removeEventListener('click',swallow,true);},0);
      document.body.classList.remove('cf-panning');
    }
    down=false;wrap=null;moved=false;
  });
})();

// ===== CF全画面モード =====
// ヘッダー・入力パネルを隠してCF表だけを画面いっぱいに表示する。
// もう一度押す / Esc で元のレイアウトへ戻る（入力パネルの開閉状態は変えない）。
function toggleCfFullscreen(){
  const on=document.body.classList.toggle('cf-full');
  const b=document.getElementById('btn-cf-full');
  if(b){
    b.textContent=on?'✕ 全画面をやめる':'全画面';
    b.title=on?'元のレイアウトに戻る（Escでも戻れます）':'ヘッダーと入力パネルを隠してCF表を画面いっぱいに表示';
    b.classList.toggle('on',on);
  }
  // ★ 仕切りの◀/▶ボタン表示を状態に同期
  //   全画面に入る: パネルは隠れた状態から開始(▶) / 抜ける: 通常時の開閉状態(.hidden)に合わせる
  document.body.classList.remove('cf-full-input');
  const tp=document.getElementById('btn-toggle-panel');
  if(tp){
    if(on){ tp.textContent='▶'; tp.title='入力パネルを表示する（全画面のまま）'; }
    else{
      const hidden=document.querySelector('.panel-l')?.classList.contains('hidden');
      tp.textContent=hidden?'▶':'◀';
      tp.title=hidden?'入力パネルを表示する':'入力パネルを隠す';
    }
  }
  // 表の描画幅が変わるためリサイズ通知（全体表示フィット等の再計算用）
  try{window.dispatchEvent(new Event('resize'));}catch(e){}
}
window.toggleCfFullscreen=toggleCfFullscreen;
document.addEventListener('keydown',e=>{
  if(e.key==='Escape'&&document.body.classList.contains('cf-full'))toggleCfFullscreen();
});

// ===== 入力パネルの表示サイズ（端末ごとに記憶） =====
// ノートPCでは縮小、外部モニターでは100%など、端末単位の好みを localStorage に保存する。
// CSSのzoomは宣言幅(430px)ごと縮むため、縮めた分だけCF表が広くなる。
function setPanelZoom(pct){
  pct=Math.max(40,Math.min(110,Math.round(pct/5)*5)); // 下限40%（要望により60→40へ拡大）
  window._panelZoom=pct;
  const pl=document.querySelector('.panel-l');
  if(pl)pl.style.zoom=pct/100;
  const lb=document.getElementById('panel-zoom-label');
  if(lb)lb.textContent=pct+'%';
  try{localStorage.setItem('cf_panel_zoom',String(pct));}catch(e){}
}
window.setPanelZoom=setPanelZoom;
document.addEventListener('DOMContentLoaded',()=>{
  let z=100;
  try{z=parseInt(localStorage.getItem('cf_panel_zoom'))||100;}catch(e){}
  if(z!==100)setPanelZoom(z); else window._panelZoom=100;
});

// ===== カスタムステッパー（▲▼ボタン） =====
// ブラウザ標準のスピナーは長押しで連打モード（時間とともに加速）に入る。
// 再計算による画面の固まりと重なると「ボタンを離した」操作がブラウザに
// 届かず連打が続き、固まりが解けた瞬間に数字が一気に飛ぶ事故が起きていた。
// → 標準スピナーはCSSで全廃し、独自ボタンに置き換える:
//   - 1クリック（pointerdown）＝必ず1ステップ
//   - 長押しは500ms後から120ms間隔の一定速度。setIntervalは処理が
//     詰まっても未実行分を1回に合流させるため、構造的に暴走しない
//   - 対象: .amt-inp（金額欄・元々スピナー無し）以外の type=number
function _stepNumInput(inp,dir){
  if(!inp||inp.disabled||inp.readOnly)return;
  const step=parseFloat(inp.step)||1;
  const dec=(String(step).split('.')[1]||'').length;
  let base=parseFloat(String(inp.value).replace(/,/g,''));
  if(isNaN(base))base=0;
  let v=base+dir*step;
  const mn=inp.min!==''?parseFloat(inp.min):NaN;
  const mx=inp.max!==''?parseFloat(inp.max):NaN;
  if(!isNaN(mn)&&v<mn)v=mn;
  if(!isNaN(mx)&&v>mx)v=mx;
  v=Number(v.toFixed(dec));
  inp.value=v;
  // oninput属性・委譲リスナー（live/自動保存/ヒント更新等）を通常入力と同様に発火
  inp.dispatchEvent(new Event('input',{bubbles:true}));
}
function _attachStepper(inp){
  if(inp._hasStepper)return;
  inp._hasStepper=true;
  const box=document.createElement('span');
  box.className='num-stepper';
  const mk=(dir,ch)=>{
    const b=document.createElement('button');
    b.type='button';b.className='ns-btn';b.textContent=ch;b.tabIndex=-1;
    let delayT=null,repT=null;
    const stop=()=>{if(delayT){clearTimeout(delayT);delayT=null;}if(repT){clearInterval(repT);repT=null;}};
    b.addEventListener('pointerdown',e=>{
      e.preventDefault(); // ボタンにフォーカスを移さない（select等の既存挙動を維持）
      try{inp.focus();}catch(_){}
      _stepNumInput(inp,dir);
      delayT=setTimeout(()=>{repT=setInterval(()=>_stepNumInput(inp,dir),120);},500);
    });
    ['pointerup','pointerleave','pointercancel','lostpointercapture'].forEach(ev=>b.addEventListener(ev,stop));
    b.addEventListener('contextmenu',e=>e.preventDefault()); // iPad長押しメニュー防止
    return b;
  };
  box.appendChild(mk(1,'▲'));
  box.appendChild(mk(-1,'▼'));
  const suf=inp.closest('.suf');
  if(suf){
    suf.appendChild(box); // [入力][単位][▲▼] の並びで単位ラベルの右に付ける
  }else{
    // 裸のinput（グリッド内 width:100% 等）はflexラッパーで包んで横に付ける
    const wrap=document.createElement('span');
    wrap.className='num-stepwrap';
    inp.parentNode.insertBefore(wrap,inp);
    wrap.appendChild(inp);
    wrap.appendChild(box);
  }
}
const _STEPPER_SEL='input[type="number"]:not(.amt-inp)';
function initCustomSteppers(){
  document.querySelectorAll(_STEPPER_SEL).forEach(_attachStepper);
  if(window._stepperObs)return;
  // 動的追加された入力欄（車・保険・住み替え・万が一Q&A等）に自動付与。
  // CF表・グラフ等の右パネル(#right-body)は毎回大量のDOM置換が走るうえ
  // 対象欄が無いため監視から除外（パフォーマンス対策）。
  window._stepperObs=new MutationObserver(muts=>{
    for(const m of muts){
      const t=m.target;
      if(t&&t.nodeType===1&&(t.id==='right-body'||(t.closest&&t.closest('#right-body'))))continue;
      for(const node of m.addedNodes){
        if(node.nodeType!==1)continue;
        if(node.matches&&node.matches(_STEPPER_SEL))_attachStepper(node);
        else if(node.querySelectorAll)node.querySelectorAll(_STEPPER_SEL).forEach(_attachStepper);
      }
    }
  });
  window._stepperObs.observe(document.body,{childList:true,subtree:true});
}
if(document.readyState==='loading')document.addEventListener('DOMContentLoaded',initCustomSteppers);
else initCustomSteppers();
