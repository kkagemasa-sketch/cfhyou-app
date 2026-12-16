// loan-calc.js — ローン計算・金利管理

// 元利均等：毎月同額
function mpay(a,y,r){
  if(!a||a<=0)return 0;
  const mr=r/100/12, n=y*12;
  if(mr===0)return Math.round(a*10000/n)/10000;
  const cpd=Math.pow(1+mr,n); // 複利係数（二重計算を排除）
  return Math.round(a*10000*mr*cpd/(cpd-1)/10000*100)/100;
}
// 元金均等：年ごとの返済額（元金部分は均等、利息は残高×金利）
function mpay_gankin_year(a,y,r,yi){
  // yi=経過年数(0始まり)。その年の年間返済額を返す（万円）
  if(!a||a<=0||yi>=y)return 0;
  const principal=a/y;// 年間元金返済額（万円）
  const bal_start=a-principal*yi;// 期初残高
  const interest=bal_start*(r/100);// 年間利息
  return Math.round((principal+interest)*10)/10;
}
// 元金均等：ローン残高
function lbal_gankin(a,y,yi){
  if(!a||a<=0||yi>=y)return 0;
  return Math.round(a*(1-yi/y)*10)/10;
}
function lbal(p,y,r,yi){if(yi>=y)return 0;const mr=r/100/12,n=y*12,m=yi*12;if(mr===0)return p*(1-yi/y);return Math.round(p*10000*(Math.pow(1+mr,n)-Math.pow(1+mr,m))/(Math.pow(1+mr,n)-1))/10000}

function syncRateBase(){
  const v=document.getElementById('rate-base')?.value||'0.5';
  const d=document.getElementById('rate-base-dummy');
  if(d)d.value=v;
}
// ── 金利変更の行（単独ローン）──
// ★ 行の番号は「今ある行の最大+1」で振る（v663）。
//   以前は件数(rCnt)で振っていたため、途中の行を × で消してから足すと同じ番号の行が2つでき、
//   新しい行に入れた金利が読まれなかった（先にある同じ番号の行の値が使われた）。
function _rateRows(p){return [...document.querySelectorAll(p?`#rate-${p}-cont > div[id^="rs-${p}-"]`:'#rate-cont > div[id^="rs-"]')]}
function _rateRowNo(el){return parseInt(el.id.split('-').pop())||0}
// 行の並びに合わせて「変更1・変更2…」の見出しと「＋追加」ボタンの表示をそろえる
function _syncRateUI(p){
  const rows=_rateRows(p);
  rows.forEach((el,i)=>{const l=el.querySelector('.dlbl');if(l)l.textContent=`変更${i+1}`;});
  const btn=$(p?`btn-add-rate-${p}`:'btn-add-rate');
  if(btn)btn.style.display=rows.length>=5?'none':'';
  if(p==='h')rHCnt=rows.length;else if(p==='w')rWCnt=rows.length;else rCnt=rows.length;
}
// 「＋金利変更を追加」「×」を押したとき用: すぐCF表を計算し直し、自動保存もかける
//   （以前は押しただけではCF表が変わらず、ほかの欄を触るまで古い数字のままだった）
function rateStepChanged(){
  if(typeof live==='function')live();
  if(typeof scheduleAutoSave==='function')scheduleAutoSave();
}
function addRate(){
  const rows=_rateRows();
  if(rows.length>=5){alert('最大5回まで');return 0}
  const id=rows.reduce((m,el)=>Math.max(m,_rateRowNo(el)),0)+1;
  const el=document.createElement('div');el.id=`rs-${id}`;el.className='drow drow-4';
  // 前の段階（一番下の行）の金利+1%・開始年+5年をデフォルト値にする
  const lastNo=rows.length?_rateRowNo(rows[rows.length-1]):0;
  let prevRate=fv('rate-base');
  const prevEl=lastNo?document.getElementById(`rsr-${lastNo}`):null;
  if(prevEl)prevRate=parseFloat(prevEl.value)||prevRate;
  const newRate=(prevRate+1).toFixed(2);
  const prevFrom=lastNo?parseInt(document.getElementById(`rsf-${lastNo}`)?.value)||11:0;
  const newFrom=lastNo?prevFrom+5:11;
  el.innerHTML=`<span class="dlbl" style="color:var(--amber)">変更${rows.length+1}</span>
    <div class="suf"><input class="inp age-inp" id="rsf-${id}" onfocus="scrollToCFRow('lRep')" onblur="cfRowBlur()" type="number" value="${newFrom}" min="1" max="50" oninput="live()"><span class="sl">年目〜</span></div>
    <div class="suf"><input class="inp amt-inp" id="rsr-${id}" onfocus="scrollToCFRow('lRep')" onblur="cfRowBlur()" type="number" value="${newRate}" min="0" max="15" step="0.01" oninput="live()"><span class="sl">%</span></div>
    <button class="btn-rm" onclick="rmRate(${id});rateStepChanged()">×</button>`;
  $('rate-cont').appendChild(el);
  _syncRateUI();
  return id;
}
function rmRate(id){$(`rs-${id}`)?.remove();_syncRateUI()}
function getRates(){
  const s=[{from:0,rate:fv('rate-base')}];
  document.querySelectorAll('[id^="rsf-"]').forEach(el=>{
    const parts=el.id.split('-');
    if(parts.length!==2)return; // ペアローン用(rsf-h-1等)を除外
    const id=parts[1];
    const fromYr=(parseInt(el.value)||0)-1; // UI「○年目」→内部index（0始まり）に変換
    s.push({from:fromYr,rate:parseFloat($(`rsr-${id}`)?.value)||0});
  });
  return s.sort((a,b)=>a.from-b.from);
}
function effRate(yr,rates){let r=rates[0]?.rate??0.5;for(const s of rates)if(yr>=s.from)r=s.rate;return r}

