// income.js — 収入ステップ・手取り計算・年金

// ===== 遺族厚生年金の概算ヒント更新 =====
function updateSurvHint(p){
  const gross=fv(`${p}-gross-monthly`)||0;
  const bonus=fv(`${p}-gross-bonus`)||0;
  const hintEl=document.getElementById(`${p}-surv-hint`);
  if(!hintEl)return;
  if(gross<=0){
    hintEl.textContent='入力すると遺族厚生年金の目安を表示します';
    hintEl.style.color='var(--light)';
    return;
  }
  const start=iv(`pension-${p}-start`)||22;
  const retA=p==='h'?(iv('retire-age')||60):(iv('w-retire-age')||60);
  const joinM=Math.min(480,Math.max((retA-start)*12,300));
  // 収入ステップがあれば精密計算、なければ額面月収×0.75で推定
  let hyojun;
  const avgH=calcAvgHyojun(p, start, retA);
  if(avgH!==null){
    hyojun=avgH;
  }else{
    const capped=Math.min(gross,65);
    const bonusCapped=Math.min(bonus,300);
    hyojun=(capped*12+bonusCapped)/12*0.75;
  }
  const iko=Math.round(hyojun*5.481/1000*joinM*0.75*10)/10;
  hintEl.textContent=`遺族厚生年金（目安）約${iko}万円/年（就職${start}歳・退職${retA}歳）`;
  hintEl.style.color='#3a8a3a';
}

// ===== 現在年齢 → 段階１開始年齢 の単方向連動 =====
function syncStep1From(person, ageEl){
  const age=parseInt(ageEl.value)||0;
  if(age<=0)return;
  const el=document.getElementById(`${person}-is-1-from`);
  if(el)el.value=age;
}

function setRetirePay(on){
  retirePayOn=on;
  document.getElementById('rp-yes').classList.toggle('on', on);
  document.getElementById('rp-no').classList.toggle('on', !on);
  document.getElementById('rp-fields').style.display=on?'':'none';
  if(!on){
    const rp=document.getElementById('retire-pay');
    if(rp)rp.value='';
  }
  live();
}

function setWRetirePay(on){
  wRetirePayOn=on;
  document.getElementById('w-rp-yes').classList.toggle('on', on);
  document.getElementById('w-rp-no').classList.toggle('on', !on);
  document.getElementById('w-rp-fields').style.display=on?'':'none';
  if(!on){
    const rp=document.getElementById('w-retire-pay');
    if(rp)rp.value='';
  }
  live();
}

// ===== 手取り計算機 =====
let _calcTypeH='emp', _calcTypeW='emp'; // 'emp'=正社員, 'fuyo'=扶養内パート
function setCalcType(person,type){
  if(person==='h'){
    _calcTypeH=type;
    $('calc-type-emp')?.classList.toggle('on',type==='emp');
    $('calc-type-fuyo')?.classList.toggle('on',type==='fuyo');
    const note=$('calc-note');
    if(note)note.textContent=type==='fuyo'?'※扶養内パート：社会保険は配偶者の扶養に加入（自己負担なし）':'※会社員・協会けんぽ標準モデルによる概算';
    calcTakeHome();
  }else{
    _calcTypeW=type;
    $('w-calc-type-emp')?.classList.toggle('on',type==='emp');
    $('w-calc-type-fuyo')?.classList.toggle('on',type==='fuyo');
    const note=$('w-calc-note');
    if(note)note.textContent=type==='fuyo'?'※扶養内パート：社会保険は配偶者の扶養に加入（自己負担なし）':'※会社員・協会けんぽ標準モデルによる概算';
    calcTakeHomeW();
  }
}
// 配偶者控除の自動判定（住宅ローン控除の「推定額面」逆算と同じ判定式に統一）
// selfPerson: 'h'|'w'。単身世帯/共働き(配偶者の手取り103万超)は控除なし。
function _autoSpouseDed(selfGross, selfPerson){
  if(typeof householdType!=='undefined'&&householdType==='single')return false;
  const spouseNet=fv(selfPerson==='h'?'w-is-1-net-from':'h-is-1-net-from')||0;
  // 手取り121万以下は税負担ほぼゼロで額面≒手取り → そのまま推定額面に使う。
  // 121万超は額面123万超（=配偶者控除の対象外・令和7年度改正後基準）とみなす
  const spouseGrossEst = spouseNet<=121 ? spouseNet : 9999;
  return canApplySpouseDed(selfGross, spouseGrossEst);
}
function calcTakeHomeBase(gross, resultId, detailId, isFuyo, age, spouseDed, fuyoDed){
  const result = document.getElementById(resultId);
  const detail = document.getElementById(detailId);
  if(!gross||gross<=0){
    if(result)result.textContent='―';
    if(detail)detail.style.display='none';
    return;
  }
  // 扶養内パート：社会保険料なし（配偶者の社保に加入）
  // 年齢未指定なら40歳想定（介護保険料加算済みの率）
  const _age = (typeof age==='number' && age>=0) ? age : 40;
  const shakai = isFuyo ? 0 : Math.round(gross * calcShakaiRate(_age) * 10) / 10;
  const kyuyo = calcKyuyoDed(gross);
  const grossSyotoku = Math.max(0, gross - kyuyo);
  const [kisoIt, kisoJu] = calcKisoDed(grossSyotoku);
  const taxableBase = Math.max(0, grossSyotoku - shakai - kisoIt);
  // ★ 配偶者控除: 旧コードは「一律適用（簡略）」だったため、共働き世帯では
  //   住宅ローン控除の推定額面(共働き=控除なしで逆算)と約17万円ズレていた。
  //   呼び出し元で判定した spouseDed に従う（判定式は控除側 canApplySpouseDed と同一）。
  const _spDedIt = spouseDed ? 38 : 0;
  const _spDedJu = spouseDed ? 33 : 0;
  // 扶養控除（16-18歳:38/33万、19-22歳:63/45万・特定親族特別控除）— 主たる生計者にのみ適用
  const _fuIt = fuyoDed ? (fuyoDed.it||0) : 0;
  const _fuJu = fuyoDed ? (fuyoDed.ju||0) : 0;
  const taxable = Math.max(0, taxableBase - _spDedIt - _fuIt);
  let income_tax = 0;
  // 扶養内パート：給与収入160万以下は所得税0
  // （令和7年度改正後: 給与所得控除65万+基礎控除95万=160万 — いわゆる「160万円の壁」）
  if(!isFuyo || gross > 160){
    income_tax = calcIncomeTax(taxable);
  }
  // 住民税：非課税基準は自治体によるが概ね110万以下で非課税
  // （給与所得控除65万+非課税限度45万=110万。令和7年度改正で100万→110万に）
  let jumin;
  if(isFuyo && gross <= 110){
    jumin = 0; // 住民税非課税
  } else {
    const juminTaxable = Math.max(0, grossSyotoku - shakai - kisoJu - _spDedJu - _fuJu);
    jumin = calcJuminTax(juminTaxable);
  }
  const takeHome = Math.round((gross - shakai - income_tax - jumin) * 10) / 10;
  if(result)result.textContent = takeHome.toLocaleString(undefined,{minimumFractionDigits:1,maximumFractionDigits:1}) + '万円';
  if(detail){
    detail.style.display='block';
    const shakaiD=Math.round(shakai*10)/10;
    const itaxD=Math.round(income_tax*10)/10;
    const juminD=Math.round(jumin*10)/10;
    let html = `社会保険料：<strong>${shakaiD.toLocaleString()}万円</strong>　所得税：<strong>${itaxD.toLocaleString()}万円</strong>　住民税：<strong>${juminD.toLocaleString()}万円</strong>`;
    html += `<div style="font-size:10px;color:var(--muted);margin-top:3px">配偶者控除：${spouseDed?'適用':'なし'}（家族構成・配偶者の収入から自動判定。住宅ローン控除の推定額面と同じ基準）</div>`;
    if(_fuIt>0){
      const _fuParts=[];
      if(fuyoDed.n16_18>0)_fuParts.push(`16〜18歳×${fuyoDed.n16_18}人`);
      if(fuyoDed.n19_22>0)_fuParts.push(`19〜22歳×${fuyoDed.n19_22}人`);
      html += `<div style="font-size:10px;color:var(--muted);margin-top:2px">扶養控除：${_fuIt}万円（${_fuParts.join('・')}・お子様の現在年齢から自動判定）</div>`;
    }
    // 扶養内パートで壁を超えている場合に注意表示
    if(isFuyo && gross > 130){
      html += `<div style="color:#d63a2a;font-weight:600;margin-top:4px">年収130万超：社会保険の扶養から外れる可能性があります</div>`;
    } else if(isFuyo && gross > 106){
      html += `<div style="color:#e67e22;font-weight:600;margin-top:4px">年収106万超：週20時間以上の勤務なら社保加入の可能性あり（2026年10月から賃金要件が撤廃され、加入対象は順次拡大中）</div>`;
    }
    detail.innerHTML = html;
  }
}
// 現在の子の年齢一覧（扶養控除の自動判定用）
function _childrenNowForFuyo(){
  return [...document.querySelectorAll('input[id^="ca-"]')].map(e=>({age:parseInt(e.value)||0}));
}
function calcTakeHomeW(){
  // 奥様の年齢を自動取得（未入力時は40歳想定）
  // 扶養控除は主たる生計者(ご主人側)に付ける想定のため奥様側には適用しない（二重適用防止）
  const age = parseInt(document.getElementById('wife-age')?.value);
  calcTakeHomeBase(fv('w-calc-gross'),'w-calc-result','w-calc-detail',_calcTypeW==='fuyo', isNaN(age)?undefined:age, _autoSpouseDed(fv('w-calc-gross'),'w'));
}
function calcTakeHome(){
  // ご主人様の年齢を自動取得（未入力時は40歳想定）
  const age = parseInt(document.getElementById('husband-age')?.value);
  calcTakeHomeBase(fv('calc-gross'),'calc-result','calc-detail',_calcTypeH==='fuyo', isNaN(age)?undefined:age, _autoSpouseDed(fv('calc-gross'),'h'), calcFuyoDed(_childrenNowForFuyo(),0));
}

