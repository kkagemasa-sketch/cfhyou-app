// cf-calc.js — CF表メイン計算エンジン
// ===== メイン計算 =====
function render(){
  if(rTab==='lctab'){renderLCTab();return}
  if(rTab==='loan'){if($('lp-table-wrap'))renderLoanCalc();return}
  if(rTab==='memo'){renderMemo();return}
  // ★ 取り崩しが起きたら積立を止める：2回目の計算でだけ入る「積立ごとの最後に積み立てる年齢」
  //   {`${p}|${sid}`: 年齢}（最初に預貯金が足りなくなった年の前年の年齢）。1回目は null
  const _secStopOv=render._stopOv||null;
  // ★ 2026-10-13: 万が一のタブで変えた解約年齢（0＝解約しない）。通常のCF表では使わない
  function _secRedeemOf(kind,p,sid){
    const o=_secStopOv?_secStopOv[`rd:${kind}|${p}|${sid}`]:undefined;
    if(o!==undefined) return o;
    return iv(kind==='accum'?`sec-redeem-${p}-${sid}`:`sec-stk-redeem-${p}-${sid}`)||0;
  }
  // ★ 2026-10-13: 万が一のタブで変えた財形の積立終了・解約の年齢
  function _zkEndOf(p){
    const e=iv(`zaikei-${p}-end`)||0, o=_secStopOv?_secStopOv[`zk:end|${p}`]:undefined;
    if(o===undefined) return e;
    const pr=p==='h'?(iv('retire-age')||60):(iv('w-retire-age')||60);
    return Math.min(e>0?e:pr, o);
  }
  function _zkRedeemOf(p){
    const o=_secStopOv?_secStopOv[`zk:rd|${p}`]:undefined;
    return o!==undefined?o:(iv(`zaikei-${p}-redeem`)||0);
  }
  function _secEndAgeOf(p,sid){
    const e=iv(`sec-end-${p}-${sid}`)||0;
    const o=_secStopOv?_secStopOv[`${p}|${sid}`]:undefined;
    return o===undefined?e:(e===0?o:Math.min(e,o));
  }
  const _isSingle=householdType==='single';
  const hAge=iv('husband-age')||30, wAge=_isSingle?0:(iv('wife-age')||29);
  const loanAmt=fv('loan-amt'), loanYrs=iv('loan-yrs')||35, delivery=iv('delivery');
  // ペアローン用変数
  const lhAmt=pairLoanMode?fv('loan-h-amt')||0:0;
  const lwAmt=pairLoanMode?fv('loan-w-amt')||0:0;
  const lhYrs=iv('loan-h-yrs')||35, lwYrs=iv('loan-w-yrs')||35;
  const lhType=document.getElementById('loan-h-type')?.value||'equal_payment';
  const lwType=document.getElementById('loan-w-type')?.value||'equal_payment';
  const rHBase=fv('rate-h-base')||0.5, rWBase=fv('rate-w-base')||0.5;
  const ratesH=pairLoanMode?getPairRates('h'):[], ratesW=pairLoanMode?getPairRates('w'):[];
  // 自己資産：現預金合計を初期残高に
  const cashH=fv('cash-h')||0, cashW=fv('cash-w')||0, cashJoint=fv('cash-joint')||0;
  // 財形貯蓄は「その他金融資産」扱い（預貯金には含めない）
  // 頭金（自己資金）・諸費用（現金払い）は前提条件として初期残高から差し引く
  // 引越・家具家電は「引き渡し年の支出」としてCF表に計上（下の _moveCostAtDelivery）
  // ★ 現金一括購入モード: 物件価格＋諸費用は「引き渡し年」に一括支出として計上するため、
  //   初期残高からは差し引かない（頭金・諸費用の初期差引を無効化）。借入も0扱い。
  const _isCashPurchase = document.getElementById('funding-mode')?.value==='cash';
  const _cashPurchaseAmt = _isCashPurchase ? ((fv('house-price')||0)+(fv('house-cost')||0)) : 0;
  const downPay0=fv('down-payment')||0;
  const downDeduct=(!_isCashPurchase && downType==='own')?downPay0:0;
  const costType0=document.getElementById('cost-type')?.value||'cash';
  // 'cash'のときだけ現預金から差し引き（loan・other は外部資金扱い）／現金一括購入では引き渡し年計上のため除外
  const costDeduct=(!_isCashPurchase && costType0==='cash')?(fv('house-cost')||0):0;
  const _moveType0=document.getElementById('move-type')?.value||'own';
  // ★ 引越・家具家電は「引き渡し年の支出」として計上する方式に変更（購入直後からは差し引かない）
  //   'other'（外部資金）の場合は従来どおりCFに影響させない
  const _moveCostAtDelivery=(_moveType0==='other')?0:((fv('moving-cost')||0)+(fv('furniture-init')||0));
  // ★ 定期借地権付き物件：契約時の前払い地代を初期残高から差し引き
  const _leaseholdOn=!!document.getElementById('leasehold-on')?.checked;
  const _leaseholdMaeharai=_leaseholdOn?(fv('leasehold-maeharai')||0):0;
  const initSav=cashH+cashW+cashJoint-downDeduct-costDeduct-_leaseholdMaeharai;
  // ご主人収入設定
  // ※ getIncomeSteps / getIncomeAtAge はグローバル版を使用
  const hSteps=getIncomeSteps('h');
  const wSteps=getIncomeSteps('w');
  const retAge=iv('retire-age')||60, retPay=fv('retire-pay'), pSelf=$('pension-h')?.value===''?0:(fv('pension-h')||186);
  const retPayAge=iv('retire-pay-age')||retAge;
  const hDeathAge=iv('h-death-age')||83;
  const wDeathAge=_isSingle?0:(iv('w-death-age')||88);
  // 遺族年金の制度モード（'current'=現行 / 'r2028'=2028年4月改正後の完全移行後簡略）
  const _izokuR2028=(document.getElementById('izoku-mode')?.value||'current')==='r2028';
  const wRetAge=iv('w-retire-age')||60;
  const wRetPay=fv('w-retire-pay')||0;
  const wRetPayAge=iv('w-retire-pay-age')||wRetAge;
  const pWife=$('pension-w')?.value===''?0:(fv('pension-w')||66);
  const pHReceive=iv('pension-h-receive')||65;
  const pWReceive=iv('pension-w-receive')||65;
  // 繰上げ・繰下げ自動調整（デフォルトON。「自動調整しない」がチェックONのときだけ旧挙動）
  const pHNoAdjust = !!document.getElementById('pension-h-noadjust')?.checked;
  const pWNoAdjust = !!document.getElementById('pension-w-noadjust')?.checked;
  const _pAdjRate = (age)=>{
    if(typeof calcPensionAdjustRate==='function') return calcPensionAdjustRate(age);
    if(age<65) return 1 - 0.004*((65-age)*12);
    if(age>65) return 1 + 0.007*((age-65)*12);
    return 1;
  };
  const pHAdjRate = pHNoAdjust ? 1 : _pAdjRate(pHReceive);
  const pWAdjRate = pWNoAdjust ? 1 : _pAdjRate(pWReceive);
  // ★ 老齢年金の年次手取り: 入力欄の手取り(65歳受給基準)から額面を逆算し、
  //   繰上げ/繰下げ調整は「額面」に適用した上で受給時年齢別の詳細手取り計算を行う。
  //   旧方式（手取りに調整率を直接乗算）は、繰上げ時の公的年金等控除60万円
  //  （65歳未満）や税の非線形を無視していた。65歳受給・調整なしの場合は
  //   逆算→再計算の往復で入力値と一致するため従来と同じ値になる。
  // ★ 額面入力モード: 収入ステップの値を「額面年収」とみなし、毎年
  //   grossToNetYearly で手取り化してから従来の手取りベース計算に流す。
  //   手取りモード(従来・デフォルト)では一切変換しない
  // 夫婦それぞれの入力モード（2026-09-13: 世帯一括→個人別に変更）
  const _grossH=(typeof isGrossInputMode==='function')&&isGrossInputMode('h');
  const _grossW=(typeof isGrossInputMode==='function')&&isGrossInputMode('w');
  // その年齢の働き方（収入の段階ごと。2026-10-09）
  const _stepsWtH=getIncomeSteps('h'), _stepsWtW=getIncomeSteps('w');
  const _wtH=a=>getWorkTypeAtAge('h',a,_stepsWtH);
  const _wtW=a=>getWorkTypeAtAge('w',a,_stepsWtW);
  // 退職後の税・社保の自動計上（トグル・国保概算は任意入力）
  const _retTaxOn=!!document.getElementById('retire-tax-on')?.checked;
  const _kokuhoAnnual=fv('retire-kokuho')||0;
  const _pGrossH = pSelf>0 ? estimatePensionGrossFromNet(pSelf) : 0;
  const _pGrossW = pWife>0 ? estimatePensionGrossFromNet(pWife) : 0;
  const _pNetAt=(gross,adjRate,age)=>{
    if(gross<=0)return 0;
    const bd=breakdownPensionAt(Math.round(gross*adjRate*10)/10, age);
    return bd?bd.net:0;
  };
  // 老齢基礎年金概算（令和7年度満額82.51万円 × 加入年数/40年、constants.js で一元管理）
  const KISO_FULL=KISO_FULL_AMT;
  const pHStart=iv('pension-h-start')||22;
  const pWStart=iv('pension-w-start')||22;
  const kisoH=ri(KISO_FULL*Math.min(retAge-pHStart,40)/40);   // ご主人の老齢基礎年金
  const kisoW=ri(KISO_FULL*Math.min(wRetAge-pWStart,40)/40);  // 奥様の老齢基礎年金
  // 老齢厚生年金相当額の計算
  const koseiH=calcKosei('h', pHStart, retAge, pSelf, kisoH);
  const koseiW=calcKosei('w', pWStart, wRetAge, pWife, kisoW);
  const leaves=getLeaves();
  // 生活費
  const baseLc=calcLC();
  const lcSteps=getLCSteps();
  // ローン
  const rates=getRates();
  // フラット35用実効変数（loanCategory==='flat35'時に上書き）
  const _isFlat=loanCategory==='flat35';
  const _flatRates=_isFlat?getFlat35Rates():null;
  const _flatYrs=_isFlat?(iv('flat-loan-yrs')||35):0;
  const _flatType=_isFlat?($('flat-loan-type')?.value||'equal_payment'):'';
  // フラット35ペアローン変数
  const _flatPair=_isFlat&&pairLoanMode;
  const _fhAmt=_flatPair?(fv('flat-loan-h-amt')||0):0;
  const _fwAmt=_flatPair?(fv('flat-loan-w-amt')||0):0;
  const _fhYrs=_flatPair?(iv('flat-loan-h-yrs')||35):0;
  const _fwYrs=_flatPair?(iv('flat-loan-w-yrs')||35):0;
  const _fhType=_flatPair?($('flat-loan-h-type')?.value||'equal_payment'):'';
  const _fwType=_flatPair?($('flat-loan-w-type')?.value||'equal_payment'):'';
  // ★ 買い替えイベント（最大2回）
  const swapEvents = (typeof getSwapEvents==='function') ? getSwapEvents() : [];
  // 実効ローン変数（フラット35/標準で切替）
  const effLoanAmt=_flatPair?(_fhAmt+_fwAmt):pairLoanMode?(lhAmt+lwAmt):loanAmt;
  const eLoanYrs=_isFlat?(_flatPair?Math.max(_fhYrs,_fwYrs):_flatYrs):loanYrs;
  const eRates=_isFlat?_flatRates:rates;
  const eLoanType=_isFlat?_flatType:(document.getElementById('loan-type')?.value||'equal_payment');

  // ═══════════════ 繰上返済シミュレーション ═══════════════
  // 入力行の読み取り: owner='s'(単独)/'h'/'w'。{id, yr(返済開始からn年目), type:'term'|'reduce', mode:'amt'|'target', val}
  function _readPrepayRows(owner){
    const rows=[];
    document.querySelectorAll(`#pp-cont-${owner}>[id^="pp-${owner}-"]`).forEach(el=>{
      const pid=el.id.split('-').pop();
      const yr=iv(`pp-${owner}-${pid}-yr`)||0;
      const type=document.getElementById(`pp-${owner}-${pid}-type`)?.value||'term';
      const mode=document.getElementById(`pp-${owner}-${pid}-mode`)?.value||'amt';
      const val=fv(`pp-${owner}-${pid}-val`)||0;
      if(yr>0&&val>0)rows.push({id:pid,yr,type,mode,val});
    });
    return rows.sort((a,b)=>a.yr-b.yr);
  }
  // 月次逐次償還エンジン（繰上あり時のみ使用。無入力時は従来経路＝完全互換）
  // amtMan:借入(万円) years:期間 loanKind:'equal_payment'|'equal_principal' ratesArr:金利変更配列
  // 戻り: {annualPay[], yearEndBal[], prepay[], resolved:{rowId:{amt,effect}}, payoffYr}
  function _buildPrepaySchedule(amtMan, years, loanKind, ratesArr, rows){
    if(!(amtMan>0)||!(years>0)||!rows.length)return null;
    const origMonths=years*12;
    const pmt=(bal,mr,n)=>n<=0?bal:(mr===0?bal/n:bal*mr*Math.pow(1+mr,n)/(Math.pow(1+mr,n)-1));
    const pv=(pay,mr,n)=>mr===0?pay*n:pay*(1-Math.pow(1+mr,-n))/mr;
    // 前向きシミュレーション。prepayPlan: {yr: 実額} を与えて年次配列を返す
    const _sim=(prepayPlan)=>{
      let bal=amtMan, monthsUsed=0, monthly=0, principalPerMonth=amtMan/origMonths, needRecalc=true;
      const annualPay=[], yearEndBal=[], prepayOut=[];
      let payoffMonths=origMonths;
      for(let y=0;y<years+1&&(bal>0.0001||y===0);y++){
        const mr=(effRate(y,ratesArr)||0)/100/12;
        if(loanKind==='equal_payment'){
          // 金利変更年・繰上(軽減)後は残高×残期間で月額を再計算
          monthly=pmt(bal,mr,origMonths-monthsUsed);
          if(!needRecalc&&_prevMonthly>0)monthly=_prevMonthly; // 短縮型直後は月額据置
        }
        var _prevMonthly=monthly;
        let pay=0;
        for(let m=0;m<12;m++){
          if(bal<=0.0001)break;
          const it=bal*mr;
          let p, thisPay;
          if(loanKind==='equal_payment'){ thisPay=Math.min(monthly,bal+it); p=thisPay-it; }
          else{ p=Math.min(principalPerMonth,bal); thisPay=p+it; }
          bal-=p; pay+=thisPay; monthsUsed++;
          if(bal<=0.0001){ payoffMonths=monthsUsed; bal=0; }
        }
        // 年末に繰上返済を適用
        let pp=prepayPlan[y+1]||0;
        pp=Math.min(pp,bal);
        if(pp>0){
          bal-=pp;
          if(bal<=0.0001){ payoffMonths=monthsUsed; bal=0; }
          needRecalc=true; // 軽減型は次年に月額再計算（短縮型は下で据置指示）
        }
        annualPay.push(pay); yearEndBal.push(Math.max(0,bal)); prepayOut.push(pp);
        if(bal<=0)break;
      }
      return {annualPay,yearEndBal,prepayOut,payoffMonths};
    };
    // ── 各行の実額を順に解決（目標指定は二分探索/PV式で逆算） ──
    const plan={}, resolved={}, termYears=new Set(); // termYears: 短縮型を適用した年（月額据置指示用）
    for(const row of rows){
      // この行の直前までのplanで、行の年の「年末繰上前残高」と経過月数・月額を得る
      const pre=_sim(plan);
      const yIdx=row.yr-1;
      const balBefore=(yIdx===0?amtMan:(pre.yearEndBal[yIdx-1]??0)) - 0; // 年初残高
      // その年の返済後(繰上前)残高を再現するため、planに0を入れて年末値を取得
      const balAtPrepay=(pre.yearEndBal[yIdx]??0)+(plan[row.yr]||0); // 既存planの同年繰上を除いた残高
      const mr=(effRate(yIdx,ratesArr)||0)/100/12;
      const monthsUsed=Math.min(origMonths,row.yr*12);
      const remainMonths=origMonths-monthsUsed;
      let amt=0, effect='';
      if(row.mode==='amt'){
        amt=Math.min(row.val,balAtPrepay);
        if(row.type==='reduce'){
          const newMonthly=remainMonths>0?pmt(Math.max(0,balAtPrepay-amt),mr,remainMonths):0;
          effect=`→ 月返済額 約${(Math.round(newMonthly*10)/10).toFixed(1)}万円に軽減`;
        }else{
          // 短縮効果: 月額据置で残高が尽きるまでの月数
          const curMonthly=pmt(balAtPrepay,mr,remainMonths);
          let n;
          const nb=Math.max(0,balAtPrepay-amt);
          if(nb<=0)n=0;
          else if(mr===0)n=nb/curMonthly;
          else n=Math.log(curMonthly/(curMonthly-nb*mr))/Math.log(1+mr);
          const shortenM=Math.max(0,remainMonths-Math.ceil(n));
          effect=`→ 約${Math.floor(shortenM/12)}年${shortenM%12}ヶ月 短縮`;
        }
      }else if(row.type==='reduce'){
        // 目標: 月返済額を val 万円にしたい → 必要繰上額 = 残高 - PV(目標月額)
        const tgt=row.val;
        amt=Math.max(0,balAtPrepay-pv(tgt,mr,remainMonths));
        amt=Math.min(amt,balAtPrepay);
        effect=`→ 必要繰上額 約${ri(amt).toLocaleString()}万円`;
      }else{
        // 目標: val 年分短縮したい → 月額据置で完済が val*12 ヶ月早まる繰上額
        const curMonthly=pmt(balAtPrepay,mr,remainMonths);
        const tgtMonths=Math.max(0,remainMonths-row.val*12);
        amt=Math.max(0,balAtPrepay-pv(curMonthly,mr,tgtMonths));
        amt=Math.min(amt,balAtPrepay);
        effect=`→ 必要繰上額 約${ri(amt).toLocaleString()}万円`;
      }
      plan[row.yr]=(plan[row.yr]||0)+amt;
      if(row.type==='term')termYears.add(row.yr);
      resolved[row.id]={amt:Math.round(amt*10)/10, effect, type:row.type, mode:row.mode};
    }
    // ── 最終シミュレーション（短縮型の月額据置を厳密に反映） ──
    let bal=amtMan, monthsUsed=0, monthly=0, keepMonthly=false;
    const principalPerMonth0=amtMan/origMonths;
    let principalPerMonth=principalPerMonth0;
    const annualPay=[], yearEndBal=[], prepayOut=[];
    let payoffMonths=origMonths, lastRate=null;
    for(let y=0;y<years+1&&(bal>0.0001||y===0);y++){
      const mr=(effRate(y,ratesArr)||0)/100/12;
      const rateChanged=(lastRate!==null&&mr!==lastRate); lastRate=mr;
      if(loanKind==='equal_payment'){
        if(y===0||rateChanged||!keepMonthly)monthly=pmt(bal,mr,origMonths-monthsUsed);
      }else{
        if(y===0||!keepMonthly)principalPerMonth=bal/Math.max(1,origMonths-monthsUsed);
      }
      let pay=0;
      for(let m=0;m<12;m++){
        if(bal<=0.0001)break;
        const it=bal*mr;
        let p, thisPay;
        if(loanKind==='equal_payment'){ thisPay=Math.min(monthly,bal+it); p=thisPay-it; }
        else{ p=Math.min(principalPerMonth,bal); thisPay=p+it; }
        bal-=p; pay+=thisPay; monthsUsed++;
        if(bal<=0.0001){ payoffMonths=monthsUsed; bal=0; }
      }
      let pp=Math.min(plan[y+1]||0,bal);
      if(pp>0){
        bal-=pp;
        if(bal<=0.0001){ payoffMonths=monthsUsed; bal=0; }
        keepMonthly=termYears.has(y+1); // 短縮型→月額据置 / 軽減型→翌年再計算
      }
      annualPay.push(pay); yearEndBal.push(Math.max(0,bal)); prepayOut.push(pp);
      if(bal<=0)break;
    }
    return {annualPay,yearEndBal,prepayOut,resolved,payoffMonths};
  }
  // 各ローンのスケジュール構築（繰上入力がある場合のみ。無ければnull=従来計算）
  const _ppRowsS=(!pairLoanMode)?_readPrepayRows('s'):[];
  const _ppRowsH=pairLoanMode?_readPrepayRows('h'):[];
  const _ppRowsW=pairLoanMode?_readPrepayRows('w'):[];
  const _ppS=(!pairLoanMode&&loanAmt>0)?_buildPrepaySchedule(loanAmt,eLoanYrs,eLoanType,eRates,_ppRowsS):null;
  const _ppH=pairLoanMode?_buildPrepaySchedule(_flatPair?_fhAmt:lhAmt,_flatPair?_fhYrs:lhYrs,_flatPair?_fhType:lhType,_flatPair?_flatRates:ratesH,_ppRowsH):null;
  const _ppW=pairLoanMode?_buildPrepaySchedule(_flatPair?_fwAmt:lwAmt,_flatPair?_fwYrs:lwYrs,_flatPair?_fwType:lwType,_flatPair?_flatRates:ratesW,_ppRowsW):null;
  // 万一CF・入力欄ヒントから参照できるよう公開
  window._prepaySchedules={s:_ppS,h:_ppH,w:_ppW};
  // 残高取得ヘルパー: elapsed年経過後の年末残高（elapsed<=0なら当初元本）
  const _ppBal=(sch,principal,elapsed)=>{
    if(!sch)return null;
    if(elapsed<=0)return principal;
    return sch.yearEndBal[elapsed-1]??0;
  };
  // 入力欄の効果ヒントを更新（計算のたびに最新化）
  try{
    ['s','h','w'].forEach(o=>{
      const sch=o==='s'?_ppS:o==='h'?_ppH:_ppW;
      document.querySelectorAll(`#pp-cont-${o}>[id^="pp-${o}-"]`).forEach(el=>{
        const pid=el.id.split('-').pop();
        const hint=document.getElementById(`pp-${o}-${pid}-hint`);
        if(!hint)return;
        const rv=sch&&sch.resolved[pid];
        hint.textContent=rv?rv.effect:'';
      });
    });
  }catch(e){}
  // ═══════════════ /繰上返済 ═══════════════
  const parking=fv('parking'), propTax=fv('prop-tax');  // 万円入力（v10で円→万円に統一）
  const sqm=fvd('sqm',75);
  const isM=ST.type==='mansion';
  const choki=iv('choki');
  const taxRed=isM?PROP_TAX_RELIEF.mansion_general:(choki?PROP_TAX_RELIEF.kodate_choki:PROP_TAX_RELIEF.kodate_general);
  const extraItems=getExtraItems();
  // DC・iDeCo入力値
  const dcIdeco={};
  ['h','w'].forEach(p=>{
    const pRetAge=p==='h'?retAge:wRetAge;
    dcIdeco[p]={
      employer: fv(`dc-${p}-employer`)||0,
      matching: fv(`dc-${p}-matching`)||0,
      dcRate: fv(`dc-${p}-rate`)/100,
      dcInitBal: fv(`dc-${p}-bal`)||0,
      idecoMonthly: fv(`ideco-${p}-monthly`)||0,
      idecoRate: fv(`ideco-${p}-rate`)/100,
      idecoInitBal: fv(`ideco-${p}-bal`)||0,
      receiveAge: iv(`dc-${p}-receive-age`)||60,
      method: document.getElementById(`dc-${p}-method`)?.value||'lump',
      retAge: pRetAge,
      joinStart: p==='h'?(iv('pension-h-start')||22):(iv('pension-w-start')||22)
    };
  });
  // ループ外キャッシュ（パフォーマンス最適化）
  const otherIncomesCache=getOtherIncomes();
  // 諸費用（現金払いの場合、引き渡し年に計上）
  const houseCost=fv('house-cost')||0;
  const costType2=document.getElementById('cost-type')?.value||'cash';
  // 子ども
  const children=[];
  document.querySelectorAll('[id^="ca-"]').forEach(el=>{
    const cid=el.id.split('-')[1];children.push({age:parseInt(el.value)||0,costs:eduCosts(cid),costsBd:(typeof eduCostsBd==='function'?eduCostsBd(cid):null)});
  });
  const cYear=getCfStartYear();
  // ご逝去年齢から表示年数を自動計算（夫婦どちらか高い方まで）
  const hEndYr = hDeathAge>0 ? hDeathAge-hAge+1 : 0;
  const wEndYr = wDeathAge>0 ? wDeathAge-wAge+1 : 0;
  const autoDisp = Math.max(hEndYr, wEndYr);
  // ローン全期間が収まるよう totalYrs を確保（delivery + loanYrs が60年を超える場合に対応）
  const loanEnd = delivery + (_isFlat?eLoanYrs:loanYrs) + 1;
  const totalYrs = Math.max(autoDisp, 60, loanEnd);
  const disp = Math.max(autoDisp>0 ? autoDisp : 60, loanEnd - 1);
  const cLbls=['第一子','第二子','第三子','第四子'];

  let sav=initSav;
  const R={yr:[],hA:[],wA:[],cA:children.map(()=>[]),
    hInc:[],wInc:[],hIncBd:[],wIncBd:[],dcTaxSavingH:[],dcTaxSavingW:[],dcTaxBdH:[],dcTaxBdW:[],rPay:[],wRPay:[],otherInc:[],scholarship:[],insMat:[],insMatBd:[],secRedeem:[],secRedeemBd:{},finAssetBd:{},pS:[],pW:[],pTotalH:[],pTotalW:[],pensionBd:[],teate:[],lCtrl:[],lCtrlBreakdown:[],survPension:[],dcReceiptH:[],dcReceiptW:[],idecoReceiptH:[],idecoReceiptW:[],incT:[],
    lc:[],lRep:[],lRepH:[],lRepW:[],prepayExp:[],prepayExpH:[],prepayExpW:[],rep:[],ptx:[],furn:[],senyu:[],retireTax:[],edu:children.map(()=>[]),eduBd:children.map(()=>[]),
    rent:[],houseCostArr:[],moveInCost:[],secInvest:[],secBuy:[],insMonthly:[],insLumpExp:[],carBuy:[],carInsp:[],carTotal:[],carTotalH:[],carTotalW:[],carTotalS:[],carTotalNone:[],carBd:[],carRows:null,prk:[],wedding:[],ext:[],dcMatchExpH:[],dcMatchExpW:[],idecoExpH:[],idecoExpW:[],zaikeiExp:[],zaikeiRows:null,zaikeiRedeem:[],zaikeiRedeemRows:null,chidai:[],kaitai:[],
    // 買い替えイベント
    swapSell:[],swapTax:[],swapPayoff:[],swapBuy:[],
    // 現金一括購入（引き渡し年に物件価格＋諸費用を一括支出）
    housePurchase:[],
    expT:[],bal:[],sav:[],savExtra:[],lBal:[],lBalH:[],lBalW:[],finAsset:[],finAssetBase:[],finAssetRows:null,secRedeemRows:null,bondInt:[],bondIntRows:null,secDraw:[],secDrawRows:null,totalAsset:[],totalAssetBase:[],
    // 自動資産取崩し: 預貯金マイナス時に有価証券から自動取崩し
    // autoLiq: 当年取崩し総額の配列
    // autoLiqTax: 当年譲渡益課税の配列
    // autoLiqDetails[i] = {lbl: {gross, tax}} — 当年の各証券別取崩し内訳
    autoLiq:[],autoLiqTax:[],autoLiqDetails:[],
    // イベント文字列
    evH:[],evW:[],evC:children.map(()=>[])};

  // ── 収入段階の産休・育休設定を事前収集 ──
  const _hStepLeaves=[], _wStepLeaves=[];
  [['h',_hStepLeaves],['w',_wStepLeaves]].forEach(([p,arr])=>{
    document.querySelectorAll(`#${p}-income-cont>[id^="${p}-is-"]`).forEach(stepEl=>{
      const base=stepEl.id;
      const fromAge=parseInt(document.getElementById(`${base}-from`)?.value)||0;
      const toAge=parseInt(document.getElementById(`${base}-to`)?.value)||0;
      const leaveType=document.getElementById(`${base}-leave`)?.value||'';
      const isMatLeave=!!document.getElementById(`${base}-matleave`)?.checked;
      if((leaveType||isMatLeave)&&fromAge>0)arr.push({fromAge,toAge,leaveType,isMatLeave});
    });
  });
  // 年度ごとの「育休フラグ」配列を R に追加（後でセルツールチップに利用）
  R.mlH=[]; R.mlW=[];

  // 住宅ローン控除の年シフト用（引き渡しの翌年セルから還付計上）
  let _prevLc2=0, _prevLctrlBd=null;

  // ─── 下落シミュレーション: セキュリティごとの年次複利（シナリオ対応） ───
  // secKey: セキュリティID (例: 'sec-accum-h-1')
  // 戻り値: [fv at end of each year] の配列（長さ totalYrs）。シナリオなしなら null → 呼び出し側で従来計算
  const _shocksActive = (typeof marketShocks!=='undefined' && marketShocks.length>0);
  function _computeAccumSeries(secKey, initBal, monthly, defaultRate, endAgePAge, pAgeAt0, pBaseAge){
    if(!_shocksActive) return null;
    const idx = (typeof secIndexMap!=='undefined') ? secIndexMap[secKey] : null;
    if(!idx || idx==='none') return null; // 指数未指定なら従来計算
    const series = [];
    let balance = initBal;
    for(let k=0;k<totalYrs;k++){
      const pAgeCur = pAgeAt0 + k;
      const scR = (typeof getMarketReturnAtYear==='function')
        ? getMarketReturnAtYear(idx, k, hAge, wAge) : null;
      const r = (scR!==null && scR!==undefined) ? scR : defaultRate;
      // 積立継続期間か? endAgePAge=0 なら常に継続
      // ★ 境界修正(2026-09-25): 閉形式(終了年齢の年も積立=inclusive)に合わせて <= に統一
      const contribActive = endAgePAge===0 || pAgeCur <= endAgePAge;
      const annualContrib = contribActive ? monthly*12 : 0;
      // 半年分の運用を乗せて近似（月額積立の平均的な運用期間）
      balance = balance*(1+r) + annualContrib*(r>=0?Math.pow(1+r,0.5):1+r*0.5);
      series.push(Math.round(balance));
    }
    return series;
  }
  // 一括投資（バイアンドホールド）の年次シリーズ
  function _computeStkSeries(secKey, bal, defaultRate, pAgeAt0, investAge){
    if(!_shocksActive) return null;
    const idx = (typeof secIndexMap!=='undefined') ? secIndexMap[secKey] : null;
    if(!idx || idx==='none') return null;
    const series = [];
    let balance = bal;
    let started = false;
    for(let k=0;k<totalYrs;k++){
      const pAgeCur = pAgeAt0 + k;
      if(!started && pAgeCur>=investAge){ started = true; }
      if(!started){ series.push(bal); continue; }
      const scR = (typeof getMarketReturnAtYear==='function')
        ? getMarketReturnAtYear(idx, k, hAge, wAge) : null;
      const r = (scR!==null && scR!==undefined) ? scR : defaultRate;
      balance = balance*(1+r);
      series.push(Math.round(balance));
    }
    return series;
  }
  // DC/iDeCo の拠出期間内の残高をシナリオ対応で年次計算
  // retAge までは拠出+運用、以降は運用のみ（受取フェーズは呼び出し側で別扱い）
  function _computeDCSeries(secKey, initBal, monthly, defaultRate, retAge, receiveAge, pBaseAge){
    if(!_shocksActive) return null;
    const idx = (typeof secIndexMap!=='undefined') ? secIndexMap[secKey] : null;
    if(!idx || idx==='none') return null;
    const series = [];
    let balance = initBal;
    for(let k=0;k<totalYrs;k++){
      const pAgeCur = pBaseAge + k + 1; // k年目末時点の年齢
      const scR = (typeof getMarketReturnAtYear==='function')
        ? getMarketReturnAtYear(idx, k, hAge, wAge) : null;
      const r = (scR!==null && scR!==undefined) ? scR : defaultRate;
      // 受取開始前の年のみ、拠出期間内か判定
      const inAccumPhase = (pBaseAge+k) < receiveAge;
      const contribActive = inAccumPhase && (pBaseAge+k) < retAge;
      const annualContrib = contribActive ? monthly*12 : 0;
      balance = balance*(1+r) + annualContrib*(r>=0?Math.pow(1+r,0.5):1+r*0.5);
      series.push(Math.round(balance));
    }
    return series;
  }
  // 一時払い保険: 加入から満期まで複利運用
  function _computeLumpInsSeries(secKey, premium, defaultRate, enrollAge, matAge, pBaseAge){
    if(!_shocksActive) return null;
    const idx = (typeof secIndexMap!=='undefined') ? secIndexMap[secKey] : null;
    if(!idx || idx==='none') return null;
    const series = [];
    let balance = premium;
    for(let k=0;k<totalYrs;k++){
      const pAgeCur = pBaseAge+k;
      if(pAgeCur < enrollAge){ series.push(0); continue; }
      if(pAgeCur >= matAge){ series.push(Math.round(balance)); continue; }
      const scR = (typeof getMarketReturnAtYear==='function')
        ? getMarketReturnAtYear(idx, k, hAge, wAge) : null;
      const r = (scR!==null && scR!==undefined) ? scR : defaultRate;
      balance = balance*(1+r);
      series.push(Math.round(balance));
    }
    return series;
  }
  // 事前計算キャッシュ（シナリオ適用時のみ値が入る）
  const _accumSeriesCache = {};
  const _stkSeriesCache = {};
  const _dcSeriesCache = {};
  const _idecoSeriesCache = {};
  const _lumpInsSeriesCache = {};
  if(_shocksActive){
    // ★ C2修正(2026-06): _secBalByP/_secStkByP/_insLumpByP は line 403-405 で宣言されるため
    //   このブロック時点では TDZ。`_secBalByP && ...` でガードしても const TDZ は
    //   ReferenceError を投げるため、ここでは直接 document.querySelectorAll を使う
    //   （シナリオ事前計算ブロックは1回しか走らないので perf 影響は無視できる）。
    ['h','w'].forEach(p=>{
      const pBaseAge = p==='h'?hAge:wAge;
      document.querySelectorAll(`[id^="sec-bal-${p}-"]`).forEach(el=>{
        const sid = el.id.split('-').pop();
        const isAccum = document.getElementById(`sec-acc-${p}-${sid}`)?.classList.contains('on');
        if(!isAccum) return;
        const bal = fv(`sec-bal-${p}-${sid}`)||0;
        const monthly = fv(`sec-monthly-${p}-${sid}`)||0;
        const endAge = _secEndAgeOf(p,sid);
        const rate = fvd(`sec-rate-${p}-${sid}`,5)/100;
        const secKey = `sec-accum-${p}-${sid}`;
        const series = _computeAccumSeries(secKey, bal, monthly, rate, endAge, pBaseAge, pBaseAge);
        if(series) _accumSeriesCache[secKey] = series;
      });
      document.querySelectorAll(`[id^="sec-stk-bal-${p}-"]`).forEach(el=>{
        const sid = el.id.split('-').pop();
        const isStock = document.getElementById(`sec-stock-${p}-${sid}`)?.classList.contains('on');
        if(!isStock) return;
        const bal = fv(`sec-stk-bal-${p}-${sid}`)||0;
        const rate = (fv(`sec-div-${p}-${sid}`)||0)/100;
        const investAge = iv(`sec-stk-age-${p}-${sid}`)||pBaseAge;
        const secKey = `sec-stk-${p}-${sid}`;
        const series = _computeStkSeries(secKey, bal, rate, pBaseAge, investAge);
        if(series) _stkSeriesCache[secKey] = series;
      });
      // 一時払い保険シリーズ
      document.querySelectorAll(`[id^="ins-lump-enroll-${p}-"]`).forEach(el=>{
        const iid = el.id.split('-').pop();
        const enrollAge = iv(`ins-lump-enroll-${p}-${iid}`)||pBaseAge;
        const amt = fv(`ins-lump-amt-${p}-${iid}`)||0;
        const matAge = iv(`ins-lump-matage-${p}-${iid}`)||0;
        const rate = (fv(`ins-lump-rate-${p}-${iid}`)||0)/100;
        if(amt<=0||matAge<=0) return;
        const secKey = `ins-lump-${p}-${iid}`;
        const series = _computeLumpInsSeries(secKey, amt, rate, enrollAge, matAge, pBaseAge);
        if(series) _lumpInsSeriesCache[secKey] = series;
      });
      // DC/iDeCo シリーズ
      const d = dcIdeco[p];
      if(d){
        const dcTotalMonthly = (d.employer||0)+(d.matching||0);
        const dcHasAny = dcTotalMonthly>0 || (d.dcInitBal||0)>0;
        if(dcHasAny){
          const dcSeries = _computeDCSeries(`dc-${p}`, d.dcInitBal||0, dcTotalMonthly, d.dcRate||0, d.retAge, d.receiveAge, pBaseAge);
          if(dcSeries) _dcSeriesCache[`dc-${p}`] = dcSeries;
        }
        const idecoHasAny = (d.idecoMonthly||0)>0 || (d.idecoInitBal||0)>0;
        if(idecoHasAny){
          const idecoSeries = _computeDCSeries(`ideco-${p}`, d.idecoInitBal||0, d.idecoMonthly||0, d.idecoRate||0, d.retAge, d.receiveAge, pBaseAge);
          if(idecoSeries) _idecoSeriesCache[`ideco-${p}`] = idecoSeries;
        }
      }
    });
  }

  // ─── 手取年収→額面・税金の逆算ヘルパー ───
  // netInc: 手取年収(万円), age: 年齢, isSelfSingle: 単身か, spouseNetInc: 配偶者の手取(配偶者控除判定用), isHSide: ご主人側か
  // 手取り計算機(calcTakeHomeBase)と同じ式を二分探索で逆算する（TAX表の補間を廃止）
  function _calcNetBreakdown(netInc, age, isSelfSingle, spouseNetInc, isHSide, fuyoIt, fuyoJu){
    if(netInc<=0)return null;
    fuyoIt=fuyoIt||0; fuyoJu=fuyoJu||0; // 扶養控除（16-18歳:38/33万、19-22歳:63/45万）— 主たる生計者(ご主人側)にのみ渡す
    const shakaiRate=calcShakaiRate(age);
    // 配偶者の額面を推定（配偶者控除判定用）
    // - 手取り121万以下: 税負担ほぼゼロで gross ≈ net（令和7年度改正後の123万基準に対応）
    // - 121万超: 単身扱いで二分探索（isSelfSingle=true, spouseNetInc=0 で再帰停止）
    let spouseGrossEst = 0;
    if(spouseNetInc>0){
      if(spouseNetInc<=121){
        spouseGrossEst = spouseNetInc;
      } else {
        const _wBd = _calcNetBreakdown(spouseNetInc, age, true, 0, false);
        spouseGrossEst = _wBd ? _wBd.gross : Math.round(spouseNetInc*1.33);
      }
    }
    // 与えられた gross から内訳を計算する内部関数
    const _compute=(gross)=>{
      const shakai=Math.round(gross*shakaiRate*10)/10;
      const kyuyo=calcKyuyoDed(gross);
      const grossSyotoku=Math.max(0,gross-kyuyo);
      const [kisoIt,kisoJu]=calcKisoDed(grossSyotoku);
      let hasSpouseDed=false, spouseDedIt=0, spouseDedJu=0;
      if(!isSelfSingle&&isHSide){
        const sg = spouseNetInc>0 ? spouseGrossEst : 0;
        hasSpouseDed=canApplySpouseDed(gross,sg);
        spouseDedIt=hasSpouseDed?38:0;
        spouseDedJu=hasSpouseDed?33:0;
      }
      const taxableBase=Math.max(0,grossSyotoku-shakai-kisoIt);
      const taxable=Math.max(0,taxableBase-spouseDedIt-fuyoIt);
      const itax=calcIncomeTax(taxable);
      const juminTaxable=Math.max(0,grossSyotoku-shakai-kisoJu-spouseDedJu-fuyoJu);
      const jumin=calcJuminTax(juminTaxable);
      const netComputed=Math.round((gross-shakai-itax-jumin)*10)/10;
      return {gross, shakai, kyuyo, grossSyotoku, kisoIt, kisoJu,
              hasSpouseDed, spouseDedIt, spouseDedJu,
              taxableBase, taxable, itax, juminTaxable, jumin, netComputed};
    };
    // 二分探索: gross ∈ [netInc, netInc*2.5] で netComputed ≈ netInc を満たすgrossを求める
    let lo=netInc, hi=netInc*2.5;
    let mid=lo, br=_compute(lo);
    for(let iter=0;iter<60;iter++){
      mid=(lo+hi)/2;
      br=_compute(mid);
      const diff=br.netComputed - netInc;
      if(Math.abs(diff)<0.01) break;
      if(diff>0) hi=mid; else lo=mid;
    }
    // gross は0.1万円(=千円)単位に丸めて再計算（誤差最小化）
    const grossR=Math.round(mid*10)/10;
    br=_compute(grossR);
    return {
      net:netInc, gross:grossR, shakaiRate,
      shakai:br.shakai, kyuyo:br.kyuyo, grossSyotoku:br.grossSyotoku,
      kisoIt:br.kisoIt, kisoJu:br.kisoJu,
      hasSpouseDed:br.hasSpouseDed, spouseDedIt:br.spouseDedIt, spouseDedJu:br.spouseDedJu,
      fuyoIt, fuyoJu,
      taxableBase:br.taxableBase, taxable:br.taxable, itax:br.itax,
      juminTaxable:br.juminTaxable, jumin:br.jumin,
      netComputed:br.netComputed,
      age, isSingle:isSelfSingle, isHSide
    };
  }

  // ===== 年ループ前にDOMクエリをキャッシュ化（パフォーマンス改善） =====
  // 同一データの場合、ループ内で何度も querySelectorAll するのを避ける
  // 動作は完全に同じ（ループ中にDOMが変わらない前提）
  const _scAmtEls=Array.from(document.querySelectorAll('[id^="sc-amt-"]'));
  const _insMHEls=Array.from(document.querySelectorAll('[id^="ins-m-h-"]'));
  const _insMWEls=Array.from(document.querySelectorAll('[id^="ins-m-w-"]'));
  const _insLumpHEls=Array.from(document.querySelectorAll('[id^="ins-lump-enroll-h-"]'));
  const _insLumpWEls=Array.from(document.querySelectorAll('[id^="ins-lump-enroll-w-"]'));
  const _secBalHEls=Array.from(document.querySelectorAll('[id^="sec-bal-h-"]'));
  const _secBalWEls=Array.from(document.querySelectorAll('[id^="sec-bal-w-"]'));
  const _secStkHEls=Array.from(document.querySelectorAll('[id^="sec-stk-bal-h-"]'));
  const _secStkWEls=Array.from(document.querySelectorAll('[id^="sec-stk-bal-w-"]'));
  const _wedAmtEls=Array.from(document.querySelectorAll('[id^="wed-amt-"]'));
  const _repairEls=Array.from(document.querySelectorAll('#repair-cont>[id^="rep-"]'));
  const _carEls=Array.from(document.querySelectorAll('#car-list>[id^="car-"]'));
  const _ecarEls=Array.from(document.querySelectorAll('#existing-car-list>[id^="ecar-"]'));
  // 人別ヘルパー
  const _insMByP={h:_insMHEls,w:_insMWEls};
  const _insLumpByP={h:_insLumpHEls,w:_insLumpWEls};
  const _secBalByP={h:_secBalHEls,w:_secBalWEls};
  const _secStkByP={h:_secStkHEls,w:_secStkWEls};

  // ===== 自動資産取崩し: 預貯金マイナス時に財形貯蓄・有価証券から取崩し =====
  // デフォルトON（localStorage 'cf_auto_liq_off'='1' の場合のみ OFF）
  const _autoLiqEnabled = (()=>{try{return localStorage.getItem('cf_auto_liq_off')!=='1'}catch(e){return true}})();
  // 全有価証券のメタ情報を事前収集（年ループ内で参照、取崩し履歴を蓄積）
  const securityState = [];
  ['h','w'].forEach(p=>{
    const pBaseAge = p==='h'?hAge:wAge;
    const pLbl = p==='h'?'ご主人様':'奥様';
    // 積立型
    (_secBalByP[p]||[]).forEach(el=>{
      const sid=el.id.split('-').pop();
      const isAcc=document.getElementById(`sec-acc-${p}-${sid}`)?.classList.contains('on');
      if(!isAcc)return;
      const isNisa=document.getElementById(`sec-nisa-${p}-${sid}`)?.classList.contains('on')||false;
      const customLabel=document.getElementById(`sec-label-${p}-${sid}`)?.value?.trim()||'';
      const lbl=secRowLabel(p,sid,'課税積立');
      const bal=fv(`sec-bal-${p}-${sid}`)||0;
      const monthly=fv(`sec-monthly-${p}-${sid}`)||0;
      if(bal<=0&&monthly<=0)return;
      securityState.push({
        sid, p, type:'accum', lbl, isNisa, baseAge:pBaseAge,
        bal, monthly,
        endAge:_secEndAgeOf(p,sid),
        rate:fvd(`sec-rate-${p}-${sid}`,5)/100,
        redeemAge:_secRedeemOf('accum',p,sid),
        // 取り崩しが起きたら積立を止めるか（ボタンが「止める」）
        stopOnShort:document.getElementById(`sec-stopliq-${p}-${sid}`)?.classList.contains('on')||false,
        basisInput:fv(`sec-basis-${p}-${sid}`)||0,
        liquidations:[]  // [{year, gross, tax, costReduced}]
      });
    });
    // 一括投資
    (_secStkByP[p]||[]).forEach(el=>{
      const sid=el.id.split('-').pop();
      const isStock=document.getElementById(`sec-stock-${p}-${sid}`)?.classList.contains('on');
      if(!isStock)return;
      const isNisa=document.getElementById(`sec-nisa-${p}-${sid}`)?.classList.contains('on')||false;
      const customLabel=document.getElementById(`sec-label-${p}-${sid}`)?.value?.trim()||'';
      const lbl=secRowLabel(p,sid,'課税一括投資');
      const bal=fv(`sec-stk-bal-${p}-${sid}`)||0;
      if(bal<=0)return;
      securityState.push({
        sid, p, type:'stock', lbl, isNisa, baseAge:pBaseAge,
        bal, monthly:0,
        rate:(fv(`sec-div-${p}-${sid}`)||0)/100,
        investAge:iv(`sec-stk-age-${p}-${sid}`)||0,
        redeemAge:_secRedeemOf('stock',p,sid),
        basisInput:secStkBasisInput(p,sid),
        liquidations:[]
      });
    });
    // 財形貯蓄（利回り0%・非課税）— 自動取崩しの対象（優先順位は有価証券より先）
    {
      const zbal=fv(`zaikei-${p}-bal`)||0;
      const zm=fv(`zaikei-${p}-monthly`)||0;
      if(zbal>0||zm>0){
        const pRetAge=p==='h'?(iv('retire-age')||60):(iv('w-retire-age')||60);
        const ze=_zkEndOf(p);
        const zr=_zkRedeemOf(p);
        const _zEnd=ze>0?ze:pRetAge;
        securityState.push({
          sid:'zk', p, type:'zaikei', lbl:`財形貯蓄(${pLbl})`, isNisa:false, baseAge:pBaseAge,
          bal:zbal, monthly:zm,
          endAge:_zEnd, rate:0,
          redeemAge:zr>0?zr:_zEnd,
          basisInput:0,
          liquidations:[]
        });
      }
    }
  });
  // ★ パフォーマンス改善: securityState を Map 化（O(1) 検索）
  //   年ループ内で多用される `securityState.find(...)` を高速化（O(N²) → O(N)）。
  //   キー: `${type}|${p}|${sid}` の文字列。
  const _secStateMap = new Map();
  securityState.forEach(s=>_secStateMap.set(`${s.type}|${s.p}|${s.sid}`, s));
  // ═══ 取り崩しプラン（定率/定額）: 対象銘柄の残高・受取系列を事前計算 ═══
  // 設定のある銘柄は赤字補填の自動取崩しの対象外（計画的な取り崩し中のため）
  securityState.forEach(s=>{
    if(s.type!=='accum'&&s.type!=='stock')return;
    const p=s.p,sid=s.sid;
    const drawStart=iv(`sec-draw-start-${p}-${sid}`)||0;
    const _warnEl=document.getElementById(`sec-draw-conflict-${p}-${sid}`);
    if(_warnEl)_warnEl.style.display='none';
    if(drawStart<=0)return;
    const drawMode=document.getElementById(`sec-draw-fix-${p}-${sid}`)?.classList.contains('on')?'amt':'pct';
    const drawPct=fv(`sec-draw-pct-${p}-${sid}`)||0;
    const drawAmt=fv(`sec-draw-amt-${p}-${sid}`)||0;
    if(drawMode==='pct'?drawPct<=0:drawAmt<=0)return;
    // ★ 衝突警告: 解約年齢が取り崩し開始と同年か早い場合、解約が優先され
    //   取り崩しが1円も実行されない（解約年齢の旧デフォルト65が残っている事故が多い）
    //   → 入力欄の下に赤警告＋ワンタッチ解除ボタンを表示
    if(_warnEl && s.redeemAge>0 && s.redeemAge<=drawStart){
      _warnEl.style.display='';
    }
    let drawEnd=iv(`sec-draw-end-${p}-${sid}`)||0;
    if(drawEnd>0&&drawEnd<drawStart)drawEnd=0; // 不正入力は「尽きるまで」扱い
    // 運用シナリオ適用中はシナリオの年次利回りで系列を計算（残高表示との整合）
    const _secKeyDp=s.type==='accum'?`sec-accum-${p}-${sid}`:`sec-stk-${p}-${sid}`;
    let returnAt=null;
    if(_shocksActive&&typeof secIndexMap!=='undefined'&&secIndexMap[_secKeyDp]&&secIndexMap[_secKeyDp]!=='none'&&typeof getMarketReturnAtYear==='function'){
      const _idxDp=secIndexMap[_secKeyDp];
      returnAt=(k)=>getMarketReturnAtYear(_idxDp,k,hAge,wAge);
    }
    s.drawPlan=computeSecDrawPlan({type:s.type,bal:s.bal,monthly:s.monthly||0,endAge:s.endAge||0,rate:s.rate,baseAge:s.baseAge,investAge:s.investAge||0,drawStart,drawEnd,drawMode,drawPct,drawAmt,redeemAge:s.redeemAge||0,isNisa:s.isNisa,basisInput:s.basisInput||0,totalYrs,returnAt});
  });
  // 取崩し優先順位（デフォルト: 課税口座 → NISA口座）
  // 将来のUI拡張用にlocalStorageから優先順位を読み込み（priorityKey: sid-p）
  // この実装では未使用、defaultはfilter()で課税/NISA分け
  // 年iにおける生(raw)将来価値（クローズドフォーム）
  function _rawFV(s,i){
    const pAge = (s.p==='h'?hAge:wAge)+i;
    if(s.redeemAge>0 && pAge>=s.redeemAge)return 0;
    if(s.type==='zaikei'){
      // 財形: 利回り0%。積立は「積立終了 or 解約」の早い方まで（表示側と同一式）
      const stopAge=Math.min(s.endAge,s.redeemAge);
      const contribYrs=Math.min(i+1,Math.max(0,stopAge-s.baseAge));
      return s.bal + s.monthly*12*contribYrs;
    }
    if(s.type==='accum'){
      const yrs=i+1;
      const mr=s.rate/12;
      if(s.endAge===0||pAge<=s.endAge){
        const cpd=Math.pow(1+mr,12*yrs);
        return s.bal*cpd + (mr>0?s.monthly*(cpd-1)/mr:s.monthly*12*yrs);
      } else {
        const yrsAccum=s.endAge-s.baseAge+1;
        const yrsAfter=yrs-yrsAccum;
        const cpdA=Math.pow(1+mr,12*yrsAccum);
        return (s.bal*cpdA + (mr>0?s.monthly*(cpdA-1)/mr:s.monthly*12*yrsAccum))*Math.pow(1+mr,12*Math.max(0,yrsAfter));
      }
    } else {
      if(s.investAge>0 && pAge<s.investAge)return 0;
      const yrsHeld=s.investAge>0?(pAge-s.investAge):(i+1);
      return s.bal*Math.pow(1+s.rate,Math.max(0,yrsHeld));
    }
  }
  // 年iにおける有効残高（過去の取崩しを差し引き、複利成長分も含む）
  function _effFV(s,i,includeCurrentYear){
    let raw=_rawFV(s,i);
    let reduction=0;
    for(const liq of s.liquidations){
      const cmp = includeCurrentYear ? (liq.year<=i) : (liq.year<i);
      if(cmp) reduction += liq.gross*Math.pow(1+s.rate,i-liq.year);
    }
    return Math.max(0,raw-reduction);
  }
  // 年iにおける取得原価（過去の取崩しによる原価減少を差し引き）
  function _effCost(s,i){
    const pAge=(s.p==='h'?hAge:wAge)+i;
    let cost;
    if(s.type==='zaikei'){
      // 財形: 元本=評価額（利回り0%）→ 譲渡益ゼロで課税なし
      const stopAge=Math.min(s.endAge,s.redeemAge);
      const contribYrs=Math.min(i+1,Math.max(0,stopAge-s.baseAge));
      cost = s.bal + s.monthly*12*contribYrs;
    } else if(s.type==='accum'){
      const effYrs=(s.endAge>0&&pAge>s.endAge)?(s.endAge-s.baseAge+1):(i+1);
      cost = (s.basisInput>0?s.basisInput:s.bal) + s.monthly*12*Math.max(0,effYrs);
    } else {
      cost = s.basisInput>0?s.basisInput:s.bal;
    }
    for(const liq of s.liquidations){
      if(liq.year<i) cost -= liq.costReduced;
    }
    return Math.max(0,cost);
  }
  // DC/iDeCo受取の事前計算（auto-liq判定で使用）
  // 当年のDC/iDeCo受取金額を、本来のfinAsset計算前にプレ計算する
  // これにより、退職時の一時金などが反映され、不要な自動取崩しが回避される
  function _peekDcIdecoReceipts(yearIdx){
    let total=0;
    ['h','w'].forEach(p=>{
      const d=dcIdeco[p];
      if(!d)return;
      const ha_y=hAge+yearIdx, wa_y=wAge+yearIdx;
      const pAge=p==='h'?ha_y:wa_y;
      const pBaseAge=p==='h'?hAge:wAge;
      const totalMonthly=d.employer+d.matching;
      const hasDC=totalMonthly>0||d.dcInitBal>0;
      const hasIdeco=d.idecoMonthly>0||d.idecoInitBal>0;
      if(!hasDC&&!hasIdeco)return;
      const _aliveForDC=(p==='h')?(hDeathAge===0||ha_y<=hDeathAge):(wDeathAge===0||wa_y<=wDeathAge);
      if(!_aliveForDC)return;
      if(pAge<d.receiveAge)return;  // まだ受取開始前
      const _fvWithInit=(initBal,monthly,rate,yrs)=>{
        const mr=rate/12;
        const cpd=mr>0?Math.pow(1+mr,12*yrs):1;
        const grow=initBal*cpd;
        const contrib=monthly>0?(mr>0?monthly*(cpd-1)/mr:monthly*12*yrs):0;
        return grow+contrib;
      };
      const yrsToReceive=d.receiveAge-pBaseAge;
      let _dcBalAtR=0, _idecoBalAtR=0;
      if(hasDC){
        const yrsContrib=Math.min(d.retAge-pBaseAge, yrsToReceive);
        const rate=d.dcRate;
        const balAtEnd=_fvWithInit(d.dcInitBal,totalMonthly,rate,yrsContrib);
        _dcBalAtR=balAtEnd*(rate>0?Math.pow(1+rate/12,12*Math.max(0,yrsToReceive-yrsContrib)):1);
      }
      if(hasIdeco){
        const yrsContrib=Math.min(d.retAge-pBaseAge, yrsToReceive);
        const rate=d.idecoRate;
        const balAtEnd=_fvWithInit(d.idecoInitBal,d.idecoMonthly,rate,yrsContrib);
        _idecoBalAtR=balAtEnd*(rate>0?Math.pow(1+rate/12,12*Math.max(0,yrsToReceive-yrsContrib)):1);
      }
      const dcKinzoku=Math.max(1,d.retAge-(p==='h'?pHStart:pWStart));
      const _parseAY=(m)=>{const mt=String(m||'').match(/(annuity|combo)(\d+)?/);return mt&&mt[2]?parseInt(mt[2]):20;};
      const annuityYears=_parseAY(d.method);
      const isLump=d.method==='lump';
      const isAnnuity=/^annuity/.test(d.method||'');
      const isCombo=/^combo/.test(d.method||'');
      // DC
      if(Math.round(_dcBalAtR)>0){
        const br=Math.round(_dcBalAtR);
        if(isLump){
          if(pAge===d.receiveAge) total += (typeof calcTaishokuNet==='function'?calcTaishokuNet(br,dcKinzoku):br);
        } else if(isAnnuity){
          if(pAge<d.receiveAge+annuityYears) total += Math.round(br/annuityYears);
        } else if(isCombo){
          const half=Math.round(br/2);
          if(pAge===d.receiveAge) total += (typeof calcTaishokuNet==='function'?calcTaishokuNet(half,dcKinzoku):half);
          if(pAge<d.receiveAge+annuityYears) total += Math.round(half/annuityYears);
        }
      }
      // iDeCo
      if(Math.round(_idecoBalAtR)>0){
        const br=Math.round(_idecoBalAtR);
        if(isLump){
          if(pAge===d.receiveAge) total += (typeof calcTaishokuNet==='function'?calcTaishokuNet(br,dcKinzoku):br);
        } else if(isAnnuity){
          if(pAge<d.receiveAge+annuityYears) total += Math.round(br/annuityYears);
        } else if(isCombo){
          const half=Math.round(br/2);
          if(pAge===d.receiveAge) total += (typeof calcTaishokuNet==='function'?calcTaishokuNet(half,dcKinzoku):half);
          if(pAge<d.receiveAge+annuityYears) total += Math.round(half/annuityYears);
        }
      }
    });
    return total;
  }

  // 自動取崩し実行：shortfallネット円を確保するため、優先順位順に取崩し
  // 戻り値: {gross:総取崩し額, tax:税額合計, byLbl:{lbl→gross/tax}}
  function _autoLiquidate(shortfall, year){
    if(shortfall<=0) return {gross:0,tax:0,byLbl:{}};
    let totalGross=0, totalTax=0;
    const byLbl={};
    // 優先順位グループ: 財形貯蓄 → 課税口座 → NISA口座（H/W問わず比例配分）
    // 財形は利回り0%・非課税なので先に崩し、運用中の資産（特にNISA）はできるだけ残す
    const groups = [
      securityState.filter(s=>s.type==='zaikei'),
      securityState.filter(s=>s.type!=='zaikei'&&!s.isNisa&&!s.drawPlan),
      securityState.filter(s=>s.type!=='zaikei'&&s.isNisa&&!s.drawPlan)
    ];
    for(const group of groups){
      if(shortfall<=0.01) break;
      const eligibles = group.map(s=>{
        const eff=_effFV(s,year,false);  // 当年の取崩しは含まない（これから取崩し）
        const cost=_effCost(s,year);
        const gainRatio = eff>0 ? Math.max(0,(eff-cost)/eff) : 0;
        const taxRate = s.isNisa ? 0 : gainRatio*0.20315;
        return {s,eff,cost,taxRate};
      }).filter(x=>x.eff>0);
      if(eligibles.length===0)continue;
      // 比例配分: take_i = eff_i × ratio （ratio共通）
      // sum(net_i) = sum(take_i × (1-taxRate_i)) = ratio × sum(eff_i × (1-taxRate_i)) = shortfall
      const weightedNetMax = eligibles.reduce((s,x)=>s+x.eff*(1-x.taxRate),0);
      if(weightedNetMax<=0)continue;
      const ratio = Math.min(1, shortfall/weightedNetMax);
      let groupNet=0;
      eligibles.forEach(x=>{
        const take = x.eff*ratio;
        if(take<=0.01)return;
        const tax = take*x.taxRate;
        const net = take-tax;
        const costReduced = x.eff>0 ? x.cost*take/x.eff : 0;
        x.s.liquidations.push({year, gross:take, tax, costReduced});
        totalGross += take;
        totalTax += tax;
        groupNet += net;
        byLbl[x.s.lbl] = byLbl[x.s.lbl] || {gross:0, tax:0};
        byLbl[x.s.lbl].gross += take;
        byLbl[x.s.lbl].tax += tax;
      });
      shortfall -= groupNet;
    }
    return {gross:totalGross, tax:totalTax, byLbl};
  }

  // ★ パフォーマンス改善: Rows 配列を年ループで毎年 find する代わりに
  //   ローカル Map で O(1) 検索する。push と同時に Map にも set する。
  //   keyMap_xxx: row.key → row オブジェクトへの参照
  const _secRedeemKeyMap = new Map();
  const _bondIntKeyMap = new Map();
  const _secDrawKeyMap = new Map();
  const _secInvestKeyMap = new Map();
  const _zaikeiKeyMap = new Map();
  const _zaikeiRedeemKeyMap = new Map();
  const _carKeyMap = new Map();
  const _insMonthlyKeyMap = new Map();
  const _insLumpExpKeyMap = new Map();
  const _finAssetLblMap = new Map();

  for(let i=0;i<totalYrs;i++){
    const yr=cYear+i, ha=hAge+i, wa=wAge+i;
    // ★ v666: この年までに実行済みの最新の買い替え（無ければ null）。住宅ローン控除・管理費の判定に使う
    let _swDone=null; swapEvents.forEach(sw=>{ if(sw.age>0 && sw.age<=ha) _swDone=sw; });
    const active=i>=delivery, lcYr=i-delivery;
    let dcReceiptH=0,dcReceiptW=0,idecoReceiptH=0,idecoReceiptW=0; // DC/iDeCo受取額（ご主人/奥様別）
    R.yr.push(yr);R.hA.push(ha);R.wA.push(wa);
    children.forEach((c,ci)=>R.cA[ci].push(c.age+i));

    // ─── ご主人収入 ───
    // 扶養控除（この年の子の年齢で判定・主たる生計者=ご主人側にのみ適用）
    const _fuyoY=calcFuyoDed(children,i);
    // 奥様のこの年の育休状態（額面モードの変換スキップ・配偶者控除判定に使用）
    const _wLeaveY=(!_isSingle)?leaves.find(l=>wa>=l.startAge&&wa<l.endAge):null;
    let hInc=0, hDCSaving=0, _hDCSv=null, _hDedMatching=0, _hDedIdeco=0;
    if(!(hDeathAge>0&&ha>hDeathAge)){
      hInc=getIncomeAtAge(hSteps,ha);
      if(_grossH&&hInc>0){
        // ご主人の育休ステップ（給付金=非課税の手取り額）は変換しない
        const _hOnLeaveY=_hStepLeaves.some(s=>s.isMatLeave&&ha>=s.fromAge&&ha<=s.toAge);
        if(!_hOnLeaveY){
          // 配偶者控除: 奥様のこの年の額面で判定（育休給付は非課税所得のため0扱い=適用側）
          const _wGrossY=(!_isSingle&&!(wDeathAge>0&&wa>wDeathAge))?(_wLeaveY?0:getIncomeAtAge(wSteps,wa)):0;
          const _spDedY=!_isSingle&&canApplySpouseDed(hInc,_wGrossY);
          hInc=ri(grossToNetYearly(hInc,ha,_wtH(ha),_spDedY,_fuyoY.it,_fuyoY.ju));
        }
      }
      // DC・iDeCo節税効果（拠出期間中のみ）— 別行で計上
      if(hInc>0&&ha<dcIdeco.h.retAge){
        _hDedMatching=dcIdeco.h.matching*12;
        _hDedIdeco=dcIdeco.h.idecoMonthly*12;
        const ded=_hDedMatching+_hDedIdeco;
        if(ded>0){_hDCSv=estimateTaxSaving(hInc,ded);hDCSaving=_hDCSv.total;}
      }
    }
    R.hInc.push(ri(hInc));
    R.dcTaxSavingH.push(ri(hDCSaving));

    // ─── 奥様収入（産休・育休・時短対応）※単身時スキップ ───
    let wInc=0, wDCSaving=0, _wDCSv=null, _wDedMatching=0, _wDedIdeco=0, _wLeaveType=null;
    if(!_isSingle&&!(wDeathAge>0&&wa>wDeathAge)){
      const leave=_wLeaveY;
      if(leave){
        wInc=ri(leave.income); // 育休給付金は非課税の手取り額 → 額面モードでも変換しない
        _wLeaveType=leave.type;
      } else {
        wInc=getIncomeAtAge(wSteps,wa);
        // 奥様側の変換: 扶養控除・配偶者控除はご主人側に適用済みのため本人分の控除のみ
        // ★ バグ修正: 奥様の育休ステップ（給付金=非課税の手取り額）はご主人側と同様に変換しない
        //   （旧: 判定が無く、額面モードで給付金がさらに手取り換算され目減りしていた）
        const _wOnLeaveY=_wStepLeaves.some(s=>s.isMatLeave&&wa>=s.fromAge&&wa<=s.toAge);
        if(_grossW&&wInc>0&&!_wOnLeaveY)wInc=ri(grossToNetYearly(wInc,wa,_wtW(wa),false,0,0));
      }
      // DC・iDeCo節税効果（拠出期間中のみ）— 別行で計上
      if(wInc>0&&wa<dcIdeco.w.retAge){
        _wDedMatching=dcIdeco.w.matching*12;
        _wDedIdeco=dcIdeco.w.idecoMonthly*12;
        const ded=_wDedMatching+_wDedIdeco;
        if(ded>0){_wDCSv=estimateTaxSaving(wInc,ded);wDCSaving=_wDCSv.total;}
      }
    }
    R.wInc.push(ri(wInc));
    R.dcTaxSavingW.push(ri(wDCSaving));

    // ─── 手取年収の内訳（額面・社会保険料・所得税・住民税の逆算） ───
    // ※_fuyoY はご主人収入ブロックの冒頭で定義済み（額面モードの変換と共用）
    R.hIncBd.push(hInc>0?_calcNetBreakdown(hInc,ha,_isSingle,wInc,true,_fuyoY.it,_fuyoY.ju):null);
    R.wIncBd.push(wInc>0?_calcNetBreakdown(wInc,wa,true,0,false):null);
    // DC/iDeCo節税の内訳
    R.dcTaxBdH.push(_hDCSv?{..._hDCSv, matching:_hDedMatching, ideco:_hDedIdeco, takeHome:hInc, age:ha}:null);
    R.dcTaxBdW.push(_wDCSv?{..._wDCSv, matching:_wDedMatching, ideco:_wDedIdeco, takeHome:wInc, age:wa, leaveType:_wLeaveType}:null);

    // ─── その他収入 ───
    // 退職金：退職所得控除＋1/2課税で税引後手取りを計上
    if(ha===retPayAge&&retPay>0){
      const hKinzoku=retPayAge-pHStart; // 勤続年数（就労開始→退職金受取年齢）
      R.rPay.push(ri(calcTaishokuNet(retPay,hKinzoku)));
    } else {
      R.rPay.push(0);
    }
    // 奥様退職金
    if(!_isSingle&&wa===wRetPayAge&&wRetPay>0){
      const wKinzoku=wRetPayAge-pWStart;
      R.wRPay.push(ri(calcTaishokuNet(wRetPay,wKinzoku)));
    } else {
      R.wRPay.push(0);
    }
    // 副業・不動産収入
    let oiTotal=0;
    otherIncomesCache.forEach(oi=>{if(oi.amt>0&&(oi.endAge===0||ha<oi.endAge))oiTotal+=oi.amt;});
    R.otherInc.push(ri(oiTotal));
    // 奨学金（大学入学年に収入として計上）
    let scTotal=0;
    (_scAmtEls||document.querySelectorAll('[id^="sc-amt-"]')).forEach(el=>{
      const cid=el.id.split('-')[2];
      const scOn=document.getElementById(`sc-yes-${cid}`)?.classList.contains('on');
      if(!scOn)return;
      const scAmt=fv(`sc-amt-${cid}`)||0;
      const childAge=iv(`ca-${cid}`)||0;
      // 大学入学年（子どもが19歳になる年）に計上
      if(childAge+i===19)scTotal+=scAmt;
    });
    R.scholarship.push(scTotal);
    // 保険満期金（積み立て保険 + 一時払い保険）
    let insMatTotal=0;
    const _insMatItems=[];
    ['h','w'].forEach(p=>{
      const pAge=p==='h'?ha:wa;
      const pBaseAge=p==='h'?hAge:wAge;
      const pLabel=p==='h'?'ご主人様':'奥様';
      // 積み立て保険：満期受取（早期解約がない場合のみ）
      (_insMByP&&_insMByP[p]||document.querySelectorAll(`[id^="ins-m-${p}-"]`)).forEach(el=>{
        const parts=el.id.split('-');const iid=parts[parts.length-1];
        const matAmt=fv(`ins-mat-${p}-${iid}`)||0;
        const matAge=iv(`ins-age-${p}-${iid}`)||0;
        const redeemAge=iv(`ins-redeem-${p}-${iid}`)||0;
        // 早期解約がある場合は満期時に受け取らない
        if(matAmt>0&&matAge>0&&pAge===matAge&&(redeemAge<=0||redeemAge>=matAge)){
          insMatTotal+=matAmt;
          const monthly=fv(`ins-m-${p}-${iid}`)||0;
          const enrollAge=iv(`ins-enroll-${p}-${iid}`)||pBaseAge;
          const payYrs=matAge-enrollAge;
          const cumPremium=Math.round(monthly*12*Math.max(0,payYrs)*10)/10;
          const customLbl=document.getElementById(`ins-label-${p}-${iid}`)?.value?.trim()||'';
          _insMatItems.push({
            lbl:customLbl||`積立保険(${pLabel})`, type:'savings', person:p,
            enrollAge, matAge, payYrs, monthly, cumPremium, matAmt,
            gain:Math.round((matAmt-cumPremium)*10)/10
          });
        }
      });
      // 一時払い保険：満期受取
      (_insLumpByP&&_insLumpByP[p]||document.querySelectorAll(`[id^="ins-lump-enroll-${p}-"]`)).forEach(el=>{
        const parts=el.id.split('-');const iid=parts[parts.length-1];
        const enrollAge=iv(`ins-lump-enroll-${p}-${iid}`)||pBaseAge;
        const amt=fv(`ins-lump-amt-${p}-${iid}`)||0;
        const matAge=iv(`ins-lump-matage-${p}-${iid}`)||0;
        const rate=fv(`ins-lump-rate-${p}-${iid}`)||0;
        const matAmtFixed=fv(`ins-lump-matamt-${p}-${iid}`)||0;
        const pct=fv(`ins-lump-pct-${p}-${iid}`)||0;
        if(amt<=0||matAge<=0||pAge!==matAge)return;
        const yrs=matAge-enrollAge;
        let matVal=0, mode='';
        const _lumpSecKey=`ins-lump-${p}-${iid}`;
        const _lumpSeries=_lumpInsSeriesCache[_lumpSecKey];
        if(_lumpSeries && rate>0){
          // シナリオ適用時（rate方式のみ）: 満期年iの値を使用
          matVal = _lumpSeries[i]||Math.round(amt*Math.pow(1+rate/100,yrs)*10)/10;
          mode='rate';
        } else if(rate>0){matVal=Math.round(amt*Math.pow(1+rate/100,yrs)*10)/10;mode='rate';}
        else if(matAmtFixed>0){matVal=matAmtFixed;mode='fixed';}
        else if(pct>0){matVal=Math.round(amt*pct/100*10)/10;mode='pct';}
        insMatTotal+=matVal;
        const customLbl=document.getElementById(`ins-lump-label-${p}-${iid}`)?.value?.trim()||'';
        _insMatItems.push({
          lbl:customLbl||`一時払い保険(${pLabel})`, type:'lump', person:p,
          enrollAge, matAge, yrs, premium:amt, matAmt:matVal,
          rate, matAmtFixed, pct, mode,
          gain:Math.round((matVal-amt)*10)/10
        });
      });
    });
    R.insMat.push(insMatTotal);
    R.insMatBd.push(_insMatItems.length>0?{items:_insMatItems,total:insMatTotal,year:yr,age_h:ha,age_w:wa}:null);
    // 老齢年金（死亡後も生存配偶者の年金は継続表示）
    const _pSVal=(ha>=pHReceive&&(hDeathAge===0||ha<=hDeathAge))?ri(_pNetAt(_pGrossH,pHAdjRate,ha)):0;
    const _pWVal=(!_isSingle&&wa>=pWReceive&&(wDeathAge===0||wa<=wDeathAge))?ri(_pNetAt(_pGrossW,pWAdjRate,wa)):0;
    R.pS.push(_pSVal);
    R.pW.push(_pWVal);
    // ─── 児童手当（TEATE_TABLEを参照・2024年10月改正対応） ───
    let t=0;
    if(hDeathAge===0||ha<=hDeathAge){
      // ★ 第3子判定のカウント対象は「22歳年度末までの子」（大学生年代まで）。
      //   旧コードは全兄弟を無期限にカウントしていたため、上の子が23歳以上に
      //   なった後も下の子が第3子扱い(3万円)のままになる過大計上バグがあった。
      const countable=children.filter(c=>{const a=c.age+i;return a>=0&&a<=22;}).sort((a,b)=>b.age-a.age);
      children.forEach((c)=>{
        const ca=c.age+i;
        if(ca<0||ca>18)return;
        const rank=countable.indexOf(c)+1;
        const ageKey=ca<=2?'age_0_2':'age_3_18';
        const rankKey=rank>=3?'rank3plus':rank===2?'rank2':'rank1';
        const monthly=TEATE_TABLE[ageKey][rankKey]||0;
        t+=Math.round(monthly*12/10000);
      });
    }
    R.teate.push(t);

    // ─── 退職後の税・社会保険（トグルON時のみ自動計上） ───
    // (a) 退職翌年の住民税: 住民税は前年所得に課税されるため、最終就労年の分を
    //     退職翌年に納付書で支払う。CFの手取りは当年控除の簡略のため、この1年分が
    //     従来は抜けていた（最終就労年の手取りから逆算した住民税額を計上）
    // (b) 国民年金保険料: 厚生年金を抜けた退職翌年〜59歳は第1号被保険者として納付
    //     （令和8年度: 月17,920円）
    // (c) 国保概算: 世帯・自治体差が大きいため任意入力（万円/年）。退職翌年〜64歳に計上
    let _rtax=0;
    if(_retTaxOn){
      const _hAliveRT=(hDeathAge===0||ha<=hDeathAge);
      const _wAliveRT=(!_isSingle&&(wDeathAge===0||wa<=wDeathAge));
      if(_hAliveRT&&ha===retAge+1){
        let _lastNetH=getIncomeAtAge(hSteps,retAge);
        // 額面モード: 手取りに変換してから逆算経路へ（往復同エンジンのため誤差極小）
        const _fuyoRT=calcFuyoDed(children,i-1);
        if(_grossH&&_lastNetH>0)_lastNetH=grossToNetYearly(_lastNetH,retAge,_wtH(retAge),false,_fuyoRT.it,_fuyoRT.ju);
        if(_lastNetH>0){
          let _spNetRT=_isSingle?0:getIncomeAtAge(wSteps,wa-1);
          if(_grossW&&_spNetRT>0)_spNetRT=grossToNetYearly(_spNetRT,wa-1,_wtW(wa-1),false,0,0);
          const _bdLast=_calcNetBreakdown(_lastNetH,retAge,_isSingle,_spNetRT,true,_fuyoRT.it,_fuyoRT.ju);
          if(_bdLast)_rtax+=ri(_bdLast.jumin);
        }
      }
      if(_wAliveRT&&wa===wRetAge+1){
        let _lastNetW=getIncomeAtAge(wSteps,wRetAge);
        if(_grossW&&_lastNetW>0)_lastNetW=grossToNetYearly(_lastNetW,wRetAge,_wtW(wRetAge),false,0,0);
        if(_lastNetW>0){
          const _bdLastW=_calcNetBreakdown(_lastNetW,wRetAge,true,0,false);
          if(_bdLastW)_rtax+=ri(_bdLastW.jumin);
        }
      }
      if(_hAliveRT&&ha>retAge&&ha<60)_rtax+=Math.round(KOKUMIN_NENKIN_MONTHLY*12*10)/10;
      if(_wAliveRT&&wa>wRetAge&&wa<60)_rtax+=Math.round(KOKUMIN_NENKIN_MONTHLY*12*10)/10;
      if(_kokuhoAnnual>0&&_hAliveRT&&ha>retAge&&ha<65)_rtax+=_kokuhoAnnual;
    }
    R.retireTax.push(ri(_rtax));

    // ─── 遺族年金（純粋な遺族年金部分のみ、老齢年金は別行表示）※単身時スキップ ───
    let survP=0, survPH=0, survPW=0; // survPH: ご主人が受給, survPW: 奥様が受給
    let _survBd=null; // 内訳（explain用）
    if(!_isSingle&&hDeathAge>0&&ha>hDeathAge){
      // ── ご主人ご逝去後：奥様への遺族年金 ──
      const overrideH=fv('surv-h-amt');
      if(overrideH>0){
        survP=overrideH;
        _survBd={receiver:'w', manual:true, total:survP};
      }else{
        let childUnder18=0;
        children.forEach(c=>{const ca=c.age+i;if(ca>=0&&ca<=18)childUnder18++;});
        const kiso=calcKiso(childUnder18);
        const wAgeAtDeath=wAge+(hDeathAge-hAge);
        const hadChildren=children.some(c=>c.age+(hDeathAge-hAge)<=18);
        // 死亡時に18歳以下の子がいなかったか（成人子のみの世帯も「子なし」扱い — 万一CFのA6修正と同一基準）
        const noChildAtDeath=!hadChildren;
        const yearsSinceDeath=ha-hDeathAge;
        // 有期失権判定:
        //  現行:   30歳未満・子なし妻のみ5年有期（H19年改正）
        //  改正後: 子のない死亡時60歳未満の配偶者は男女とも5年有期（2028年4月改正・完全移行後）
        const _yuki5W=_izokuR2028?(noChildAtDeath&&wAgeAtDeath<60):(noChildAtDeath&&wAgeAtDeath<30);
        if(_yuki5W&&yearsSinceDeath>5){
          survP=0; // 5年経過で遺族厚生年金失権
          _survBd={receiver:'w', manual:false, expired:true, total:0};
        }else{
          const _wKE=wAgeAtKisoEnd(children.map(c=>c.age+(hDeathAge-hAge)), wAgeAtDeath);
          const routeA=wAgeAtDeath>=40;const routeB=hadChildren&&_wKE!==null&&_wKE>=40;   // 子がいた妻は遺族基礎年金が終わった時点で40歳以上
          // 中高齢寡婦加算は改正後モードでは廃止（新規受給者向け完全移行後の姿）
          const chukorei=(!_izokuR2028&&kiso===0&&wa>=40&&wa<65&&(routeA||routeB))?ri(CHUKOREI_KAFU):0;
          // 遺族厚生年金用：死亡時点の被保険者期間ベース＋300月みなし
          // 改正後の5年有期対象者には有期給付加算（×1.3）を上乗せ
          const _bairitsu=(_izokuR2028&&_yuki5W)?YUKI_KASAN_BAIRITSU:1;
          const koseiHSurv=calcKoseiForSurvP('h', pHStart, hDeathAge, pSelf, kisoH);
          let kosei3_4=0, koseiAdj=0;
          if(wa>=pWReceive){
            kosei3_4=ri(koseiHSurv*0.75*_bairitsu);
            koseiAdj=survKosei65(koseiHSurv,koseiW,_bairitsu);
            survP=koseiAdj+kiso+chukorei;
          }else{
            kosei3_4=ri(koseiHSurv*0.75*_bairitsu);
            koseiAdj=kosei3_4;
            survP=kosei3_4+kiso+chukorei;
          }
          _survBd={receiver:'w', manual:false, kiso, kosei3_4, koseiAdj, koseiOwn:wa>=pWReceive?koseiW:0, chukorei, total:survP, childUnder18};
        }
      }
      survPW=survP;
    }else if(wDeathAge>0&&wa>wDeathAge){
      // ── 奥様ご逝去後：ご主人への遺族年金 ──
      const overrideW=fv('surv-w-amt');
      if(overrideW>0){
        survP=overrideW;
        _survBd={receiver:'h', manual:true, total:survP};
      }else{
        // 生計維持要件の年収850万判定: 制度上は「額面」基準。
        // 額面モードでは生値がそのまま正しく、手取りモードは従来どおりの近似
        const hIncome=getIncomeAtAge(hSteps,ha);
        let childUnder18=0;
        children.forEach(c=>{const ca=c.age+i;if(ca>=0&&ca<=18)childUnder18++;});
        const kiso=calcKiso(childUnder18);
        const hAgeAtDeath=hAge+(wDeathAge-wAge); // 妻死亡時のご主人の年齢
        const hadChildAtDeath=children.some(c=>c.age+(wDeathAge-wAge)<=18);
        // 遺族厚生年金用：妻の死亡時点の被保険者期間ベース＋300月みなし
        const koseiWSurv=calcKoseiForSurvP('w', pWStart, wDeathAge, pWife, kisoW);
        let kosei3_4=0, koseiAdj=0, suspended=false;
        if(_izokuR2028){
          // ── 2028年4月改正後（完全移行後の簡略・男女差解消）──
          //  死亡時に子あり: 終身（55歳要件・60歳支給開始・収入850万停止は撤廃）
          //  死亡時60歳以上・子なし: 終身
          //  死亡時60歳未満・子なし: 5年有期×有期給付加算（1.3倍）
          const _noChildW=!hadChildAtDeath;
          const _yuki5H=_noChildW&&hAgeAtDeath<60;
          const _yearsSinceW=ha-wDeathAge;
          if(_yuki5H&&_yearsSinceW>5){
            survP=0; // 5年経過で失権
          }else{
            const _bairitsuH=_yuki5H?YUKI_KASAN_BAIRITSU:1;
            kosei3_4=ri(koseiWSurv*0.75*_bairitsuH);
            if(ha>=pHReceive){koseiAdj=survKosei65(koseiWSurv,koseiH,_bairitsuH);survP=koseiAdj+kiso;}
            else{koseiAdj=kosei3_4;survP=kosei3_4+kiso;}
          }
        }else if(childUnder18>0){
          // ── 現行制度 ──
          kosei3_4=ri(koseiWSurv*0.75);
          if(ha>=pHReceive){koseiAdj=survKosei65(koseiWSurv,koseiH);survP=koseiAdj+kiso;}
          else{koseiAdj=kosei3_4;survP=kosei3_4+kiso;}
        }else if(hAgeAtDeath>=55){
          // ★ 2026-10-16: 夫の遺族厚生年金は「妻の死亡時に夫が55歳以上」のときだけ（60歳から支給）。
          //   子がいた場合は子が18歳までは子の分として入るが、その後は夫に受給権がないので0（以前は60歳から出していた）
          if(ha>=60&&hIncome<850){
            kosei3_4=ri(koseiWSurv*0.75);
            if(ha>=pHReceive){koseiAdj=Math.max(kosei3_4-koseiH,0);survP=koseiAdj;}
            else{koseiAdj=kosei3_4;survP=kosei3_4;}
          }else{suspended=true;}// 60歳未満 or 高収入は支給停止
        }
        // 死亡時55歳未満・子なし → survP=0（現行のみ・受給権なし）
        _survBd={receiver:'h', manual:false, kiso, kosei3_4, koseiAdj, koseiOwn:ha>=pHReceive?koseiH:0, chukorei:0, total:survP, childUnder18, suspended};
      }
      survPH=survP;
    }
    R.survPension.push(survP);
    // 年金合算行（pTotalH: ご主人受給分 = 老齢年金 + 遺族年金, pTotalW: 奥様受給分）
    const _pTotH=_pSVal+survPH;
    const _pTotW=_pWVal+survPW;
    R.pTotalH.push(_pTotH);
    R.pTotalW.push(_pTotW);
    R.pensionBd.push({
      pS:_pSVal, pW:_pWVal, survPH, survPW,
      kisoH, kisoW, koseiH, koseiW,
      pHReceive, pWReceive, retAge, wRetAge, pHStart, pWStart,
      hDeathAge, wDeathAge, hAge, wAge, ha, wa,
      surv:_survBd,
      pTotH:_pTotH, pTotW:_pTotW
    });

    // ─── 住宅ローン控除（LCTRL_TABLEを参照・所得税・住民税上限考慮） ───
    const lctrlYear=parseInt(document.getElementById('lctrl-year')?.value)||2025;
    const lctrlType=document.getElementById('lctrl-type')?.value||'new_eco';
    const lctrlHH=document.getElementById('lctrl-household')?.value||'general';
    const isKosodate=lctrlHH==='kosodate';
    const lctrlRowR=getLCtrlRow(lctrlYear,lctrlType,isKosodate);
    const lctrlLimit=lctrlRowR[0], lctrlYrs=lctrlRowR[1];
    let lc2=0;
    // 計算根拠データ（explain-lctrl.jsが読む）
    let _lctrlBd={
      mode: _lctrlDedMode,
      lctrlYear, lctrlType, isKosodate,
      totalYrs: lctrlYrs,
      yearIndex: lcYr+1,
      inPeriod: lctrlYrs>0 && lcYr<lctrlYrs,
      hasLoan: effLoanAmt>0,
      hasLimit: lctrlLimit>0,
      remainBal: 0, balCap: lctrlLimit*((pairLoanMode||_flatPair||jointLoanMode)?2:1),
      pairMode: pairLoanMode||_flatPair||jointLoanMode,
      rate: 0.7,
      calcAmount: 0,
      grossEst: 0, taxableBase: 0, itax: 0, juminCtrlMax: 0,
      taxCapTotal: 0
    };
    // 自由入力モード
    if(_lctrlDedMode==='manual'){
      const mv=getLctrlManualValues();
      lc2=lcYr<mv.length?mv[lcYr]:0;
      _lctrlBd.autoValue=ri(lc2);
    }else
    if(active&&lctrlYrs>0&&lcYr<lctrlYrs&&effLoanAmt>0&&lctrlLimit>0){
      const loanType2tmp=_isFlat?eLoanType:(document.getElementById('loan-type')?.value||'equal_payment');
      let remainBal=0;
      let _hBal=0,_wBal=0; // ペアローン時の各自残高
      // 住宅ローン控除は「12/31時点（年末）残高」× 0.7%。lbal(...,lcYr+1) が年末残高
      // ★ 繰上返済スケジュールがあれば逐次計算の年末残高を使用（繰上分だけ控除も正しく減る）
      if(_flatPair){
        if(_fhAmt>0)_hBal=_ppH?(_ppBal(_ppH,_fhAmt,lcYr+1)||0):(lcYr<_fhYrs?(_fhType==='equal_payment'?lbal(_fhAmt,_fhYrs,effRate(lcYr,_flatRates),lcYr+1):lbal_gankin(_fhAmt,_fhYrs,lcYr+1)):0);
        if(_fwAmt>0)_wBal=_ppW?(_ppBal(_ppW,_fwAmt,lcYr+1)||0):(lcYr<_fwYrs?(_fwType==='equal_payment'?lbal(_fwAmt,_fwYrs,effRate(lcYr,_flatRates),lcYr+1):lbal_gankin(_fwAmt,_fwYrs,lcYr+1)):0);
        remainBal=_hBal+_wBal;
      }else if(pairLoanMode){
        _hBal=_ppH?(_ppBal(_ppH,lhAmt,lcYr+1)||0):(lhAmt>0&&lcYr<lhYrs?lbal(lhAmt,lhYrs,effRate(lcYr,ratesH),lcYr+1):0);
        _wBal=_ppW?(_ppBal(_ppW,lwAmt,lcYr+1)||0):(lwAmt>0&&lcYr<lwYrs?lbal(lwAmt,lwYrs,effRate(lcYr,ratesW),lcYr+1):0);
        remainBal=_hBal+_wBal;
      }else{
        remainBal=_ppS?(_ppBal(_ppS,loanAmt,lcYr+1)||0):(loanType2tmp==='equal_payment'?lbal(loanAmt,eLoanYrs,effRate(lcYr,eRates),lcYr+1):lbal_gankin(loanAmt,eLoanYrs,lcYr+1));
      }
      _lctrlBd.hBal=_hBal; _lctrlBd.wBal=_wBal;
      const cappedBal=Math.min(remainBal,(pairLoanMode||_flatPair)?lctrlLimit*2:lctrlLimit);
      const calcCtrl=Math.round(cappedBal*0.007*10)/10;
      // 所得税・住民税から上限を推計（ご主人の手取りから額面を逆算）
      // _calcNetBreakdown の二分探索を再利用して TAX 表の線形補間を廃止
      // 育休年は給付金が主体で非課税扱い→所得税0として住宅ローン控除を計算
      // ★ R.mlH/mlW.push はループ後半（line 2099/2117）で実行されるため、
      //   ここでは _hStepLeaves/_wStepLeaves から直接判定する必要がある
      const _hMatLeave = _hStepLeaves.some(s=>s.isMatLeave&&ha>=s.fromAge&&ha<=s.toAge);
      const _wMatLeaveForSpouse = _wStepLeaves.some(s=>s.isMatLeave&&wa>=s.fromAge&&wa<=s.toAge);
      const grossInc=(hInc>0 && !_hMatLeave)?hInc:0;
      const spouseIncForCalc = (wInc>0 && !_wMatLeaveForSpouse) ? wInc : 0;
      const _hLctrlBd = _calcNetBreakdown(grossInc, ha, _isSingle, spouseIncForCalc, true, _fuyoY.it, _fuyoY.ju);
      let itax=0, jumin=0, taxableBase=0, grossEst=0;
      if(_hLctrlBd){
        grossEst=_hLctrlBd.gross;
        itax=_hLctrlBd.itax;
        jumin=_hLctrlBd.jumin;
        taxableBase=_hLctrlBd.taxableBase;
      }
      // 住民税控除上限＝課税総所得金額等×5%（上限JUMIN_CTRL_MAX）
      // ★ バグ修正(v525): 基準は「所得税の課税総所得金額等」＝配偶者控除を引いた後の taxable。
      //   旧コードは配偶者控除前の taxableBase を使っており、住民税控除上限が過大になり
      //   「住民税控除＞所得税」という制度上ありえない結果が出ていた（所得税 ≧ 住民税控除上限 が法令上常に成立）。
      const _capBaseH = _hLctrlBd ? _hLctrlBd.taxable : 0;
      const juminCtrlMax=Math.min(Math.round(_capBaseH*0.05*10)/10, JUMIN_CTRL_MAX);
      const taxCapTotal=Math.round((itax+juminCtrlMax)*10)/10;
      lc2=Math.round(Math.min(calcCtrl, taxCapTotal)*10)/10;
      lc2=Math.max(0,lc2);
      // breakdown 更新
      _lctrlBd.remainBal=remainBal;
      _lctrlBd.calcAmount=calcCtrl;
      _lctrlBd.grossEst=grossEst;
      _lctrlBd.taxableBase=taxableBase;
      _lctrlBd.itax=itax;
      _lctrlBd.jumin=jumin;  // 本来の住民税額（参考値・控除上限の根拠を可視化するため）
      _lctrlBd.juminCtrlMax=juminCtrlMax;
      _lctrlBd.taxCapTotal=taxCapTotal;
      _lctrlBd.hMatLeave=!!_hMatLeave;  // ご主人の当年が育休フラグ（説明モーダル用）
      // ペアローン時は奥様側の税額情報も追加
      if((pairLoanMode||_flatPair)&&!_isSingle){
        // 奥様の手取りから額面を二分探索で逆算（ペアローン共働き想定で配偶者控除なし＝isHSide=false, 単身扱い）
        // 育休年は給付金が主体で非課税扱い→所得税0として住宅ローン控除を計算
        // ★ R.mlW.push はループ後半（line 2117）で実行されるため _wStepLeaves から直接判定
        const _wMatLeave = _wStepLeaves.some(s=>s.isMatLeave&&wa>=s.fromAge&&wa<=s.toAge);
        const wGrossInc=(wInc>0 && !_wMatLeave)?wInc:0;
        const _wLctrlBd = _calcNetBreakdown(wGrossInc, wa, true, 0, false);
        let wItax=0, wJumin=0, wTaxableBase=0, wGrossEst=0;
        if(_wLctrlBd){
          wGrossEst=_wLctrlBd.gross;
          wItax=_wLctrlBd.itax;
          wJumin=_wLctrlBd.jumin;
          wTaxableBase=_wLctrlBd.taxableBase;
        }
        // ★ バグ修正(v525): 住民税控除上限の基準は配偶者控除後の taxable
        const _wCapBase = _wLctrlBd ? _wLctrlBd.taxable : 0;
        const wJuminCtrlMax=Math.min(Math.round(_wCapBase*0.05*10)/10, JUMIN_CTRL_MAX);
        const wTaxCapTotal=Math.round((wItax+wJuminCtrlMax)*10)/10;
        _lctrlBd.wGrossEst=wGrossEst;
        _lctrlBd.wTaxableBase=wTaxableBase;
        _lctrlBd.wItax=wItax;
        _lctrlBd.wJumin=wJumin;  // 本来の住民税額（参考値）
        _lctrlBd.wJuminCtrlMax=wJuminCtrlMax;
        _lctrlBd.wTaxCapTotal=wTaxCapTotal;
        _lctrlBd.wMatLeave=!!_wMatLeave;  // 奥様の当年が育休フラグ（説明モーダル用）
        // 各自の計算上の控除額（自分のローン残高 × 0.7%、単独ローン上限で頭打ち）
        const hCalcAmt=Math.round(Math.min(_hBal,lctrlLimit)*0.007*10)/10;
        const wCalcAmt=Math.round(Math.min(_wBal,lctrlLimit)*0.007*10)/10;
        _lctrlBd.hCalcAmount=hCalcAmt;
        _lctrlBd.wCalcAmount=wCalcAmt;
        // 【厳密計算】各自の適用控除額 = min(計算上の控除額, 自分の税額上限)
        const hApplied=Math.max(0,Math.round(Math.min(hCalcAmt, taxCapTotal)*10)/10);
        const wApplied=Math.max(0,Math.round(Math.min(wCalcAmt, wTaxCapTotal)*10)/10);
        _lctrlBd.hApplied=hApplied;
        _lctrlBd.wApplied=wApplied;
        // ペアローン時は夫婦別計算の合算をlc2として採用（厳密計算）
        lc2=Math.round((hApplied+wApplied)*10)/10;
        lc2=Math.max(0,lc2);
      }
      // 連帯債務モード：借入は1本(remainBalは単独ローンと同じ)。持分按分で住宅ローン控除を分割
      else if(jointLoanMode&&!_isSingle){
        const hShare=fv('joint-share-h')||0;
        const wShare=fv('joint-share-w')||0;
        const totalShare=hShare+wShare;
        if(totalShare>0){
          // 残高を持分按分
          const hShareBal=remainBal*(hShare/totalShare);
          const wShareBal=remainBal*(wShare/totalShare);
          // 奥様の額面・税額を二分探索で逆算
          // 育休年は給付金が主体で非課税扱い→所得税0として住宅ローン控除を計算
          // ★ R.mlW.push はループ後半で実行されるため _wStepLeaves から直接判定
          const _wJointMatLeave = _wStepLeaves.some(s=>s.isMatLeave&&wa>=s.fromAge&&wa<=s.toAge);
          const wGrossInc=(wInc>0 && !_wJointMatLeave)?wInc:0;
          const _wJointBd=_calcNetBreakdown(wGrossInc, wa, true, 0, false);
          let wItax=0, wTaxableBase=0, wGrossEst=0;
          if(_wJointBd){
            wGrossEst=_wJointBd.gross;
            wItax=_wJointBd.itax;
            wTaxableBase=_wJointBd.taxableBase;
          }
          // ★ バグ修正(v525): 住民税控除上限の基準は配偶者控除後の taxable
          const _wjCapBase = _wJointBd ? _wJointBd.taxable : 0;
          const wJuminCtrlMax=Math.min(Math.round(_wjCapBase*0.05*10)/10, JUMIN_CTRL_MAX);
          const wTaxCapTotal=Math.round((wItax+wJuminCtrlMax)*10)/10;
          // 各自の計算上の控除額（持分残高 × 0.7%、単独ローン上限で頭打ち）
          const hCalcAmt=Math.round(Math.min(hShareBal, lctrlLimit)*0.007*10)/10;
          const wCalcAmt=Math.round(Math.min(wShareBal, lctrlLimit)*0.007*10)/10;
          // 各自の税額上限で頭打ち
          const hApplied=Math.max(0, Math.round(Math.min(hCalcAmt, taxCapTotal)*10)/10);
          const wApplied=Math.max(0, Math.round(Math.min(wCalcAmt, wTaxCapTotal)*10)/10);
          // 合算をlc2として採用
          lc2=Math.round((hApplied+wApplied)*10)/10;
          lc2=Math.max(0, lc2);
          // breakdown 保存
          _lctrlBd.jointMode=true;
          _lctrlBd.hShare=hShare; _lctrlBd.wShare=wShare;
          _lctrlBd.hBal=Math.round(hShareBal); _lctrlBd.wBal=Math.round(wShareBal);
          _lctrlBd.hCalcAmount=hCalcAmt; _lctrlBd.wCalcAmount=wCalcAmt;
          _lctrlBd.hApplied=hApplied; _lctrlBd.wApplied=wApplied;
          _lctrlBd.wGrossEst=wGrossEst; _lctrlBd.wTaxableBase=wTaxableBase;
          _lctrlBd.wItax=wItax; _lctrlBd.wJuminCtrlMax=wJuminCtrlMax; _lctrlBd.wTaxCapTotal=wTaxCapTotal;
        }
      }
      // 単独ローン・奥様名義：控除は奥様の税額から（⑤住宅の名義人）
      else if(!pairLoanMode&&!_flatPair&&!jointLoanMode&&!_isSingle&&typeof getLoanBorrower==='function'&&getLoanBorrower()==='w'){
        const _wBorrowLeave = _wStepLeaves.some(s=>s.isMatLeave&&wa>=s.fromAge&&wa<=s.toAge);
        const _wBorrowGross=(wInc>0 && !_wBorrowLeave)?wInc:0;
        const _wBorrowBd=_calcNetBreakdown(_wBorrowGross, wa, true, 0, false);
        const _wbCapBase=_wBorrowBd?_wBorrowBd.taxable:0;
        const _wbItax=_wBorrowBd?_wBorrowBd.itax:0;
        const _wbJuminMax=Math.min(Math.round(_wbCapBase*0.05*10)/10, JUMIN_CTRL_MAX);
        const _wbCap=Math.round((_wbItax+_wbJuminMax)*10)/10;
        lc2=Math.max(0,Math.round(Math.min(calcCtrl,_wbCap)*10)/10);
        _lctrlBd.borrower='w';
        _lctrlBd.grossEst=_wBorrowBd?_wBorrowBd.gross:0;
        _lctrlBd.taxableBase=_wBorrowBd?_wBorrowBd.taxableBase:0;
        _lctrlBd.itax=_wbItax;
        _lctrlBd.jumin=_wBorrowBd?_wBorrowBd.jumin:0;
        _lctrlBd.juminCtrlMax=_wbJuminMax;
        _lctrlBd.taxCapTotal=_wbCap;
        _lctrlBd.hMatLeave=!!_wBorrowLeave;
      }
    }
    // ★ v666: 買い替えで売った家の住宅ローン控除は、買い替えた年の分から受けられない（年末に住んでいないため）。
    //   買い替えの前の年の分は、翌年＝買い替えの年のセルに今までどおり入る。
    //   自由入力のときは入力した金額をそのまま使う（新居の控除を手で入れられるように）。
    if(_swDone && _lctrlDedMode!=='manual'){
      lc2=0;
      _lctrlBd.soldBySwap=true; _lctrlBd.swapAge=_swDone.age; _lctrlBd.calcAmount=0;
    }
    if(_lctrlDedMode!=='manual'){
      // 元の自動計算値を breakdown に保存（Pass2 の override 上書きに影響されない）
      _lctrlBd.autoValue=ri(lc2);
    }
    // 住宅ローン控除は引き渡しの翌年セルから反映（税還付の入金タイミング）
    // そのため、この年に計上するのは「前年に計算された控除額」
    const _pushLc2=_prevLc2;
    const _pushBd=_prevLctrlBd||{
      mode:_lctrlDedMode, lctrlYear, lctrlType, isKosodate,
      totalYrs:lctrlYrs, yearIndex:0, inPeriod:false,
      hasLoan:false, hasLimit:false,
      remainBal:0, balCap:lctrlLimit*((pairLoanMode||_flatPair||jointLoanMode)?2:1),
      pairMode:pairLoanMode||_flatPair, rate:0.7,
      calcAmount:0, grossEst:0, taxableBase:0, itax:0, juminCtrlMax:0, taxCapTotal:0,
      autoValue:0
    };
    R.lCtrl.push(ri(_pushLc2));
    R.lCtrlBreakdown.push(_pushBd);
    _prevLc2=lc2;
    _prevLctrlBd=_lctrlBd;
    // ─── 有価証券・積立保険の解約収入 ───
    if(!R.secRedeemRows)R.secRedeemRows=[];
    let secRedeemTotal=0;
    const secRedeemMap={};
    ['h','w'].forEach(p=>{
      const pAge=p==='h'?ha:wa;
      const pBaseAge=p==='h'?hAge:wAge;
      // 積立型の解約
      // ★ パフォーマンス改善 #1: securityState から事前キャッシュした値を使い、
      //   年ループ内での fv/iv/document.getElementById の呼び出しを大幅削減
      (_secBalByP&&_secBalByP[p]||document.querySelectorAll(`[id^="sec-bal-${p}-"]`)).forEach(el=>{
        const parts=el.id.split('-');const sid=parts[parts.length-1];
        const _s = _secStateMap.get(`accum|${p}|${sid}`);
        if(!_s) return; // 積立OFF or bal+monthly=0 のレコードはスキップ
        const redeemAge=_s.redeemAge;
        if(redeemAge<=0||pAge!==redeemAge)return;
        // 取り崩しプランのある銘柄: 事前計算した解約時残額（取り崩し反映済み・課税済み）を使う
        if(_s.drawPlan){
          const netP=Math.round(_s.drawPlan.redeemNet||0);
          if(netP<=0)return;
          const lblP=secRowLabel(p,sid,'課税積立','解約');
          const _kP=`accum-${p}-${sid}`;
          secRedeemMap[_kP]={lbl:lblP,val:netP};secRedeemTotal+=netP;
          if(!R.secRedeemBd[_kP])R.secRedeemBd[_kP]={};
          R.secRedeemBd[_kP][i]={type:'accum',lbl:lblP,person:p,isNisa:_s.isNisa,
            principal:Math.round((_s.drawPlan.redeemCost||0)*10)/10,
            evaluation:Math.round(_s.drawPlan.redeemGross||0),
            gain:Math.round(((_s.drawPlan.redeemGross||0)-(_s.drawPlan.redeemCost||0))*10)/10,
            tax:Math.round(((_s.drawPlan.redeemGross||0)-(_s.drawPlan.redeemNet||0))*10)/10,
            net:netP,redeemAge,yrs:i+1,monthly:_s.monthly,bal:_s.bal,rate:_s.rate*100};
          return;
        }
        const bal=_s.bal;
        const monthly=_s.monthly;
        const endAge=_s.endAge;
        const rate=_s.rate;
        const yrs=i+1;
        // シナリオ適用時はシリーズキャッシュの解約年の値を使う
        const _redeemSecKey=`sec-accum-${p}-${sid}`;
        const _redeemSeries=_accumSeriesCache[_redeemSecKey];
        let fv2=0;
        if(_redeemSeries){
          fv2 = _redeemSeries[i]||0;
        } else if(endAge===0||pAge<=endAge){
          // 野村シミュレーター準拠: 月利 r/12, 月末払い
          // endAge は inclusive（=その年齢まで積立継続）
          const mr=rate/12;
          const cpd=Math.pow(1+mr,12*yrs);
          const balGrow=bal*cpd;
          const accumFV=mr>0?monthly*(cpd-1)/mr:monthly*12*yrs;
          fv2=Math.round(balGrow+accumFV);
        } else {
          const mr=rate/12;
          const yrsAccum=endAge-pBaseAge+1;  // inclusive: endAgeの年も積立
          const yrsAfter=yrs-yrsAccum;
          const cpdA=Math.pow(1+mr,12*yrsAccum);
          const balAtEnd=bal*cpdA;
          const accumAtEnd=mr>0?monthly*(cpdA-1)/mr:monthly*12*yrsAccum;
          fv2=Math.round((balAtEnd+accumAtEnd)*Math.pow(1+mr,12*Math.max(0,yrsAfter)));
        }
        // ★ #1: customLabel と isNisa は securityState に cache 済みでないため
        //   引き続き DOM 読みするが、isNisa はキャッシュ可能
        const customLabel=document.getElementById(`sec-label-${p}-${sid}`)?.value?.trim()||'';
        const isNisa=_s.isNisa;
        // ── 自動取崩しによる減額（過去の取崩しを複利成長分も含めて差し引き） ──
        // securityStateの該当エントリーから過去の取崩し履歴を取得
        const _redeemMatchAcc = _s;
        let _redeemLiqReductionAcc = 0;
        let _redeemCostReductionAcc = 0;
        if(_redeemMatchAcc){
          for(const liq of _redeemMatchAcc.liquidations){
            if(liq.year < i){
              _redeemLiqReductionAcc += liq.gross*Math.pow(1+_redeemMatchAcc.rate, i-liq.year);
              _redeemCostReductionAcc += liq.costReduced;
            }
          }
          fv2 = Math.max(0, fv2 - Math.round(_redeemLiqReductionAcc));
        }
        // 課税口座：譲渡益課税 20.315%（所得税15%+住民税5%+復興特別所得税0.315%）
        // 取得原価は「取得価格累計(basis)」が入力されていればそれを使用、なければ現在評価額(bal)で近似
        const basis=_s.basisInput;
        const initialCost=basis>0?basis:bal;
        const costAccumRaw=initialCost+monthly*12*(endAge>0&&pAge>endAge?(endAge-pBaseAge+1):yrs);
        // 自動取崩しで減少した取得原価を反映
        const costAccum=Math.max(0, costAccumRaw - _redeemCostReductionAcc);
        const gainAccum=Math.max(0,fv2-costAccum);
        let netAccum=fv2, taxAccum=0;
        if(!isNisa){
          taxAccum=Math.round(gainAccum*0.20315*10)/10;
          netAccum=Math.round(fv2-taxAccum);
        }
        const _pLblR=p==='h'?'ご主人様':'奥様';
        const lbl=secRowLabel(p,sid,'課税積立','解約');
        const _accumKey=`accum-${p}-${sid}`;
        secRedeemMap[_accumKey]={lbl,val:netAccum};
        secRedeemTotal+=netAccum;
        // 内訳保存
        if(!R.secRedeemBd[_accumKey])R.secRedeemBd[_accumKey]={};
        R.secRedeemBd[_accumKey][i]={
          type:'accum', lbl, person:p, isNisa,
          principal:Math.round(costAccum*10)/10,
          evaluation:fv2, gain:Math.round(gainAccum*10)/10,
          tax:taxAccum, net:netAccum,
          redeemAge, yrs, monthly, bal, rate:rate*100
        };
      });
      // 一括投資の解約
      // ★ パフォーマンス改善 #1: securityState から事前キャッシュした値を使う
      (_secStkByP&&_secStkByP[p]||document.querySelectorAll(`[id^="sec-stk-bal-${p}-"]`)).forEach(el=>{
        const parts=el.id.split('-');const sid=parts[parts.length-1];
        const _s = _secStateMap.get(`stock|${p}|${sid}`);
        if(!_s) return; // 一括投資OFF or bal=0
        const redeemAge=_s.redeemAge;
        if(redeemAge<=0||pAge!==redeemAge)return;
        // 取り崩しプランのある銘柄: 事前計算した解約時残額を使う
        if(_s.drawPlan){
          const netP=Math.round(_s.drawPlan.redeemNet||0);
          if(netP<=0)return;
          const lblP=secRowLabel(p,sid,'課税一括投資','解約');
          const _kP=`stk-${p}-${sid}`;
          secRedeemMap[_kP]={lbl:lblP,val:netP};secRedeemTotal+=netP;
          if(!R.secRedeemBd[_kP])R.secRedeemBd[_kP]={};
          R.secRedeemBd[_kP][i]={type:'stk',lbl:lblP,person:p,isNisa:_s.isNisa,
            principal:Math.round((_s.drawPlan.redeemCost||0)*10)/10,
            evaluation:Math.round(_s.drawPlan.redeemGross||0),
            gain:Math.round(((_s.drawPlan.redeemGross||0)-(_s.drawPlan.redeemCost||0))*10)/10,
            tax:Math.round(((_s.drawPlan.redeemGross||0)-(_s.drawPlan.redeemNet||0))*10)/10,
            net:netP,redeemAge,yrsHeld:i+1,investAge:_s.investAge||0,rate:_s.rate*100};
          return;
        }
        const bal=_s.bal;
        const investAge=_s.investAge||0;
        const yrsHeld=investAge>0?(pAge-investAge):(i+1);
        const rate=_s.rate;
        // シナリオ適用時はシリーズキャッシュの解約年の値を使う
        const _redeemStkKey=`sec-stk-${p}-${sid}`;
        const _redeemStkSeries=_stkSeriesCache[_redeemStkKey];
        let redeemVal = _redeemStkSeries ? (_redeemStkSeries[i]||0) : Math.round(bal*Math.pow(1+rate,Math.max(0,yrsHeld)));
        const customLabel=document.getElementById(`sec-label-${p}-${sid}`)?.value?.trim()||'';
        const isNisa=_s.isNisa;
        // ── 自動取崩しによる減額（過去の取崩しを複利成長分も含めて差し引き） ──
        const _redeemMatchStk = _s;
        let _redeemCostReductionStk = 0;
        if(_redeemMatchStk){
          let _redeemLiqReductionStk = 0;
          for(const liq of _redeemMatchStk.liquidations){
            if(liq.year < i){
              _redeemLiqReductionStk += liq.gross*Math.pow(1+_redeemMatchStk.rate, i-liq.year);
              _redeemCostReductionStk += liq.costReduced;
            }
          }
          redeemVal = Math.max(0, redeemVal - Math.round(_redeemLiqReductionStk));
        }
        // 取得原価: basisが入力されていればそれを、なければ初期評価額bal
        // ★ #1: basis も securityState にキャッシュ済み
        const _stkBasis = _s.basisInput;
        const _stkCostBase = _stkBasis>0 ? _stkBasis : bal;
        // 自動取崩しで減少した取得原価を反映
        const _stkCostAdjusted = Math.max(0, _stkCostBase - _redeemCostReductionStk);
        // 課税口座：譲渡益課税 20.315%
        const gainStk=Math.max(0,redeemVal-_stkCostAdjusted);
        let netStk=redeemVal, taxStk=0;
        if(!isNisa){
          taxStk=Math.round(gainStk*0.20315*10)/10;
          netStk=Math.round(redeemVal-taxStk);
        }
        const _pLblS=p==='h'?'ご主人様':'奥様';
        const lbl=secRowLabel(p,sid,'課税一括投資','解約');
        const _stkKey=`stk-${p}-${sid}`;
        secRedeemMap[_stkKey]={lbl,val:netStk};
        secRedeemTotal+=netStk;
        // 内訳保存
        if(!R.secRedeemBd[_stkKey])R.secRedeemBd[_stkKey]={};
        R.secRedeemBd[_stkKey][i]={
          type:'stk', lbl, person:p, isNisa,
          principal:bal, evaluation:redeemVal,
          gain:Math.round(gainStk*10)/10, tax:taxStk, net:netStk,
          redeemAge, yrsHeld, investAge, rate:rate*100
        };
      });
      // 積立保険の解約／満期受取（個別行として secRedeemRows に追加）
      (_insMByP&&_insMByP[p]||document.querySelectorAll(`[id^="ins-m-${p}-"]`)).forEach(el=>{
        const parts=el.id.split('-');const iid=parts[parts.length-1];
        const redeemAge=iv(`ins-redeem-${p}-${iid}`)||0;
        if(redeemAge<=0)return;
        // 受取方法「年金」: 受取歳から年数分、毎年「年額」を「保険名（年金）」の行で計上（2026-11-06）
        if((document.getElementById(`ins-mode-${p}-${iid}`)||{}).value==='annuity'){
          const annAmt=fv(`ins-ann-amt-${p}-${iid}`)||0, annYrs=iv(`ins-ann-yrs-${p}-${iid}`)||0;
          if(annAmt<=0||annYrs<=0||pAge<redeemAge||pAge>=redeemAge+annYrs)return;
          const customLblA=document.getElementById(`ins-label-${p}-${iid}`)?.value?.trim()||'';
          const lblA=(customLblA||`積立保険(${p==='h'?'ご主人様':'奥様'})`)+'（年金）';
          secRedeemMap[`insann-${p}-${iid}`]={lbl:lblA,val:annAmt};secRedeemTotal+=annAmt;
          return;
        }
        if(pAge!==redeemAge)return;
        const monthly=fv(`ins-m-${p}-${iid}`)||0;
        const matAge=iv(`ins-age-${p}-${iid}`)||0;
        const matAmt=fv(`ins-mat-${p}-${iid}`)||0;
        const redeemAmt=fv(`ins-redeem-amt-${p}-${iid}`)||0;
        let insRedeemVal=0;
        if(pAge>=matAge&&matAmt>0){insRedeemVal=matAmt;}
        else if(redeemAmt>0){insRedeemVal=redeemAmt;}
        else if(matAge>0&&monthly>0){
          const enrollAge=iv(`ins-enroll-${p}-${iid}`)||pBaseAge;
          const totalPayYrs=matAge-enrollAge;
          const paidYrs2=Math.min(redeemAge-enrollAge,totalPayYrs);
          const cumPay=monthly*12*Math.max(0,paidYrs2);
          const ratio=totalPayYrs>0?paidYrs2/totalPayYrs:0;
          const surrenderCharge=Math.max(0,0.3*(1-ratio));
          insRedeemVal=Math.round(cumPay*(1-surrenderCharge)+matAmt*ratio*ratio);
        }
        if(insRedeemVal<=0)return;
        secRedeemTotal+=insRedeemVal;
        const customLbl=document.getElementById(`ins-label-${p}-${iid}`)?.value?.trim()||'';
        const pLabel=p==='h'?'ご主人様':'奥様';
        const lbl=customLbl||`積立保険 解約(${pLabel})`;
        const _insKey=`ins-${p}-${iid}`;
        secRedeemMap[_insKey]={lbl,val:insRedeemVal};
      });
    });
    // ─── 有価証券の取り崩し（定率/定額・事前計算プランから受取額を計上） ───
    if(!R.secDrawRows)R.secDrawRows=[];
    let secDrawTotal=0;
    securityState.forEach(s=>{
      if(!s.drawPlan)return;
      const netD=s.drawPlan.drawNet[i]||0;if(netD<=0)return;
      const lblD=secRowLabel(s.p,s.sid,s.type==='accum'?'課税積立':'課税一括投資','取り崩し');
      const keyD=`draw-${s.type}-${s.p}-${s.sid}`;
      let row=_secDrawKeyMap.get(keyD);
      if(!row){row={key:keyD,lbl:lblD,vals:new Array(i).fill(0)};R.secDrawRows.push(row);_secDrawKeyMap.set(keyD,row);}
      row._cur=(row._cur||0)+netD; secDrawTotal+=netD;
    });
    R.secDrawRows.forEach(row=>{row.vals.push(ri(row._cur||0));row._cur=0;});
    R.secDraw.push(ri(secDrawTotal));
    // ─── 債券（利息収入・満期償還。課税口座のみ・満期保有前提・自動取崩し対象外） ───
    if(!R.bondIntRows)R.bondIntRows=[];
    let bondIntTotal=0;
    const bondIntMap={};
    ['h','w'].forEach(p=>{
      const pAge=p==='h'?ha:wa;
      document.querySelectorAll(`[id^="sec-bond-bal-${p}-"]`).forEach(el=>{
        const sid=el.id.split('-').pop();
        if(!document.getElementById(`sec-bond-${p}-${sid}`)?.classList.contains('on'))return;
        const bal=fv(`sec-bond-bal-${p}-${sid}`)||0;if(bal<=0)return;
        const buyAge=iv(`sec-bond-age-${p}-${sid}`)||0;
        const rate=(fv(`sec-bond-rate-${p}-${sid}`)||0)/100;
        const matAge=iv(`sec-bond-mat-${p}-${sid}`)||0;
        if(matAge>0&&buyAge>0&&matAge<=buyAge)return; // 不正入力（償還≦購入）は無視
        const isReinv=document.getElementById(`sec-bond-reinv-${p}-${sid}`)?.classList.contains('on');
        if(buyAge>0&&pAge<=buyAge)return;   // 購入年までは利息・償還なし（購入年の支出はsecBuyで計上）
        if(matAge>0&&pAge>matAge)return;    // 償還後
        if(!isReinv&&rate>0){
          const net=Math.round(bal*rate*(1-0.20315)*10)/10; // 利子は源泉分離課税20.315%
          bondIntMap[`bondint-${p}-${sid}`]={lbl:secRowLabel(p,sid,'債券','利息'),val:net};
          bondIntTotal+=net;
        }
        if(matAge>0&&pAge===matAge){
          let redeemVal=bal;
          if(isReinv){
            const yrsHeld=buyAge>0?(matAge-buyAge):(i+1);
            const fvB=Math.round(bal*Math.pow(1+rate,Math.max(0,yrsHeld)));
            redeemVal=Math.round(fvB-Math.max(0,fvB-bal)*0.20315); // 償還差益に課税
          }
          secRedeemMap[`bond-${p}-${sid}`]={lbl:secRowLabel(p,sid,'債券','償還'),val:redeemVal};
          secRedeemTotal+=redeemVal;
        }
      });
    });
    Object.keys(bondIntMap).forEach(k=>{
      if(!_bondIntKeyMap.has(k)){
        const row={key:k,lbl:bondIntMap[k].lbl,vals:new Array(i).fill(0)};
        R.bondIntRows.push(row);
        _bondIntKeyMap.set(k,row);
      }
    });
    R.bondIntRows.forEach(row=>{row.vals.push(ri(bondIntMap[row.key]?.val||0));});
    R.bondInt.push(ri(bondIntTotal));
    // per-security 行を追跡（finAssetRows と同パターン）
    Object.keys(secRedeemMap).forEach(k=>{
      if(!_secRedeemKeyMap.has(k)){
        const row={key:k,lbl:secRedeemMap[k].lbl,vals:new Array(i).fill(0)};
        R.secRedeemRows.push(row);
        _secRedeemKeyMap.set(k,row);
      }
    });
    R.secRedeemRows.forEach(row=>{row.vals.push(ri(secRedeemMap[row.key]?.val||0));});
    R.secRedeem.push(ri(secRedeemTotal));
    R.incT.push(ri(hInc)+ri(wInc)+ri(hDCSaving)+ri(wDCSaving)+(ha===retPayAge?ri(retPay):0)+(wa===wRetPayAge?ri(wRetPay):0)+ri(oiTotal)+scTotal+insMatTotal+ri(secRedeemTotal)+ri(bondIntTotal)+ri(secDrawTotal)+_pTotH+_pTotW+t+_pushLc2);
    // DC・iDeCo受取は後でfinRowMap計算後にincTに加算される（Pass2でincKeysに含む）

    // ─── 生活費（段階別複利計算） ───
    let lcVal;{
      if(!lcSteps.length){lcVal=ri(baseLc);}
      else{
        // from<=yr の中で最後の段階をアクティブに（全段階チェック、break無し）
        let ai=-1;
        for(let i=0;i<lcSteps.length;i++){if(lcSteps[i].from<=yr)ai=i;else break;}
        if(ai<0){lcVal=ri(baseLc);}
        else{
          let runBase=baseLc;
          for(let i=0;i<=ai;i++){
            const s=lcSteps[i];const sb=s.mode==='pct'?runBase*(s.pct/100):(s.base>0?s.base:runBase);
            if(i<ai){// 前段階：終了年まで複利を累積（to指定があれば年数、なければ次段階開始前年まで）
              const effTo=s.to!==null?s.to:(lcSteps[i+1].from-1);
              runBase=sb*Math.pow(1+s.rate/100,Math.max(0,effTo-s.from));
            }else{// アクティブ段階：yr時点の値
              lcVal=ri(sb*Math.pow(1+s.rate/100,Math.max(0,yr-s.from)));
            }
          }
        }
      }
    }
    // ★ v666: 買い替え後の管理費（マンション）。生活費に入っている今の管理費を、新居の金額に置き換える（差額を足し引き）。
    //   空欄なら今の家のまま。円/月 → 万円/年
    if(_swDone && _swDone.mgmt!==null && _swDone.mgmt!==undefined){
      const _curMgmt=isM?(fv('mgmt-fee')||0):0;
      lcVal=Math.max(0,ri(lcVal+(_swDone.mgmt-_curMgmt)*12/10000));
    }
    R.lc.push(lcVal);
    // ─── 有価証券積立額（積立型のみ・解約前年まで）を支出計上（個別行） ───
    if(!R.secInvestRows)R.secInvestRows=[];
    let secInvestTotal=0;
    ['h','w'].forEach(p=>{
      const pAge=p==='h'?ha:wa;
      const pLabel=p==='h'?'ご主人様':'奥様';
      // ★ パフォーマンス改善 #1: securityState のキャッシュ値を使う
      (_secBalByP&&_secBalByP[p]||document.querySelectorAll(`[id^="sec-bal-${p}-"]`)).forEach(el=>{
        const parts=el.id.split('-');const sid=parts[parts.length-1];
        const _s = _secStateMap.get(`accum|${p}|${sid}`);
        if(!_s) return; // 積立OFF or bal+monthly=0
        const monthly=_s.monthly;
        if(monthly<=0)return;
        const customLabel=document.getElementById(`sec-label-${p}-${sid}`)?.value?.trim()||'';
        const rowKey=`secInv-${p}-${sid}`;
        const isNisa=_s.isNisa;
        const lbl=secRowLabel(p,sid,'課税積立');
        const endAge=_s.endAge;
        const redeemAge=_s.redeemAge;
        const _dStart=_s.drawPlan?_s.drawPlan.drawStart:0; // 取り崩し開始年齢で積立は自動終了
        // ★ 境界修正(2026-09-25): 評価額の式は「終了年齢の年まで積立」(inclusive)なのに、
        //   支出行は前年まで(exclusive)で止まっており、最後の1年分の積立が支出ゼロで
        //   資産に湧いていた（月5万なら約60万円資産が過大）。式に合わせて <= に統一。
        const isActive=(endAge===0||pAge<=endAge)&&(redeemAge===0||pAge<=redeemAge)&&(_dStart===0||pAge<_dStart);
        const v=isActive?ri(monthly*12):0;
        let row=_secInvestKeyMap.get(rowKey);
        if(!row){row={lbl,vals:[],key:rowKey};R.secInvestRows.push(row);_secInvestKeyMap.set(rowKey,row);}
        row.vals.push(v);
        secInvestTotal+=v;
      });
    });
    R.secInvest.push(ri(secInvestTotal));
    // ─── 財形貯蓄積立額（支出計上・個別行） ───
    // 手取年収は財形天引き前の額面なので、財形積立を支出に計上することで
    // 預貯金から差し引かれて財形その他金融資産へ移動する流れが表現される。
    if(!R.zaikeiRows)R.zaikeiRows=[];
    if(!R.zaikeiRedeemRows)R.zaikeiRedeemRows=[];
    let zaikeiExpTotal=0;
    let zaikeiRedeemTotal=0;
    ['h','w'].forEach(p=>{
      const pAge=p==='h'?ha:wa;
      const pBaseAge=p==='h'?hAge:wAge;
      const pLabel=p==='h'?'ご主人様':'奥様';
      const pRetAge=p==='h'?(iv('retire-age')||60):(iv('w-retire-age')||60);
      const zbal=fv(`zaikei-${p}-bal`)||0;
      const zm=fv(`zaikei-${p}-monthly`)||0;
      const ze=_zkEndOf(p);
      const zr=_zkRedeemOf(p);
      if(zbal<=0&&zm<=0)return;
      // 積立終了年齢（未入力なら定年）／解約年齢（未入力なら積立終了と同時）
      const _zEnd=ze>0?ze:pRetAge;
      const _zRedeemAge=zr>0?zr:_zEnd;
      // 解約年齢 < 積立終了年齢 のときは解約年齢で積立も打ち切り
      const _zStopContribAge=Math.min(_zEnd,_zRedeemAge);
      const isActiveZ=pAge<_zStopContribAge;
      const vZ=isActiveZ?ri(zm*12):0;
      // 支出行（積立）
      const rowKeyZ=`zaikei-${p}`;
      let rowZ=_zaikeiKeyMap.get(rowKeyZ);
      if(!rowZ){rowZ={lbl:`財形積立(${pLabel})`,vals:[],key:rowKeyZ};R.zaikeiRows.push(rowZ);_zaikeiKeyMap.set(rowKeyZ,rowZ);}
      rowZ.vals.push(vZ);
      zaikeiExpTotal+=vZ;
      // 解約処理：解約年齢に到達した年に累計残高を全額収入計上
      const rowKeyZR=`zaikeiRedeem-${p}`;
      let rowZR=_zaikeiRedeemKeyMap.get(rowKeyZR);
      if(!rowZR){rowZR={lbl:`財形解約(${pLabel})`,vals:[],key:rowKeyZR};R.zaikeiRedeemRows.push(rowZR);_zaikeiRedeemKeyMap.set(rowKeyZR,rowZR);}
      let vZR=0;
      if(pAge===_zRedeemAge){
        // 解約時点までの拠出年数（解約年齢が積立終了より前なら短くなる）
        const _contribYrsR=Math.max(0,_zStopContribAge-pBaseAge);
        // 自動取崩しで既に受け取った分は解約金から差し引く（二重計上防止）
        let _zLiqR=0;
        const _zSecR=_secStateMap.get(`zaikei|${p}|zk`);
        if(_zSecR){for(const liq of _zSecR.liquidations){if(liq.year<=i)_zLiqR+=liq.gross;}}
        vZR=Math.max(0,Math.round(zbal+zm*12*_contribYrsR-_zLiqR));
      }
      rowZR.vals.push(vZR);
      zaikeiRedeemTotal+=vZR;
    });
    R.zaikeiExp.push(ri(zaikeiExpTotal));
    R.zaikeiRedeem.push(ri(zaikeiRedeemTotal));
    // 解約金は初回計算の R.incT[i] に後から加算（順序の都合：incT.push は line 1217）
    if(zaikeiRedeemTotal>0)R.incT[i]=ri((R.incT[i]||0)+zaikeiRedeemTotal);
    // ─── 一括投資購入額（投資開始年齢に支出計上）───
    let secBuyTotal=0;
    // ★ パフォーマンス改善 #1: securityState のキャッシュ値を使う
    ['h','w'].forEach(p=>{
      const pAge=p==='h'?ha:wa;
      (_secStkByP&&_secStkByP[p]||document.querySelectorAll(`[id^="sec-stk-bal-${p}-"]`)).forEach(el=>{
        const parts=el.id.split('-');const sid=parts[parts.length-1];
        const _s = _secStateMap.get(`stock|${p}|${sid}`);
        if(!_s) return;
        const investAge=_s.investAge||0;
        if(investAge<=0||pAge!==investAge)return;
        secBuyTotal+=_s.bal;
      });
      // 債券の購入（購入年齢の年に投資額を支出計上。空欄=既に保有中→支出なし）
      document.querySelectorAll(`[id^="sec-bond-bal-${p}-"]`).forEach(el=>{
        const sid=el.id.split('-').pop();
        if(!document.getElementById(`sec-bond-${p}-${sid}`)?.classList.contains('on'))return;
        const bal=fv(`sec-bond-bal-${p}-${sid}`)||0;if(bal<=0)return;
        const buyAge=iv(`sec-bond-age-${p}-${sid}`)||0;
        const matAge=iv(`sec-bond-mat-${p}-${sid}`)||0;
        if(matAge>0&&buyAge>0&&matAge<=buyAge)return; // 不正入力は無視
        if(buyAge<=0||pAge!==buyAge)return;
        secBuyTotal+=bal;
      });
    });
    R.secBuy.push(ri(secBuyTotal));
    // ─── 家賃（引き渡し前）───
    const rentMonthly=fv('rent-before');  // 万円/月
    const rentAmt=(!active&&delivery>0)?ri(rentMonthly*12):0;
    R.rent.push(rentAmt);

    // ─── 定期借地権付き物件：地代・解体準備金（住宅取得後〜借地期間中のみ計上） ───
    let _chidaiYr=0, _kaitaiYr=0;
    if(_leaseholdOn && active){
      // 引き渡し（active）後に計上開始
      const _leaseYrs=iv('leasehold-years')||0;
      // ★ B1修正: lcYr は既に (i-delivery) なので、さらに -delivery を引くと
      //   i - 2*delivery + 1 という意味不明な値になり、借地期間判定が誤動作していた。
      //   正しくは lcYr+1（引き渡し年=1年目）。
      const _yrsSinceDelivery=lcYr+1;
      const _withinLease = _leaseYrs<=0 || _yrsSinceDelivery<=_leaseYrs;
      if(_withinLease){
        // 万円/月入力 → 万円/年に換算
        const chidaiMon=fv('leasehold-chidai')||0;  // 万円/月
        const kaitaiMon=fv('leasehold-kaitai')||0;  // 万円/月
        _chidaiYr=ri(chidaiMon*12);  // 万円/年
        _kaitaiYr=ri(kaitaiMon*12);
      }
    }
    R.chidai.push(_chidaiYr);
    R.kaitai.push(_kaitaiYr);

    // ─── 買い替えイベント判定 ───
    // この年に発生する買い替えと、過去に発生して現在「アクティブ」な買い替えを判定
    const _swapAtThisYear = swapEvents.find(sw=>sw.age===ha);
    // 過去に発生した最新の買い替え（現在のローン・新居の状態を決める）
    let _activeSwap = null;
    swapEvents.forEach(sw=>{ if(sw.age>0 && sw.age<=ha) _activeSwap=sw; });
    const _useSwapLoan = !!_activeSwap;
    const _swapPurchaseInfo = (()=>{
      // 取得費の決定：前回 swap の購入価格、または初回の house-price
      // ★ A1修正: 旧コードの `hAge+delivery-(cYear-1)` は -1990 等の非現実値になり、
      //   結果として _yrsLapsed = ha-_acqAge が常に巨大値となり _yrsLapsed<_origYrs が
      //   永遠に偽 → 旧ローン残債の一括返済 _swPayoff が常に0になっていた。
      //   譲渡所得税の長短判定 _holdYrs=ha-_acqAge も常に長期（20.315%）扱いになる
      //   副作用もあり、買い替えシミュレーションが実態より大幅に楽観的に出ていた。
      //   正しくは「初回購入時の主の年齢」= hAge + delivery（引き渡し年の年齢）。
      if(swapEvents.length===0)return {origPrice:(fv('house-price')||0),acqAge:hAge+delivery};
      // 最新 active swap の前回購入を取得
      const idx=swapEvents.findIndex(s=>s===_activeSwap);
      if(idx<=0){ return {origPrice:(fv('house-price')||0),acqAge:hAge+delivery}; }
      const prev=swapEvents[idx-1];
      return {origPrice:prev.price,acqAge:prev.age};
    })();

    // ─── ローン返済 ───
    const loanType2=_isFlat?eLoanType:(document.getElementById('loan-type')?.value||'equal_payment');
    let lRep=0,_lRepH=0,_lRepW=0;
    if(_useSwapLoan){
      // ★ 買い替え後のローン（最新 active swap の新ローンで計算）
      // 買い替え年=ローン開始年とする（翌年から返済でも近似的に同年から計上）
      const _yrOff = ha - _activeSwap.age;
      if(_activeSwap.loanMode==='pair'){
        if(_yrOff<_activeSwap.loanYrsH && _activeSwap.loanAmtH>0)
          _lRepH=ri(mpay(_activeSwap.loanAmtH,_activeSwap.loanYrsH,_activeSwap.loanRateH)*12);
        if(_yrOff<_activeSwap.loanYrsW && _activeSwap.loanAmtW>0)
          _lRepW=ri(mpay(_activeSwap.loanAmtW,_activeSwap.loanYrsW,_activeSwap.loanRateW)*12);
        lRep=_lRepH+_lRepW;
      } else {
        if(_yrOff<_activeSwap.loanYrs && _activeSwap.loanAmt>0)
          lRep=ri(mpay(_activeSwap.loanAmt,_activeSwap.loanYrs,_activeSwap.loanRate)*12);
        // ★ v665: 元がペアローンの表は「ご主人様／奥様」の2行で出すため、単独の新ローンはご主人様の行に載せる（行が0のままで見えなくなるのを防ぐ）
        if(pairLoanMode) _lRepH=lRep;
      }
    } else if(_flatPair){
      if(active){
        // ★ 繰上返済スケジュールがあれば逐次計算の年間返済額を使用
        if(_fhAmt>0)_lRepH=_ppH?ri(_ppH.annualPay[lcYr]||0):(lcYr<_fhYrs?ri(_fhType==='equal_payment'?mpay(_fhAmt,_fhYrs,effRate(lcYr,_flatRates))*12:mpay_gankin_year(_fhAmt,_fhYrs,effRate(lcYr,_flatRates),lcYr)):0);
        if(_fwAmt>0)_lRepW=_ppW?ri(_ppW.annualPay[lcYr]||0):(lcYr<_fwYrs?ri(_fwType==='equal_payment'?mpay(_fwAmt,_fwYrs,effRate(lcYr,_flatRates))*12:mpay_gankin_year(_fwAmt,_fwYrs,effRate(lcYr,_flatRates),lcYr)):0);
      }
      lRep=_lRepH+_lRepW;
    } else if(pairLoanMode){
      if(active){
        _lRepH=_ppH?ri(_ppH.annualPay[lcYr]||0):(lcYr<lhYrs?ri(lhType==='equal_payment'?mpay(lhAmt,lhYrs,effRate(lcYr,ratesH))*12:mpay_gankin_year(lhAmt,lhYrs,effRate(lcYr,ratesH),lcYr)):0);
        _lRepW=_ppW?ri(_ppW.annualPay[lcYr]||0):(lcYr<lwYrs?ri(lwType==='equal_payment'?mpay(lwAmt,lwYrs,effRate(lcYr,ratesW))*12:mpay_gankin_year(lwAmt,lwYrs,effRate(lcYr,ratesW),lcYr)):0);
      }
      lRep=_lRepH+_lRepW;
    } else if(active){
      if(_ppS){
        lRep=ri(_ppS.annualPay[lcYr]||0); // ★ 繰上返済スケジュール使用
      } else if(lcYr<eLoanYrs){
        if(eLoanType==='equal_payment'){
          lRep=ri(mpay(loanAmt,eLoanYrs,effRate(lcYr,eRates))*12);
        } else {
          lRep=ri(mpay_gankin_year(loanAmt,eLoanYrs,effRate(lcYr,eRates),lcYr));
        }
      }
    }
    R.lRep.push(lRep);R.lRepH.push(_lRepH);R.lRepW.push(_lRepW);
    // ★ 繰上返済の支出計上（実行年に元本充当分を支出）
    {
      // ★ v665: 買い替え後は旧ローンを一括返済済みなので、旧ローンの繰上返済は計上しない
      const _ppExpS=(!_useSwapLoan&&!pairLoanMode&&_ppS&&active)?(_ppS.prepayOut[lcYr]||0):0;
      const _ppExpH=(!_useSwapLoan&&pairLoanMode&&_ppH&&active)?(_ppH.prepayOut[lcYr]||0):0;
      const _ppExpW=(!_useSwapLoan&&pairLoanMode&&_ppW&&active)?(_ppW.prepayOut[lcYr]||0):0;
      R.prepayExpH.push(ri(_ppExpH));
      R.prepayExpW.push(ri(_ppExpW));
      R.prepayExp.push(ri(_ppExpS)+ri(_ppExpH)+ri(_ppExpW));
    }

    // ─── 買い替えイベント：売却・税金・買付・残債一括返済 ───
    let _swSell=0, _swTax=0, _swPayoff=0, _swBuy=0;
    if(_swapAtThisYear){
      const sw=_swapAtThisYear;
      _swSell=sw.sell;
      // 旧ローン残債（買い替え年時点の残債）
      // ★ v665: CF表の「ローン残高」行の前年末の数字をそのまま一括返済額にする。
      //   以前は ①金利を100倍して計算していた（0.8%→80%）ため借入額とほぼ同額になっていた
      //   ②単独ローン・元利均等・金利一定の式だけで、ペアローン／フラット35／元金均等／金利変更／繰上返済を見ていなかった
      //   → 表の残高と一括返済額が合わなかった。買い替えの年は年初に旧ローンを完済し、その年から新ローンを返す扱い。
      if(i>0){
        _swPayoff=ri(R.lBal[i-1]||0);
      }else{
        // 表の1年目に買い替える場合: 前年末の残高が表に無いので、借入額をそのまま返す
        _swPayoff=ri(_flatPair?(_fhAmt+_fwAmt):(pairLoanMode?(lhAmt+lwAmt):loanAmt));
      }
      // 譲渡所得税（簡易：3000万円特別控除 + 長期/短期判定）
      const _origPrice=_swapPurchaseInfo.origPrice;
      const _acqAge=_swapPurchaseInfo.acqAge;
      const _holdYrs=ha-_acqAge;
      const _sellCost=Math.round(sw.sell*0.03+6);  // 仲介手数料 3%+6万
      const _profit=sw.sell-_origPrice-_sellCost;
      const _taxable=Math.max(0,_profit-3000);  // 3000万円特別控除
      const _isLongTerm=_holdYrs>5;
      const _taxRate=_isLongTerm?0.20315:0.3963;
      _swTax=Math.round(_taxable*_taxRate);
      // 買付費用（頭金・諸費用・引越家具）
      _swBuy=sw.down+sw.cost+sw.move;
    }
    R.swapSell.push(_swSell);
    R.swapTax.push(_swTax);
    R.swapPayoff.push(_swPayoff);
    R.swapBuy.push(_swBuy);
    // 売却額を当年 incT に加算（incT.push は line 1242 で実行済み）
    if(_swSell>0) R.incT[i] = ri((R.incT[i]||0) + _swSell);

    // ─── 住宅固有 ───
    const el2=Math.max(1,lcYr+1);
    // ★ v666: 買い替え後は、新居の修繕積立金・固定資産税の欄に金額があればそれを使う（空欄なら今の家のまま）
    let _repV=active&&isM?getRepFund(sqm,el2):0;
    if(_activeSwap && _activeSwap.rep!==null && _activeSwap.rep!==undefined) _repV=ri(_activeSwap.rep);
    R.rep.push(_repV);
    let ptxV=active?(lcYr<taxRed?ri(propTax*0.5):ri(propTax)):0;
    if(_activeSwap && _activeSwap.ptx!==null && _activeSwap.ptx!==undefined) ptxV=ri(_activeSwap.ptx);
    R.ptx.push(ptxV);
    const furnCycle=ivd('furn-cycle',10);
    const furnCost=ivd('furn-cost',80);
    R.furn.push(active&&el2>0&&el2%furnCycle===0?furnCost:0);
    // 修繕周期の集計（動的要素のみ）
    let repTotal=0;
    if(active&&el2>0){
      (_repairEls||document.querySelectorAll('#repair-cont>[id^="rep-"]')).forEach(repEl=>{
        const rid=repEl.id.replace('rep-','');
        const cyc=parseInt(document.getElementById('repair-cycle'+rid)?.value)||0;
        const cost=iv('repair-cost'+rid)||0;
        if(cyc>0&&cost>0&&el2%cyc===0)repTotal+=cost;
      });
    }
    R.senyu.push(repTotal);
    children.forEach((c,ci)=>{
      const ca=c.age+i;
      R.edu[ci].push(ca>=0&&ca<c.costs.length?c.costs[ca]:0);
      if(c.costsBd && ca>=0 && ca<32){
        R.eduBd[ci].push({
          age:ca,
          eduFee:c.costsBd.eduFee[ca]||0,
          lunch:c.costsBd.lunch[ca]||0,
          extra:c.costsBd.extra[ca]||0,
          total:c.costsBd.total[ca]||0,
          stage:c.costsBd.stages[ca]||null
        });
      } else {
        R.eduBd[ci].push(null);
      }
    });
    const parkFromAge=iv('park-from-age')||0;
    const parkToAge=iv('park-to-age')||0;
    const parkActive=(parkFromAge<=0||ha>=parkFromAge)&&(parkToAge<=0||ha<=parkToAge);
    R.prk.push(parkOwn&&parkActive?ri(parking*12):0);
    // 車両購入・車検（複数台対応）
    if(!R.carRows)R.carRows=[];
    let carBuyAmt=0, carInspAmt=0;
    const _carBdItems=[]; // 内訳記録: {label, type:'buy'|'loan'|'insp', amount, owner}
    // 所有者(h/w/share/未設定)別の当年合計 — CF表で所有者ごとの行に分けるため
    const _carOwnBk={h:0,w:0,share:0,none:0};
    const _ownKey=v=>(v==='h'||v==='w'||v==='share')?v:'none';
    if(carOwn){
      (_carEls||document.querySelectorAll('#car-list>[id^="car-"]')).forEach(carEl=>{
        const cIdx=carEl.id.replace('car-','');
        const carType=carEl.dataset.type||'new';
        const carPay=carEl.dataset.pay||'cash';
        const carPrice=fvd('car-'+cIdx+'-price',300);
        const carFirst=(iv('car-'+cIdx+'-first')||1)-1;
        const carCycle=iv('car-'+cIdx+'-cycle')||7;
        const carInsp=fvd('car-'+cIdx+'-insp',10);
        const carDown=fvd('car-'+cIdx+'-down',50);
        const carLoanYrs=iv('car-'+cIdx+'-loan-yrs')||5;
        const carLoanRate=fvd('car-'+cIdx+'-loan-rate',2.5)/100/12;
        const carEndAge=iv('car-'+cIdx+'-end-age')||0;
        // ★ M3修正: 旧コードは「30歳未満は無効値」と扱っていたため、27〜29歳のお客様で
        //   carEndAge を有効値として設定しても効かない問題があった。0/空欄のみ無効値とする。
        const carActive=carEndAge<=0||ha<carEndAge;
        // 台ごとの行を初期化
        const rowKey='car-'+cIdx;
        if(!_carKeyMap.has(rowKey)){
          const carLblEl=document.getElementById('car-'+cIdx+'-label');
          const carLblTxt=carLblEl?.value?.trim()||`${R.carRows.length+1}台目`;
          const newRow={key:rowKey,lbl:''+carLblTxt,vals:new Array(i).fill(0)};
          R.carRows.push(newRow);
          _carKeyMap.set(rowKey,newRow);
        }
        const carRow=_carKeyMap.get(rowKey);
        let lastBuy=-1;
        if(i>=carFirst){
          const elapsed=i-carFirst;
          lastBuy=carFirst+Math.floor(elapsed/carCycle)*carCycle;
        }
        const isBuyYear=carActive&&(i===carFirst||(i>carFirst&&(i-carFirst)%carCycle===0));
        let thisCarAmt=0, thisInspAmt=0;
        // 内訳ラベル: ユーザーカスタム or 1台目/2台目...
        const _cLblEl=document.getElementById('car-'+cIdx+'-label');
        const _carLbl=_cLblEl?.value?.trim()||`${cIdx}台目`;
        const _carOwner=_ownKey(document.getElementById('car-'+cIdx+'-owner')?.value);
        if(isBuyYear){
          if(carPay==='cash'){
            thisCarAmt+=carPrice;
            _carBdItems.push({cid:'car-'+cIdx,label:_carLbl,type:'buy',amount:carPrice,owner:_carOwner});
          }else{
            thisCarAmt+=carDown;
            _carBdItems.push({cid:'car-'+cIdx,label:_carLbl,type:'buy',amount:carDown,note:'頭金',owner:_carOwner});
          }
        }
        if(carPay==='loan'&&carLoanYrs>0&&lastBuy>=0&&!isBuyYear&&carActive){
          const principal=(carPrice-carDown)*10000;
          const monthly=carLoanRate>0?principal*carLoanRate*Math.pow(1+carLoanRate,carLoanYrs*12)/(Math.pow(1+carLoanRate,carLoanYrs*12)-1):principal/carLoanYrs/12;
          const yrsAfterBuy=i-lastBuy;
          if(yrsAfterBuy>0&&yrsAfterBuy<=carLoanYrs){
            const _loanAmt=Math.round(monthly*12/10000);
            thisCarAmt+=_loanAmt;
            _carBdItems.push({cid:'car-'+cIdx,label:_carLbl,type:'loan',amount:_loanAmt,owner:_carOwner});
          }
        }
        if(lastBuy>=0&&!isBuyYear&&carActive){
          const yrFromBuy=i-lastBuy;
          let inspThisCar=0;
          if(carType==='new'){
            if(yrFromBuy===3||(yrFromBuy>3&&(yrFromBuy-3)%2===0))inspThisCar=carInsp;
          } else {
            if(yrFromBuy%2===0)inspThisCar=carInsp;
          }
          if(inspThisCar>0){
            thisInspAmt+=inspThisCar;
            _carBdItems.push({cid:'car-'+cIdx,label:_carLbl,type:'insp',amount:inspThisCar,owner:_carOwner});
          }
        }
        const thisTotal=ri(thisCarAmt)+ri(thisInspAmt);
        if(carRow)carRow.vals.push(thisTotal);
        carBuyAmt+=thisCarAmt; carInspAmt+=thisInspAmt;
        _carOwnBk[_carOwner]+=thisTotal;
      });
      // 現有車（既保有）の計算: ローン残債継続 + 車検 + 手放し
      // 全現有車を「車両費」1行に集約するため、carRows ではなく carBuyAmt/carInspAmt に加算
      (_ecarEls||document.querySelectorAll('#existing-car-list>[id^="ecar-"]')).forEach(ecEl=>{
        const ecIdx=ecEl.id.replace('ecar-','');
        const ecType=ecEl.dataset.type||'new';
        const ecPay=ecEl.dataset.pay||'cash';
        // ★ 当初借入時期 (bought-ago) は「当初借入条件」モード内に移動したが、
        //   input 自体は DOM 上に残っているため display:none でも fvd で読み出せる。
        //   現金払い・逆算モード時は車検タイミングの基準としてだけ使われる。
        const boughtAgo=fvd('ecar-'+ecIdx+'-bought-ago',3);
        const ecPrice=fvd('ecar-'+ecIdx+'-price',300);
        const ecInsp=fvd('ecar-'+ecIdx+'-insp',10);
        const ecEndYrs=fvd('ecar-'+ecIdx+'-end-yrs',5);
        // 内訳ラベル
        const _ecLblEl=document.getElementById('ecar-'+ecIdx+'-label');
        const _ecLbl=_ecLblEl?.value?.trim()||`現有車${ecIdx}`;
        const _ecOwner=_ownKey(document.getElementById('ecar-'+ecIdx+'-owner')?.value);
        // 経過年i が手放し年に到達したら以降0
        if(i>=ecEndYrs)return;
        // ローン残債継続（経過年0以降、当初借入年数 - 経過年数 が残月数）
        if(ecPay==='loan'){
          const ecLoanMode=document.getElementById('ecar-'+ecIdx+'-loan-mode')?.value||'original';
          if(ecLoanMode==='reverse'){
            // 逆算モード: 月々 + ボーナス × 残年数
            const ecMonthly=fvd('ecar-'+ecIdx+'-loan-monthly',0);
            const ecBonus=fvd('ecar-'+ecIdx+'-loan-bonus',0);
            const ecRemainYrs=fvd('ecar-'+ecIdx+'-loan-remain-yrs',0);
            // CF表のi年目（0=現在年）にローン支払いを計上
            // 残年数 ecRemainYrs を超えたら支払い終了
            if(i<ecRemainYrs){
              // 部分年（例: 残年数3.5年で i=3 の場合、月々半年分のみ）
              const fracYear=Math.min(1, ecRemainYrs-i);
              const monthsThisYear=Math.round(12*fracYear);
              const bonusThisYear=fracYear>=0.5?2:(fracYear>=0.25?1:0); // 半年以上残→2回、四半期以上→1回
              const _ecLoanAmt=Math.round(ecMonthly*monthsThisYear+ecBonus*bonusThisYear);
              carBuyAmt+=_ecLoanAmt;
              _carOwnBk[_ecOwner]+=_ecLoanAmt;
              if(_ecLoanAmt>0)_carBdItems.push({cid:'ecar-'+ecIdx,label:_ecLbl,type:'loan',amount:_ecLoanAmt,owner:_ecOwner});
            }
          } else {
            // 当初借入モード（既存ロジック）
            const ecDown=fvd('ecar-'+ecIdx+'-down',50);
            const ecLoanYrs=fvd('ecar-'+ecIdx+'-loan-yrs',5);
            const ecLoanRate=fvd('ecar-'+ecIdx+'-loan-rate',2.5)/100/12;
            const principal=Math.max(0,(ecPrice-ecDown)*10000);
            const totalMonths=ecLoanYrs*12;
            const elapsedMonthsAtStart=boughtAgo*12;
            const remainMonthsAtStart=Math.max(0,totalMonths-elapsedMonthsAtStart);
            const monthsBeforeThisYear=i*12;
            const remainAtThisYear=Math.max(0,remainMonthsAtStart-monthsBeforeThisYear);
            if(remainAtThisYear>0){
              const monthly=ecLoanRate>0?principal*ecLoanRate*Math.pow(1+ecLoanRate,totalMonths)/(Math.pow(1+ecLoanRate,totalMonths)-1):principal/totalMonths;
              const monthsThisYear=Math.min(12,remainAtThisYear);
              const _ecLoanAmt=Math.round(monthly*monthsThisYear/10000);
              carBuyAmt+=_ecLoanAmt;
              _carOwnBk[_ecOwner]+=_ecLoanAmt;
              if(_ecLoanAmt>0)_carBdItems.push({cid:'ecar-'+ecIdx,label:_ecLbl,type:'loan',amount:_ecLoanAmt,owner:_ecOwner});
            }
          }
        }
        // 車検（過去基準）: 購入年からの経過年で次回車検タイミングを計算
        const yrFromBuy=boughtAgo+i;
        if(yrFromBuy>0){
          let inspThisCar=0;
          if(ecType==='new'){
            if(yrFromBuy===3||(yrFromBuy>3&&(yrFromBuy-3)%2===0))inspThisCar=ecInsp;
          } else {
            if(yrFromBuy%2===0)inspThisCar=ecInsp;
          }
          if(inspThisCar>0){
            carInspAmt+=inspThisCar;
            _carOwnBk[_ecOwner]+=inspThisCar;
            _carBdItems.push({cid:'ecar-'+ecIdx,label:_ecLbl,type:'insp',amount:inspThisCar,owner:_ecOwner});
          }
        }
      });
      // carRowsのうち今回ループしなかった行（削除済み台）にも0を追加
      R.carRows.forEach(row=>{if(row.vals.length<=i)row.vals.push(0);});
    } else {
      R.carRows.forEach(row=>{if(row.vals.length<=i)row.vals.push(0);});
    }
    R.carBuy.push(ri(carBuyAmt));
    R.carInsp.push(ri(carInspAmt));
    R.carTotal.push(ri(carBuyAmt)+ri(carInspAmt));
    // 所有者別の内訳配列（CF表で行を分けるため。未設定のみなら carTotalNone==carTotal）
    R.carTotalH.push(ri(_carOwnBk.h));
    R.carTotalW.push(ri(_carOwnBk.w));
    R.carTotalS.push(ri(_carOwnBk.share));
    R.carTotalNone.push(ri(_carOwnBk.none));
    // 内訳を保存（hover ツールチップ用）
    R.carBd.push(_carBdItems);
    // 特別支出（複数対応・期間対応・個別行）
    const curYr=cYear+i;
    if(!R.extRows)R.extRows=[];
    let extSum=0;
    extraItems.forEach((it,ei)=>{
      if(!R.extRows[ei])R.extRows[ei]={lbl:it.lbl||'特別支出',vals:[],key:'ext'+ei};
      const v=(it.yr>0&&curYr>=it.yr&&curYr<=it.yr2)?ri(it.amt):0;
      R.extRows[ei].vals.push(v);
      extSum+=v;
    });
    R.ext.push(extSum);
    // 諸費用は前提条件で初期残高から差引済み → CF表には計上しない
    R.houseCostArr.push(0);
    // 引っ越し・家具家電：引き渡し年に一括支出として計上（'other'=外部資金なら0）
    R.moveInCost.push(i===delivery?ri(_moveCostAtDelivery):0);
    // 結婚お祝い
    let wedTotal=0;
    (_wedAmtEls||document.querySelectorAll('[id^="wed-amt-"]')).forEach(el=>{
      const cid=el.id.split('-')[2];
      const wedOn=document.getElementById(`wed-yes-${cid}`)?.classList.contains('on');
      if(!wedOn)return;
      const wedAmt=fvd(`wed-amt-${cid}`,100);
      const wedAge=iv(`wed-age-${cid}`)||28;
      const childAge=iv(`ca-${cid}`)||0;
      if(childAge+i===wedAge)wedTotal+=wedAmt;
    });
    R.wedding.push(wedTotal);
    // 積み立て保険 月払い保険料（加入年齢〜満期/解約年齢まで支出計上・個別行）
    if(!R.insMonthlyRows)R.insMonthlyRows=[];
    let insMonthlyTotal=0;
    ['h','w'].forEach(p=>{
      const pAge2=p==='h'?ha:wa;
      const pBase2=p==='h'?hAge:wAge;
      const pLabel2=p==='h'?'ご主人様':'奥様';
      (_insMByP&&_insMByP[p]||document.querySelectorAll(`[id^="ins-m-${p}-"]`)).forEach(el=>{
        const parts=el.id.split('-');const iid=parts[parts.length-1];
        const enrollAge2=iv(`ins-enroll-${p}-${iid}`)||pBase2;
        const matAge2=iv(`ins-age-${p}-${iid}`)||0;
        const monthly2=fv(`ins-m-${p}-${iid}`)||0;
        const redeemAge2=iv(`ins-redeem-${p}-${iid}`)||0;
        const endAge2=(redeemAge2>0&&redeemAge2<matAge2)?redeemAge2:matAge2;
        const customLabel=document.getElementById(`ins-label-${p}-${iid}`)?.value?.trim()||'';
        const rowKey=`insM-${p}-${iid}`;
        const lbl=(customLabel||'積立保険')+`(${pLabel2})`;
        const v=(monthly2>0&&matAge2>0&&pAge2>=enrollAge2&&pAge2<endAge2)?ri(monthly2*12):0;
        let row=_insMonthlyKeyMap.get(rowKey);
        if(!row){row={lbl,vals:[],key:rowKey};R.insMonthlyRows.push(row);_insMonthlyKeyMap.set(rowKey,row);}
        row.vals.push(v);
        insMonthlyTotal+=v;
      });
    });
    R.insMonthly.push(ri(insMonthlyTotal));
    // 一時払い保険 拠出（加入年齢の年のみ支出計上・個別行）
    if(!R.insLumpExpRows)R.insLumpExpRows=[];
    let insLumpExpTotal=0;
    ['h','w'].forEach(p=>{
      const pAge2=p==='h'?ha:wa;
      const pBase2=p==='h'?hAge:wAge;
      const pLabel2=p==='h'?'ご主人様':'奥様';
      (_insLumpByP&&_insLumpByP[p]||document.querySelectorAll(`[id^="ins-lump-enroll-${p}-"]`)).forEach(el=>{
        const parts=el.id.split('-');const iid=parts[parts.length-1];
        const enrollAge2=iv(`ins-lump-enroll-${p}-${iid}`)||pBase2;
        const amt2=fv(`ins-lump-amt-${p}-${iid}`)||0;
        const customLabel=document.getElementById(`ins-lump-label-${p}-${iid}`)?.value?.trim()||'';
        const rowKey=`insL-${p}-${iid}`;
        const lbl=(customLabel||'一時払保険')+`(${pLabel2})`;
        const v=(amt2>0&&pAge2===enrollAge2)?ri(amt2):0;
        let row=_insLumpExpKeyMap.get(rowKey);
        if(!row){row={lbl,vals:[],key:rowKey};R.insLumpExpRows.push(row);_insLumpExpKeyMap.set(rowKey,row);}
        row.vals.push(v);
        insLumpExpTotal+=v;
      });
    });
    R.insLumpExp.push(ri(insLumpExpTotal));
    // DC マッチング拠出（支出として計上）ご主人/奥様別
    const _dcMatchH=(dcIdeco.h.matching>0&&ha<dcIdeco.h.retAge)?ri(dcIdeco.h.matching*12):0;
    const _dcMatchW=(dcIdeco.w.matching>0&&wa<dcIdeco.w.retAge)?ri(dcIdeco.w.matching*12):0;
    R.dcMatchExpH.push(_dcMatchH);R.dcMatchExpW.push(_dcMatchW);
    // iDeCo拠出（支出として計上＝預貯金から差し引く）ご主人/奥様別
    const _idecoH=(dcIdeco.h.idecoMonthly>0&&ha<dcIdeco.h.retAge)?ri(dcIdeco.h.idecoMonthly*12):0;
    const _idecoW=(dcIdeco.w.idecoMonthly>0&&wa<dcIdeco.w.retAge)?ri(dcIdeco.w.idecoMonthly*12):0;
    R.idecoExpH.push(_idecoH);R.idecoExpW.push(_idecoW);
    // 現金一括購入：引き渡し年に「物件価格＋諸費用」を一括支出計上（不足分は下の自動取崩しで補填）
    const _housePurchase=(_isCashPurchase && i===delivery)?_cashPurchaseAmt:0;
    R.housePurchase.push(_housePurchase);
    let exp=R.lc[i]+R.rent[i]+R.moveInCost[i]+R.secInvest[i]+R.secBuy[i]+R.insMonthly[i]+R.insLumpExp[i]+lRep+R.rep[i]+R.ptx[i]+R.furn[i]+R.senyu[i]+R.prk[i]+R.carTotal[i]+R.wedding[i]+R.ext[i]+R.dcMatchExpH[i]+R.dcMatchExpW[i]+R.idecoExpH[i]+R.idecoExpW[i]+R.zaikeiExp[i]+R.chidai[i]+R.kaitai[i]+R.swapTax[i]+R.swapPayoff[i]+R.swapBuy[i]+R.housePurchase[i]+R.prepayExp[i]+R.retireTax[i];
    children.forEach((c,ci)=>exp+=R.edu[ci][i]);
    R.expT.push(ri(exp));
    // ─ 自動資産取崩し（預貯金マイナス時のみ） ─
    let _autoLiqG=0, _autoLiqT=0, _autoLiqByLbl={};
    if(_autoLiqEnabled){
      // DC/iDeCo受取は後の処理で R.incT に加算されるが、自動取崩し判定では
      // 先回りして考慮する（受取年に不必要な取崩しを防ぐ）
      const _peekDcIdeco = _peekDcIdecoReceipts(i);
      const _tentBal = R.incT[i] + _peekDcIdeco - R.expT[i];
      const _tentSav = sav + _tentBal;
      if(_tentSav < -0.5){  // 0.5円未満の誤差は無視
        const _liq = _autoLiquidate(-_tentSav, i);
        _autoLiqG = _liq.gross;
        _autoLiqT = _liq.tax;
        _autoLiqByLbl = _liq.byLbl;
        // 収入合計＋取崩し額（net＝gross-tax で預貯金を補填）、支出合計＋税額
        R.incT[i] = ri(R.incT[i] + _autoLiqG);
        R.expT[i] = ri(R.expT[i] + _autoLiqT);
      }
    }
    R.autoLiq.push(ri(_autoLiqG));
    R.autoLiqTax.push(ri(_autoLiqT));
    R.autoLiqDetails.push(_autoLiqByLbl);
    const b=R.incT[i]-R.expT[i];R.bal.push(b);sav+=b;
    // 丸め誤差吸収: 自動取崩しが直近の年で実行されている、または前年が0付近の場合、
    // sav が ±2万円以内なら 0 にスナップ。これは：
    // - 取崩し時の整数四捨五入で 0 付近に1〜2万円のドリフトが累積するため
    // - 自動取崩しが続いている期間は理論上 sav=0 が期待されるため
    const _wasNearZero = i>0 && R.sav.length>0 && Math.abs(R.sav[i-1]) <= 1;
    if((_autoLiqG > 0 || _wasNearZero) && sav > -2 && sav < 2 && _autoLiqEnabled){
      sav = 0;
    }
    // 財形貯蓄は「その他金融資産」扱いに移行したため、預貯金残高には加算しない
    // （財形の残高推移は後段の finRowMap で別途追跡する）
    R.savExtra.push(0);
    R.sav.push(ri(sav));
    // ─── その他金融資産（有価証券＋積立保険 - 個別追跡） ───
    if(!R.finAssetRows)R.finAssetRows=[];
    const finRowMap={};
    const finRowMapBase={}; // 下落シナリオなしの通常利回り版（グラフ通常線用）
    // 自動取崩しで差し引いた額（行ごと）。万が一CFは自分で取り崩しを決め直すので、引く前の残高を使う
    const finRowLiqAdd={}, finRowLiqAddBase={};
    const finRowPerson={}; // finRowMap のキーごとの所有者 ('h' or 'w' or 'both')
    // 【積立型有価証券】（主人・奥様両方）正確な複利計算
    ['h','w'].forEach(p=>{
      const pAge=p==='h'?ha:wa;
      const pBaseAge=p==='h'?hAge:wAge;
      (_secBalByP&&_secBalByP[p]||document.querySelectorAll(`[id^="sec-bal-${p}-"]`)).forEach(el=>{
        const parts=el.id.split('-');const sid=parts[parts.length-1];
        const isAccum=document.getElementById(`sec-acc-${p}-${sid}`)?.classList.contains('on');
        if(!isAccum)return;
        const redeemAgeA=_secRedeemOf('accum',p,sid);
        if(redeemAgeA>0&&pAge>=redeemAgeA)return;
        const isNisa=document.getElementById(`sec-nisa-${p}-${sid}`)?.classList.contains('on');
        const customLabel=document.getElementById(`sec-label-${p}-${sid}`)?.value?.trim()||'';
        const _pLbl=p==='h'?'ご主人様':'奥様';
        // ★ 共有(both)概念を撤廃: カスタム名でも所有者を付けて必ず各自の行に分ける
        //   （同名でも合算せず別行。万一CFで死亡後に半額化される共有扱いをなくす）
        const lbl=secRowLabel(p,sid,'課税積立');
        const bal=fv(`sec-bal-${p}-${sid}`)||0;
        const monthly=fv(`sec-monthly-${p}-${sid}`)||0;
        if(bal<=0&&monthly<=0)return; // 残高も積立額もなければスキップ
        const endAge=_secEndAgeOf(p,sid);
        const rate=fvd(`sec-rate-${p}-${sid}`,5)/100;
        const yrs=i+1;
        const _secKey=`sec-accum-${p}-${sid}`;
        const _series=_accumSeriesCache[_secKey];
        // 通常利回り版（常に計算し finRowMapBase に足す）
        let fv2Base=0;
        if(endAge===0||pAge<=endAge){
          // 野村シミュレーター準拠: 月利 r/12, 月末払い
          // endAge は inclusive（=その年齢まで積立継続）
          const mr=rate/12;
          const cpd=Math.pow(1+mr,12*yrs);
          const balGrow=bal*cpd;
          const accumFV=mr>0?monthly*(cpd-1)/mr:monthly*12*yrs;
          fv2Base=Math.round(balGrow+accumFV);
        } else {
          const mr=rate/12;
          const yrsAccum=endAge-pBaseAge+1;  // inclusive: endAgeの年も積立
          const yrsAfter=yrs-yrsAccum;
          const cpdA=Math.pow(1+mr,12*yrsAccum);
          const balAtEnd=bal*cpdA;
          const accumAtEnd=mr>0?monthly*(cpdA-1)/mr:monthly*12*yrsAccum;
          fv2Base=Math.round((balAtEnd+accumAtEnd)*Math.pow(1+mr,12*Math.max(0,yrsAfter)));
        }
        // 自動取崩しによる減額（過去の取崩しは複利成長分も含めて差し引き）
        let _liqReduction = 0;
        const _matchSec = _secStateMap.get(`accum|${p}|${sid}`);
        if(_matchSec){
          for(const liq of _matchSec.liquidations){
            if(liq.year<=i) _liqReduction += liq.gross*Math.pow(1+_matchSec.rate, i-liq.year);
          }
        }
        // シナリオ適用版（シリーズがあれば使用、なければ通常版と同じ）
        let fv2 = _series ? (_series[i]||0) : fv2Base;
        const _fvNL=fv2, _fvBaseNL=fv2Base;   // 自動取崩しを引く前
        if(_liqReduction>0){
          fv2 = Math.max(0, fv2 - Math.round(_liqReduction));
          fv2Base = Math.max(0, fv2Base - Math.round(_liqReduction));
        }
        // 取り崩しプランのある銘柄: 事前計算した系列の残高を使う（取り崩し反映済み）
        if(_matchSec&&_matchSec.drawPlan){
          fv2=Math.round(_matchSec.drawPlan.balEnd[i]||0);
          fv2Base=fv2;
        }
        if(!(_matchSec&&_matchSec.drawPlan)){
          finRowLiqAdd[lbl]=(finRowLiqAdd[lbl]||0)+(_fvNL-fv2);
          finRowLiqAddBase[lbl]=(finRowLiqAddBase[lbl]||0)+(_fvBaseNL-fv2Base);
        }
        finRowMapBase[lbl]=(finRowMapBase[lbl]||0)+fv2Base;
        // 積立額累計（開始から現時点まで、積立終了後は endAge 時点で停止）
        const _effYrsAccum=endAge>0&&pAge>endAge?(endAge-pBaseAge+1):yrs;
        let _principal=Math.round((bal+monthly*12*Math.max(0,_effYrsAccum))*10)/10;
        // 自動取崩しによる取得原価の減少も反映（breakdown表示の整合性）
        if(_matchSec){
          let _principalReduction=0;
          for(const liq of _matchSec.liquidations){
            if(liq.year<=i) _principalReduction += liq.costReduced;
          }
          _principal = Math.max(0, Math.round((_principal - _principalReduction)*10)/10);
        }
        if(_matchSec&&_matchSec.drawPlan)_principal=Math.round((_matchSec.drawPlan.costEnd[i]||0)*10)/10;
        finRowMap[lbl]=(finRowMap[lbl]||0)+fv2;
        finRowPerson[lbl]=finRowPerson[lbl]&&finRowPerson[lbl]!==p?'both':p;
        // 内訳保存: ラベル単位で年ごとに追加
        if(!R.finAssetBd[lbl])R.finAssetBd[lbl]={};
        if(!R.finAssetBd[lbl][i])R.finAssetBd[lbl][i]={items:[],total:0,principalTotal:0,gainTotal:0};
        const _gainA=Math.round((fv2-_principal)*10)/10;
        R.finAssetBd[lbl][i].items.push({
          type:'accum', person:p, isNisa,
          initBal:bal, monthly, rate:rate*100,
          principal:_principal, evaluation:fv2, gain:_gainA,
          yrs, endAge
        });
        R.finAssetBd[lbl][i].total+=fv2;
        R.finAssetBd[lbl][i].principalTotal+=_principal;
        R.finAssetBd[lbl][i].gainTotal+=_gainA;
      });
    });
    // 【一括投資】（主人・奥様両方）
    ['h','w'].forEach(p=>{
      (_secStkByP&&_secStkByP[p]||document.querySelectorAll(`[id^="sec-stk-bal-${p}-"]`)).forEach(el=>{
        const parts=el.id.split('-');const sid=parts[parts.length-1];
        const isStock=document.getElementById(`sec-stock-${p}-${sid}`)?.classList.contains('on');
        if(!isStock)return;
        const pAge=p==='h'?ha:wa;
        const redeemAgeS=_secRedeemOf('stock',p,sid);
        if(redeemAgeS>0&&pAge>=redeemAgeS)return;
        const investAge=iv(`sec-stk-age-${p}-${sid}`)||0;
        if(investAge>0&&pAge<investAge)return;  // 未投資期間は除外
        const isNisa=document.getElementById(`sec-nisa-${p}-${sid}`)?.classList.contains('on');
        const customLabel=document.getElementById(`sec-label-${p}-${sid}`)?.value?.trim()||'';
        const _pLbl=p==='h'?'ご主人様':'奥様';
        // ★ 共有(both)概念を撤廃: カスタム名でも所有者を付けて必ず各自の行に分ける
        const lbl=secRowLabel(p,sid,'課税一括投資');
        const bal=fv(`sec-stk-bal-${p}-${sid}`)||0;
        if(bal<=0)return; // 残高なければスキップ
        const rate=(fv(`sec-div-${p}-${sid}`)||0)/100;
        const yrsHeld=investAge>0?(pAge-investAge):(i+1);
        const _stkKey=`sec-stk-${p}-${sid}`;
        const _stkSeries=_stkSeriesCache[_stkKey];
        let _evalBase=Math.round(bal*Math.pow(1+rate,Math.max(0,yrsHeld)));
        let _eval=_stkSeries?(_stkSeries[i]||0):_evalBase;
        const _evNL=_eval, _evBaseNL=_evalBase;   // 自動取崩しを引く前
        // 自動取崩しによる減額（過去の取崩しは複利成長分も含めて差し引き）
        const _matchSecStk = _secStateMap.get(`stock|${p}|${sid}`);
        if(_matchSecStk){
          let _liqReductionStk = 0;
          for(const liq of _matchSecStk.liquidations){
            if(liq.year<=i) _liqReductionStk += liq.gross*Math.pow(1+_matchSecStk.rate, i-liq.year);
          }
          if(_liqReductionStk>0){
            _eval = Math.max(0, _eval - Math.round(_liqReductionStk));
            _evalBase = Math.max(0, _evalBase - Math.round(_liqReductionStk));
          }
        }
        // 取り崩しプランのある銘柄: 事前計算した系列の残高を使う（取り崩し反映済み）
        if(_matchSecStk&&_matchSecStk.drawPlan){
          _eval=Math.round(_matchSecStk.drawPlan.balEnd[i]||0);
          _evalBase=_eval;
        }
        if(!(_matchSecStk&&_matchSecStk.drawPlan)){
          finRowLiqAdd[lbl]=(finRowLiqAdd[lbl]||0)+(_evNL-_eval);
          finRowLiqAddBase[lbl]=(finRowLiqAddBase[lbl]||0)+(_evBaseNL-_evalBase);
        }
        finRowMapBase[lbl]=(finRowMapBase[lbl]||0)+_evalBase;
        // 一括投資の取得原価: basisがあればそれ、なければ初期評価額(bal) — 取崩しによる原価減少も反映
        const _stkBasisIn = secStkBasisInput(p,sid);
        let _stkPrincipal = _stkBasisIn>0 ? _stkBasisIn : bal;
        if(_matchSecStk){
          let _stkPrincReduction=0;
          for(const liq of _matchSecStk.liquidations){
            if(liq.year<=i) _stkPrincReduction += liq.costReduced;
          }
          _stkPrincipal = Math.max(0, Math.round((_stkPrincipal - _stkPrincReduction)*10)/10);
        }
        if(_matchSecStk&&_matchSecStk.drawPlan)_stkPrincipal=Math.round((_matchSecStk.drawPlan.costEnd[i]||0)*10)/10;
        const _gainS=Math.round((_eval-_stkPrincipal)*10)/10;
        finRowMap[lbl]=(finRowMap[lbl]||0)+_eval;
        // 内訳保存
        if(!R.finAssetBd[lbl])R.finAssetBd[lbl]={};
        if(!R.finAssetBd[lbl][i])R.finAssetBd[lbl][i]={items:[],total:0,principalTotal:0,gainTotal:0};
        R.finAssetBd[lbl][i].items.push({
          type:'stk', person:p, isNisa,
          principal:_stkPrincipal, evaluation:_eval, gain:_gainS,
          rate:rate*100, yrsHeld, investAge
        });
        R.finAssetBd[lbl][i].total+=_eval;
        R.finAssetBd[lbl][i].principalTotal+=_stkPrincipal;
        R.finAssetBd[lbl][i].gainTotal+=_gainS;
        finRowPerson[lbl]=finRowPerson[lbl]&&finRowPerson[lbl]!==p?'both':p;
      });
    });
    // 【債券】残高（利息受取型=元本のまま / 再投資型=複利成長。償還年以降は0＝償還金は収入へ）
    ['h','w'].forEach(p=>{
      const pAge=p==='h'?ha:wa;
      document.querySelectorAll(`[id^="sec-bond-bal-${p}-"]`).forEach(el=>{
        const sid=el.id.split('-').pop();
        if(!document.getElementById(`sec-bond-${p}-${sid}`)?.classList.contains('on'))return;
        const bal=fv(`sec-bond-bal-${p}-${sid}`)||0;if(bal<=0)return;
        const buyAge=iv(`sec-bond-age-${p}-${sid}`)||0;
        const rate=(fv(`sec-bond-rate-${p}-${sid}`)||0)/100;
        const matAge=iv(`sec-bond-mat-${p}-${sid}`)||0;
        if(matAge>0&&buyAge>0&&matAge<=buyAge)return; // 不正入力は無視
        if(buyAge>0&&pAge<buyAge)return;   // 未購入
        if(matAge>0&&pAge>=matAge)return;  // 償還年以降
        const isReinv=document.getElementById(`sec-bond-reinv-${p}-${sid}`)?.classList.contains('on');
        let val=bal;
        if(isReinv&&rate>0){
          const yrsHeld=buyAge>0?(pAge-buyAge):(i+1);
          val=Math.round(bal*Math.pow(1+rate,Math.max(0,yrsHeld)));
        }
        const lbl=secRowLabel(p,sid,'債券');
        finRowMap[lbl]=(finRowMap[lbl]||0)+val;
        finRowMapBase[lbl]=(finRowMapBase[lbl]||0)+val;
        if(!R.finAssetBd[lbl])R.finAssetBd[lbl]={};
        if(!R.finAssetBd[lbl][i])R.finAssetBd[lbl][i]={items:[],total:0,principalTotal:0,gainTotal:0};
        R.finAssetBd[lbl][i].items.push({type:'bond',person:p,isNisa:false,principal:bal,evaluation:val,gain:Math.round((val-bal)*10)/10,rate:rate*100});
        R.finAssetBd[lbl][i].total+=val;
        R.finAssetBd[lbl][i].principalTotal+=bal;
        R.finAssetBd[lbl][i].gainTotal+=Math.round((val-bal)*10)/10;
        finRowPerson[lbl]=finRowPerson[lbl]&&finRowPerson[lbl]!==p?'both':p;
      });
    });
    // 【DC・iDeCo運用残高】
    ['h','w'].forEach(p=>{
      const d=dcIdeco[p];
      const pAge=p==='h'?ha:wa;
      const pBaseAge=p==='h'?hAge:wAge;
      const totalMonthly=d.employer+d.matching; // DC合計月額
      const hasDC=totalMonthly>0||d.dcInitBal>0;
      const hasIdeco=d.idecoMonthly>0||d.idecoInitBal>0;
      if(!hasDC&&!hasIdeco)return;
      // 初期残高付き将来価値ヘルパー（野村シミュレーター準拠: 月利 r/12）
      // grow = initBal*(1+r/12)^(12*yrs),  contrib = monthly*((1+r/12)^(12*yrs)-1)/(r/12)
      const _fvWithInit=(initBal,monthly,rate,yrs)=>{
        const mr=rate/12;
        const cpd=mr>0?Math.pow(1+mr,12*yrs):1;
        const grow=initBal*cpd;
        const contrib=monthly>0?(mr>0?monthly*(cpd-1)/mr:monthly*12*yrs):0;
        return grow+contrib;
      };
      // 受取開始時点の総残高を計算（DC+iDeCo共通で使う）
      const yrsToReceive=d.receiveAge-pBaseAge;
      let _dcBalAtReceive=0, _idecoBalAtReceive=0;
      if(hasDC){
        const yrsContrib=Math.min(d.retAge-pBaseAge, yrsToReceive);
        const rate=d.dcRate;
        const balAtEnd=_fvWithInit(d.dcInitBal,totalMonthly,rate,yrsContrib);
        _dcBalAtReceive=balAtEnd*(rate>0?Math.pow(1+rate/12,12*Math.max(0,yrsToReceive-yrsContrib)):1);
      }
      if(hasIdeco){
        const yrsContrib=Math.min(d.retAge-pBaseAge, yrsToReceive);
        const rate=d.idecoRate;
        const balAtEnd=_fvWithInit(d.idecoInitBal,d.idecoMonthly,rate,yrsContrib);
        _idecoBalAtReceive=balAtEnd*(rate>0?Math.pow(1+rate/12,12*Math.max(0,yrsToReceive-yrsContrib)):1);
      }
      const _totalBalAtReceive=Math.round(_dcBalAtReceive+_idecoBalAtReceive);
      // DC残高（finRowMap表示用）
      if(hasDC){
        const lbl=`DC(${p==='h'?'ご主人様':'奥様'})`;
        const yrs=i+1;
        const _dcSeries = _dcSeriesCache[`dc-${p}`];
        let dcBal=0, dcBalBase=0;
        if(pAge<d.receiveAge){
          // 通常（base）計算
          if(pAge<d.retAge){
            dcBalBase=_fvWithInit(d.dcInitBal,totalMonthly,d.dcRate,yrs);
          }else{
            const yrsContrib=d.retAge-pBaseAge;
            const balAtRetire=_fvWithInit(d.dcInitBal,totalMonthly,d.dcRate,yrsContrib);
            const yrsAfter=yrs-yrsContrib;
            dcBalBase=balAtRetire*(d.dcRate>0?Math.pow(1+d.dcRate/12,12*Math.max(0,yrsAfter)):1);
          }
          // シナリオ適用版
          dcBal = _dcSeries ? (_dcSeries[i]||0) : dcBalBase;
        }else if(_totalBalAtReceive>0){
          const elapsed=pAge-d.receiveAge;
          const _ay=(function(){const mt=String(d.method||'').match(/(annuity|combo)(\d+)?/);return mt&&mt[2]?parseInt(mt[2]):20;})();
          const _isLump=d.method==='lump';
          const _isAnn=/^annuity/.test(d.method||'');
          if(_isLump) dcBal=0;
          else if(_isAnn) dcBal=Math.round(_dcBalAtReceive)*Math.max(0,_ay-elapsed)/_ay;
          else dcBal=Math.round(_dcBalAtReceive/2)*Math.max(0,_ay-elapsed)/_ay;
        }
        if(dcBal>0){
          const _dcFv=Math.round(dcBal);
          const _dcFvBase=Math.round(dcBalBase>0?dcBalBase:dcBal);
          finRowMap[lbl]=(finRowMap[lbl]||0)+_dcFv;
          finRowMapBase[lbl]=(finRowMapBase[lbl]||0)+_dcFvBase;
          finRowPerson[lbl]=p;
          // 内訳: 累計拠出額(月額×12×経過年、初期残高含む)
          const _yrs=i+1;
          const _contribYrs=Math.min(d.retAge-pBaseAge,_yrs);
          const _principal=Math.round((d.dcInitBal+totalMonthly*12*Math.max(0,_contribYrs))*10)/10;
          if(!R.finAssetBd[lbl])R.finAssetBd[lbl]={};
          R.finAssetBd[lbl][i]={
            items:[{type:'dc', person:p, isNisa:false, initBal:d.dcInitBal, monthly:totalMonthly, rate:d.dcRate*100, principal:_principal, evaluation:_dcFv, gain:Math.round((_dcFv-_principal)*10)/10, yrs:_yrs}],
            total:_dcFv, principalTotal:_principal, gainTotal:Math.round((_dcFv-_principal)*10)/10
          };
        }
      }
      // iDeCo残高（finRowMap表示用）
      if(hasIdeco){
        const lbl=`iDeCo(${p==='h'?'ご主人様':'奥様'})`;
        const yrs=i+1;
        const _idecoSeries = _idecoSeriesCache[`ideco-${p}`];
        let idecoBal=0, idecoBalBase=0;
        if(pAge<d.receiveAge){
          // 通常（base）計算
          if(pAge<d.retAge){
            idecoBalBase=_fvWithInit(d.idecoInitBal,d.idecoMonthly,d.idecoRate,yrs);
          }else{
            const yrsContrib=d.retAge-pBaseAge;
            const balAtRetire=_fvWithInit(d.idecoInitBal,d.idecoMonthly,d.idecoRate,yrsContrib);
            const yrsAfter=yrs-yrsContrib;
            idecoBalBase=balAtRetire*(d.idecoRate>0?Math.pow(1+d.idecoRate/12,12*Math.max(0,yrsAfter)):1);
          }
          // シナリオ適用版
          idecoBal = _idecoSeries ? (_idecoSeries[i]||0) : idecoBalBase;
        }else if(_totalBalAtReceive>0){
          const elapsed=pAge-d.receiveAge;
          const _ay=(function(){const mt=String(d.method||'').match(/(annuity|combo)(\d+)?/);return mt&&mt[2]?parseInt(mt[2]):20;})();
          const _isLump=d.method==='lump';
          const _isAnn=/^annuity/.test(d.method||'');
          if(_isLump) idecoBal=0;
          else if(_isAnn) idecoBal=Math.round(_idecoBalAtReceive)*Math.max(0,_ay-elapsed)/_ay;
          else idecoBal=Math.round(_idecoBalAtReceive/2)*Math.max(0,_ay-elapsed)/_ay;
        }
        if(idecoBal>0){
          const _idecoFv=Math.round(idecoBal);
          const _idecoFvBase=Math.round(idecoBalBase>0?idecoBalBase:idecoBal);
          finRowMap[lbl]=(finRowMap[lbl]||0)+_idecoFv;
          finRowMapBase[lbl]=(finRowMapBase[lbl]||0)+_idecoFvBase;
          finRowPerson[lbl]=p;
          const _yrs=i+1;
          const _contribYrs=Math.min(d.retAge-pBaseAge,_yrs);
          const _principal=Math.round((d.idecoInitBal+d.idecoMonthly*12*Math.max(0,_contribYrs))*10)/10;
          if(!R.finAssetBd[lbl])R.finAssetBd[lbl]={};
          R.finAssetBd[lbl][i]={
            items:[{type:'ideco', person:p, isNisa:false, initBal:d.idecoInitBal, monthly:d.idecoMonthly, rate:d.idecoRate*100, principal:_principal, evaluation:_idecoFv, gain:Math.round((_idecoFv-_principal)*10)/10, yrs:_yrs}],
            total:_idecoFv, principalTotal:_principal, gainTotal:Math.round((_idecoFv-_principal)*10)/10
          };
        }
      }
      // 一時金課税の簡略拠出期間（就労開始→退職）を勤続年数の代替として使用
      const dcKinzoku=Math.max(1, d.retAge - (p==='h'?pHStart:pWStart));
      // method から年金受給期間を抽出（annuity5/10/15, combo5/10/15 等、未指定は20年）
      const _parseAnnuityYears=(m)=>{const mt=String(m||'').match(/(annuity|combo)(\d+)?/);return mt&&mt[2]?parseInt(mt[2]):20;};
      const annuityYears=_parseAnnuityYears(d.method);
      const isLump=d.method==='lump';
      const isAnnuity=/^annuity/.test(d.method||'');
      const isCombo=/^combo/.test(d.method||'');
      // 死亡後は年金受取停止（遺族への一時金は別途イベント扱い）
      const _aliveForDC = (p==='h') ? (hDeathAge===0||ha<=hDeathAge) : (wDeathAge===0||wa<=wDeathAge);
      // DC受取計算（一時金は退職所得控除＋1/2課税で手取り化）
      if(pAge>=d.receiveAge&&Math.round(_dcBalAtReceive)>0){
        const dcBR=Math.round(_dcBalAtReceive);
        if(isLump){
          if(pAge===d.receiveAge&&_aliveForDC){
            const net=calcTaishokuNet(dcBR,dcKinzoku);
            if(p==='h')dcReceiptH+=net;else dcReceiptW+=net;
          }
        }else if(isAnnuity){
          const a=Math.round(dcBR/annuityYears);
          if(pAge<d.receiveAge+annuityYears&&_aliveForDC){if(p==='h')dcReceiptH+=a;else dcReceiptW+=a;}
        }else if(isCombo){
          const half=Math.round(dcBR/2);
          if(pAge===d.receiveAge&&_aliveForDC){
            const net=calcTaishokuNet(half,dcKinzoku);
            if(p==='h')dcReceiptH+=net;else dcReceiptW+=net;
          }
          const aH=Math.round(half/annuityYears);
          if(pAge<d.receiveAge+annuityYears&&_aliveForDC){if(p==='h')dcReceiptH+=aH;else dcReceiptW+=aH;}
        }
      }
      // iDeCo受取計算（一時金は退職所得控除＋1/2課税で手取り化）
      if(pAge>=d.receiveAge&&Math.round(_idecoBalAtReceive)>0){
        const iBR=Math.round(_idecoBalAtReceive);
        if(isLump){
          if(pAge===d.receiveAge&&_aliveForDC){
            const net=calcTaishokuNet(iBR,dcKinzoku);
            if(p==='h')idecoReceiptH+=net;else idecoReceiptW+=net;
          }
        }else if(isAnnuity){
          const a=Math.round(iBR/annuityYears);
          if(pAge<d.receiveAge+annuityYears&&_aliveForDC){if(p==='h')idecoReceiptH+=a;else idecoReceiptW+=a;}
        }else if(isCombo){
          const half=Math.round(iBR/2);
          if(pAge===d.receiveAge&&_aliveForDC){
            const net=calcTaishokuNet(half,dcKinzoku);
            if(p==='h')idecoReceiptH+=net;else idecoReceiptW+=net;
          }
          const aH=Math.round(half/annuityYears);
          if(pAge<d.receiveAge+annuityYears&&_aliveForDC){if(p==='h')idecoReceiptH+=aH;else idecoReceiptW+=aH;}
        }
      }
    });
    R.dcReceiptH.push(ri(dcReceiptH));R.dcReceiptW.push(ri(dcReceiptW));
    R.idecoReceiptH.push(ri(idecoReceiptH));R.idecoReceiptW.push(ri(idecoReceiptW));
    // DC/iDeCo受取をincTに加算
    const dcIdecoReceiptTotal=dcReceiptH+dcReceiptW+idecoReceiptH+idecoReceiptW;
    if(dcIdecoReceiptTotal>0){R.incT[i]+=ri(dcIdecoReceiptTotal);R.bal[i]+=ri(dcIdecoReceiptTotal);sav+=ri(dcIdecoReceiptTotal);R.sav[i]=ri(sav);}
    // ─── 財形貯蓄（その他金融資産扱い・利回り0%固定） ───
    ['h','w'].forEach(p=>{
      const pAge=p==='h'?ha:wa;
      const pBaseAge=p==='h'?hAge:wAge;
      const pRetAge=p==='h'?(iv('retire-age')||60):(iv('w-retire-age')||60);
      const zbal=fv(`zaikei-${p}-bal`)||0;
      const zm=fv(`zaikei-${p}-monthly`)||0;
      const ze=_zkEndOf(p);
      const zr=_zkRedeemOf(p);
      if(zbal<=0&&zm<=0)return;
      const _zEnd=ze>0?ze:pRetAge;
      const _zRedeemAge=zr>0?zr:_zEnd;
      const _zStopContribAge=Math.min(_zEnd,_zRedeemAge);
      // 拠出は積立終了 or 解約年齢のどちらか早い方まで
      const _zContribYrs=Math.min(i+1,Math.max(0,_zStopContribAge-pBaseAge));
      // 解約年齢に到達したらその年から残高を0に（一括解約済みの扱い）
      const _zRedeemed=pAge>=_zRedeemAge;
      // 自動取崩しによる減額（財形は利回り0%なので取崩し額をそのまま差し引く）
      let _zLiqRed=0;
      const _zSec=_secStateMap.get(`zaikei|${p}|zk`);
      if(_zSec){for(const liq of _zSec.liquidations){if(liq.year<=i)_zLiqRed+=liq.gross;}}
      const zVal=_zRedeemed?0:Math.max(0,Math.round(zbal+zm*12*_zContribYrs-_zLiqRed));
      const _pLblZ=p==='h'?'ご主人様':'奥様';
      const lblZ=`財形貯蓄(${_pLblZ})`;
      const _zNL=(_zRedeemed?0:Math.round(zbal+zm*12*_zContribYrs))-zVal;   // 自動取崩しで引いた額
      finRowLiqAdd[lblZ]=(finRowLiqAdd[lblZ]||0)+_zNL;
      finRowLiqAddBase[lblZ]=(finRowLiqAddBase[lblZ]||0)+_zNL;
      finRowMap[lblZ]=(finRowMap[lblZ]||0)+zVal;
      finRowMapBase[lblZ]=(finRowMapBase[lblZ]||0)+zVal;
      finRowPerson[lblZ]=p;
      if(!R.finAssetBd[lblZ])R.finAssetBd[lblZ]={};
      if(!R.finAssetBd[lblZ][i])R.finAssetBd[lblZ][i]={items:[],total:0,principalTotal:0,gainTotal:0};
      R.finAssetBd[lblZ][i].items.push({
        type:'zaikei', person:p, isNisa:false,
        initBal:zbal, monthly:zm, rate:0,
        principal:zVal, evaluation:zVal, gain:0,
        yrs:i+1, endAge:_zEnd, redeemAge:_zRedeemAge
      });
      R.finAssetBd[lblZ][i].total+=zVal;
      R.finAssetBd[lblZ][i].principalTotal+=zVal;
    });
    // 【積立保険】はその他金融資産行から除外（推計精度が低いため）
    // finAssetRowsに追記（毎年動的にキーを管理）
    Object.keys(finRowMap).forEach(k=>{
      if(!_finAssetLblMap.has(k)){
        // 新しいキーが出てきたら過去分を0で埋めて追加
        const newFinRow={lbl:k,vals:new Array(i).fill(0),baseVals:new Array(i).fill(0),person:finRowPerson[k]||'both'};
        R.finAssetRows.push(newFinRow);
        _finAssetLblMap.set(k,newFinRow);
      }
    });
    R.finAssetRows.forEach(row=>{
      row.vals.push(ri(finRowMap[row.lbl]||0));
      if(!row.baseVals)row.baseVals=new Array(row.vals.length-1).fill(0);
      row.baseVals.push(ri(finRowMapBase[row.lbl]||0));
      // 自動取崩しを引く前（万が一CFの土台用）
      if(!row.nlVals)row.nlVals=new Array(row.vals.length-1).fill(0);
      row.nlVals.push(ri((finRowMap[row.lbl]||0)+(finRowLiqAdd[row.lbl]||0)));
      if(!row.nlBaseVals)row.nlBaseVals=new Array(row.vals.length-1).fill(0);
      row.nlBaseVals.push(ri((finRowMapBase[row.lbl]||0)+(finRowLiqAddBase[row.lbl]||0)));
    });
    const finAssetVal=Object.values(finRowMap).reduce((a,b)=>a+b,0);
    R.finAsset.push(ri(finAssetVal));
    (R.finAssetNL=R.finAssetNL||[]).push(ri(finAssetVal+Object.values(finRowLiqAdd).reduce((a,b)=>a+b,0)));
    (R.finAssetBaseNL=R.finAssetBaseNL||[]).push(ri(Object.values(finRowMapBase).reduce((a,b)=>a+b,0)+Object.values(finRowLiqAddBase).reduce((a,b)=>a+b,0)));
    R.totalAsset.push(R.sav[i]+ri(finAssetVal));// 預貯金残高＋その他金融資産
    // 下落シナリオなしの通常計算版（グラフ比較線用）
    const finAssetValBase=Object.values(finRowMapBase).reduce((a,b)=>a+b,0);
    R.finAssetBase.push(ri(finAssetValBase));
    R.totalAssetBase.push(R.sav[i]+ri(finAssetValBase));
    let lb=0,_lbH=0,_lbW=0;
    // ★ 繰上返済スケジュールがあれば逐次計算の年末残高を使用
    if(_useSwapLoan){
      // ★ v665: 買い替え後は新ローンの年末残高（以前は売ったはずの旧ローンの残高が出続けていた）
      const _yo=ha-_activeSwap.age;
      const _nb=(a,y,r)=>(a>0&&y>0&&_yo<y)?lbal(a,y,r,_yo+1):0;
      if(_activeSwap.loanMode==='pair'){
        _lbH=ri(_nb(_activeSwap.loanAmtH,_activeSwap.loanYrsH,_activeSwap.loanRateH));
        _lbW=ri(_nb(_activeSwap.loanAmtW,_activeSwap.loanYrsW,_activeSwap.loanRateW));
        lb=_lbH+_lbW;
      }else{
        lb=ri(_nb(_activeSwap.loanAmt,_activeSwap.loanYrs,_activeSwap.loanRate));
        if(pairLoanMode)_lbH=lb; // ペア表示の表ではご主人様の行に載せる
      }
    }else if(_flatPair){
      if(active){
        _lbH=_fhAmt>0?ri(_ppH?(_ppBal(_ppH,_fhAmt,lcYr+1)||0):(lcYr<_fhYrs?(_fhType==='equal_payment'?lbal(_fhAmt,_fhYrs,effRate(lcYr,_flatRates),lcYr+1):lbal_gankin(_fhAmt,_fhYrs,lcYr+1)):0)):0;
        _lbW=_fwAmt>0?ri(_ppW?(_ppBal(_ppW,_fwAmt,lcYr+1)||0):(lcYr<_fwYrs?(_fwType==='equal_payment'?lbal(_fwAmt,_fwYrs,effRate(lcYr,_flatRates),lcYr+1):lbal_gankin(_fwAmt,_fwYrs,lcYr+1)):0)):0;
      }else{_lbH=ri(_fhAmt);_lbW=ri(_fwAmt);}
      lb=ri(Math.max(0,_lbH+_lbW));
    }else if(pairLoanMode){
      if(active){
        _lbH=ri(_ppH?(_ppBal(_ppH,lhAmt,lcYr+1)||0):(lhAmt>0&&lcYr<lhYrs?lbal(lhAmt,lhYrs,effRate(lcYr,ratesH),lcYr+1):0));
        _lbW=ri(_ppW?(_ppBal(_ppW,lwAmt,lcYr+1)||0):(lwAmt>0&&lcYr<lwYrs?lbal(lwAmt,lwYrs,effRate(lcYr,ratesW),lcYr+1):0));
      }else{_lbH=ri(lhAmt);_lbW=ri(lwAmt);}
      lb=ri(Math.max(0,_lbH+_lbW));
    }else{
      lb=ri(active?Math.max(0,_ppS?(_ppBal(_ppS,loanAmt,lcYr+1)||0):(eLoanType==='equal_payment'?lbal(loanAmt,eLoanYrs,effRate(lcYr,eRates),lcYr+1):lbal_gankin(loanAmt,eLoanYrs,lcYr+1))):loanAmt);
    }
    R.lBal.push(lb);R.lBalH.push(_lbH);R.lBalW.push(_lbW);

    // ─── イベント文字列 ───
    let evH='';
    if(hDeathAge>0&&ha===hDeathAge)evH='ご主人ご逝去';
    else if(hDeathAge>0&&ha>hDeathAge)evH='';
    else if(i===delivery&&delivery>0)evH='引き渡し';
    else if(ha===retAge)evH='退職';
    else if(ha===retPayAge&&retPayAge!==retAge)evH='退職金受取';
    else if(ha===pHReceive)evH='年金開始';
    // 収入段階の産休・育休（他イベントがない年のみ表示）
    if(!evH&&!(hDeathAge>0&&ha>hDeathAge)){
      const sl=_hStepLeaves.find(s=>ha===s.fromAge);
      if(sl)evH=sl.leaveType;
    }
    R.evH.push(evH);
    // 育休期間フラグ（ご主人様）
    R.mlH.push(_hStepLeaves.some(s=>s.isMatLeave&&ha>=s.fromAge&&ha<=s.toAge));

    let evW='';
    const wLeave=leaves.find(l=>wa===l.startAge);
    const wLeaveEnd=leaves.find(l=>wa===l.endAge);
    if(wLeave){const lm={maternity:'産休',parental:'育休',reduced:'時短'};evW=lm[wLeave.type]+'開始';}
    else if(wLeaveEnd)evW='職場復帰';
    else if(wa===wRetAge)evW='退職';
    else if(wa===pWReceive)evW='年金開始';
    if(wDeathAge>0&&wa===wDeathAge)evW='奥様ご逝去';
    else if(wDeathAge>0&&wa>wDeathAge)evW='';
    // 収入段階の産休・育休（他イベントがない年のみ表示）
    if(!evW&&!(wDeathAge>0&&wa>wDeathAge)){
      const sl=_wStepLeaves.find(s=>wa===s.fromAge);
      if(sl)evW=sl.leaveType;
    }
    R.evW.push(evW);
    // 育休期間フラグ（奥様）
    R.mlW.push(_wStepLeaves.some(s=>s.isMatLeave&&wa>=s.fromAge&&wa<=s.toAge));

    children.forEach((c,ci)=>{
      const ca=c.age+i;
      const cid=ci+1;
      const hoikuStartAge=(x=>isNaN(x)?1:x)(parseInt(document.getElementById(`hoiku-start-${cid}`)?.value));
      const hoikuType=_v(`hoiku-type-${cid}`)||'hoikuen';
      const hoikuLabel=hoikuType==='youchien'?'幼稚園入園':'保育園入園';
      let ev='';
      if(ca===0)ev='誕生';
      else if(ca>=hoikuStartAge&&ca<=6)ev=ca===hoikuStartAge?hoikuLabel:'';
      else if(ca>=7&&ca<=12)ev=ca===7?'小学入学':'';
      else if(ca>=13&&ca<=15)ev=ca===13?'中学入学':'';
      else if(ca>=16&&ca<=18)ev=ca===16?'高校入学':'';
      else if(ca>=19){
        const un2=_v(`cu-${cid}`)||'plit_h';
        const ul2=(EDU.univ[un2]||[]).length;
        const gPath=_v(`cgrad-path-${cid}`)||'none';
        const gCourse=_v(`cgrad-course-${cid}`)||'psci_h';
        let mLen2=0,dLen2=0,medLen2=0;
        if(gPath==='master'){mLen2=(EDU.grad?.master?.[gCourse]||[]).length;}
        else if(gPath==='both'){mLen2=(EDU.grad?.master?.[gCourse]||[]).length;dLen2=(EDU.grad?.doctor?.[gCourse]||[]).length;}
        else if(gPath==='doctor'){dLen2=(EDU.grad?.doctor?.[gCourse]||[]).length;}
        else if(gPath==='med'){const _mc=['nat_h','nat_b','med_h','med_b'].includes(gCourse)?gCourse:'med_h';medLen2=(EDU.grad?.medical?.[_mc]||[]).length;}
        if(ul2>0 && ca<19+ul2) ev=ca===19?(un2.startsWith('senmon')?'専門入学':'大学入学'):'';
        else if(mLen2>0 && ca===19+ul2) ev='修士入学';
        else if(dLen2>0 && ca===19+ul2+mLen2) ev='博士入学';
        else if(medLen2>0 && ca===19+ul2) ev='医歯博士入学';
      }
      R.evC[ci].push(ev);
    });
  }

  // ─── cfOverrides後処理: サブ行上書きを合計・収支・残高に反映 ───
  if(Object.keys(cfOverrides).length>0||cfCustomRows.length>0){
    // ★ autoLiq (自動資産取崩し) と autoLiqTax (譲渡益課税) を含めないと、
    //   手動編集発生時に年間収支から自動取崩し分が消えて計算ズレが発生
    const incKeys=['hInc','wInc','dcTaxSavingH','dcTaxSavingW','otherInc','insMat','rPay','wRPay','pTotalH','pTotalW','scholarship','teate','lCtrl','dcReceiptH','dcReceiptW','idecoReceiptH','idecoReceiptW','zaikeiRedeem','swapSell','autoLiq'];
    const expKeys=['lc','secInvest','secBuy','insMonthly','insLumpExp','rent','moveInCost','lRep','rep','ptx','furn','senyu','prk','carTotal','wedding','ext','dcMatchExpH','dcMatchExpW','idecoExpH','idecoExpW','zaikeiExp','chidai','kaitai','swapTax','swapPayoff','swapBuy','housePurchase','prepayExp','autoLiqTax'];
    [...incKeys,...expKeys].forEach(key=>{
      if(!cfOverrides[key])return;
      Object.entries(cfOverrides[key]).forEach(([col,val])=>{
        const c2=parseInt(col);
        if(R[key]&&c2<R[key].length)R[key][c2]=val;
      });
    });
    // ★ バグ修正: 個別表示行（ペア返済 lRepH/lRepW・車所有者別 carTotalH/W/S/None）の
    //   セル上書きも R 配列へ反映する。Excel出力は R をそのまま読むため、ここに無いと
    //   「画面は編集値・Excelは元の値」の不一致になっていた。
    //   ※expKeys には入れない（lRep/carTotal が既にあり合計が二重計上になるため）
    ['lRepH','lRepW','carTotalH','carTotalW','carTotalS','carTotalNone','prepayExpH','prepayExpW'].forEach(key=>{
      if(!cfOverrides[key])return;
      Object.entries(cfOverrides[key]).forEach(([col,val])=>{
        const c2=parseInt(col);
        if(R[key]&&c2<R[key].length)R[key][c2]=val;
      });
    });
    // ペア返済の上書き → 合計行 lRep を再構成（支出合計にも編集が効くように）
    if((cfOverrides['lRepH']||cfOverrides['lRepW'])&&R.lRepH&&R.lRepW&&R.lRep){
      for(let i=0;i<R.lRep.length;i++)R.lRep[i]=ri(R.lRepH[i]||0)+ri(R.lRepW[i]||0);
      if(cfOverrides['lRep'])Object.entries(cfOverrides['lRep']).forEach(([col,val])=>{
        const c2=parseInt(col);if(c2<R.lRep.length)R.lRep[c2]=val;
      });
    }
    children.forEach((_ch,ci)=>{
      const key='edu'+ci;
      if(!cfOverrides[key])return;
      Object.entries(cfOverrides[key]).forEach(([col,val])=>{
        const c2=parseInt(col);
        if(R.edu[ci]&&c2<R.edu[ci].length)R.edu[ci][c2]=val;
      });
    });
    if(R.secRedeemRows){
      R.secRedeemRows.forEach(row=>{
        if(!cfOverrides[row.key])return;
        Object.entries(cfOverrides[row.key]).forEach(([col,val])=>{row.vals[parseInt(col)]=val;});
      });
    }
    if(R.bondIntRows){
      R.bondIntRows.forEach(row=>{
        if(!cfOverrides[row.key])return;
        Object.entries(cfOverrides[row.key]).forEach(([col,val])=>{row.vals[parseInt(col)]=val;});
      });
    }
    if(R.secDrawRows){
      R.secDrawRows.forEach(row=>{
        if(!cfOverrides[row.key])return;
        Object.entries(cfOverrides[row.key]).forEach(([col,val])=>{row.vals[parseInt(col)]=val;});
      });
    }
    // 車両費の個別行（複数台）への上書きを反映（表示用。carRowsは将来車のみのため
    // ここからcarTotalを再集計しない ★旧コードは carRows のみで再集計→現有車の費用が
    // 合算から抜け落ちる潜在バグだったため撤去）
    if(R.carRows&&R.carRows.length>0){
      R.carRows.forEach(row=>{
        if(!cfOverrides[row.key])return;
        Object.entries(cfOverrides[row.key]).forEach(([col,val])=>{row.vals[parseInt(col)]=val;});
      });
    }
    // 所有者別の車両費行（ご主人様/奥様/共用/未設定）への上書き → carTotal を4行の合計で再構成
    {
      const _cbKeys=['carTotalH','carTotalW','carTotalS','carTotalNone'];
      if(_cbKeys.some(k=>cfOverrides[k])){
        for(let i=0;i<R.carTotal.length;i++){
          let sum=0;
          _cbKeys.forEach(k=>{
            const ov=cfOverrides[k]?.[i];
            sum+=ri(ov!==undefined?ov:(R[k]?.[i]||0));
          });
          R.carTotal[i]=sum;
        }
      }
    }
    // ★ バグ修正(v530): 車両費アグリゲート行(carTotal)を直接編集した場合、上の carRows 再集計で
    //   上書きが消えてしまうため、直接上書きを最後に再適用して優先させる。
    if(cfOverrides['carTotal']){
      Object.entries(cfOverrides['carTotal']).forEach(([col,val])=>{
        const c2=parseInt(col); if(R.carTotal&&c2<R.carTotal.length)R.carTotal[c2]=val;
      });
    }
    // ★ バグ修正(v530): 積立投資/保険料/一時払い保険/財形 などの「個別行」を直接編集しても
    //   合計(支出合計・収入合計)に反映されなかった。各個別行の上書きを vals に反映し、
    //   対応するアグリゲート(R.secInvest 等)を再集計して incT/expT に確実に効かせる。
    const _aggRowFix=(rowsArr, aggArr)=>{
      if(!rowsArr||!rowsArr.length||!aggArr)return;
      let hasOvr=false;
      rowsArr.forEach(row=>{
        if(cfOverrides[row.key]){
          Object.entries(cfOverrides[row.key]).forEach(([col,val])=>{row.vals[parseInt(col)]=val;});
          hasOvr=true;
        }
      });
      if(hasOvr){
        for(let i=0;i<aggArr.length;i++){
          let s=0; rowsArr.forEach(row=>s+=ri(row.vals[i]||0)); aggArr[i]=s;
        }
      }
    };
    _aggRowFix(R.secInvestRows, R.secInvest);     // 積立投資/NISA
    _aggRowFix(R.insMonthlyRows, R.insMonthly);   // 保険料（積立）
    _aggRowFix(R.insLumpExpRows, R.insLumpExp);   // 一時払い保険
    _aggRowFix(R.zaikeiRows, R.zaikeiExp);        // 財形積立（支出）
    _aggRowFix(R.zaikeiRedeemRows, R.zaikeiRedeem); // 財形解約（収入）
    // ★ バグ修正: セル上書き・カスタム行はこの後処理で初めて収支合計へ反映されるが、
    //   自動取崩し額は初回計算（上書き前の収支）で決めたまま凍結されていた。
    //   そのため「上書きで増えた不足」が取り崩されず、預貯金が資産を残したまま
    //   マイナス固定になっていた（例: 年71万円の上書き支出→毎年▲71のまま）。
    //   → 上書き後の本当の収支で、取崩しを年ごとに最初から決め直す。
    //   （収入合計/支出合計セルを直接上書きした年だけは、その数字を尊重して決め直さない）
    const _reLiq = _autoLiqEnabled;
    const _oldLiqsBk = new Map();
    if(_reLiq){
      securityState.forEach(s=>{_oldLiqsBk.set(s, s.liquidations.slice()); s.liquidations.length=0;});
    }
    const _incKeysNoLiq = incKeys.filter(k=>k!=='autoLiq');
    const _expKeysNoLiq = expKeys.filter(k=>k!=='autoLiqTax');
    let newSav=initSav;
    for(let i=0;i<R.incT.length;i++){
      const _incPinned = cfOverrides['incT']?.[i]!==undefined;
      const _expPinned = cfOverrides['expT']?.[i]!==undefined;
      if(_reLiq && !_incPinned && !_expPinned){
        // 取崩し抜きの本当の収支を集計
        let tInc=_incKeysNoLiq.reduce((s,k)=>s+(R[k]?.[i]||0),0);
        if(R.secRedeemRows)R.secRedeemRows.forEach(row=>tInc+=(row.vals[i]||0));
        if(R.bondIntRows)R.bondIntRows.forEach(row=>tInc+=(row.vals[i]||0));
        if(R.secDrawRows)R.secDrawRows.forEach(row=>tInc+=(row.vals[i]||0));
        cfCustomRows.filter(r=>r.type==='inc').forEach(r=>{tInc+=(cfOverrides[r.id]?.[i]||0);});
        let tExp=_expKeysNoLiq.reduce((s,k)=>s+(R[k]?.[i]||0),0);
        children.forEach((_ch,ci)=>tExp+=(R.edu[ci]?.[i]||0));
        cfCustomRows.filter(r=>r.type==='exp').forEach(r=>{tExp+=(cfOverrides[r.id]?.[i]||0);});
        // 不足判定（DC/iDeCo受取は実額が tInc に含まれるため先回り推定は不要）
        const _tentSav2 = newSav + tInc - tExp;
        let _g2=0,_t2=0,_byLbl2={};
        if(_tentSav2 < -0.5){
          const _liq2=_autoLiquidate(-_tentSav2, i);
          _g2=_liq2.gross; _t2=_liq2.tax; _byLbl2=_liq2.byLbl;
        }
        R.autoLiq[i]=ri(_g2); R.autoLiqTax[i]=ri(_t2); R.autoLiqDetails[i]=_byLbl2;
        R.incT[i]=ri(tInc+_g2); R.expT[i]=ri(tExp+_t2);
      }else{
        // 合計セルが直接上書きされた年（または取崩しOFF）: 従来どおりの再集計
        if(_reLiq){
          // この年の初回計算の取崩し履歴を復元（以降の年の資産残高計算を保つ）
          securityState.forEach(s=>{(_oldLiqsBk.get(s)||[]).forEach(q=>{if(q.year===i)s.liquidations.push(q);});});
        }
        if(_incPinned){R.incT[i]=cfOverrides['incT'][i];}
        else{let t=incKeys.reduce((s,k)=>s+(R[k]?.[i]||0),0);if(R.secRedeemRows)R.secRedeemRows.forEach(row=>t+=(row.vals[i]||0));if(R.bondIntRows)R.bondIntRows.forEach(row=>t+=(row.vals[i]||0));if(R.secDrawRows)R.secDrawRows.forEach(row=>t+=(row.vals[i]||0));cfCustomRows.filter(r=>r.type==='inc').forEach(r=>{t+=(cfOverrides[r.id]?.[i]||0);});R.incT[i]=t;}
        if(_expPinned){R.expT[i]=cfOverrides['expT'][i];}
        else{let t=expKeys.reduce((s,k)=>s+(R[k]?.[i]||0),0);children.forEach((_ch,ci)=>t+=(R.edu[ci]?.[i]||0));cfCustomRows.filter(r=>r.type==='exp').forEach(r=>{t+=(cfOverrides[r.id]?.[i]||0);});R.expT[i]=t;}
      }
      R.bal[i]=R.incT[i]-R.expT[i];
      // ★ 初回計算と同じ順序でsavを更新（snap処理を再現）：
      //   1) bal（DC受取を除く）を加算
      //   2) snap判定（±2万円以内かつ自動取崩し中なら0にスナップ）
      //   3) savExtra（財形）を加算
      //   4) DC受取（dcReceiptH/W + idecoReceiptH/W）を加算
      const _dcContrib = (R.dcReceiptH?.[i]||0) + (R.dcReceiptW?.[i]||0)
                       + (R.idecoReceiptH?.[i]||0) + (R.idecoReceiptW?.[i]||0);
      const _balNoDc = R.bal[i] - _dcContrib;
      newSav += _balNoDc;
      // snap判定（初回計算と同条件）
      const _autoLiqG_i = R.autoLiq?.[i] || 0;
      const _prevSavForSnap = i>0 ? R.sav[i-1] : initSav;
      const _wasNearZeroR = i>0 && Math.abs(_prevSavForSnap) <= 1;
      if((_autoLiqG_i > 0 || _wasNearZeroR) && newSav > -2 && newSav < 2 && _autoLiqEnabled){
        newSav = 0;
      }
      newSav += (R.savExtra[i]||0);
      newSav += _dcContrib;
      R.sav[i]=ri(newSav);
      R.totalAsset[i]=R.sav[i]+ri(R.finAsset[i]||0);
    }
    // 取崩しを決め直した分、その他金融資産の残高表示も差し引き直す
    // （各証券の「複利成長込みの減額」を旧→新で差し替える）
    if(_reLiq){
      const _redSum=(list,rate,j)=>{let x=0;for(const q of list){if(q.year<=j)x+=q.gross*Math.pow(1+rate,j-q.year);}return x;};
      securityState.forEach(s=>{
        const oldL=_oldLiqsBk.get(s)||[];
        if(oldL.length===0&&s.liquidations.length===0)return;
        const row=R.finAssetRows?R.finAssetRows.find(r=>r.lbl===s.lbl):null;
        for(let j=0;j<R.finAsset.length;j++){
          const d=_redSum(s.liquidations,s.rate,j)-_redSum(oldL,s.rate,j);
          if(Math.abs(d)<0.5)continue;
          if(row){
            row.vals[j]=Math.max(0,ri((row.vals[j]||0)-d));
            if(row.baseVals)row.baseVals[j]=Math.max(0,ri((row.baseVals[j]||0)-d));
          }
          R.finAsset[j]=Math.max(0,ri((R.finAsset[j]||0)-d));
          if(R.finAssetBase)R.finAssetBase[j]=Math.max(0,ri((R.finAssetBase[j]||0)-d));
        }
      });
      for(let j=0;j<R.totalAsset.length;j++){
        R.totalAsset[j]=R.sav[j]+ri(R.finAsset[j]||0);
        if(R.totalAssetBase)R.totalAssetBase[j]=R.sav[j]+ri(R.finAssetBase?.[j]||0);
      }
    }
  }

  // 遺族年金ボックス表示/非表示＋自動値スパン更新
  const survHBox=document.getElementById('surv-h-box');
  const survWBox=document.getElementById('surv-w-box');
  if(survHBox)survHBox.style.display=hDeathAge>0?'':'none';
  if(survWBox)survWBox.style.display=wDeathAge>0?'':'none';
  const survHSpan=document.getElementById('surv-h-auto-val');
  if(survHSpan&&hDeathAge>0){
    const i0=hDeathAge-hAge+1;
    const wa0=wAge+i0;
    const wAgeAtDeath0=wAge+(hDeathAge-hAge);
    let childUnder18=0;
    children.forEach(c=>{const ca=c.age+i0;if(ca>=0&&ca<=18)childUnder18++;});
    const kiso0=calcKiso(childUnder18);
    const hadChildren0=children.some(c=>c.age+(hDeathAge-hAge)<=18);
    const _wKE0=wAgeAtKisoEnd(children.map(c=>c.age+(hDeathAge-hAge)), wAgeAtDeath0);
    const routeA0=wAgeAtDeath0>=40;const routeB0=hadChildren0&&_wKE0!==null&&_wKE0>=40;
    // 中高齢寡婦加算は定数CHUKOREI_KAFUを参照（旧: 61.43のハードコードで定数と不一致だった）。改正後モードでは廃止
    const chukorei0=(!_izokuR2028&&kiso0===0&&wa0>=40&&wa0<65&&(routeA0||routeB0))?ri(CHUKOREI_KAFU):0;
    // 5年有期の対象（現行: 30歳未満・子なし妻 / 改正後: 死亡時60歳未満・子なし配偶者、×1.3加算）
    const noChild0=!hadChildren0;
    const is5yr=_izokuR2028?(noChild0&&wAgeAtDeath0<60):(noChild0&&wAgeAtDeath0<30);
    const bairitsu0=(_izokuR2028&&is5yr)?YUKI_KASAN_BAIRITSU:1;
    let autoH;
    if(wa0>=pWReceive){
      autoH=survKosei65(koseiH,koseiW,bairitsu0)+kiso0+chukorei0;
    }else{
      autoH=ri(koseiH*0.75*bairitsu0)+kiso0+chukorei0;
    }
    survHSpan.textContent=autoH.toLocaleString()+(is5yr?' (5年有期)':'');
  }
  const survWSpan=document.getElementById('surv-w-auto-val');
  if(survWSpan&&wDeathAge>0){
    const i0=wDeathAge-wAge+1;
    const ha0=hAge+i0;
    let childUnder18=0;
    children.forEach(c=>{const ca=c.age+i0;if(ca>=0&&ca<=18)childUnder18++;});
    const kiso0=calcKiso(childUnder18);
    const hIncome0=getIncomeAtAge(hSteps,ha0);
    let autoW;
    const hAgeAtWDeath=hAge+(wDeathAge-wAge); // 妻死亡時のご主人の年齢
    const hadChildAtWDeath=children.some(c=>c.age+(wDeathAge-wAge)<=18);
    let is5yrW=false, noRightW=false;
    if(_izokuR2028){
      // 改正後: 男女差解消。子なし・死亡時60歳未満は5年有期×1.3、それ以外は終身
      is5yrW=!hadChildAtWDeath&&hAgeAtWDeath<60;
      const bairitsuW=is5yrW?YUKI_KASAN_BAIRITSU:1;
      autoW=ha0>=pHReceive?survKosei65(koseiW,koseiH,bairitsuW)+kiso0:ri(koseiW*0.75*bairitsuW)+kiso0;
    }else if(childUnder18>0){
      autoW=ha0>=pHReceive?survKosei65(koseiW,koseiH)+kiso0:ri(koseiW*0.75)+kiso0;
    }else if(hAgeAtWDeath>=55){
      // 死亡時に55歳以上→受給権あり（子がいても、子が18歳を過ぎた後は55歳未満なら受給権なし）
      const hInc0=getIncomeAtAge(hSteps,ha0);
      if(ha0>=60&&hInc0<850){
        autoW=ha0>=pHReceive?survKosei65(koseiW,koseiH):ri(koseiW*0.75);
      }else{autoW=0;}
    }else{
      autoW=0; // 死亡時55歳未満・子なし→受給権なし
    }
    if(!_izokuR2028)noRightW=hAgeAtWDeath<55&&childUnder18===0;
    survWSpan.textContent=autoW.toLocaleString()+(noRightW?' (受給権なし)':is5yrW?' (5年有期)':'');
  }

  // ★ 取り崩しが起きたら積立を止める（積立ごとに「止める」を選んだもの）
  //   最初に預貯金が足りなくなった年（自動取崩し or 預貯金マイナス。セル上書き後の最終結果で判定）から、
  //   その積立をずっと止める。1回目の計算で年を見つけ、止める年齢を決めて全体をもう一度計算する
  //   （止めてもその前の年は変わらないので、もう一度で確定する）
  if(!_secStopOv){
    const _yS=R.yr.findIndex((_,i)=>(R.autoLiq[i]||0)>0.5||(R.sav[i]||0)<-0.5);
    const _ov={};
    if(_yS>=0){
      securityState.forEach(s=>{
        if(s.type!=='accum'||!s.stopOnShort)return;
        const row=(R.secInvestRows||[]).find(r=>r.key===`secInv-${s.p}-${s.sid}`);
        if(!row||!((row.vals[_yS]||0)>0))return;
        _ov[`${s.p}|${s.sid}`]=(s.p==='h'?hAge:wAge)+_yS-1;
      });
    }
    window._secStopInfo={};
    Object.keys(_ov).forEach(k=>{window._secStopInfo[k]={age:_ov[k]+1,year:cYear+_yS};});
    if(Object.keys(_ov).length){
      render._stopOv=_ov;
      try{ return render(); } finally { render._stopOv=null; }
    }
  }
  window._secStopEnd=_secStopOv||{};   // 通常CFで止めた積立の最後に積み立てる年齢
  // 万が一CFの土台として計算だけするとき（calcNormalWithStops）は、表示・カードには触らない
  if(render._calcOnly){ window.lastR=R; window.lastDisp=disp; window.lastCYear=cYear; return; }
  if(typeof updateSecStopChips==='function'){try{updateSecStopChips();}catch(e){}}

  // Excel出力用にグローバル保存
  if(typeof updateBonusUI==='function'){try{updateBonusUI();}catch(e){}} // ③収入ボーナス欄の未入力表示・見込み額
  window.lastR=R; window.lastDisp=disp; window.lastCYear=cYear; window._purchaseInitSav=initSav;
  if(rTab==='cf')renderTable(R,totalYrs,disp,cLbls,cYear,effLoanAmt,isM,hAge,retAge,children,delivery);
  else if(rTab==='graph')renderGraphs(R,disp,isM,totalYrs,hAge);
  else if((rTab==='mg-h'||rTab==='mg-w')&&window._mgStore){
    const key=rTab==='mg-h'?'h':'w';
    if(window._mgStore[key]){$('right-body').innerHTML=window._mgStore[key];}
    else{renderTable(R,totalYrs,disp,cLbls,cYear,effLoanAmt,isM,hAge,retAge,children,delivery);rTab='cf';$('rt-cf')?.classList.add('on');}
  }else renderTable(R,totalYrs,disp,cLbls,cYear,effLoanAmt,isM,hAge,retAge,children,delivery);
}

// 万が一CF用：積立をやめる年齢を指定して通常CFを「計算だけ」する（表・window.lastR などは元に戻す）
// ov = {`${p}|${sid}`: 最後に積み立てる年齢}。{} なら「取崩し発生で積立をやめる」も働かせない
function calcNormalWithStops(ov){
  const keep={R:window.lastR,D:window.lastDisp,C:window.lastCYear,P:window._purchaseInitSav,I:window._secStopInfo,E:window._secStopEnd};
  const prevOv=render._stopOv, prevCO=render._calcOnly;
  render._stopOv=ov||{}; render._calcOnly=true;
  try{ render(); return window.lastR; }
  finally{
    render._stopOv=prevOv; render._calcOnly=prevCO;
    window.lastR=keep.R; window.lastDisp=keep.D; window.lastCYear=keep.C; window._purchaseInitSav=keep.P;
    window._secStopInfo=keep.I; window._secStopEnd=keep.E;
  }
}