// ── ペアローン段階金利 ──
let rHCnt=0, rWCnt=0;
function addPairRate(p){
  const rows=_rateRows(p);
  if(rows.length>=5){alert('最大5回まで');return 0}
  const id=rows.reduce((m,el)=>Math.max(m,_rateRowNo(el)),0)+1;
  const el=document.createElement('div');el.id=`rs-${p}-${id}`;el.className='drow drow-4';
  const lastNo=rows.length?_rateRowNo(rows[rows.length-1]):0;
  let prevRate=fv(`rate-${p}-base`);
  const prevEl=lastNo?document.getElementById(`rsr-${p}-${lastNo}`):null;
  if(prevEl)prevRate=parseFloat(prevEl.value)||prevRate;
  const newRate=(prevRate+1).toFixed(2);
  const prevFrom=lastNo?parseInt(document.getElementById(`rsf-${p}-${lastNo}`)?.value)||11:0;
  const newFrom=lastNo?prevFrom+5:11;
  el.innerHTML=`<span class="dlbl" style="color:var(--amber)">変更${rows.length+1}</span>
    <div class="suf"><input class="inp age-inp" id="rsf-${p}-${id}" onfocus="scrollToCFRow('lRep')" onblur="cfRowBlur()" type="number" value="${newFrom}" min="1" max="50" oninput="live()"><span class="sl">年目〜</span></div>
    <div class="suf"><input class="inp amt-inp" id="rsr-${p}-${id}" onfocus="scrollToCFRow('lRep')" onblur="cfRowBlur()" type="number" value="${newRate}" min="0" max="15" step="0.01" oninput="live()"><span class="sl">%</span></div>
    <button class="btn-rm" onclick="rmPairRate('${p}',${id});rateStepChanged()">×</button>`;
  $(`rate-${p}-cont`).appendChild(el);
  _syncRateUI(p);
  return id;
}
function rmPairRate(p,id){$(`rs-${p}-${id}`)?.remove();_syncRateUI(p)}
function getPairRates(p){
  const s=[{from:0,rate:fv(`rate-${p}-base`)}];
  document.querySelectorAll(`[id^="rsf-${p}-"]`).forEach(el=>{
    const id=el.id.split('-')[2];
    const fromYr=(parseInt(el.value)||0)-1;
    s.push({from:fromYr,rate:parseFloat($(`rsr-${p}-${id}`)?.value)||0});
  });
  return s.sort((a,b)=>a.from-b.from);
}