// ===== 年金概算計算 =====
function calcPension(person){
  const isH = person==='h';
  const startAge = iv(`pension-${person}-start`)||22;
  const retireAge = isH ? (iv('retire-age')||60) : (iv('w-retire-age')||60);
  // 加入月数（最大480ヶ月=40年）
  const months = Math.min(480, Math.max(0, retireAge - startAge) * 12);
  // 扶養内パート（第3号）の年は厚生年金に入らない（基礎年金は満額のまま）
  const p3Yrs = (typeof part3Years==='function') ? part3Years(person, startAge, retireAge) : 0;
  const koseiMonths = Math.max(0, Math.min(480, Math.max(0, retireAge - startAge - p3Yrs) * 12));
  // 生涯平均標準報酬月額を精密計算（収入ステップ活用）
  let avgMonthly;
  const avgH=calcAvgHyojun(person, startAge, retireAge);
  if(avgH!==null){
    avgMonthly=Math.round(avgH);
  }else{
    // フォールバック: ステップ端の平均から推計
    const steps = getStepsForPension(person);
    const avgNet = steps.length > 0 ? steps.reduce((s,v)=>s+v,0)/steps.length : (isH?541:322);
    const _coeff=avgNet<300?0.84:avgNet<500?0.80:avgNet<700?0.77:avgNet<900?0.74:avgNet<1100?0.71:0.68;
    // 額面入力モードならステップ値=額面のため係数変換は不要
    const avgGrossYear = (typeof isGrossInputMode==='function'&&isGrossInputMode(person)) ? Math.round(avgNet) : Math.round(avgNet / _coeff);
    avgMonthly = Math.round(avgGrossYear / 12);
  }
  // 老齢厚生年金（本来水準）= 平均標準報酬月額 × 5.481/1000 × 加入月数
  const koseiRaw = Math.round(avgMonthly * 5.481 / 1000 * koseiMonths);
  // 老齢基礎年金 = 満額（令和8年度84.73万円）× 加入月数/480 ※旧: 80万のハードコード
  const kisoRaw = Math.round(KISO_FULL_AMT * months / 480);
  // 手取り化: 公的年金等控除・社保天引き・所得税・住民税の詳細計算
  // ※旧: 一律×0.85。標準的な年金額(150〜250万)で年7〜9万円の過小評価があった
  const grossP = koseiRaw + kisoRaw;
  const bd = breakdownPension65plus(grossP);
  const total = bd ? Math.round(bd.net) : 0;
  // 入力欄に反映
  const el = document.getElementById(`pension-${person}`);
  if(el) el.value = total;
  // ヒントに内訳表示
  const hint = document.getElementById(`${person}-pension-hint`);
  if(hint&&bd) hint.textContent = `✓ 額面${grossP}万（厚生${koseiRaw}万+基礎${kisoRaw}万）− 社保${bd.shakai}万 − 税${Math.round((bd.itax+bd.jumin)*10)/10}万 = 手取り${total}万円/年（平均月収${avgMonthly}万・加入${Math.round(months/12)}年${p3Yrs>0?`うち厚生年金${Math.round(koseiMonths/12)}年・扶養内パート${p3Yrs}年`:''}）`;
  live();
}
// ===== 繰上げ・繰下げ受給の調整率計算 =====
// 繰上げ（60-64歳）: -0.4%/月（最大-24%）
// 繰下げ（66-75歳）: +0.7%/月（最大+84%）
// 2022年4月以降の現行制度に準拠
function calcPensionAdjustRate(receiveAge){
  const age = Math.max(60, Math.min(75, receiveAge||65));
  if(age < 65){
    const months = (65 - age) * 12;
    return 1 - 0.004 * months;   // 例: 60歳 → 0.76
  }else if(age > 65){
    const months = (age - 65) * 12;
    return 1 + 0.007 * months;   // 例: 70歳 → 1.42, 75歳 → 1.84
  }
  return 1.0;
}

// 損益分岐年齢（65歳受給 vs 選択した年齢の累計受給額が一致する年齢）
// 繰上げ: 選択年齢からrate×Bを受け取り続け、65歳からのBと比較
// 繰下げ: 選択年齢からrate×Bを受け取り、65歳からのBの累計に追いつく年齢
function calcPensionBreakeven(receiveAge){
  const age = receiveAge||65;
  if(age === 65) return null;
  const rate = calcPensionAdjustRate(age);
  // 年齢Xで累計が一致: rate*(X-age) = 1*(X-65)
  // rate*X - rate*age = X - 65
  // X*(rate-1) = rate*age - 65
  // X = (rate*age - 65) / (rate - 1)
  const X = (rate*age - 65) / (rate - 1);
  const years = Math.floor(X);
  const monthsFrac = Math.round((X - years) * 12);
  return { ageYears: years, ageMonths: monthsFrac, advantage: age>65?'繰下げ':'繰上げ' };
}

// 受給開始年齢・金額に応じてヒント表示を更新
function updatePensionAdjustHint(person){
  const receiveAge = iv(`pension-${person}-receive`)||65;
  const baseAmt = fv(`pension-${person}`)||0;
  const noAdjustCb = document.getElementById(`pension-${person}-noadjust`);
  const hintEl = document.getElementById(`${person}-pension-adjust-hint`);
  const baseHintEl = document.getElementById(`${person}-pension-hint`);
  if(!hintEl) return;
  const rate = calcPensionAdjustRate(receiveAge);
  const pct = Math.round((rate - 1) * 1000) / 10;   // 少数第1位
  // ★ 調整は「額面」に適用し、受給開始年齢での手取りを詳細計算で表示
  //   （65歳未満は公的年金等控除60万円のため手取り率が下がる）
  const _grossB = estimatePensionGrossFromNet(baseAmt);
  const _grossAdj = Math.round(_grossB * rate * 10) / 10;
  const _bdAdj = breakdownPensionAt(_grossAdj, receiveAge);
  const adjusted = _bdAdj ? Math.round(_bdAdj.net) : 0;
  // 繰上げの場合、65歳以降は控除が110万円に戻り手取りが増える
  const _bd65 = receiveAge < 65 ? breakdownPension65plus(_grossAdj) : null;
  const adjusted65 = _bd65 ? Math.round(_bd65.net) : 0;
  const be = calcPensionBreakeven(receiveAge);
  // 基本ヒント（受給開始年齢）を更新
  if(baseHintEl) baseHintEl.textContent = `${receiveAge}歳〜 受給`;
  if(receiveAge === 65){
    hintEl.style.display = 'none';
    return;
  }
  const sign = pct>0?'+':'';
  const label = receiveAge<65?'▼ 繰上げ':'▲ 繰下げ';
  const noAdj = noAdjustCb?.checked;
  let mainText='';
  if(noAdj){
    // 自動調整OFFのとき: 「実際に使う値」を強調し、参考として調整後の値を併記
    mainText = `${label} ${receiveAge}歳 受給<br>
      <strong style="color:#1e3a5f;font-size:12px">CF表には ${baseAmt}万円/年 を基準に反映（自動調整OFF）</strong>
      <span style="color:#94a3b8;font-size:10px">　参考: 制度どおりの調整なら手取り約 ${adjusted}万円/年${receiveAge<65?`（65歳からは約 ${adjusted65}万円/年）`:''}</span>`;
  } else {
    mainText = `${label} ${receiveAge}歳 受給 → 調整率 <strong>${sign}${pct}%</strong>（額面換算で調整 → 手取り約 ${adjusted}万円/年${receiveAge<65?`、65歳からは控除が増えて約 ${adjusted65}万円/年`:''}）<br>
      <strong style="color:#b8860b">→ CF表には受給時の年齢に応じた手取りを反映</strong>`;
  }
  let beTxt = '';
  if(be){
    beTxt = `<br>損益分岐: <strong>${be.ageYears}歳${be.ageMonths}ヶ月</strong>頃までに亡くなる場合は65歳受給が有利、それ以降まで生きる場合は${be.advantage}が有利`;
  }
  hintEl.innerHTML = mainText + beTxt;
  hintEl.style.display = 'block';
}

window.calcPensionAdjustRate = calcPensionAdjustRate;
window.calcPensionBreakeven = calcPensionBreakeven;
window.updatePensionAdjustHint = updatePensionAdjustHint;

function getStepsForPension(person){
  const nets=[];
  const ids=new Set();
  document.querySelectorAll(`[id^="${person}-is-"]`).forEach(el=>{
    const m=el.id.match(new RegExp(`^${person}-is-(\\d+)-`));
    if(m)ids.add(`${person}-is-${m[1]}`);
  });
  ids.forEach(base=>{
    const nf=_amtVal(document.getElementById(`${base}-net-from`));
    const nt=_amtVal(document.getElementById(`${base}-net-to`))||nf;
    if(nf>0)nets.push(nf,nt);
  });
  return nets;
}

function syncNextStepFrom(id){
  // id形式: h-is-1 → 次は h-is-2
  const m=id.match(/^([hw]-is-)(\d+)$/);
  if(!m)return;
  const nextId=m[1]+(parseInt(m[2])+1);
  const toEl=document.getElementById(id+'-to');
  const fromEl=document.getElementById(nextId+'-from');
  if(!toEl||!fromEl)return;
  const toVal=parseInt(toEl.value)||0;
  if(toVal>0)fromEl.value=toVal+1;
  live();
}
function addIncomeStep(person){
  const cnt = person==='h' ? ++hIncomeCnt : ++wIncomeCnt;
  const id = `${person}-is-${cnt}`;
  const hAge = parseInt(document.getElementById('husband-age')?.value)||30;
  const wAge = parseInt(document.getElementById('wife-age')?.value)||29;
  const baseAge = person==='h' ? hAge : wAge;
  // 直前ステップの終了年齢+1 を開始年齢にデフォルト設定
  const cont = document.getElementById(`${person}-income-cont`);
  const prevTos = cont ? cont.querySelectorAll('[id$="-to"]:not([id*="-net-to"])') : [];
  const lastTo = prevTos.length > 0 ? (parseInt(prevTos[prevTos.length-1].value)||0) : 0;
  const defFrom = lastTo > 0 ? lastTo + 1 : baseAge;
  const defTo = defFrom + 10;
  const el=document.createElement('div');
  el.id=id;
  el.style.cssText='background:var(--gray-bg);border:1px solid var(--border);border-radius:var(--rs);padding:8px 10px;margin-bottom:6px';
  el.dataset.collapsed='false'; // 初期は展開（新規追加時に入力できるよう）
  el.innerHTML=`
    <!-- 折りたたみ時の要約行（クリックで開閉） -->
    <div id="${id}-header" onclick="toggleIncomeStep('${id}')" style="display:flex;align-items:center;gap:8px;cursor:pointer;margin-bottom:6px;user-select:none">
      <span id="${id}-chev" style="font-size:10px;color:#64748b;width:10px;flex-shrink:0">▼</span>
      <span style="font-size:11px;font-weight:700;color:var(--navy);flex-shrink:0">段階${cnt}</span>
      <span id="${id}-summary" style="font-size:11px;color:#475569;flex:1;overflow:hidden;text-overflow:ellipsis;white-space:nowrap"></span>
      <button class="btn-rm" onclick="event.stopPropagation();document.getElementById('${id}').remove();if(typeof calcPension==='function')calcPension('${id.startsWith('h-')?'h':'w'}');live()" style="flex-shrink:0">×</button>
    </div>
    <div id="${id}-body">
    <div style="display:grid;grid-template-columns:1fr auto 1fr;gap:6px;align-items:center;margin-bottom:6px">
      <div class="fg">
        <label class="lbl">開始年齢</label>
        <div class="suf"><input class="inp age-inp" id="${id}-from" type="number" onfocus="scrollToCFRowRange(this.id.includes('h-is')?'hInc':'wInc','${id}-from','${id}-to')" onblur="cfRowBlur();updateIncomeStepSummary('${id}')" value="${defFrom}" min="18" max="80" oninput="calcStepHint('${id}')"><span class="sl">歳</span></div>
      </div>
      <div style="font-size:13px;color:var(--muted);text-align:center;padding-top:18px">→</div>
      <div class="fg">
        <label class="lbl">終了年齢</label>
        <div class="suf"><input class="inp age-inp" id="${id}-to" type="number" onfocus="scrollToCFRowRange(this.id.includes('h-is')?'hInc':'wInc','${id}-from','${id}-to')" onblur="cfRowBlur();updateIncomeStepSummary('${id}')" value="${defTo}" min="18" max="80" oninput="calcStepHint('${id}');syncNextStepFrom('${id}')"><span class="sl">歳</span></div>
      </div>
    </div>
    <div style="display:flex;gap:4px;margin-bottom:6px">
      <button class="btn-tog on" id="${id}-mode-amt" onclick="setStepMode('${id}','amt')" style="flex:1;padding:6px 4px">金額で入力</button>
      <button class="btn-tog" id="${id}-mode-pct" onclick="setStepMode('${id}','pct')" style="flex:1;padding:6px 4px">割合で入力</button>
    </div>
    <div style="display:flex;align-items:center;gap:6px;margin-bottom:6px">
      <span style="font-size:10px;font-weight:700;color:var(--muted);white-space:nowrap">働き方</span>
      <select class="sel" id="${id}-wt" onchange="onStepWorkTypeChange('${id}')" style="flex:1;font-size:11px;padding:4px 6px">
        <option value="">全体の設定に合わせる</option>
        <option value="kaishain">会社員</option>
        <option value="komuin">公務員</option>
        <option value="part">扶養内パート（社会保険なし）</option>
        <option value="shaho-part">社保ありパート（厚生年金に加入）</option>
      </select>
    </div>
    <div id="${id}-amt-body">
      <div style="display:grid;grid-template-columns:1fr auto 1fr;gap:6px;align-items:center">
        <div class="fg">
          <label class="lbl">開始時の手取り年収</label>
          <div class="suf"><input class="inp amt-inp" id="${id}-net-from" type="number" onfocus="scrollToCFRowRange(this.id.startsWith('h')?'hInc':'wInc','${id}-from','${id}-to')" onblur="cfRowBlur();updateIncomeStepSummary('${id}')" value="" placeholder="例:500" min="0" oninput="calcStepHint('${id}')"><span class="sl">万円</span></div>
        </div>
        <div style="font-size:13px;color:var(--muted);text-align:center;padding-top:18px">→</div>
        <div class="fg">
          <label class="lbl">終了時の手取り年収</label>
          <div class="suf"><input class="inp amt-inp" id="${id}-net-to" type="number" onfocus="scrollToCFRowRange(this.id.startsWith('h')?'hInc':'wInc','${id}-from','${id}-to')" onblur="cfRowBlur();updateIncomeStepSummary('${id}')" value="" placeholder="例:1000" min="0" oninput="calcStepHint('${id}')"><span class="sl">万円</span></div>
        </div>
      </div>
    </div>
    <div id="${id}-pct-body" style="display:none">
      <div class="fg">
        <label class="lbl">直前の手取りに対する割合</label>
        <div class="suf"><input class="inp" id="${id}-pct" type="number" value="100" min="0" max="200" step="5" oninput="calcPctIncome('${id}')" style="font-size:14px;font-weight:700;width:80px"><span class="sl">%</span></div>
      </div>
      <div id="${id}-pct-hint" style="font-size:11px;color:#2d7dd2;margin-top:4px"></div>
    </div>
    <div id="${id}-hint" style="font-size:11px;color:#3a8a3a;margin-top:6px;font-weight:600">手取り：― 万円 → ― 万円</div>
    <div style="display:flex;align-items:center;gap:6px;margin-top:8px;padding-top:7px;border-top:1px solid var(--border);flex-wrap:wrap">
      <label title="この段階は育休期間" style="display:inline-flex;align-items:center;gap:3px;font-size:10px;font-weight:700;color:#d97706;cursor:pointer;white-space:nowrap;background:#fff3e0;border:1px solid #ffb74d;border-radius:4px;padding:3px 6px;user-select:none">
        <input type="checkbox" id="${id}-matleave" onchange="onMatLeaveToggle('${id}');updateIncomeStepSummary('${id}')" style="margin:0;cursor:pointer;accent-color:#d97706">
        育休
      </label>
      <button type="button" id="${id}-ml-recalc" title="給付金を再計算（前段階の手取りから）" onclick="applyMatLeaveBenefit('${id}');live()" style="display:none;font-size:10px;background:#fff;border:1px solid #ffb74d;color:#d97706;border-radius:4px;padding:3px 6px;cursor:pointer;white-space:nowrap">給付金再計算</button>
      <span style="font-size:10px;font-weight:700;color:var(--muted);white-space:nowrap">イベント</span>
      <input id="${id}-leave" class="inp" oninput="live()" onblur="updateIncomeStepSummary('${id}')" style="font-size:11px;padding:4px 8px;border-radius:5px;flex:1;min-width:120px" placeholder="例:産休・育休、時短、転職 等" value="">
      <span style="font-size:10px;color:var(--muted);white-space:nowrap">← CF表のイベント行に表示</span>
    </div>
    </div><!-- /body -->`;
  // 働き方の初期値：直前の段階と同じ（無ければ「全体の設定に合わせる」）
  const _prevWts=cont?cont.querySelectorAll('select[id$="-wt"]'):[];
  const _prevWt=_prevWts.length?_prevWts[_prevWts.length-1].value:'';
  const _wtSel=el.querySelector(`#${id}-wt`);
  if(_wtSel)_wtSel.value=_prevWt;
  document.getElementById(`${person}-income-cont`).appendChild(el);
  // 初期サマリーを描画（空の状態）
  if(typeof updateIncomeStepSummary==='function') updateIncomeStepSummary(id);
  // 額面入力モード中は新規ステップのラベルも額面表記に合わせる
  if(typeof applyIncomeModeLabels==='function') applyIncomeModeLabels();
  live();
}

// ===== 収入の入力モード（額面/手取り）切替 =====
// ステップ欄のラベルを現在のモードに合わせて書き換える
function applyIncomeModeLabels(){
  // 2026-09-13: 夫婦それぞれのモードに応じて、その人のステップだけラベルを切替
  ['h','w'].forEach(p=>{
    const gm=isGrossInputMode(p);
    document.querySelectorAll(`[id^="${p}-is-"][id$="-amt-body"]`).forEach(b=>{
      if(!new RegExp(`^${p}-is-\\d+-amt-body$`).test(b.id))return;
      const ls=b.querySelectorAll('.lbl');
      if(ls[0])ls[0].textContent=gm?'開始時の額面年収':'開始時の手取り年収';
      if(ls[1])ls[1].textContent=gm?'終了時の額面年収':'終了時の手取り年収';
    });
    document.querySelectorAll(`[id^="${p}-is-"][id$="-pct-body"]`).forEach(b=>{
      if(!new RegExp(`^${p}-is-\\d+-pct-body$`).test(b.id))return;
      const l=b.querySelector('.lbl');
      if(l)l.textContent=gm?'直前の額面に対する割合':'直前の手取りに対する割合';
    });
    // その人の働き方セレクトは額面モードのときだけ表示
    const wrap=document.getElementById(`${p}-work-type-wrap`);
    if(wrap)wrap.style.display=gm?'':'none';
  });
}
function onIncomeModeChange(){
  applyIncomeModeLabels();
  // 全ステップのヒントを更新（額面モードなら手取り換算を表示）
  document.querySelectorAll('[id^="h-is-"],[id^="w-is-"]').forEach(el=>{
    const m=el.id.match(/^([hw]-is-\d+)$/);
    if(m)try{calcStepHint(m[1]);}catch(e){}
  });
  live();
}
window.applyIncomeModeLabels=applyIncomeModeLabels;
window.onIncomeModeChange=onIncomeModeChange;

// ===== 額面→手取りの計算フローポップアップ（収入ステップのボタンから） =====
// explain-core.js の _buildPopup / closeExplainPopup を流用してその場に表示する
function showGrossFlowPopup(stepId, btnEl){
  if(typeof _buildPopup!=='function'){alert('表示部品の読み込みに失敗しました');return;}
  const person=stepId.startsWith('h-is')?'h':'w';
  const label=person==='h'?'ご主人様':'奥様';
  const gross=_amtVal(document.getElementById(`${stepId}-net-from`));
  const fromAge=parseInt(document.getElementById(`${stepId}-from`)?.value)||40;
  if(gross<=0){alert('開始時の額面年収を入力してください');return;}
  const wt=stepWorkType(stepId);
  const wtLabel=WORK_TYPE_LABELS[wt]||'会社員';
  // CF表と同じ基準で配偶者控除・扶養控除を判定（この段階の開始年齢時点）
  const _single=(typeof householdType!=='undefined'&&householdType==='single');
  const baseAge=person==='h'?(iv('husband-age')||30):(iv('wife-age')||29);
  const yearOffset=Math.max(0,fromAge-baseAge);
  let spouseDed=false, fuyo={it:0,ju:0,n16_18:0,n19_22:0};
  if(person==='h'){
    fuyo=calcFuyoDed(_childrenNowForFuyo(),yearOffset);
    if(!_single){
      const otherBase=iv('wife-age')||29;
      const otherGross=getIncomeAtAge(getIncomeSteps('w'), otherBase+yearOffset);
      spouseDed=canApplySpouseDed(gross,otherGross);
    }
  }
  const bd=grossToNetBreakdown(gross,fromAge,wt,spouseDed,fuyo.it,fuyo.ju);
  if(!bd)return;
  const pct=Math.round(bd.net/bd.gross*1000)/10;
  const _row=(lbl,val,color)=>`<div style="display:flex;justify-content:space-between;padding:2px 0${color?';color:'+color:''}"><span>${lbl}</span><span>${val}</span></div>`;
  const _fuyoParts=[];
  if(fuyo.n16_18>0)_fuyoParts.push(`16〜18歳×${fuyo.n16_18}人`);
  if(fuyo.n19_22>0)_fuyoParts.push(`19〜22歳×${fuyo.n19_22}人`);
  const simple=`
    <div style="font-size:12px">
      ${_row(`額面年収（${fromAge}歳・${wtLabel}）`,`<strong>${bd.gross.toLocaleString()}万円</strong>`)}
      ${bd.workType==='part'
        ?_row('社会保険料','0円（配偶者の社保に加入）','#3a8a3a')
        :_row(`− 社会保険料（${(bd.shakaiRate*100).toFixed(2)}%）`,`▲${bd.shakai.toLocaleString()}万円`,'#b91c1c')}
      ${_row(`− 所得税`,`▲${bd.itax.toLocaleString()}万円`,'#b91c1c')}
      ${_row(`− 住民税`,`▲${bd.jumin.toLocaleString()}万円`,'#b91c1c')}
      <div style="display:flex;justify-content:space-between;padding:5px 0 2px;border-top:2px solid #1e3a5f;font-weight:700;margin-top:4px">
        <span>手取り年収</span><span style="color:#1e3a5f;font-size:15px">${Math.round(bd.net).toLocaleString()}万円</span>
      </div>
      <div style="font-size:10px;color:#94a3b8;margin-top:2px;text-align:right">額面の ${pct}%</div>
    </div>`;
  const detail=`
    <div style="display:flex;flex-direction:column;gap:3px;font-size:11px">
      <div style="font-weight:700;color:#1e3a5f">▼ 税金のもとになる所得</div>
      <div>額面 ${bd.gross.toLocaleString()}万 − 給与所得控除 ${bd.kyuyo.toLocaleString()}万 = 給与所得 <strong>${bd.grossSyotoku.toLocaleString()}万円</strong></div>
      <div style="font-weight:700;color:#1e3a5f;margin-top:5px">▼ 差し引ける控除（所得税）</div>
      <div>基礎控除 ${bd.kisoIt}万${bd.spIt?` ＋ 配偶者控除 ${bd.spIt}万`:''}${bd.fuyoIt?` ＋ 扶養控除 ${bd.fuyoIt}万（${_fuyoParts.join('・')}）`:''}${bd.workType!=='part'?` ＋ 社会保険料 ${bd.shakai.toLocaleString()}万`:''}</div>
      <div>→ 課税所得 <strong>${bd.taxable.toLocaleString()}万円</strong> → 所得税 <strong>${bd.itax.toLocaleString()}万円</strong>（累進5〜45%・復興税込）</div>
      <div style="font-weight:700;color:#1e3a5f;margin-top:5px">▼ 住民税</div>
      <div>基礎控除 ${bd.kisoJu}万${bd.spJu?`・配偶者控除 ${bd.spJu}万`:''}${bd.fuyoJu?`・扶養控除 ${bd.fuyoJu}万`:''} を差引後の所得 × 10% ＋ 均等割 = <strong>${bd.jumin.toLocaleString()}万円</strong></div>
      <div style="font-size:10px;color:#94a3b8;margin-top:6px;line-height:1.5">
        ※ この段階の開始年齢時点での計算例です。CF表では毎年、年齢・お子様の扶養・配偶者の収入に応じて自動で再計算されます。iDeCo等の控除・住宅ローン控除はCF表の別行で反映されます。
      </div>
    </div>`;
  // 同じボタンをもう一度押したら閉じる（トグル）
  if(typeof _explainPopupEl!=='undefined'&&_explainPopupEl&&_explainPopupEl.dataset.row==='grossFlow-'+stepId){closeExplainPopup();return;}
  closeExplainPopup();
  _buildPopup(btnEl,'grossFlow-'+stepId,0,{title:`${label} 額面→手取りの計算`,simple,detail});
  setTimeout(()=>{
    document.addEventListener('click',_explainOutsideClick,true);
    document.addEventListener('keydown',_explainEscKey,true);
  },0);
}
window.showGrossFlowPopup=showGrossFlowPopup;

// ===== 収入段階の折りたたみ／要約表示 =====
// 入力済みの段階を1行に圧縮表示することで「追加済み」を明示し、誤って
// 追加ボタンを連打して同じ段階を二重作成するのを防ぐ。
function updateIncomeStepSummary(id){
  const el=document.getElementById(id);
  if(!el)return;
  const summaryEl=document.getElementById(`${id}-summary`);
  if(!summaryEl)return;
  const _v=(suf)=>{const e=document.getElementById(`${id}-${suf}`);if(!e)return'';const _fr=amtRawFresh(e);return (_fr!==undefined?_fr:e.value)||'';};
  const from=_v('from'), to=_v('to');
  const isPct=document.getElementById(`${id}-mode-pct`)?.classList.contains('on');
  let amtPart='';
  if(isPct){
    const pct=_v('pct');
    amtPart=pct?`${pct}%`:'';
  }else{
    const nf=_v('net-from'), nt=_v('net-to');
    if(nf && nt) amtPart=`${nf}→${nt}万`;
    else if(nf) amtPart=`${nf}万`;
  }
  const ageRange = (from||to) ? `${from||'?'}〜${to||'?'}歳` : '';
  const mlOn=document.getElementById(`${id}-matleave`)?.checked;
  const evName=(document.getElementById(`${id}-leave`)?.value||'').trim();
  const tags=[];
  if(mlOn) tags.push('育休');
  const _wtv=document.getElementById(`${id}-wt`)?.value||'';
  if(_wtv && typeof WORK_TYPE_LABELS!=='undefined') tags.push(WORK_TYPE_LABELS[_wtv]);   // 段階の働き方
  if(evName) tags.push(evName.length>10 ? evName.slice(0,10)+'…' : evName);
  const parts=[ageRange, amtPart, ...tags].filter(Boolean);
  summaryEl.textContent = parts.length ? parts.join(' / ') : '（未入力）';
  // 入力完了判定（年齢2つ+金額が入っていれば「入力済」とみなして緑のチェックを出す）
  const complete = from && to && (isPct ? _v('pct') : (_v('net-from') && _v('net-to')));
  if(complete){
    summaryEl.style.color='#15803d';
    summaryEl.style.fontWeight='600';
  }else{
    summaryEl.style.color='#94a3b8';
    summaryEl.style.fontWeight='400';
  }
}
function toggleIncomeStep(id){
  const el=document.getElementById(id);
  const body=document.getElementById(`${id}-body`);
  const chev=document.getElementById(`${id}-chev`);
  if(!el||!body)return;
  const isCollapsed = el.dataset.collapsed==='true';
  if(isCollapsed){
    body.style.display='';
    el.dataset.collapsed='false';
    if(chev) chev.textContent='▼';
  }else{
    body.style.display='none';
    el.dataset.collapsed='true';
    if(chev) chev.textContent='▶';
  }
}
// 全段階を一括で折りたたみ／展開
function collapseAllIncomeSteps(person, doCollapse){
  const cont=document.getElementById(`${person}-income-cont`);
  if(!cont)return;
  cont.querySelectorAll('[id^="'+person+'-is-"]').forEach(el=>{
    const id=el.id;
    const body=document.getElementById(`${id}-body`);
    const chev=document.getElementById(`${id}-chev`);
    if(!body)return;
    if(doCollapse){
      body.style.display='none';
      el.dataset.collapsed='true';
      if(chev) chev.textContent='▶';
    }else{
      body.style.display='';
      el.dataset.collapsed='false';
      if(chev) chev.textContent='▼';
    }
    if(typeof updateIncomeStepSummary==='function') updateIncomeStepSummary(id);
  });
}
window.updateIncomeStepSummary=updateIncomeStepSummary;
window.toggleIncomeStep=toggleIncomeStep;
window.collapseAllIncomeSteps=collapseAllIncomeSteps;
// カンマ付きamt-inp対応：_rawValueがあればそちらを使う
function _amtVal(el){
  if(!el)return 0;
  const _fr=amtRawFresh(el); if(_fr!==undefined)return _fr; // ★ v664: 表示と食い違う古い裏の値は使わない
  return parseFloat(String(el.value).replace(/,/g,''))||0;
}
function calcStepHint(id){
  // 収入ステップが変わったら年金額も連動再計算（デバウンスで400ms遅延）
  // ただし「自動調整なし」がチェックされている人は、ユーザーが手動管理している
  // 意図と解釈し、auto-calc で年金額を上書きしない
  const _personForPension = id.startsWith('h-is')?'h':(id.startsWith('w-is')?'w':null);
  if(_personForPension){
    const _noAdjustEl = document.getElementById(`pension-${_personForPension}-noadjust`);
    const _isManualMode = !!_noAdjustEl?.checked;
    if(!_isManualMode){
      clearTimeout(window._pensionRecalcTimer);
      window._pensionRecalcTimer = setTimeout(()=>{
        try{ calcPension(_personForPension); }catch(e){}
      }, 400);
    }
  }
  const nf=_amtVal(document.getElementById(`${id}-net-from`));
  const nt=_amtVal(document.getElementById(`${id}-net-to`));
  const af=parseInt(document.getElementById(`${id}-from`)?.value)||0;
  const at=parseInt(document.getElementById(`${id}-to`)?.value)||0;
  const hint=document.getElementById(`${id}-hint`);
  if(hint){
    const _gm=isGrossInputMode(id.startsWith('h-is')?'h':'w');
    const _isLeaveStep=!!document.getElementById(`${id}-matleave`)?.checked;
    if(!nf&&!nt){hint.textContent=(_gm?'額面':'手取り')+'：― 万円 → ― 万円';}
    else{
      const span=Math.max(1,at-af);
      const annual=Math.round((nt-nf)/span*10)/10;
      const dir=annual>0?`+${annual}万円/年増加`:annual<0?`${annual}万円/年減少`:'変動なし';
      let txt=`✓ ${af}歳${nf.toLocaleString()}万→${at}歳${nt.toLocaleString()}万　（${dir}）`;
      // 額面入力モード: 手取り換算をその場で表示（育休ステップは給付金=手取りのため対象外）
      if(_gm&&!_isLeaveStep){
        const person=id.startsWith('h-is')?'h':'w';
        const wt=stepWorkType(id);
        const netF=nf>0?Math.round(grossToNetYearly(nf,af||40,wt,false,0,0)):0;
        const netT=nt>0?Math.round(grossToNetYearly(nt,at||af||40,wt,false,0,0)):netF;
        txt+=`<br>手取り換算: 約 ${netF.toLocaleString()}万 → ${netT.toLocaleString()}万円/年
          <button type="button" onclick="event.stopPropagation();showGrossFlowPopup('${id}',this)"
            style="font-size:10px;background:#eef5ff;border:1px solid #b8d4f8;color:#2d7dd2;border-radius:4px;padding:2px 7px;cursor:pointer;margin-left:4px;font-family:inherit">計算の内訳</button>`;
      }
      hint.innerHTML=txt;
    }
  }
  // フォーカス中のステップのみハイライト更新（updateHints 一括呼び出しで別ステップを上書きしない）
  const rowKey = id.startsWith('h-is') ? 'hInc' : 'wInc';
  if(_cfActive && _cfActive.rowKey === rowKey && af > 0 && at > 0){
    // stepId または activeElement で「このステップが編集中」か確認
    const ae = document.activeElement;
    const focusedHere = (_cfActive.stepId === id) ||
      (ae && (ae.id===`${id}-from`||ae.id===`${id}-to`||
              ae.id===`${id}-net-from`||ae.id===`${id}-net-to`));
    if(focusedHere){
      _cfActive.fromAge = af;
      _cfActive.toAge   = at;
      clearTimeout(_cfScrollTimer);
      _cfScrollTimer = setTimeout(()=>_applyHighlight(false), 30);
    }
  }
  live();
}

// ── 収入段階：金額/割合モード切替 ──
function setStepMode(id,mode){
  const amtBtn=$(`${id}-mode-amt`),pctBtn=$(`${id}-mode-pct`);
  const amtBody=$(`${id}-amt-body`),pctBody=$(`${id}-pct-body`);
  if(amtBtn)amtBtn.classList.toggle('on',mode==='amt');
  if(pctBtn)pctBtn.classList.toggle('on',mode==='pct');
  if(amtBody)amtBody.style.display=mode==='amt'?'block':'none';
  if(pctBody)pctBody.style.display=mode==='pct'?'block':'none';
  if(mode==='pct')calcPctIncome(id);
}
function calcPctIncome(id){
  const pct=parseFloat($(`${id}-pct`)?.value)||0;
  // 直前の段階の終了時手取りを探す
  const person=id.startsWith('h-')?'h':'w';
  const cont=$(`${person}-income-cont`);
  if(!cont)return;
  const steps=cont.querySelectorAll('[id^="'+person+'-is-"]');
  let prevIncome=0;
  let foundSelf=false;
  steps.forEach(el=>{
    if(el.id===id){foundSelf=true;return;}
    if(!foundSelf){
      const nt=_amtVal($(`${el.id}-net-to`))||_amtVal($(`${el.id}-net-from`));
      if(nt>0)prevIncome=nt;
    }
  });
  if(prevIncome===0){
    // 段階が1つ目なら手取り計算機の値を参照
    const calcResult=$(`${person}-calc-result`);
    if(calcResult){
      const txt=calcResult.textContent.replace(/[^0-9.]/g,'');
      prevIncome=parseFloat(txt)||0;
    }
  }
  const calcIncome=Math.round(prevIncome*pct/100);
  const hint=$(`${id}-pct-hint`);
  if(hint){
    if(prevIncome>0){
      hint.innerHTML=`直前の手取り <strong>${prevIncome}</strong>万円 × ${pct}% = <strong>${calcIncome}</strong>万円`;
    }else{
      hint.textContent='直前の段階を入力してください';
    }
  }
  // 金額欄に自動反映
  const nfEl=$(`${id}-net-from`);
  const ntEl=$(`${id}-net-to`);
  if(nfEl)nfEl.value=calcIncome;
  if(ntEl)ntEl.value=calcIncome;
  calcStepHint(id);
}
// ── プリセット追加 ──
function addPresetIncome(type){
  addIncomeStep('w');
  const cont=$('w-income-cont');
  if(!cont)return;
  const steps=cont.querySelectorAll('[id^="w-is-"]');
  const lastStep=steps[steps.length-1];
  if(!lastStep)return;
  const id=lastStep.id;
  // 開始年齢：直前ステップの終了年齢
  const fromEl=$(`${id}-from`),toEl=$(`${id}-to`);
  if(type==='maternity'){
    // 産休・育休: 1年間60%
    if(toEl)toEl.value=parseInt(fromEl?.value||30)+1;
    setStepMode(id,'pct');
    const pctEl=$(`${id}-pct`);if(pctEl)pctEl.value=60;
    const leaveEl=$(`${id}-leave`);if(leaveEl)leaveEl.value='産休育休';
    const mlCb=$(`${id}-matleave`);if(mlCb){mlCb.checked=true;if(typeof onMatLeaveToggle==='function')onMatLeaveToggle(id);}
    calcPctIncome(id);
  }else if(type==='short'){
    // 時短勤務: 3年間80%
    if(toEl)toEl.value=parseInt(fromEl?.value||30)+3;
    setStepMode(id,'pct');
    const pctEl=$(`${id}-pct`);if(pctEl)pctEl.value=80;
    const leaveEl=$(`${id}-leave`);if(leaveEl)leaveEl.value='時短勤務';
    calcPctIncome(id);
  }
}

// ===== DC・iDeCoバリデーション =====
const IDECO_LIMITS={emp_dc:2.0, emp_nodc:2.3, civil:1.2, self:6.8, homemaker:2.3};

function validateDC(p){
  const otherPension=document.getElementById(`dc-${p}-other-pension`)?.value||'none';
  const cap=otherPension==='none'?5.5:2.75;
  const employer=fv(`dc-${p}-employer`)||0;
  const matchEl=document.getElementById(`dc-${p}-matching`);
  let matching=fv(`dc-${p}-matching`)||0;
  // マッチング≦事業主掛金、合計≦上限
  if(matching>employer){matching=employer;if(matchEl)matchEl.value=matching;}
  if(employer+matching>cap){matching=Math.max(0,cap-employer);if(matchEl)matchEl.value=matching;}
  const hint=document.getElementById(`dc-${p}-hint`);
  if(hint){
    if(employer>0||matching>0){
      hint.textContent=`✓ 掛金合計 ${(employer+matching).toFixed(1)}万円/月（上限${cap}万円）`;
    }else{hint.textContent='';}
  }
}

function validateiDeCo(p){
  const job=document.getElementById(`ideco-${p}-job`)?.value||'emp_dc';
  const cap=IDECO_LIMITS[job]||2.3;
  const el=document.getElementById(`ideco-${p}-monthly`);
  let monthly=fv(`ideco-${p}-monthly`)||0;
  if(monthly>cap){monthly=cap;if(el)el.value=monthly;}
  const hint=document.getElementById(`ideco-${p}-hint`);
  if(hint){
    if(monthly>0){
      hint.textContent=`✓ 月額${monthly.toFixed(1)}万円（上限${cap}万円）`;
    }else{hint.textContent='';}
  }
}

function estimateTaxSaving(takeHome, deduction){
  // 手取り年収から限界税率を推定して節税額を計算
  if(deduction<=0)return{total:0,incomeTax:0,residentTax:0};
  // 手取り→額面変換
  let gross=0;
  for(let gi=0;gi<TAX.length-1;gi++){
    if(takeHome<=TAX[gi][1]){gross=TAX[gi][0];break;}
    if(takeHome<TAX[gi+1][1]){
      const r=(takeHome-TAX[gi][1])/(TAX[gi+1][1]-TAX[gi][1]);
      gross=Math.round(TAX[gi][0]+r*(TAX[gi+1][0]-TAX[gi][0]));break;
    }
    gross=TAX[TAX.length-1][0];
  }
  if(gross<=0&&takeHome>0)gross=TAX[TAX.length-1][0];
  // 限界所得税率を推定
  const shakai=gross*0.1437;
  let kyuyo;
  if(gross<=180)kyuyo=Math.max(55,gross*0.4);
  else if(gross<=360)kyuyo=gross*0.3+18;
  else if(gross<=660)kyuyo=gross*0.2+54;
  else if(gross<=850)kyuyo=gross*0.1+120;
  else if(gross<=1000)kyuyo=gross*0.05+172.5;
  else kyuyo=195;
  const taxable=Math.max(0,gross-kyuyo-shakai-48-38);
  let marginalRate;
  if(taxable<=195)marginalRate=0.05;
  else if(taxable<=330)marginalRate=0.10;
  else if(taxable<=695)marginalRate=0.20;
  else if(taxable<=900)marginalRate=0.23;
  else if(taxable<=1800)marginalRate=0.33;
  else if(taxable<=4000)marginalRate=0.40;
  else marginalRate=0.45;
  const incomeTax=Math.round(deduction*marginalRate*1.021*10)/10;
  const residentTax=Math.round(deduction*0.1*10)/10;
  return{
    total:Math.round((incomeTax+residentTax)*10)/10, incomeTax, residentTax,
    gross, shakai, kyuyo, taxable, marginalRate, deduction
  };
}

function updateDCTaxHint(p){
  const matching=fv(`dc-${p}-matching`)||0;
  const idecoMonthly=fv(`ideco-${p}-monthly`)||0;
  const annualDeduction=(matching+idecoMonthly)*12; // 年間控除対象額
  // 手取り年収を推定（現在の最初のステップから）
  const steps=getIncomeSteps(p==='h'?'h':'w');
  const baseAge=p==='h'?(iv('husband-age')||30):(iv('wife-age')||29);
  let takeHome=getIncomeAtAge(steps, baseAge)||0;
  // 額面入力モード: 節税効果の推計は手取りベースのため換算してから渡す
  if(isGrossInputMode(p==='h'?'h':'w')&&takeHome>0)takeHome=grossToNetYearly(takeHome, baseAge, getWorkTypeAtAge(p==='h'?'h':'w',baseAge,steps), false, 0, 0);
  const saving=estimateTaxSaving(takeHome, annualDeduction);
  const hint=document.getElementById(`dc-${p}-tax-hint`);
  if(hint){
    if(saving.total>0){
      hint.textContent=`年間約${saving.total}万円の節税効果（所得税${saving.incomeTax}万＋住民税${saving.residentTax}万）`;
    }else{hint.textContent='';}
  }
  // 受取方法ヒント
  updateDCReceiptHint(p);
}

function updateDCReceiptHint(p){
  const method=document.getElementById(`dc-${p}-method`)?.value||'lump';
  const receiveAge=iv(`dc-${p}-receive-age`)||60;
  const retAge=p==='h'?(iv('retire-age')||60):(iv('w-retire-age')||60);
  const joinYrs=Math.max(1,retAge-(p==='h'?(iv('pension-h-start')||22):(iv('pension-w-start')||22)));
  const hint=document.getElementById(`dc-${p}-receipt-hint`);
  if(!hint)return;
  // method から年金受給期間を抽出
  const _parseYrs=(m)=>{const mt=String(m||'').match(/(annuity|combo)(\d+)?/);return mt&&mt[2]?parseInt(mt[2]):20;};
  const annYrs=_parseYrs(method);
  if(method==='lump'){
    // 退職所得控除の概算
    const ctrl=joinYrs<=20?40*joinYrs:800+70*(joinYrs-20);
    hint.innerHTML=`一時金受取：退職所得控除 約${ctrl}万円（勤続${joinYrs}年）`;
  }else if(/^annuity/.test(method)){
    hint.innerHTML=`年金受取：${receiveAge}歳〜${receiveAge+annYrs-1}歳の${annYrs}年間に分割（公的年金等控除あり）`;
  }else{
    hint.innerHTML=`併用：半額を一時金＋残り半額を${receiveAge}歳〜${receiveAge+annYrs-1}歳の${annYrs}年年金`;
  }
}

// ===== 生涯平均標準報酬月額の計算 =====
// 収入ステップを活用して加入期間全体の平均を精密に計算する
// - ステップがカバーする期間: 手取り→額面変換で正確に計算
// - ステップより前の期間（就職～現在）: 最初のステップ値から60%→100%の線形推定
// - ステップがない場合: null を返す（呼び出し側でフォールバック）
function calcAvgHyojun(person, startAge, retireAge){
  const steps=getIncomeSteps(person);
  // ステップ未入力 or 全ステップ0 → 厚生年金加入なし扱いで avgHyojun=0 を返す
  // （nullを返すとフォールバックでデフォルト値322/541が使われてしまうため）
  if(steps.length===0) return 0;
  const _hasNonZero = steps.some(s => (s.netFrom||0) > 0 || (s.netTo||0) > 0);
  if(!_hasNonZero) return 0;
  const NET2GROSS=function(net){
    // 手取り年収→額面年収の変換係数（calcPensionと同じ）
    const c=net<300?0.84:net<500?0.80:net<700?0.77:net<900?0.74:net<1100?0.71:0.68;
    return net/c;
  };
  let sumHyojun=0, countMonths=0, _skipPart=false;
  const firstAgeFrom=steps[0].ageFrom;
  const firstNetFrom=steps[0].netFrom;
  for(let age=startAge; age<retireAge; age++){
    let net=getIncomeAtAge(steps, age);
    if(net<=0 && age<firstAgeFrom && firstNetFrom>0){
      // 就職〜最初のステップ: 60%→100%の線形成長で推定
      const span=Math.max(1, firstAgeFrom-startAge);
      const progress=(age-startAge)/span;
      net=firstNetFrom*(0.6+0.4*progress);
    }
    if(net<=0) continue; // カバーされない期間はスキップ
    // 扶養内パート（第3号）の年は厚生年金に入らないので平均に含めない
    if(typeof isPart3AtAge==='function'&&isPart3AtAge(person,age,steps)){_skipPart=true;continue;}
    // 額面入力モードならステップ値=額面をそのまま使用（係数変換の誤差がなくなり年金推計が正確に）
    const grossYear=(typeof isGrossInputMode==='function'&&isGrossInputMode(person))?net:NET2GROSS(net);
    const hyojunMonth=Math.min(grossYear/12, 65); // 標準報酬月額上限65万
    sumHyojun+=hyojunMonth*12;
    countMonths+=12;
  }
  return countMonths>0 ? sumHyojun/countMonths : (_skipPart?0:null);
}

// ===== メイン計算 =====
// グローバル版（万が一シミュレーションからも利用）
// 段階の働き方を変えたとき：ヒント・要約・年金を計算し直す
function onStepWorkTypeChange(id){
  const el=document.getElementById(id); if(el) delete el.dataset.wtLegacy;   // 働き方を選び直した段階は新しい計算
  try{calcStepHint(id);}catch(e){}
  if(typeof updateIncomeStepSummary==='function')updateIncomeStepSummary(id);
  if(typeof updateBonusUI==='function')updateBonusUI();
  live();
}
function getIncomeSteps(person){
  const steps=[];
  const ids=new Set();
  document.querySelectorAll(`[id^="${person}-is-"]`).forEach(el=>{
    const m=el.id.match(new RegExp(`^${person}-is-(\\d+)-`));
    if(m)ids.add(`${person}-is-${m[1]}`);
  });
  ids.forEach(base=>{
    const ageFrom=parseInt(document.getElementById(`${base}-from`)?.value)||0;
    const ageTo=parseInt(document.getElementById(`${base}-to`)?.value)||0;
    const nfEl=document.getElementById(`${base}-net-from`);
    const ntEl=document.getElementById(`${base}-net-to`);
    const nfRaw=nfEl?.value;
    const ntRaw=ntEl?.value;
    const netFrom=_amtVal(nfEl);
    const netTo=ntEl?_amtVal(ntEl):netFrom;
    // 「明示的に0と入力された」ステップも有効として扱う（産休・育休の0万円表現を保持）
    const hasNF=typeof nfRaw==='string'&&nfRaw.replace(/,/g,'').trim()!=='';
    const hasNT=typeof ntRaw==='string'&&ntRaw.replace(/,/g,'').trim()!=='';
    if(ageFrom>0&&ageTo>=ageFrom&&(hasNF||hasNT||netFrom>0||netTo>0)){
      // legacy：働き方を段階ごとに持つ前の保存データ（年金は前のまま計算する）
      steps.push({ageFrom,ageTo,netFrom,netTo,workType:document.getElementById(`${base}-wt`)?.value||'',
        legacy:document.getElementById(base)?.dataset.wtLegacy==='1'});
    }
  });
  return steps.sort((a,b)=>a.ageFrom-b.ageFrom);
}
function getIncomeAtAge(steps,age){
  if(steps.length===0)return 0;
  for(let si=0;si<steps.length;si++){
    const s=steps[si];
    const isLast=si===steps.length-1;
    const nextFrom=isLast?Infinity:steps[si+1].ageFrom;
    // 次ステップの開始年齢未満まで現ステップが担当（隙間を作らない）
    if(age>=s.ageFrom&&(isLast?age<=s.ageTo:age<nextFrom)){
      const span=Math.max(1,s.ageTo-s.ageFrom);
      const ratio=(age-s.ageFrom)/span;
      return Math.round(s.netFrom+(s.netTo-s.netFrom)*ratio);
    }
  }
  return 0;
}
