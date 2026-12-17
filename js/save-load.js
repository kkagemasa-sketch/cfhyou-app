// save-load.js — データ保存・復元・IndexedDB・JSON入出力

// ===== JSON書き出し・読み込み（完全対応版） =====
async function exportJSON(){
  const rawNm = _v('client-name') || 'CF表データ';
  const nm = rawNm.endsWith('様') ? rawNm : rawNm+'様';
  // 現在のシナリオデータを更新してから全シナリオを含めて保存
  // （メモ・複数シナリオ・万が一CF表の手編集も含む完全保存）
  const _curScen = scenarios.find(s=>s.id===activeScenarioId);
  if(_curScen) _curScen.data = _collectSaveData();
  if(typeof scenPurgeForeign==='function')scenPurgeForeign(); // 別のお客様のタブを一緒に保存しない
  const _saveData = {
    ..._collectSaveData(),
    scenarios: JSON.parse(JSON.stringify(scenarios)),
    activeScenarioId
  };
  const json = JSON.stringify(_saveData, null, 2);
  const fileName = `${nm}_CF表.json`;
  // File System Access API が使えれば保存先を選択できる（OneDriveフォルダ等）
  if(window.showSaveFilePicker){
    try{
      const fh = await window.showSaveFilePicker({
        suggestedName: fileName,
        types:[{description:'CF表データ',accept:{'application/json':['.json']}}]
      });
      const ws = await fh.createWritable();
      await ws.write(json); await ws.close();
      return;
    }catch(e){ if(e.name==='AbortError') return; /* キャンセル */ }
  }
  // フォールバック：通常のダウンロード
  const blob = new Blob([json], { type: 'application/json' });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url; a.download = fileName;
  a.click(); URL.revokeObjectURL(url);
}
function importJSON(){
  document.getElementById('json-import-input').click();
}
function onJSONImport(input){
  const file = input.files[0]; if(!file) return;
  const reader = new FileReader();
  reader.onload = e => {
    try{
      const d = JSON.parse(e.target.result);
      // 万が一タブのキャッシュをクリア（前データの残留を防ぐ）
      window._mgStore=null;
      window._mgMRStore=null;
      window.lastMR=null;
      // シナリオが含まれている場合：シナリオを復元してアクティブシナリオを適用
      if(Array.isArray(d.scenarios)&&d.scenarios.length>0){
        scenarios=JSON.parse(JSON.stringify(d.scenarios));
        activeScenarioId=d.activeScenarioId||scenarios[0].id;
        scenarioCnt=Math.max(...scenarios.map(s=>s.id));
        // アクティブシナリオのデータを適用
        const activeScen=scenarios.find(s=>s.id===activeScenarioId)||scenarios[0];
        if(activeScen&&activeScen.data){
          _applyData(activeScen.data);
        }
        if(typeof renderScenarioTabs==='function')renderScenarioTabs();
        if(typeof _scenUndoResetAll==='function')_scenUndoResetAll(); // 前のデータの「戻る」履歴を持ち込まない
        if(typeof scenPurgeForeign==='function')scenPurgeForeign(); // 別のお客様のタブが混ざっていたら片づける
      }else{
        // 旧フォーマット：シナリオなし、ルートデータをそのまま適用
        _applyData(d);
        scenarios=[{id:1,name:'CF表1',data:_collectSaveData(),memo:''}];
        activeScenarioId=1;scenarioCnt=1;
        if(typeof renderScenarioTabs==='function')renderScenarioTabs();
      }
      // 読込後は必ずメインCF表タブに戻す
      if(typeof setRTab==='function')setRTab('cf');
      live();
      const _nm=d.fields?.['client-name']||scenarios.find(s=>s.id===activeScenarioId)?.data?.fields?.['client-name']||'データ';
      const _scenCount=scenarios.length;
      alert(`「${_nm}」を読み込みました${_scenCount>1?`\n（${_scenCount}個のシナリオを復元）`:''}`);
    }catch(err){ alert('読み込みに失敗しました。\n\nエラー詳細: '+err.message+'\n発生箇所: '+(err.stack||'').split('\n').slice(0,3).join('\n')); console.error('Import error:',err); }
    input.value = '';
  };
  reader.readAsText(file);
}

// ===== 保存・読込（完全対応版：動的要素含む） =====

// 動的要素を収集してオブジェクトを返す
function _collectDynamic(){
  const d={};
  // 子ども
  d.children=[];
  document.querySelectorAll('[id^="ca-"]').forEach(el=>{
    const cid=el.id.split('-')[1];
    d.children.push({
      age:el.value, gender:$(`cg-${cid}`)?.value||'m',
      hoikuStart:$(`hoiku-start-${cid}`)?.value||'1',
      hoikuType:$(`hoiku-type-${cid}`)?.value||'hoikuen',
      hoiku:[0,1,2,3,4,5,6].map(a=>$(`hn-${a}-${cid}`)?.value||''),
      elem:$(`ce-${cid}`)?.value||'public', mid:$(`cm-${cid}`)?.value||'public',
      high:$(`ch-${cid}`)?.value||'public', univ:$(`cu-${cid}`)?.value||'plit_h',
      gradPath:$(`cgrad-path-${cid}`)?.value||'none', gradCourse:$(`cgrad-course-${cid}`)?.value||'psci_h',
      scOn:$(`sc-yes-${cid}`)?.classList.contains('on')||false,
      scAmt:$(`sc-amt-${cid}`)?.value||'', scStart:$(`sc-start-${cid}`)?.value||'',
      wedOn:$(`wed-yes-${cid}`)?.classList.contains('on')||false,
      wedAmt:$(`wed-amt-${cid}`)?.value||'', wedAge:$(`wed-age-${cid}`)?.value||''
    });
  });
  // 収入ステップ
  d.incSteps={h:[],w:[]};
  ['h','w'].forEach(p=>{
    const seen=new Set();const ids=[];
    document.querySelectorAll(`#${p}-income-cont>[id^="${p}-is-"]`).forEach(el=>{
      if(!seen.has(el.id)){seen.add(el.id);ids.push(el.id);}
    });
    ids.forEach(base=>{
      const isPct=document.getElementById(`${base}-mode-pct`)?.classList.contains('on');
      d.incSteps[p].push({
        from:document.getElementById(`${base}-from`)?.value||'',
        to:document.getElementById(`${base}-to`)?.value||'',
        netFrom:document.getElementById(`${base}-net-from`)?.value||'',
        netTo:document.getElementById(`${base}-net-to`)?.value||'',
        pct:document.getElementById(`${base}-pct`)?.value||'',
        mode:isPct?'pct':'amt',
        leave:document.getElementById(`${base}-leave`)?.value||'',
        matLeave:!!document.getElementById(`${base}-matleave`)?.checked,
        workType:document.getElementById(`${base}-wt`)?.value||'',
        wtLegacy:document.getElementById(base)?.dataset.wtLegacy==='1'
      });
    });
  });
    // 金利ステップ（通常ローン: rsf-1,rsf-2... ペアローン: rsf-h-1,rsf-w-1...）
  d.rateSteps=[];
  document.querySelectorAll('[id^="rsf-"]').forEach(el=>{
    const parts=el.id.split('-');
    if(parts.length===2){// 通常ローン: rsf-{id}
      d.rateSteps.push({from:el.value,rate:$(`rsr-${parts[1]}`)?.value||''});
    }
  });
  d.rateStepsH=[];d.rateStepsW=[];
  ['h','w'].forEach(p=>{
    document.querySelectorAll(`[id^="rsf-${p}-"]`).forEach(el=>{
      const id=el.id.split('-')[2];
      d[`rateSteps${p==='h'?'H':'W'}`].push({from:el.value,rate:$(`rsr-${p}-${id}`)?.value||''});
    });
  });
  // 生活費ステップ
  d.lcSteps=[];
  document.querySelectorAll('#lc-steps-cont>[id^="ls-"]').forEach(el=>{
    const id=el.dataset.id;
    const _isPct=document.getElementById(`lsmode-pct-${id}`)?.classList.contains('on');
    d.lcSteps.push({base:document.getElementById(`lsb-${id}`)?.value||'',rate:$(`lsr-${id}`)?.value||'',from:document.getElementById(`lsf-${id}`)?.value||'',to:document.getElementById(`lst-${id}`)?.value||'',mode:_isPct?'pct':'free',pct:document.getElementById(`lspct-${id}`)?.value||'80'});
  });
  // 産休・育休・時短
  d.leaves=[];
  document.querySelectorAll('[id^="lvt-"]').forEach(el=>{
    const id=el.id.split('-')[1];
    d.leaves.push({type:el.value,startAge:$(`lvs-${id}`)?.value||'',endAge:$(`lve-${id}`)?.value||'',income:$(`lvi-${id}`)?.value||''});
  });
  // 特別支出
  d.extras=[];
  document.querySelectorAll('[id^="ex-yr-"]').forEach(el=>{
    if(el.id.includes('yr2'))return;
    const id=el.id.split('-')[2];
    d.extras.push({yr:el.value,yr2:$(`ex-yr2-${id}`)?.value||'',amt:$(`ex-amt-${id}`)?.value||'',lbl:$(`ex-lbl-${id}`)?.value||''});
  });
  // 修繕積立金ステップ（手動/自動）
  d.repSteps=[];
  document.querySelectorAll('[id^="rpsy-"]').forEach(el=>{
    const sid=el.id.split('-')[1];
    d.repSteps.push({yr:el.value,amt:$(`rpsa-${sid}`)?.value||''});
  });
  d.repAutoSteps=[];
  document.querySelectorAll('[id^="rpasy-"]').forEach(el=>{
    const sid=el.id.split('-')[1];
    d.repAutoSteps.push({yr:el.value,unit:$(`rpasu-${sid}`)?.value||''});
  });
  // 積み立て保険
  d.insSavings=[];
  ['h','w'].forEach(p=>{
    document.querySelectorAll(`#ins-savings-cont-${p}>[id^="ins-${p}-"]`).forEach(el=>{
      const id=el.id.split('-').pop();
      d.insSavings.push({person:p,label:$(`ins-label-${p}-${id}`)?.value||'',enrollAge:$(`ins-enroll-${p}-${id}`)?.value||'',monthly:$(`ins-m-${p}-${id}`)?.value||'',matAge:$(`ins-age-${p}-${id}`)?.value||'',matAmt:$(`ins-mat-${p}-${id}`)?.value||'',redeemAge:$(`ins-redeem-${p}-${id}`)?.value||'',redeemAmt:$(`ins-redeem-amt-${p}-${id}`)?.value||'',mode:$(`ins-mode-${p}-${id}`)?.value||'lump',annAmt:$(`ins-ann-amt-${p}-${id}`)?.value||'',annYrs:$(`ins-ann-yrs-${p}-${id}`)?.value||''});
    });
  });
  d.insLumps=[];
  ['h','w'].forEach(p=>{
    document.querySelectorAll(`#ins-lump-cont-${p}>[id^="ins-lump-${p}-"]`).forEach(el=>{
      const id=el.id.split('-').pop();
      d.insLumps.push({person:p,label:$(`ins-lump-label-${p}-${id}`)?.value||'',enrollAge:$(`ins-lump-enroll-${p}-${id}`)?.value||'',amt:$(`ins-lump-amt-${p}-${id}`)?.value||'',matAge:$(`ins-lump-matage-${p}-${id}`)?.value||'',rate:$(`ins-lump-rate-${p}-${id}`)?.value||'',matAmt:$(`ins-lump-matamt-${p}-${id}`)?.value||'',pct:$(`ins-lump-pct-${p}-${id}`)?.value||''});
    });
  });
  // 有価証券
  // amt-inp は blur時に type=text・カンマ付きに変換されるため、
  // _rawValue 優先＋カンマ除去で生の数値文字列を取得する
  const _rawVal = (id)=>{
    const el = document.getElementById(id);
    if(!el) return '';
    const _fr=amtRawFresh(el); if(_fr!==undefined) return String(_fr); // ★ v664: 表示と食い違う古い裏の値は使わない
    return String(el.value||'').replace(/,/g,'');
  };
  d.securities=[];
  ['h','w'].forEach(p=>{
    document.querySelectorAll(`#securities-cont-${p}>[id^="sec-${p}-"]`).forEach(el=>{
      const id=el.id.split('-').pop();
      const isNisa=$(`sec-nisa-${p}-${id}`)?.classList.contains('on')||false;
      const isStock=$(`sec-stock-${p}-${id}`)?.classList.contains('on')||false;
      const isBond=$(`sec-bond-${p}-${id}`)?.classList.contains('on')||false;
      const nisaFrame = $(`sec-frame-grow-${p}-${id}`)?.classList.contains('on') ? 'grow' : 'tsumi';
      d.securities.push({person:p,label:$(`sec-label-${p}-${id}`)?.value||'',taxType:isNisa?'nisa':'taxable',secType:isBond?'bond':(isStock?'stock':'accum'),
        nisaFrame, basis:_rawVal(`sec-basis-${p}-${id}`), nisaAnnual:_rawVal(`sec-nisa-annual-${p}-${id}`),
        bal:_rawVal(`sec-bal-${p}-${id}`),monthly:_rawVal(`sec-monthly-${p}-${id}`),end:_rawVal(`sec-end-${p}-${id}`),rate:_rawVal(`sec-rate-${p}-${id}`),redeem:_rawVal(`sec-redeem-${p}-${id}`),
        stkBal:_rawVal(`sec-stk-bal-${p}-${id}`),stkAge:_rawVal(`sec-stk-age-${p}-${id}`),div:_rawVal(`sec-div-${p}-${id}`),stkRedeem:_rawVal(`sec-stk-redeem-${p}-${id}`),stkMode:$(`sec-stk-mode-${p}-${id}`)?.value||'hold',
        bondBal:_rawVal(`sec-bond-bal-${p}-${id}`),bondAge:_rawVal(`sec-bond-age-${p}-${id}`),bondRate:_rawVal(`sec-bond-rate-${p}-${id}`),bondMat:_rawVal(`sec-bond-mat-${p}-${id}`),
        bondPay:$(`sec-bond-reinv-${p}-${id}`)?.classList.contains('on')?'reinv':'int',
        stopOnShort:$(`sec-stopliq-${p}-${id}`)?.classList.contains('on')||false,
        drawStart:_rawVal(`sec-draw-start-${p}-${id}`),drawEnd:_rawVal(`sec-draw-end-${p}-${id}`),
        drawMode:$(`sec-draw-fix-${p}-${id}`)?.classList.contains('on')?'amt':'pct',
        drawPct:_rawVal(`sec-draw-pct-${p}-${id}`),drawAmt:_rawVal(`sec-draw-amt-${p}-${id}`)});
    });
  });
  // その他収入
  d.otherIncomes=[];
  document.querySelectorAll('[id^="oin-"]').forEach(el=>{
    const id=el.id.split('-')[1];
    d.otherIncomes.push({name:el.value,amt:$(`oia-${id}`)?.value||'',endAge:$(`oie-${id}`)?.value||''});
  });
  // その他メンバー
  d.otherMembers=[];
  document.querySelectorAll('#other-members-cont>[id^="om-"]').forEach(el=>{
    const id=el.id.split('-')[1];
    d.otherMembers.push({label:$(`oml-${id}`)?.value||'',age:$(`oma-${id}`)?.value||'',notes:$(`omn-${id}`)?.value||''});
  });
  // 万が一（新しい画面になる前の設定）：読み込んだファイルの値をそのまま引き継ぐ
  // （最初の万が一タブを作るときに保険・年金区分を取り込むため。今の設定は mgQATabs に保存）
  d.mg=window._mgLegacy?JSON.parse(JSON.stringify(window._mgLegacy)):null;
  // 生活費タブの備考
  d.lcBikou=typeof _lcBikou==='object'?{..._lcBikou}:{};
  // CF表行名カスタムラベル
  d.cfRowLabels=typeof _cfRowLabels==='object'?{..._cfRowLabels}:{};
  // CF表 収入・支出の行の並び
  d.cfRowOrder=(typeof _cfRowOrder==='object'&&_cfRowOrder)?{inc:(_cfRowOrder.inc||[]).slice(),exp:(_cfRowOrder.exp||[]).slice()}:{inc:[],exp:[]};
  // 下落シミュレーション
  d.marketShocks=typeof marketShocks!=='undefined'?JSON.parse(JSON.stringify(marketShocks)):[];
  d.secIndexMap=typeof secIndexMap==='object'?{...secIndexMap}:{};
  d.marketShockCompareOn=typeof marketShockCompareOn!=='undefined'?!!marketShockCompareOn:true;
  // ★ C3修正: 下落シミュ「適用ON/OFF」も永続化
  d.marketShockEnabled=typeof marketShockEnabled!=='undefined'?!!marketShockEnabled:true;
  // 通常CF表 遺族年金上書き金額
  d.survHAmt=$('surv-h-amt')?.value||'';
  d.survWAmt=$('surv-w-amt')?.value||'';
  // フラグ系
  d.repMode=repMode; d.retirePayOn=retirePayOn; d.wRetirePayOn=wRetirePayOn;
  // 修繕積立金 手入力チェック状態
  d.repManualOn=document.getElementById('rep-manual-toggle')?.checked||false;
  d.downType=downType; d.carOwn=carOwn; d.parkOwn=parkOwn;
  // 頭金「その他」の自由記述
  d.downOtherText = document.getElementById('down-other-text')?.value || '';
  // 諸費用「その他」の自由記述
  d.costOtherText = document.getElementById('cost-other-text')?.value || '';
  // 引越「その他」の自由記述
  d.moveOtherText = document.getElementById('move-other-text')?.value || '';
  d.parkFromAge=document.getElementById('park-from-age')?.value||'';
  d.parkToAge=document.getElementById('park-to-age')?.value||'';
  // 動的修繕周期
  d.repairCycles=[];
  document.querySelectorAll('#repair-cont>[id^="rep-"]').forEach(el=>{
    const id=el.id.replace('rep-','');
    d.repairCycles.push({
      cycle:document.getElementById('repair-cycle'+id)?.value||'30',
      cost:document.getElementById('repair-cost'+id)?.value||'200'
    });
  });
  // 買い替えイベント
  d.swapEvents = (typeof getSwapEvents==='function') ? getSwapEvents() : [];
  d.carCnt=carCnt;
  d.cars=[];
  document.querySelectorAll('#car-list>[id^="car-"]').forEach(el=>{
    const c=el.id.split('-')[1];
    d.cars.push({
      id:parseInt(c),
      type:el.dataset.type||'new',
      pay:el.dataset.pay||'cash',
      label:document.getElementById('car-'+c+'-label')?.value||'',
      owner:document.getElementById('car-'+c+'-owner')?.value||'',
      price:document.getElementById('car-'+c+'-price')?.value||'300',
      first:document.getElementById('car-'+c+'-first')?.value||'1',
      cycle:document.getElementById('car-'+c+'-cycle')?.value||'7',
      endAge:document.getElementById('car-'+c+'-end-age')?.value||'',
      insp:document.getElementById('car-'+c+'-insp')?.value||'10',
      down:document.getElementById('car-'+c+'-down')?.value||'50',
      loanYrs:document.getElementById('car-'+c+'-loan-yrs')?.value||'5',
      loanRate:document.getElementById('car-'+c+'-loan-rate')?.value||'2.5',
    });
  });
  // 現有車（既保有）の保存
  d.existingCarCnt=typeof existingCarCnt!=='undefined'?existingCarCnt:0;
  d.existingCars=[];
  document.querySelectorAll('#existing-car-list>[id^="ecar-"]').forEach(el=>{
    const c=el.id.split('-')[1];
    d.existingCars.push({
      id:parseInt(c),
      type:el.dataset.type||'new',
      pay:el.dataset.pay||'cash',
      label:document.getElementById('ecar-'+c+'-label')?.value||'',
      owner:document.getElementById('ecar-'+c+'-owner')?.value||'',
      boughtAgo:document.getElementById('ecar-'+c+'-bought-ago')?.value||'3',
      price:document.getElementById('ecar-'+c+'-price')?.value||'300',
      endYrs:document.getElementById('ecar-'+c+'-end-yrs')?.value||'5',
      insp:document.getElementById('ecar-'+c+'-insp')?.value||'10',
      down:document.getElementById('ecar-'+c+'-down')?.value||'50',
      loanYrs:document.getElementById('ecar-'+c+'-loan-yrs')?.value||'5',
      loanRate:document.getElementById('ecar-'+c+'-loan-rate')?.value||'2.5',
      // 逆算モード関連
      loanInputMode:document.getElementById('ecar-'+c+'-loan-mode')?.value||'original',
      loanMonthly:document.getElementById('ecar-'+c+'-loan-monthly')?.value||'',
      loanBonus:document.getElementById('ecar-'+c+'-loan-bonus')?.value||'',
      loanRemainYrs:document.getElementById('ecar-'+c+'-loan-remain-yrs')?.value||'',
    });
  });
  // 繰上返済シミュレーションの入力行（単独s/ご主人h/奥様w）
  d.prepays={};
  ['s','h','w'].forEach(o=>{
    d.prepays[o]=[];
    document.querySelectorAll(`#pp-cont-${o}>[id^="pp-${o}-"]`).forEach(el=>{
      const pid=el.id.split('-').pop();
      d.prepays[o].push({
        yr:document.getElementById(`pp-${o}-${pid}-yr`)?.value||'',
        type:document.getElementById(`pp-${o}-${pid}-type`)?.value||'term',
        mode:document.getElementById(`pp-${o}-${pid}-mode`)?.value||'amt',
        val:document.getElementById(`pp-${o}-${pid}-val`)?.value||''
      });
    });
  });
  d.pairLoanMode=pairLoanMode;
  d.jointLoanMode=jointLoanMode;
  d.fundingMode=document.getElementById('funding-mode')?.value||'detail'; // 資金計画モード（詳細/住宅ローン総額/現金一括購入）
  d.fundingBk=window._fundingBk||null; // 詳細設定の退避値（総額/現金モード中も元の住宅価格・頭金・諸費用を保持）
  d.lctrlDedMode=_lctrlDedMode;
  d.lctrlManualDed=_lctrlDedMode==='manual'?getLctrlManualValues():[];
  // 返済計画タブ
  d.loanPlan={
    isPairLoan:pairLoanMode, ppType:_ppType,
    // ★ B側タイプ・入力（ペアローン時の独立繰上返済）
    ppTypeB:(typeof _ppTypeB!=='undefined'?_ppTypeB:'term'),
    ppSyncB:!!$('pp-sync-b')?.checked,
    amtA:$('lp-amt-a')?.value||'',rateA:$('lp-rate-a')?.value||'',yrsA:$('lp-yrs-a')?.value||'',methodA:$('lp-method-a')?.value||'',
    amtB:$('lp-amt-b')?.value||'',rateB:$('lp-rate-b')?.value||'',yrsB:$('lp-yrs-b')?.value||'',methodB:$('lp-method-b')?.value||'',
    ppTermFrom:$('pp-term-from')?.value||'',ppTermTo:$('pp-term-to')?.value||'',ppReduceYr:$('pp-reduce-yr')?.value||'',ppReduceMP:$('pp-reduce-mp')?.value||'',
    ppTermFromB:$('pp-term-from-b')?.value||'',ppTermToB:$('pp-term-to-b')?.value||'',ppReduceYrB:$('pp-reduce-yr-b')?.value||'',ppReduceMPB:$('pp-reduce-mp-b')?.value||'',
    dedYear:$('lp-ded-year')?.value||'',dedType:$('lp-ded-type')?.value||'',dedHH:$('lp-ded-hh')?.value||'',
    grossH:$('lp-ded-gross-h')?.value||'',grossW:$('lp-ded-gross-w')?.value||'',
    dedMode:_lctrlDedMode,manualDed:_lctrlDedMode==='manual'?getLctrlManualValues():[],
    prepays:[],
    ratesA:typeof getLPRates==='function'?getLPRates('a'):[],
    ratesB:typeof getLPRates==='function'?getLPRates('b'):[]
  };
  document.querySelectorAll('[id^="pp-yf-"]').forEach(el=>{
    const id=el.id.split('-')[2];
    d.loanPlan.prepays.push({
      yf:el.value,yt:$(`pp-yt-${id}`)?.value||'',amt:$(`pp-amt-${id}`)?.value||''
    });
  });
  return d;
}

// 動的要素を復元する
function _restoreDynamic(d){
  if(!d)return;
  // 子ども
  if($('children-cont'))$('children-cont').innerHTML=''; cCnt=0;
  (d.children||[]).forEach(c=>{
    addChild();
    const cid=cCnt;
    if($(`ca-${cid}`))$(`ca-${cid}`).value=c.age;
    if($(`cg-${cid}`))$(`cg-${cid}`).value=c.gender||'m';
    if($(`hoiku-start-${cid}`))$(`hoiku-start-${cid}`).value=c.hoikuStart||'1';
      if($(`hoiku-type-${cid}`))$(`hoiku-type-${cid}`).value=c.hoikuType||'hoikuen';
    (c.hoiku||[]).forEach((v,a)=>{const el=$(`hn-${a}-${cid}`);if(el)el.value=v;});
    if($(`ce-${cid}`))$(`ce-${cid}`).value=c.elem||'public';
    if($(`cm-${cid}`))$(`cm-${cid}`).value=c.mid||'public';
    if($(`ch-${cid}`))$(`ch-${cid}`).value=c.high||'public';
    if($(`cu-${cid}`))$(`cu-${cid}`).value=c.univ||'plit_h';
    if($(`cgrad-path-${cid}`))$(`cgrad-path-${cid}`).value=c.gradPath||'none';
    if($(`cgrad-course-${cid}`))$(`cgrad-course-${cid}`).value=c.gradCourse||'psci_h';
    if(typeof toggleGradCourse==='function')toggleGradCourse(cid);
    if(c.scOn)setScholarship(cid,true);
    if(c.scOn&&$(`sc-amt-${cid}`))$(`sc-amt-${cid}`).value=c.scAmt;
    if(c.scOn&&$(`sc-start-${cid}`))$(`sc-start-${cid}`).value=c.scStart;
    if(c.wedOn)setWedding(cid,true);
    if(c.wedOn&&$(`wed-amt-${cid}`))$(`wed-amt-${cid}`).value=c.wedAmt;
    if(c.wedOn&&$(`wed-age-${cid}`))$(`wed-age-${cid}`).value=c.wedAge;
  });
  // 収入ステップ
  if($('h-income-cont'))$('h-income-cont').innerHTML=''; if($('w-income-cont'))$('w-income-cont').innerHTML='';
  hIncomeCnt=0; wIncomeCnt=0;
  ['h','w'].forEach(p=>{
    (d.incSteps?.[p]||[]).forEach(s=>{
      addIncomeStep(p);
      const cnt=p==='h'?hIncomeCnt:wIncomeCnt;
      const base=`${p}-is-${cnt}`;
      if(document.getElementById(`${base}-from`))document.getElementById(`${base}-from`).value=s.from;
      if(document.getElementById(`${base}-to`))document.getElementById(`${base}-to`).value=s.to;
      if(document.getElementById(`${base}-net-from`))document.getElementById(`${base}-net-from`).value=s.netFrom||'';
      if(document.getElementById(`${base}-net-to`))document.getElementById(`${base}-net-to`).value=s.netTo||'';
      // 段階の働き方：古いデータ（項目なし）は「全体の設定に合わせる」＝前のまま
      if(document.getElementById(`${base}-wt`))document.getElementById(`${base}-wt`).value=s.workType||'';
      // 働き方を段階ごとに持つ前のデータは目印を付け、年金を前のまま計算する（保存し直しても目印は残す）
      if(s.workType===undefined||s.wtLegacy){const _el=document.getElementById(base); if(_el)_el.dataset.wtLegacy='1';}
      if(s.mode==='pct'&&typeof setStepMode==='function'){
        // ★ 順序重要：pct値を先にセットしないと setStepMode→calcPctIncome が
        //   デフォルトpct=100%で netFrom/netTo を上書きしてしまう（育休給付金リセットバグ）
        if(document.getElementById(`${base}-pct`))document.getElementById(`${base}-pct`).value=s.pct||'100';
        setStepMode(base,'pct');
      }
      if(document.getElementById(`${base}-leave`))document.getElementById(`${base}-leave`).value=s.leave||'';
      const mlCb=document.getElementById(`${base}-matleave`);
      if(mlCb){
        mlCb.checked=!!s.matLeave;
        if(typeof onMatLeaveToggle==='function'&&s.matLeave) onMatLeaveToggle(base);
      }
      // ★ 復元したら要約テキストだけ更新（折りたたみはしない＝デフォルトは展開のまま）
      //   ユーザー要望: 通常は開いておいて、必要なときだけ「▶ 全て要約」で畳む
      if(typeof updateIncomeStepSummary==='function') updateIncomeStepSummary(base);
    });
  });
  // 金利ステップ
  if($('rate-cont'))$('rate-cont').innerHTML=''; rCnt=0; if($('btn-add-rate'))$('btn-add-rate').style.display='';
  (d.rateSteps||[]).forEach(s=>{
    const _rid=addRate(); if(!_rid)return;
    if($(`rsf-${_rid}`))$(`rsf-${_rid}`).value=s.from;
    if($(`rsr-${_rid}`))$(`rsr-${_rid}`).value=s.rate;
  });
  // ペアローン段階金利
  ['h','w'].forEach(p=>{
    if($(`rate-${p}-cont`))$(`rate-${p}-cont`).innerHTML='';
    if(p==='h')rHCnt=0;else rWCnt=0;
    if($(`btn-add-rate-${p}`))$(`btn-add-rate-${p}`).style.display='';
    (d[`rateSteps${p==='h'?'H':'W'}`]||[]).forEach(s=>{
      const cnt=addPairRate(p); if(!cnt)return;
      if($(`rsf-${p}-${cnt}`))$(`rsf-${p}-${cnt}`).value=s.from;
      if($(`rsr-${p}-${cnt}`))$(`rsr-${p}-${cnt}`).value=s.rate;
    });
  });
  // 生活費ステップ
  if($('lc-steps-cont'))$('lc-steps-cont').innerHTML=''; lsCnt=0;
  (d.lcSteps||[]).forEach(s=>{
    addLCStep();const _lid=lsCnt;
    if($(`lsb-${_lid}`)&&s.base)$(`lsb-${_lid}`).value=s.base;
    if($(`lsr-${_lid}`)&&s.rate)$(`lsr-${_lid}`).value=s.rate;
    if($(`lsf-${_lid}`)&&s.from)$(`lsf-${_lid}`).value=s.from;
    if($(`lst-${_lid}`)&&s.to)$(`lst-${_lid}`).value=s.to;
    if(s.mode==='pct')setLCMode(_lid,'pct');
    if($(`lspct-${_lid}`)&&s.pct)$(`lspct-${_lid}`).value=s.pct;
  });
  // 産休・育休・時短
  if($('leave-cont'))$('leave-cont').innerHTML=''; lvCnt=0;
  (d.leaves||[]).forEach(s=>{
    addLeave();
    if($(`lvt-${lvCnt}`))$(`lvt-${lvCnt}`).value=s.type;
    if($(`lvs-${lvCnt}`))$(`lvs-${lvCnt}`).value=s.startAge;
    if($(`lve-${lvCnt}`))$(`lve-${lvCnt}`).value=s.endAge;
    if($(`lvi-${lvCnt}`))$(`lvi-${lvCnt}`).value=s.income;
  });
  // 特別支出
  if($('extra-cont'))$('extra-cont').innerHTML=''; extraCnt=0;
  (d.extras||[]).forEach(it=>addExtraItem(it.yr,it.amt,it.lbl,it.yr2||''));
  // 修繕積立金ステップ（旧UIのデータは互換のため受け取りのみ、新UIでは使用しない）
  if($('rep-steps-cont'))$('rep-steps-cont').innerHTML=''; repStepCnt=0;
  if(typeof addRepStep==='function'){
    (d.repSteps||[]).forEach(s=>{addRepStep();if($(`rpsy-${repStepCnt}`))$(`rpsy-${repStepCnt}`).value=s.yr;if($(`rpsa-${repStepCnt}`))$(`rpsa-${repStepCnt}`).value=s.amt;});
    if(typeof _renderRepManualPreview==='function')_renderRepManualPreview();
  }
  if($('rep-auto-steps-cont'))$('rep-auto-steps-cont').innerHTML=''; repAutoStepCnt=0;
  if(typeof addRepAutoStep==='function'){
    (d.repAutoSteps||[]).forEach(s=>{addRepAutoStep();if($(`rpasy-${repAutoStepCnt}`))$(`rpasy-${repAutoStepCnt}`).value=s.yr;if($(`rpasu-${repAutoStepCnt}`))$(`rpasu-${repAutoStepCnt}`).value=s.unit;});
  }
  // 一時払い保険
  ['h','w'].forEach(p=>{if($(`ins-lump-cont-${p}`))$(`ins-lump-cont-${p}`).innerHTML='';});
  insLumpCnt=0;
  (d.insLumps||[]).forEach(s=>{
    // 一時払い保険の入力欄は2026-04に画面から撤去済み。旧データに残っていても読み込み全体を止めない
    if(!$(`ins-lump-cont-${s.person}`)){console.warn('一時払い保険の旧データは読み込み対象外のためスキップ',s);return;}
    addInsLump(s.person);
    const id=insLumpCnt;const p=s.person;
    if($(`ins-lump-label-${p}-${id}`))$(`ins-lump-label-${p}-${id}`).value=s.label||'';
    if($(`ins-lump-enroll-${p}-${id}`))$(`ins-lump-enroll-${p}-${id}`).value=s.enrollAge;
    if($(`ins-lump-amt-${p}-${id}`))$(`ins-lump-amt-${p}-${id}`).value=s.amt;
    if($(`ins-lump-matage-${p}-${id}`))$(`ins-lump-matage-${p}-${id}`).value=s.matAge;
    if($(`ins-lump-rate-${p}-${id}`))$(`ins-lump-rate-${p}-${id}`).value=s.rate;
    if($(`ins-lump-matamt-${p}-${id}`))$(`ins-lump-matamt-${p}-${id}`).value=s.matAmt;
    if($(`ins-lump-pct-${p}-${id}`))$(`ins-lump-pct-${p}-${id}`).value=s.pct;
  });
  // 積み立て保険
  ['h','w'].forEach(p=>{if($(`ins-savings-cont-${p}`))$(`ins-savings-cont-${p}`).innerHTML='';});
  insSavCnt=0;
  (d.insSavings||[]).forEach(s=>{
    addInsSaving(s.person);
    const id=insSavCnt;const p=s.person;
    if($(`ins-label-${p}-${id}`))$(`ins-label-${p}-${id}`).value=s.label||'';
    if($(`ins-enroll-${p}-${id}`))$(`ins-enroll-${p}-${id}`).value=s.enrollAge||'';
    if($(`ins-m-${p}-${id}`))$(`ins-m-${p}-${id}`).value=s.monthly;
    if($(`ins-age-${p}-${id}`))$(`ins-age-${p}-${id}`).value=s.matAge;
    if($(`ins-mat-${p}-${id}`))$(`ins-mat-${p}-${id}`).value=s.matAmt;
    if($(`ins-redeem-${p}-${id}`))$(`ins-redeem-${p}-${id}`).value=s.redeemAge;
    if($(`ins-redeem-amt-${p}-${id}`))$(`ins-redeem-amt-${p}-${id}`).value=s.redeemAmt||'';
    // 受取方法（年金）: 旧データは項目が無いので一時金のまま
    if($(`ins-ann-amt-${p}-${id}`))$(`ins-ann-amt-${p}-${id}`).value=s.annAmt||'';
    if($(`ins-ann-yrs-${p}-${id}`))$(`ins-ann-yrs-${p}-${id}`).value=s.annYrs||'';
    if(typeof setInsMode==='function')setInsMode(p,id,s.mode==='annuity'?'annuity':'lump');
  });
  // 有価証券
  ['h','w'].forEach(p=>{if($(`securities-cont-${p}`))$(`securities-cont-${p}`).innerHTML='';});
  secCnt=0;
  (d.securities||[]).forEach(s=>{
    addSecurity(s.person);
    const id=secCnt;const p=s.person;
    if($(`sec-label-${p}-${id}`))$(`sec-label-${p}-${id}`).value=s.label;
    if(s.taxType==='nisa')setSecTax(p,id,'nisa');
    if(s.taxType==='nisa' && typeof setSecNisaFrame==='function') setSecNisaFrame(p,id, s.nisaFrame==='grow'?'grow':'tsumi');
    if($(`sec-basis-${p}-${id}`))$(`sec-basis-${p}-${id}`).value=s.basis||'';
    if($(`sec-nisa-annual-${p}-${id}`)){$(`sec-nisa-annual-${p}-${id}`).value=s.nisaAnnual||'';}
    // 成長枠ロード時: annualが入っていてmonthlyが空なら同期（旧保存データ対策）
    if(s.taxType==='nisa' && s.nisaFrame==='grow' && s.nisaAnnual && !s.monthly && typeof syncNisaAnnualToMonthly==='function'){
      syncNisaAnnualToMonthly(p,id);
    }
    if(s.secType==='stock')setSecType(p,id,'stock');
    if(s.secType==='bond')setSecType(p,id,'bond');
    if($(`sec-bond-bal-${p}-${id}`))$(`sec-bond-bal-${p}-${id}`).value=s.bondBal||'';
    if($(`sec-bond-age-${p}-${id}`))$(`sec-bond-age-${p}-${id}`).value=s.bondAge||'';
    if($(`sec-bond-rate-${p}-${id}`))$(`sec-bond-rate-${p}-${id}`).value=s.bondRate||'';
    if($(`sec-bond-mat-${p}-${id}`))$(`sec-bond-mat-${p}-${id}`).value=s.bondMat||'';
    if(s.bondPay&&typeof setBondPay==='function')setBondPay(p,id,s.bondPay==='reinv'?'reinv':'int');
    // 取り崩しが起きたら積立をやめるか：この項目がない古いデータは「続ける」（計算結果を変えない）
    if(typeof setSecStopLiq==='function')setSecStopLiq(p,id,s.stopOnShort===true);
    if($(`sec-draw-start-${p}-${id}`))$(`sec-draw-start-${p}-${id}`).value=s.drawStart||'';
    if($(`sec-draw-end-${p}-${id}`))$(`sec-draw-end-${p}-${id}`).value=s.drawEnd||'';
    if($(`sec-draw-pct-${p}-${id}`))$(`sec-draw-pct-${p}-${id}`).value=s.drawPct||'';
    if($(`sec-draw-amt-${p}-${id}`))$(`sec-draw-amt-${p}-${id}`).value=s.drawAmt||'';
    if(s.drawMode&&typeof setSecDrawMode==='function')setSecDrawMode(p,id,s.drawMode==='amt'?'amt':'pct');
    if($(`sec-bal-${p}-${id}`))$(`sec-bal-${p}-${id}`).value=s.bal;
    if($(`sec-monthly-${p}-${id}`))$(`sec-monthly-${p}-${id}`).value=s.monthly;
    if($(`sec-end-${p}-${id}`))$(`sec-end-${p}-${id}`).value=s.end;
    if($(`sec-rate-${p}-${id}`))$(`sec-rate-${p}-${id}`).value=s.rate;
    if($(`sec-redeem-${p}-${id}`))$(`sec-redeem-${p}-${id}`).value=s.redeem;
    if($(`sec-stk-bal-${p}-${id}`))$(`sec-stk-bal-${p}-${id}`).value=s.stkBal;
    if($(`sec-stk-age-${p}-${id}`))$(`sec-stk-age-${p}-${id}`).value=s.stkAge;
    if($(`sec-div-${p}-${id}`))$(`sec-div-${p}-${id}`).value=s.div;
    if($(`sec-stk-redeem-${p}-${id}`))$(`sec-stk-redeem-${p}-${id}`).value=s.stkRedeem;
    // 一括投資の「保有中／これから買う」。旧データは買う歳の有無で決める
    if(typeof setStkMode==='function')setStkMode(p,id,s.stkMode||((parseInt(s.stkAge)||0)>0?'buy':'hold'),true);
  });
  // その他収入
  if($('other-income-cont'))$('other-income-cont').innerHTML='';
  otherIncomeCnt=0;
  (d.otherIncomes||[]).forEach(s=>{
    addOtherIncome(s.name);
    const id=otherIncomeCnt;
    if($(`oia-${id}`))$(`oia-${id}`).value=s.amt;
    if($(`oie-${id}`))$(`oie-${id}`).value=s.endAge;
  });
  // その他メンバー
  if($('other-members-cont'))$('other-members-cont').innerHTML='';
  otherMemberCnt=0;
  (d.otherMembers||[]).forEach(s=>{
    addOther();
    const id=otherMemberCnt;
    if($(`oml-${id}`))$(`oml-${id}`).value=s.label;
    if($(`oma-${id}`))$(`oma-${id}`).value=s.age;
    if($(`omn-${id}`))$(`omn-${id}`).value=s.notes;
  });
  // 万が一（新しい画面になる前の設定）：保存データのまま預かる（最初の万が一タブ作成時の取り込み用）
  window._mgLegacy=d.mg?JSON.parse(JSON.stringify(d.mg)):null;
  if(d.mg){
    const mg=d.mg;
    setMGTarget(mg.target||'h');
    setMGDansin(mg.dansin!==false);
    setMGDansinPair('h',mg.dansinH!==false); setMGDansinPair('w',mg.dansinW!==false);
    setMGSurvMode(mg.survMode||'auto');
  }
  // フラグ系
  // 修繕積立金 手入力チェック復元（旧 repMode='manual' も手入力扱いで互換）
  const repChk=document.getElementById('rep-manual-toggle');
  if(repChk){
    repChk.checked=d.repManualOn===true||d.repMode==='manual';
    if(typeof toggleRepManual==='function')toggleRepManual();
  }
  if(typeof d.retirePayOn!=='undefined')setRetirePay(d.retirePayOn);
  if(typeof d.wRetirePayOn!=='undefined')setWRetirePay(d.wRetirePayOn);
  // 頭金「その他」の自由記述を先に復元（setDownTypeでlive()が走る前に値をセット）
  if(typeof d.downOtherText==='string'){
    const _otEl=document.getElementById('down-other-text');
    if(_otEl) _otEl.value = d.downOtherText;
    try{ localStorage.setItem('cf_down_other_text', d.downOtherText); }catch(e){}
  }
  if(d.downType)setDownType(d.downType);
  // 諸費用「その他」の自由記述を復元
  if(typeof d.costOtherText==='string'){
    const _ctEl=document.getElementById('cost-other-text');
    if(_ctEl) _ctEl.value = d.costOtherText;
    try{ localStorage.setItem('cf_cost_other_text', d.costOtherText); }catch(e){}
  }
  // 諸費用タイプ復元
  // ★ 2026-12-12 バグ修正: ここに渡されるのは保存データの dynamic 部分で fields を持たないため、
  //   以前は d.fields が常に無く setCostType が呼ばれていなかった。その結果、ボタンの表示（現金/ローン組込み/その他）が
  //   前に開いていたCF表のまま残り、「CF表2でローン組込みを押すとCF表1もローン組込みになる」ように見えていた。
  //   hidden の値は _applyData で復元済みなので、その値でボタン表示を合わせる。
  const _costTypeVal=d.fields?.['cost-type']||document.getElementById('cost-type')?.value;
  if(_costTypeVal && typeof setCostType==='function') setCostType(_costTypeVal);
  // 引越「その他」の自由記述を復元
  if(typeof d.moveOtherText==='string'){
    const _mtEl=document.getElementById('move-other-text');
    if(_mtEl) _mtEl.value = d.moveOtherText;
    try{ localStorage.setItem('cf_move_other_text', d.moveOtherText); }catch(e){}
  }
  // 引越タイプ復元
  const _moveTypeVal=d.fields?.['move-type']||document.getElementById('move-type')?.value; // 諸費用と同じ理由（引越の自己資金/その他ボタン）
  if(_moveTypeVal && typeof setMoveType==='function') setMoveType(_moveTypeVal);
  // 繰上返済シミュレーションの入力行を復元
  ['s','h','w'].forEach(o=>{
    const cont=document.getElementById(`pp-cont-${o}`);
    if(cont)cont.innerHTML='';
  });
  if(d.prepays&&typeof addPrepayRow==='function'){
    ['s','h','w'].forEach(o=>{
      (d.prepays[o]||[]).forEach(r=>addPrepayRow(o,{yr:r.yr,type:r.type,mode:r.mode,val:r.val,_noLive:true}));
    });
  }
  // ローンモード復元: joint > pair > single の優先順
  if(typeof d.jointLoanMode!=='undefined'&&d.jointLoanMode) setLoanMode('joint');
  else if(typeof d.pairLoanMode!=='undefined') setLoanMode(d.pairLoanMode?'pair':'single');
  // 資金計画モード（現金一括購入など）のUIを再適用（ローンモードの後）
  // バックアップを先に復元してから適用（setFundingMode内の退避ガードが正しく効くように）
  // ★ モード未記録の古いデータは「詳細設定」扱いで必ず適用する
  //   （適用しないと前のCF表のモードが画面に残り、CF表間の干渉バグになる）
  window._fundingBk = d.fundingBk || null;
  if(typeof setFundingMode==='function') setFundingMode(d.fundingMode||'detail');
  if(typeof d.carOwn!=='undefined')setCarOwn(d.carOwn);
  if(typeof d.parkOwn!=='undefined')setParkOwn(d.parkOwn);
  const parkFromEl=document.getElementById('park-from-age');
  if(parkFromEl&&d.parkFromAge)parkFromEl.value=d.parkFromAge;
  const parkToEl=document.getElementById('park-to-age');
  if(parkToEl&&d.parkToAge)parkToEl.value=d.parkToAge;
  // 動的修繕周期の復元
  // 買い替えイベント復元
  if(typeof addSwapEvent==='function'){
    const cont=document.getElementById('swap-events-cont');
    if(cont)cont.innerHTML='';
    (d.swapEvents||[]).forEach(ev=>addSwapEvent(ev));
  }
  // ★ バグ修正: 「0件で保存」も尊重して必ずクリアする（Array.isArray判定）。
  //   旧: length>0 のときだけクリアしていたため、車/修繕周期を全部削除して保存しても
  //   開き直すと起動時のデフォルト（車1台・修繕周期15年/100万）がクリアされず復活し、
  //   「閉じると車が勝手に追加される」状態になっていた（フィールド自体が無い旧データは従来どおり）
  if(Array.isArray(d.repairCycles)){
    document.getElementById('repair-cont').innerHTML='';
    repairCnt=0;
    d.repairCycles.forEach(r=>addRepairCycle(r.cycle,r.cost));
  }
  // 車の復元
  if(Array.isArray(d.cars)){
    document.getElementById('car-list').innerHTML='';
    carCnt=0;
    d.cars.forEach(c=>{
      addCar({label:c.label||'',owner:c.owner||'',type:c.type,pay:c.pay,price:c.price,first:c.first,cycle:c.cycle,endAge:c.endAge,insp:c.insp,down:c.down,loanYrs:c.loanYrs,loanRate:c.loanRate});
    });
  }
  // 現有車の復元
  if(Array.isArray(d.existingCars)){
    const ecCont=document.getElementById('existing-car-list');
    if(ecCont)ecCont.innerHTML='';
    if(typeof existingCarCnt!=='undefined')existingCarCnt=0;
    d.existingCars.forEach(c=>{
      if(typeof addExistingCar==='function')
        addExistingCar({
          label:c.label||'',owner:c.owner||'',type:c.type,pay:c.pay,boughtAgo:c.boughtAgo,
          price:c.price,endYrs:c.endYrs,insp:c.insp,down:c.down,
          loanYrs:c.loanYrs,loanRate:c.loanRate,
          // 逆算モード関連
          loanInputMode:c.loanInputMode||'original',
          loanMonthly:c.loanMonthly||'',
          loanBonus:c.loanBonus||'',
          loanRemainYrs:c.loanRemainYrs||''
        });
    });
  }
  // 通常CF表 遺族年金上書き金額復元
  if($('surv-h-amt')&&d.survHAmt!==undefined)$('surv-h-amt').value=d.survHAmt;
  if($('surv-w-amt')&&d.survWAmt!==undefined)$('surv-w-amt').value=d.survWAmt;
  if(d.lctrlDedMode){
    _lctrlDedMode=d.lctrlDedMode;
    setLctrlDedMode(d.lctrlDedMode);
    if(d.lctrlDedMode==='manual'&&d.lctrlManualDed){
      buildLctrlManualInputs();
      d.lctrlManualDed.forEach((v,i)=>{const el=$(`lctrl-m-${i+1}`);if(el)el.value=v;});
    }
  }
  // 返済計画タブ復元
  if(d.loanPlan){
    const lp=d.loanPlan;
    // pairLoanModeはsetLoanMode()で設定済み（isPairLoanは後方互換）
    _ppType=lp.ppType||'term';
    // ★ B側タイプも復元（旧データでは ppTypeB なし → A と同じにフォールバック）
    if(typeof window._ppTypeB!=='undefined'||true){
      try{ _ppTypeB=lp.ppTypeB||_ppType||'term'; }catch(e){}
    }
    // renderLoanTab呼び出し後に値を復元するためにフラグ保持
    window._pendingLoanPlan=lp;
  }
}

// ===== IndexedDB データベース =====
function openDB(){
  if(_db)return Promise.resolve(_db);
  const _tryOpen=(ver)=>new Promise((resolve,reject)=>{
    // ver未指定 = 既存バージョンのまま開く
    const req=(ver!==undefined)?indexedDB.open(DB_NAME,ver):indexedDB.open(DB_NAME);
    req.onupgradeneeded=e=>{
      const db=e.target.result;
      if(!db.objectStoreNames.contains(STORE_NAME)){
        db.createObjectStore(STORE_NAME,{keyPath:'name'});
      }
    };
    req.onsuccess=e=>resolve(e.target.result);
    req.onerror=e=>reject(e.target.error);
  });
  return _tryOpen(DB_VERSION)
    .catch(err=>{
      // 既存DBの方がバージョンが新しい端末（旧URL版の残骸等）→ 既存バージョンのまま開く
      if(err&&err.name==='VersionError')return _tryOpen();
      throw err;
    })
    .then(db=>{
      // ★ 自己修復: 過去の別実装が同名DBを保存場所(store)なしで作っていた端末では
      //   ここで store が無く、以前は「保存/読込が開けない」エラーになっていた
      //   （実例: 旧URL github.io 版のPC）。バージョンを+1して保存場所を作り直す。
      if(db.objectStoreNames.contains(STORE_NAME)){_db=db;return _db;}
      const nextVer=db.version+1;
      db.close();
      return _tryOpen(nextVer).then(db2=>{_db=db2;return _db;});
    });
}
async function dbGetAll(){
  const db=await openDB();
  return new Promise((resolve,reject)=>{
    const tx=db.transaction(STORE_NAME,'readonly');
    const store=tx.objectStore(STORE_NAME);
    const req=store.getAll();
    req.onsuccess=()=>resolve(req.result.filter(s=>s.name!==AUTOSAVE_KEY).sort((a,b)=>(b.updatedAt||0)-(a.updatedAt||0)));
    req.onerror=e=>reject(e.target.error);
  });
}
async function dbGet(name){
  const db=await openDB();
  return new Promise((resolve,reject)=>{
    const tx=db.transaction(STORE_NAME,'readonly');
    const req=tx.objectStore(STORE_NAME).get(name);
    req.onsuccess=()=>resolve(req.result);
    req.onerror=e=>reject(e.target.error);
  });
}
async function dbPut(entry){
  const db=await openDB();
  return new Promise((resolve,reject)=>{
    const tx=db.transaction(STORE_NAME,'readwrite');
    tx.objectStore(STORE_NAME).put(entry);
    tx.oncomplete=()=>resolve();
    tx.onerror=e=>reject(e.target.error);
  });
}
async function dbDelete(name){
  const db=await openDB();
  return new Promise((resolve,reject)=>{
    const tx=db.transaction(STORE_NAME,'readwrite');
    tx.objectStore(STORE_NAME).delete(name);
    tx.oncomplete=()=>resolve();
    tx.onerror=e=>reject(e.target.error);
  });
}
async function dbCount(){
  const db=await openDB();
  return new Promise((resolve,reject)=>{
    const tx=db.transaction(STORE_NAME,'readonly');
    const req=tx.objectStore(STORE_NAME).count();
    req.onsuccess=()=>resolve(req.result);
    req.onerror=e=>reject(e.target.error);
  });
}
async function dbEstimateSize(){
  const all=await dbGetAll();
  const json=JSON.stringify(all);
  return json.length*2; // UTF-16 byte estimate
}

// ===== スロット保存・読込（IndexedDB版） =====

function _collectSaveData(){
  // 表示中の万が一タブの上書き・追加行をタブに書き戻してから保存する（タブごとに独立）
  if(typeof mgQA_stashOverrides==='function') mgQA_stashOverrides();
  const d={type:ST.type,fields:{},dynamic:_collectDynamic(),cfOverrides:JSON.parse(JSON.stringify(cfOverrides)),cfCellColors:(typeof _ccNormalize==='function')?_ccNormalize(cfCellColors):{cf:{},mg:{}},mgOverrides:JSON.parse(JSON.stringify(mgOverrides)),cfCustomRows:JSON.parse(JSON.stringify(cfCustomRows)),mgCustomRows:JSON.parse(JSON.stringify(mgCustomRows)),_cfCustomId:_cfCustomId,loanCategory:loanCategory,flat35Sub:flat35Sub,householdType:householdType,_selectedMansionId:_selectedMansionId,mgQATabs:(typeof mgQA_tabs!=='undefined'&&Array.isArray(mgQA_tabs))?JSON.parse(JSON.stringify(mgQA_tabs)):[],mgQACounter:(typeof mgQA_counter!=='undefined')?{h:(mgQA_counter.h||0),w:(mgQA_counter.w||0)}:null,cfStartYear:_cfStartYear,version:'11'};
  _STATIC_FIELDS.forEach(id=>{const el=$(id);if(el){if(el.type==='checkbox')d.fields[id]=el.checked;else d.fields[id]=(el.classList.contains('lc-m')||el.classList.contains('lc-y')||el.classList.contains('amt-inp'))?String(el.value).replace(/,/g,''):el.value;}});
  d.cfSummaryNote=window._cfSummaryNote||''; // 注釈・補足メモ（各CF表=シナリオごとに独立）
  d.hoikuDefaultsVer=window._hoikuDefaultsVer||'2'; // 保育料デフォルトの世代（旧データは'1'を維持）
  return d;
}
// ★ 自動保存・更新ボタン用：全シナリオを含む完全な状態を返す
//    （単一シナリオの _collectSaveData() に scenarios + activeScenarioId を追加）
//    これがないと更新ボタンで複製CF表が消えるバグになる
function _collectFullState(){
  try{
    if(typeof scenarios!=='undefined'&&Array.isArray(scenarios)&&scenarios.length>0){
      const _cur=scenarios.find(s=>s.id===activeScenarioId);
      if(_cur) _cur.data=_collectSaveData();
      return {..._collectSaveData(),scenarios:JSON.parse(JSON.stringify(scenarios)),activeScenarioId};
    }
  }catch(e){console.warn('シナリオ収集失敗、単一シナリオで保存:',e);}
  return _collectSaveData();
}
function _updateUndoRedoBtns(){
  const u=document.getElementById('btn-undo');
  const r=document.getElementById('btn-redo');
  if(u)u.disabled=_undoStack.length<2;
  if(r)r.disabled=_redoStack.length===0;
}
// ★ パフォーマンス: live()経由のUndo記録は「画面が落ち着いてから」実行する。
//   pushUndoSnap（全状態収集+JSON.stringifyで20〜80ms）を再計算チェーンの
//   ブロッキング処理から外し、入力時の固まり時間を短縮する。
function schedulePushUndoSnap(){
  if(_undoSnapTimer!==null)return; // 既にスケジュール済み
  const run=()=>{_undoSnapTimer=null;pushUndoSnap(true);};
  if(typeof requestIdleCallback==='function'){
    _undoSnapIsIdle=true;
    _undoSnapTimer=requestIdleCallback(run,{timeout:1000});
  }else{
    _undoSnapIsIdle=false;
    _undoSnapTimer=setTimeout(run,200);
  }
}
// 未記録のスナップショットを即時確定する。
// Undo/Redo実行直前に必ず呼ぶこと（遅延中の変更が記録される前に
// 戻してしまい「1手古い状態に戻る」のを防ぐ）。
function _flushUndoSnap(){
  if(_undoSnapTimer===null)return;
  if(_undoSnapIsIdle&&typeof cancelIdleCallback==='function')cancelIdleCallback(_undoSnapTimer);
  else clearTimeout(_undoSnapTimer);
  _undoSnapTimer=null;
  pushUndoSnap(true);
}
// fromLive=true は live()（再計算）経由の自動記録。人が何も操作していない間（戻る/やり直す/CF表切替の
// 直後の自動再計算）は履歴に積まず基準だけ更新する。ボタン操作など直接呼ぶ側は引数なし＝必ず積む。
window._undoUserEdited=true;
['input','change','click','keydown'].forEach(ev=>document.addEventListener(ev,()=>{window._undoUserEdited=true;},true));
function pushUndoSnap(fromLive){
  const snap=_collectSaveData();
  const snapStr=JSON.stringify(snap);
  // ★ パフォーマンス改善: 直前スナップとの比較で再度 JSON.stringify せず、
  //   キャッシュした文字列と比較する（入力ごとに 20〜80ms 短縮）
  if(_lastUndoStr===snapStr) return;
  // ★ 2026-10-30: 戻る/やり直す/CF表切替の直後は、復元に伴う live() の再計算で入力欄が
  //   少し書き換わって「別の状態」に見えることがある。その間は履歴に積まず基準だけ更新する
  //   （積むと redo が消え、「戻る」が1手しか戻れなくなる）
  if(fromLive&&!window._undoUserEdited){ _lastUndoStr=snapStr; return; }
  _lastUndoStr=snapStr;
  _undoStack.push(snap);
  if(_undoStack.length>30){
    _undoStack.shift();
  }
  _redoStack=[];// 新しい操作でRedoスタックをクリア
  _updateUndoRedoBtns();
}
// ★ 2026-10-30: 戻る/やり直す/CF表切替で状態を復元したあとの「落ち着き処理」。
//   復元に伴う再計算を今すぐ済ませ、その結果を履歴の基準(_lastUndoStr)にする。
//   こうしないと、あとから走る live() が入力欄を少し書き換えて「別の状態」として履歴に積み、
//   redo が消えて「戻る」が1手しか戻れなかった。念のため直後の1回分は積まずに基準だけ更新する。
function _undoSettle(){
  try{ if(typeof _liveRun==='function'){ clearTimeout(timer); _livePendingForce=true; _liveRun(); } }catch(e){}
  try{ _lastUndoStr=JSON.stringify(_collectSaveData()); }catch(e){}
  window._undoUserEdited=false; // 次に人が操作するまで、自動再計算による変化は履歴に積まない
}
window._undoSettle=_undoSettle;
function undoState(){
  _flushUndoSnap(); // 遅延中の未記録スナップを先に確定（1手古い状態に戻るのを防止）
  if(_undoStack.length<2)return;
  const cur=_undoStack.pop();
  _redoStack.push(cur);
  if(_redoStack.length>30)_redoStack.shift();
  const prev=_undoStack[_undoStack.length-1];
  // ★ 2026-10-30: 戻した状態の文字列をキャッシュにしておく。null にすると復元後の live() が
  //   同じ状態をもう一度積んで redo を消し、「戻る」が1手しか戻れず「やり直す」も効かなかった
  _lastUndoStr=JSON.stringify(prev);
  _applyData(prev);
  _undoSettle();
  _updateUndoRedoBtns();
}
function redoState(){
  _flushUndoSnap(); // 遅延中の未記録スナップを先に確定
  if(_redoStack.length===0)return;
  const next=_redoStack.pop();
  _undoStack.push(next);
  // ★ 2026-10-30: 同上（やり直した状態を積み直さない）
  _lastUndoStr=JSON.stringify(next);
  _applyData(next);
  _undoSettle();
  _updateUndoRedoBtns();
}
// 保存値からカンマを除去する（旧データの "19,543" 等を救済）
// 文字列にカンマが含まれる場合、数値として再解釈可能ならカンマを除去
function _cleanNumStr(v){
  if(typeof v!=='string')return v;
  if(!v.includes(','))return v;
  const stripped=v.replace(/,/g,'');
  return /^-?\d+(\.\d+)?$/.test(stripped) ? stripped : v;
}
// ═══ v10互換: 入力単位の統一（円 → 万円） ═══
// v9以前は駐車場代・固定資産税・引き渡し前家賃・地代/解体準備金・住み替え固定資産税が
// 「円」入力だったため、旧保存データは読み込み時に万円へ換算する。
// （生活費・管理費・修繕積立金の円入力ブロックは対象外＝円のまま）
function _migrateYenToManV10(d){
  if((parseInt(d.version)||0)>=10)return;
  const conv=v=>{
    const n=parseFloat(String(v??'').replace(/,/g,''));
    return (isFinite(n)&&n!==0)?String(n/10000):v;
  };
  if(d.fields){
    ['parking','prop-tax','rent-before','leasehold-chidai','leasehold-kaitai'].forEach(f=>{
      if(d.fields[f]!==undefined&&d.fields[f]!==null&&d.fields[f]!=='')d.fields[f]=conv(d.fields[f]);
    });
  }
  if(d.mg&&d.mg.parking)d.mg.parking=conv(d.mg.parking);
  (d.mgQATabs||[]).forEach(t=>{
    if(t&&t.state&&t.state.parkMonthly)t.state.parkMonthly=parseFloat(conv(t.state.parkMonthly))||0;
  });
  (d.swapEvents||[]).forEach(ev=>{
    if(ev&&ev.ptx)ev.ptx=parseFloat(conv(ev.ptx))||0;
  });
  d.version='10';
}
// ═══ v11互換: 「退職後の税・社保」を既定OFFへ戻す ═══
// 2026-09-11〜17の間は既定ONだったため、既存CF表の退職前後の数字が従来から
// 変わって見えた（メンバーから「お客様に説明しづらい」との声）。v10以前の
// 保存データは一律OFFへ戻し、v11以降に本人がONにして保存したものは尊重する。
function _migrateRetireTaxOffV11(d){
  if((parseInt(d.version)||0)>=11)return;
  if(d.fields&&d.fields['retire-tax-on']!==undefined)d.fields['retire-tax-on']=false;
  d.version='11';
}
// ===== 静的フィールドのHTML初期値ヘルパー =====
// input: defaultValue / checkbox: defaultChecked / select: selected属性付きoption(なければ先頭)
function _staticFieldDefault(el){
  if(!el)return '';
  if(el.tagName==='SELECT'){
    const opt=[...el.options].find(o=>o.defaultSelected)||el.options[0];
    return opt?opt.value:'';
  }
  return el.defaultValue||'';
}

function _applyData(d){
  try{
    // 万が一タブのキャッシュをクリア（前データの残留を防ぐ）
    window._mgStore=null;
    window._mgMRStore=null;
    window.lastMR=null;
    // 保育料デフォルトの世代: 旧データ(タグなし)は旧デフォルトで計算し続ける
    //（過去に保存されたCF表の計算結果を変えないため）
    window._hoikuDefaultsVer=d.hoikuDefaultsVer||'1';
    // 保存データ全体からカンマ付き数値文字列を救済（再帰的）
    function _scrub(obj){
      if(!obj||typeof obj!=='object')return;
      if(Array.isArray(obj)){obj.forEach(_scrub);return;}
      Object.keys(obj).forEach(k=>{
        const v=obj[k];
        if(typeof v==='string'){obj[k]=_cleanNumStr(v);}
        else if(v&&typeof v==='object'){_scrub(v);}
      });
    }
    try{ _scrub(d); }catch(e){}
    // 旧データ互換: 円入力だった項目を万円へ換算（v10）
    try{ _migrateYenToManV10(d); }catch(e){}
    // 旧データ互換: 退職後の税・社保を既定OFFへ（v11）
    try{ _migrateRetireTaxOffV11(d); }catch(e){}
    setType(d.type||'mansion');
    var _defs={'h-death-age':'83','w-death-age':'88','retire-age':'60','w-retire-age':'60','pension-h-start':'22','pension-w-start':'22','pension-h-receive':'65','pension-w-receive':'65'};
    // 旧データ互換: 引越費用と家具・家電を統合（moving-cost に合算、furniture-init を0に）
    if(d.fields){
      const _moveV=parseFloat(String(d.fields['moving-cost']||'').replace(/,/g,''))||0;
      const _furnV=parseFloat(String(d.fields['furniture-init']||'').replace(/,/g,''))||0;
      if(_furnV>0){
        d.fields['moving-cost']=String(_moveV+_furnV);
        d.fields['furniture-init']='0';
      }
    }
    // ★ 残留バグ根絶(2026-09-13): 復元を「データにあるキーだけ適用」から
    //   「_STATIC_FIELDS全件駆動」に変更。旧方式では保存データに無いフィールドが
    //   直前のCF表・直前のお客様の値のまま画面に残留し、
    //   「昔の手取りデータが額面モード扱いになる」「預貯金が別CF表の値に化ける」
    //   等の事故が起きていた。データに無いフィールドはHTML初期値へ強制リセットする。
    const _f=d.fields||{};
    _STATIC_FIELDS.forEach(id=>{
      const el=$(id); if(!el)return;
      const has=Object.prototype.hasOwnProperty.call(_f,id)&&_f[id]!==undefined&&_f[id]!==null;
      if(el.type==='checkbox'){
        el.checked=has?!!_f[id]:el.defaultChecked;
      }else if(has){
        el.value=_f[id]||_defs[id]||''; // 従来どおり空値は既定値で救済
      }else if(el.tagName==='SELECT'){
        el.value=_staticFieldDefault(el); // selectは''でなくHTML初期選択へ（income-input-mode→net 等）
      }else{
        el.value=_defs[id]||'';
      }
    });
    // 後方互換: 過去バージョンで _STATIC_FIELDS 外だったキーも従来どおり適用
    Object.entries(_f).forEach(([id,val])=>{
      if(_STATIC_FIELDS.includes(id))return;
      const el=$(id); if(!el)return;
      if(el.type==='checkbox')el.checked=!!val; else el.value=val||_defs[id]||'';
    });
    // 後方互換(2026-09-13): 旧「世帯一括」の入力モード(income-input-mode)で保存された
    // データは、夫婦それぞれの新モード欄(h/w-income-mode)に同じ値を適用する
    if(!Object.prototype.hasOwnProperty.call(_f,'h-income-mode')&&_f['income-input-mode']){
      const _m=(_f['income-input-mode']==='gross')?'gross':'net';
      const _hm=$('h-income-mode'); if(_hm)_hm.value=_m;
      const _wm=$('w-income-mode'); if(_wm)_wm.value=_m;
    }
    // フラット35金利: 選択肢が動的生成のため、データに欄が無い場合は
    // 先頭「手動入力」に落ちてしまう → 新規作成と同じ「最新月の金利を自動適用」で補正
    //（保存データに値がある場合は上の適用値がそのまま尊重される）
    if(!Object.prototype.hasOwnProperty.call(_f,'flat-rate-month')&&typeof initFlatRateSelect==='function'){
      try{ initFlatRateSelect(); }catch(e){}
    }
    // 定期借地権チェックの body 表示同期
    if(typeof toggleLeasehold==='function') toggleLeasehold();
    cfOverrides=d.cfOverrides||{};
    mgOverrides=d.mgOverrides||{};
    cfCellColors=(typeof _ccNormalize==='function')?_ccNormalize(d.cfCellColors):{cf:{},mg:{}}; // セル・行の色（旧データは無し）
    // 注釈・補足メモ（各CF表=シナリオごとに独立。旧データは項目が無いため現在値=移行値を維持）
    if(d.cfSummaryNote!==undefined)window._cfSummaryNote=d.cfSummaryNote||'';
    _cfStartYear=(d.cfStartYear===undefined||d.cfStartYear===null)?null:parseInt(d.cfStartYear);
    cfCustomRows=d.cfCustomRows||[];
    mgCustomRows=d.mgCustomRows||[];
    _cfCustomId=d._cfCustomId||0;
    // ★ バグ修正(2026-06): これらは _collectDynamic() 内で d に書かれ data.dynamic.* に格納される。
    //   以前は d.lcBikou を直読みしていたため undefined → 常に初期化されてしまっていた。
    //   data.dynamic.* を優先し、旧形式の data.* もフォールバックとして許容（後方互換）。
    const _dyn = d.dynamic || {};
    _lcBikou=(typeof _dyn.lcBikou==='object'&&_dyn.lcBikou)?_dyn.lcBikou:(d.lcBikou||{});
    _cfRowLabels=(typeof _dyn.cfRowLabels==='object'&&_dyn.cfRowLabels)?_dyn.cfRowLabels:(d.cfRowLabels||{});
    // CF表 収入・支出の行の並び（記録のない古いファイルは初期の並び）
    {const _ro=(typeof _dyn.cfRowOrder==='object'&&_dyn.cfRowOrder)?_dyn.cfRowOrder:(d.cfRowOrder||{});
     _cfRowOrder={inc:Array.isArray(_ro.inc)?_ro.inc.slice():[],exp:Array.isArray(_ro.exp)?_ro.exp.slice():[]};}
    // 下落シミュレーション
    const _dynShocks = Array.isArray(_dyn.marketShocks) ? _dyn.marketShocks : (Array.isArray(d.marketShocks) ? d.marketShocks : []);
    marketShocks = _dynShocks;
    const _dynIdxMap = (_dyn.secIndexMap && typeof _dyn.secIndexMap==='object') ? _dyn.secIndexMap : ((d.secIndexMap && typeof d.secIndexMap==='object') ? d.secIndexMap : {});
    secIndexMap = _dynIdxMap;
    const _dynCmpOn = (_dyn.marketShockCompareOn===undefined) ? d.marketShockCompareOn : _dyn.marketShockCompareOn;
    marketShockCompareOn = (_dynCmpOn===undefined) ? true : !!_dynCmpOn;
    // ★ C3修正: 下落シミュ「適用ON/OFF」 (marketShockEnabled) も復元
    const _dynEnabled = (_dyn.marketShockEnabled===undefined) ? d.marketShockEnabled : _dyn.marketShockEnabled;
    if(typeof marketShockEnabled!=='undefined'){
      marketShockEnabled = (_dynEnabled===undefined) ? true : !!_dynEnabled;
      // UI ボタンの表示も同期
      if(typeof _mspSyncEnabledUi==='function') _mspSyncEnabledUi();
    }
    // IDカウンタを再同期
    if(marketShocks.length>0){_marketShockId=Math.max(...marketShocks.map(s=>parseInt(s.id)||0));}
    // フラット35復元
    loanCategory=d.loanCategory||'standard';
    flat35Sub=d.flat35Sub||'flat35';
    // 世帯タイプ復元
    ['wife-age','w-death-age'].forEach(id=>{const e=$(id);if(e)e._savedValue='';});   // 前に単身へ切り替えたときの値を使わない
    if(typeof setHouseholdType==='function')setHouseholdType(d.householdType||'couple');
    // マンション選択復元
    _selectedMansionId=d._selectedMansionId||'';
    if(_selectedMansionId){const msel=$('mansion-select');if(msel)msel.value=_selectedMansionId;}
    else _resetMansionSel(); // マンションなしの表を開いたとき、選択欄に前の表のマンションが残らないように
    // ★ 復元中フラグ: ペア自動配分・半々初期化・総額モードの裏書き換え等の
    //   「編集時ヘルパー」を全停止する（復元途中は前のCF表のモードが残っており、
    //   復元済みの値を書き換えてCF表間の干渉バグを起こしていた）
    window._restoringData=true;
    try{ _restoreDynamic(d.dynamic); }
    finally{ window._restoringData=false; }
    calcLoanAmt();calcDelivery();initLCComma();
    if(typeof validateNisaLimits==='function') validateNisaLimits();
    // ★ 復元中フラグ: setFlat35Sub 内の「金利テーブル再適用」を止め、
    //   保存されたフラット金利（手動調整含む）が最新月の値で上書きされるのを防ぐ
    window._restoringData=true;
    try{
      if(typeof setLoanCategory==='function')setLoanCategory(loanCategory);
      if(typeof setFlat35Sub==='function'&&loanCategory==='flat35')setFlat35Sub(flat35Sub);
    }finally{ window._restoringData=false; }
    if(typeof syncLoanDansinUI==='function')syncLoanDansinUI();
    // 万が一Q&Aタブ（複数タブ）復元
    if(typeof mgQA_tabs !== 'undefined' && Array.isArray(mgQA_tabs)){
      mgQA_tabs.length = 0;  // 配列を空に（const配列の場合のみ）
      if(Array.isArray(d.mgQATabs)){
        d.mgQATabs.forEach(t=>mgQA_tabs.push(JSON.parse(JSON.stringify(t))));
      }
      // 旧データ: 種類なし→死亡、共有だった上書き・追加行→各タブに同じ内容を配る
      if(typeof mgQA_migrateTabs==='function') mgQA_migrateTabs(d.mgOverrides, d.mgCustomRows);
      // 表示中のタブがあればその上書きを指す（Undo時に他タブの内容で上書きしないため）
      if(typeof mgQA_loadOverrides==='function'){
        const _act=mgQA_tabs.find(t=>t.id===window._mgQA_activeTabId);
        if(_act) mgQA_loadOverrides(_act);
        else { mgOverrides={}; mgCustomRows=[]; }
      }
      // mgQA_counter（タブ名採番）復元：保存値があれば採用、無ければ既存タブから推定
      if(typeof mgQA_counter !== 'undefined'){
        if(d.mgQACounter && typeof d.mgQACounter==='object'){
          mgQA_counter.h = parseInt(d.mgQACounter.h)||0;
          mgQA_counter.w = parseInt(d.mgQACounter.w)||0;
        } else {
          mgQA_counter.h = mgQA_tabs.filter(t=>t.target==='h').length;
          mgQA_counter.w = mgQA_tabs.filter(t=>t.target==='w').length;
        }
      }
      // activeTabId は setRTab('cf') により後でクリアされるため復元しない
      if(typeof mgQA_renderTabs==='function') mgQA_renderTabs();
    }
    // 育休ヒント再計算
    if(typeof updateMatLeaveJointHint==='function') setTimeout(updateMatLeaveJointHint, 50);
    // 年金繰上げ・繰下げヒント再計算
    if(typeof updatePensionAdjustHint==='function') setTimeout(()=>{updatePensionAdjustHint('h');updatePensionAdjustHint('w');}, 50);
    // 収入の入力モード（額面/手取り）に応じてラベル・働き方区分行を復元
    if(typeof applyIncomeModeLabels==='function') applyIncomeModeLabels();
    // 読込後は必ずメインCF表タブに戻す
    if(typeof setRTab==='function')setRTab('cf');
    // ②資産の高密度UI（バッジ・チップ・財形カード表示・薄字）を復元データに合わせて更新
    ['h','w'].forEach(p=>{const zc=document.getElementById('zaikei-card-'+p);if(zc)zc.dataset.open='';});
    if(typeof refreshAssetUI==='function')try{refreshAssetUI();}catch(e){}
    live();render();
  }catch(err){
    alert('読み込みに失敗しました。\n\nエラー詳細: '+err.message+'\n発生箇所: '+(err.stack||'').split('\n').slice(0,3).join('\n'));
    console.error('Apply data error:',err);
  }
}
function _fmtDate(d){
  if(!d)return '-';
  if(typeof d==='number')d=new Date(d);
  return `${d.getFullYear()}/${String(d.getMonth()+1).padStart(2,'0')}/${String(d.getDate()).padStart(2,'0')} ${String(d.getHours()).padStart(2,'0')}:${String(d.getMinutes()).padStart(2,'0')}`;
}
function _fmtSize(bytes){
  if(bytes<1024)return bytes+'B';
  if(bytes<1024*1024)return (bytes/1024).toFixed(1)+'KB';
  return (bytes/(1024*1024)).toFixed(1)+'MB';
}

// localStorage→IndexedDB自動移行（初回のみ）
async function _migrateFromLocalStorage(){
  const old=localStorage.getItem('cf_slots_v9');
  if(!old)return;
  try{
    const slots=JSON.parse(old);
    for(const s of slots){
      const existing=await dbGet(s.name);
      if(!existing){
        await dbPut({name:s.name, savedAt:s.savedAt, updatedAt:Date.now(), data:s.data});
      }
    }
    localStorage.removeItem('cf_slots_v9');
  }catch(e){console.warn('localStorage移行エラー:',e);}
}

// ===== シートの全状態をリセット（ダイアログ無し、内部利用） =====
function _resetSheetState(){
  ['wife-age','w-death-age'].forEach(id=>{const e=document.getElementById(id);if(e)e._savedValue='';});   // 前のお客様の奥様の年齢を残さない
  // 全フィールドをクリア（デフォルト値があるものは復元）
  var _defaults={'h-death-age':'83','w-death-age':'88','retire-age':'60','w-retire-age':'60','pension-h-start':'22','pension-w-start':'22','pension-h-receive':'65','pension-w-receive':'65'};
  // ★ 残留バグ根絶(2026-09-13): 旧実装は checkbox にも .value を代入していて
  //   チェック状態が前のお客様のまま残留、select は '' 代入で選択が不定になっていた。
  //   checkbox は defaultChecked、select はHTML初期選択（額面/手取り→手取り 等）へ戻す。
  _STATIC_FIELDS.forEach(id=>{
    const el=$(id); if(!el)return;
    if(el.type==='checkbox'){ el.checked=el.defaultChecked; }
    else if(el.tagName==='SELECT'){ el.value=_staticFieldDefault(el); }
    else { el.value=_defaults[id]||''; }
  });

  // グローバル状態リセット
  cfOverrides={};
  mgOverrides={};
  cfCellColors={cf:{},mg:{}};
  cfCustomRows=[];
  mgCustomRows=[];
  _cfCustomId=0;
  // ②資産UI: 財形カードの手動オープン状態もリセット（前のお客様の表示残留防止）
  ['h','w'].forEach(p=>{const zc=document.getElementById('zaikei-card-'+p);if(zc)zc.dataset.open='';});
  _cfStartYear=null;
  _lcBikou={};
  marketShocks=[];
  secIndexMap={};
  _marketShockId=0;
  marketShockCompareOn=true;
  _cfRowLabels={};
  _cfRowOrder={inc:[],exp:[]};
  // 万が一タブのキャッシュもクリア
  window._mgStore=null;
  window._mgMRStore=null;
  window.lastMR=null;
  // 万が一Q&Aタブ（複数タブ）もクリア
  if(typeof mgQA_tabs !== 'undefined' && Array.isArray(mgQA_tabs)){
    mgQA_tabs.length = 0;
    window._mgQA_activeTabId = null;
    if(typeof mgQA_renderTabs==='function') mgQA_renderTabs();
  }
  if(typeof mgQA_counter !== 'undefined'){
    mgQA_counter.h = 0;
    mgQA_counter.w = 0;
  }

  // 動的要素をすべて削除
  // 子ども
  if($('children-cont'))$('children-cont').innerHTML='';
  cCnt=0;
  // その他家族
  // ★ B2修正: 旧コードは ID 'other-member-cont'（s抜け）。正しくは 'other-members-cont'。
  //   typo のため「新規作成」ボタンで前のお客様の祖父母等の入力が DOM に残っていた。
  if($('other-members-cont'))$('other-members-cont').innerHTML='';
  otherMemberCnt=0;
  // 収入ステップ
  ['h','w'].forEach(p=>{if($(`${p}-income-cont`))$(`${p}-income-cont`).innerHTML='';});
  hIncomeCnt=0;wIncomeCnt=0;
  // 生活費ステップ
  if($('lc-steps-cont'))$('lc-steps-cont').innerHTML='';
  lsCnt=0;
  // 特別支出
  if($('extra-cont'))$('extra-cont').innerHTML='';
  extraCnt=0;
  // 産休育休
  if($('leave-cont'))$('leave-cont').innerHTML='';
  lvCnt=0;
  // その他収入
  if($('other-income-cont'))$('other-income-cont').innerHTML='';
  otherIncomeCnt=0;
  // 車
  if($('car-list'))$('car-list').innerHTML='';
  carCnt=0;
  // 現有車（既保有）
  if($('existing-car-list'))$('existing-car-list').innerHTML='';
  if(typeof existingCarCnt!=='undefined')existingCarCnt=0;
  // ★ バグ修正: 買い替え(住み替え)イベントのクリア漏れ → 新規作成で前のお客様のデータが残留していた
  if($('swap-events-cont'))$('swap-events-cont').innerHTML='';
  if(typeof _swapCnt!=='undefined')_swapCnt=0;
  // 繰上返済シミュレーションの入力行もクリア（前客データ残留防止）
  ['s','h','w'].forEach(o=>{const c=$(`pp-cont-${o}`);if(c)c.innerHTML='';});
  if(typeof _ppRowCnt!=='undefined')_ppRowCnt=0;
  // ★ 自動チェックで発見: 以下の手入力欄も「復元」では消すが「新規作成」では消えず、
  //    前のお客様のデータが残留していた（swap-events-cont と同じ型）。
  // 繰上返済（手入力ステップ）
  if($('rep-steps-cont'))$('rep-steps-cont').innerHTML='';
  if(typeof repStepCnt!=='undefined')repStepCnt=0;
  // 万一（新しい画面になる前の設定）
  window._mgLegacy=null;
  // 市場シミュ表示（裏データ marketShocks は既にリセット済。表示だけ作り直し）
  if($('msp-index-list'))$('msp-index-list').innerHTML='';
  if($('msp-shock-list'))$('msp-shock-list').innerHTML='';
  // 一時払い保険
  ['h','w'].forEach(p=>{if($(`ins-lump-cont-${p}`))$(`ins-lump-cont-${p}`).innerHTML='';});
  insLumpCnt=0;
  // 積立保険
  ['h','w'].forEach(p=>{if($(`ins-savings-cont-${p}`))$(`ins-savings-cont-${p}`).innerHTML='';});
  insSavCnt=0;
  // 有価証券
  ['h','w'].forEach(p=>{if($(`securities-cont-${p}`))$(`securities-cont-${p}`).innerHTML='';});
  secCnt=0;
  // 修繕周期
  if($('repair-cont'))$('repair-cont').innerHTML='';
  repairCnt=0;
  // 金利ステップ
  if($('rate-cont'))$('rate-cont').innerHTML='';
  rCnt=0; if($('btn-add-rate'))$('btn-add-rate').style.display='';
  // ペアローン金利ステップ
  ['h','w'].forEach(p=>{if($(`rate-${p}-cont`))$(`rate-${p}-cont`).innerHTML='';if($(`btn-add-rate-${p}`))$(`btn-add-rate-${p}`).style.display='';});
  rHCnt=0;rWCnt=0;

  // フラグリセット
  carOwn=true;parkOwn=true;
  retirePayOn=true;wRetirePayOn=true;
  pairLoanMode=false;
  jointLoanMode=false;
  if(typeof syncLoanDansinUI==='function')syncLoanDansinUI();
  // 修繕積立金 手入力チェックをリセット
  const repChk0=document.getElementById('rep-manual-toggle');
  if(repChk0){repChk0.checked=false;if(typeof toggleRepManual==='function')toggleRepManual();}

  // UI状態リセット（live()呼び出しを一時抑制して最後に1回だけ実行）
  const _origLive=window.live;
  window.live=()=>{};
  setType('mansion');
  if(typeof setCarOwn==='function')setCarOwn(true);
  if(typeof setParkOwn==='function')setParkOwn(true);
  if(typeof setRetirePay==='function')setRetirePay(true);
  if(typeof setWRetirePay==='function')setWRetirePay(true);
  window._fundingBk=null; // 前のお客様の資金計画バックアップを破棄（復元混入防止）
  window._cfSummaryNote=''; // 注釈・補足メモも白紙に（前のお客様のメモ残留防止）
  if(typeof setFundingMode==='function')setFundingMode('detail'); // 資金計画モードを既定に戻す
  // ★ 2026-10-29: 白紙化で消し忘れていた3つ（前のお客様の値が新しいCF表に残っていた）
  //  1) 頭金の出どころ（自己資金/贈与/その他）の選択
  if(typeof setDownType==='function')setDownType('own');
  //  ★ 2026-12-12: 諸費用（現金/ローン組込み/その他）と引越（自己資金/その他）のボタン表示も既定に戻す
  if(typeof setCostType==='function')setCostType('cash');
  if(typeof setMoveType==='function')setMoveType('own');
  //  2) 頭金・諸費用・引越「その他」の自由記述（入力欄＋ブラウザ保存。CF表の表示はブラウザ保存を読む）
  [['down-other-text','cf_down_other_text'],['cost-other-text','cf_cost_other_text'],['move-other-text','cf_move_other_text']].forEach(([id,key])=>{
    const el=$(id); if(el)el.value='';
    try{localStorage.setItem(key,'');}catch(e){}
  });
  window.live=_origLive;
  //  3) 引き渡しまでの年数の隠し値（delivery）と家賃（引渡前）行の表示。引き渡し年の欄は空に戻るのに
  //     隠し値だけ前の「3年後」等が残り、ローン開始がずれたまま計算されていた
  if(typeof calcDelivery==='function'){ const _l2=window.live; window.live=()=>{}; try{calcDelivery();}finally{window.live=_l2;} }

  // デフォルト要素は追加しない（完全白紙状態）
  // 子ども・収入ステップ・特別支出・車・修繕周期は
  // ユーザーが必要に応じて追加する
  // 駐車場の終了年齢: 新規作成時は「車を手放す年齢」と同じ（車が無い白紙では車の既定70歳）。
  // ※ 保存ファイルの読込は _applyData 側で保存値をそのまま入れるので、古いファイルの「空欄＝ずっと」は変わらない
  if(typeof _applyParkToAgeDefault==='function')_applyParkToAgeDefault();

  // fvd()/||デフォルトが非ゼロの項目に明示的に0を設定
  ['sqm','furn-cycle','furn-cost'].forEach(id=>{
    if($(id))$(id).value=0;
  });

  initLCComma();
  // 収入の入力モードをリセットしたのでラベル・働き方区分行の表示も同期
  if(typeof applyIncomeModeLabels==='function')applyIncomeModeLabels();
  // フラット35金利: リセット後は最新月の金利を自動適用（空のまま古いフォールバック値で
  // 計算されるのを防ぐ。保存データ読込時はこの後の復元処理で保存値に上書きされる）
  if(typeof initFlatRateSelect==='function')initFlatRateSelect();
  // 保育料デフォルト: 新規作成は現行世代（一律12万）
  window._hoikuDefaultsVer='2';
  // マンション選択も白紙に（前のお客様のマンションの修繕積立金単価・値上げ予定が新しい表に残っていた）
  _resetMansionSel();

  _lastInputHash='';  // ハッシュキャッシュをリセットして強制再描画
}

// ===== 新規作成（オールリセット、ダイアログ付き・Undo履歴クリア・自動保存） =====
// マンション選択を「選択なし」に戻す（選択欄・専有面積行・自動入力ヒント・修繕積立金の自動表示）
function _resetMansionSel(){
  _selectedMansionId='';
  const msel=$('mansion-select'); if(msel)msel.value='';
  const sr=$('mansion-sqm-row'); if(sr)sr.style.display='none';
  const mh=$('mansion-auto-hint'); if(mh)mh.style.display='none';
  if(typeof _renderRepAutoDisplay==='function')_renderRepAutoDisplay();
}

async function newCFSheet(){
  // 未保存確認
  const msg='現在のデータを破棄して新規作成します。\n\n先にファイルに保存しますか？';
  const save=confirm(msg);
  if(save){
    await exportJSON();
  }
  if(!confirm('本当に全データをリセットして新規作成しますか？\nこの操作は元に戻せません。'))return;

  // ★ 2026-10-29: 複製したCF表（CF表2など）のタブも消す。以前は残っていて、前のお客様の数字が
  //   他のタブに入ったままだった。消す前に全部「復元」のゴミ箱へ入れる（30日間は元に戻せる）
  try{
    const cur=scenarios.find(s=>s.id===activeScenarioId);
    if(cur){ try{ cur.data=_collectSaveData(); }catch(e){} }
    const trash=_loadScenTrash();
    scenarios.forEach(s=>{ if(s.data) trash.push({name:s.name, data:s.data, deletedAt:Date.now()}); });
    _saveScenTrash(trash);
  }catch(e){}
  scenarios=[{id:1,name:'CF表1',data:null,memo:''}];
  activeScenarioId=1; scenarioCnt=1;
  if(typeof renderScenarioTabs==='function') renderScenarioTabs();

  _resetSheetState();
  // ★ 万が一のタブを開いたまま新規作成すると、右側が万が一の表のまま残っていたので、通常のCF表に戻す
  window._mgIn=(typeof mgIn_default==='function')?mgIn_default():window._mgIn;
  if(typeof setRTab==='function') setRTab('cf');

  // Undo/Redo履歴もクリア（CF表ごとの履歴も全部）
  if(typeof _scenUndoResetAll==='function')_scenUndoResetAll();
  _undoStack=[];_redoStack=[];
  _updateUndoRedoBtns();

  // 自動保存を上書き
  try{
    await dbPut({name:AUTOSAVE_KEY, savedAt:_fmtDate(new Date()), updatedAt:Date.now(), data:_collectSaveData()});
  }catch(e){}

  live();
  alert('新規CF表を作成しました。');
}

// ===== 自動保存 =====
function scheduleAutoSave(){
  clearTimeout(_autoSaveTimer);
  _autoSaveTimer=setTimeout(async()=>{
    try{
      // ★ scenarios含む完全状態で保存（複製CF表が消えないように）
      await dbPut({name:AUTOSAVE_KEY, savedAt:_fmtDate(new Date()), updatedAt:Date.now(), data:_collectFullState()});
      // ★ クラウド同期（cloud-sync.js）: 「未送信の変更あり」の印だけ付ける（送るのは手が止まってから1分以内）
      if(typeof _csNoteLocalChange==='function')_csNoteLocalChange();
    }catch(e){}
  },2000);
}
// ページ離脱・非表示時に即座保存（Ctrl+Shift+R等でデバウンス前にリロードされるのを防止）
// IndexedDBは非同期のため、navigateが先に走るとデータが消える可能性あり。
// そのためlocalStorageへ同期的にバックアップする（saveAndRefreshと同じ仕組み）
function _saveNow(){
  // ★ 白紙上書き防止(2026-09-26): 起動直後（自動保存の復元が終わる前）に
  //   タブを閉じる/切り替える/リロードすると、まだ白紙の画面状態で
  //   自動保存を上書きしてお客様データが消える危険があった。
  //   復元試行の完了(window._restoreDone)までは離脱時保存をスキップする。
  if(!window._restoreDone)return;
  try{
    // フォーカス中の入力欄を確定（amt-inp等のblurフォーマットを走らせる）
    if(document.activeElement && document.activeElement.blur && document.activeElement!==document.body){
      document.activeElement.blur();
    }
    // ★ scenarios含む完全状態で保存（複製CF表が消えないように）
    const data=_collectFullState();
    // ★ localStorageへ同期保存（IndexedDBが間に合わなくてもこれが残る）
    try{ localStorage.setItem('cf_refresh_backup_v1', JSON.stringify({data, ts:Date.now()})); }catch(e){}
    // IndexedDBへも非同期で保存試行
    // ★ storeなし残骸DBの端末では transaction が NotFoundError になるため、
    //   openDB済みの接続(_db=自己修復済み)を優先。無ければ生openするが、
    //   離脱中に重い再構築はせず「store無しなら諦める」(localStorageバックアップが残る)
    const entry={name:AUTOSAVE_KEY, savedAt:_fmtDate(new Date()), updatedAt:Date.now(), data:data};
    // ★ クラウド同期: 画面を離れる前に未送信分を送る（待たない。間に合わなければ次回開いたとき送る）
    if(typeof _csFlushOnHide==='function'){try{_csFlushOnHide(data);}catch(e){}}
    const _put=db=>{try{if(db&&db.objectStoreNames.contains(STORE_NAME)){const tx=db.transaction(STORE_NAME,'readwrite');tx.objectStore(STORE_NAME).put(entry);}}catch(e){}};
    if(_db){_put(_db);}
    else{
      const req=indexedDB.open(DB_NAME,DB_VERSION);
      req.onupgradeneeded=e=>{const db=e.target.result;if(!db.objectStoreNames.contains(STORE_NAME))db.createObjectStore(STORE_NAME,{keyPath:'name'});};
      req.onsuccess=e=>_put(e.target.result);
      req.onerror=()=>{};  // VersionError等も握りつぶす(バックアップ済み)
    }
  }catch(e){}
}
window.addEventListener('beforeunload',_saveNow);
window.addEventListener('pagehide',_saveNow);  // モバイル/iOSはbeforeunloadが信頼できないためpagehideも
document.addEventListener('visibilitychange',()=>{if(document.visibilityState==='hidden')_saveNow();});
// 更新ボタン：先に保存してからページ遷移（2秒デバウンス前に遷移するとデータが消えるのを防止）
async function saveAndRefresh(){
  clearTimeout(_autoSaveTimer);
  // フォーカス中の入力欄を確定（blurイベントでフォーマット処理が走るため）
  try{ if(document.activeElement && document.activeElement.blur) document.activeElement.blur(); }catch(e){}
  // 少し待ってからデータ収集（blur後のDOM反映を待つ）
  await new Promise(r=>setTimeout(r, 50));
  let data=null;
  // ★ scenarios含む完全状態で保存（複製CF表が消えないように）
  try{ data=_collectFullState(); }catch(e){ console.error('データ収集エラー:',e); }
  // ★ 同期的にlocalStorageへバックアップ（IndexedDBが失敗してもこれが残る）
  if(data){
    try{ localStorage.setItem('cf_refresh_backup_v1', JSON.stringify({data, ts:Date.now()})); }catch(e){console.warn('localStorage保存失敗:',e);}
  }
  // 非同期でIndexedDBにも保存（失敗してもlocalStorageに残っているのでOK）
  if(data){
    try{
      await dbPut({name:AUTOSAVE_KEY, savedAt:_fmtDate(new Date()), updatedAt:Date.now(), data:data});
    }catch(e){ console.warn('IndexedDB保存失敗（localStorageバックアップを利用）:',e); }
    // ★ クラウド同期: 更新の前に未送信分を送っておく（最大2秒だけ待つ。間に合わなければ次回開いたとき送る）
    if(typeof _csNoteLocalChange==='function'&&typeof _csFlushAutosave==='function'){
      try{_csNoteLocalChange();await Promise.race([_csFlushAutosave(false,data),new Promise(r=>setTimeout(r,2000))]);}catch(e){}
    }
  }
  window.location.href=window.location.pathname+'?v='+Date.now();
}
window.saveAndRefresh = saveAndRefresh;
// ★ シナリオを含む完全な状態の復元処理（restoreAutoSave で複製CF表が消えないように）
function _restoreScenarios(data){
  if(!data)return;
  if(Array.isArray(data.scenarios)&&data.scenarios.length>0){
    scenarios=JSON.parse(JSON.stringify(data.scenarios));
    activeScenarioId=data.activeScenarioId||scenarios[0].id;
    scenarioCnt=Math.max(...scenarios.map(s=>s.id));
  }else{
    scenarios=[{id:1,name:'CF表1',data:data}];
    activeScenarioId=1;scenarioCnt=1;
  }
  if(typeof renderScenarioTabs==='function')renderScenarioTabs();
  if(typeof _scenUndoResetAll==='function')_scenUndoResetAll(); // 前のデータの「戻る」履歴を持ち込まない
  if(typeof scenPurgeForeign==='function')scenPurgeForeign(); // 別のお客様のタブが混ざっていたら片づける
}

async function restoreAutoSave(){
  try{
    await _restoreAutoSaveInner();
  }finally{
    // ★ 白紙上書き防止(2026-09-26): 復元の試行が終わるまでは _saveNow を動かさない。
    //   成功・データなし・例外のいずれでも必ず立てる（新規ユーザーの保存を止めないため）
    window._restoreDone=true;
  }
}
async function _restoreAutoSaveInner(){
  // 1. まず更新ボタンのlocalStorageバックアップを確認（最新で確実）
  let restored=false;
  try{
    const raw=localStorage.getItem('cf_refresh_backup_v1');
    if(raw){
      const parsed=JSON.parse(raw);
      // 5分以内のバックアップなら採用（古いものは無視）
      if(parsed && parsed.data && parsed.ts && (Date.now()-parsed.ts)<5*60*1000){
        _applyData(parsed.data);
        _restoreScenarios(parsed.data);  // ★ シナリオも復元
        _autoSaveRestored=true;
        restored=true;
        // 採用したら削除（次回以降はIndexedDBから読む）
        localStorage.removeItem('cf_refresh_backup_v1');
      }
    }
  }catch(e){console.warn('localStorageバックアップ読込失敗:',e);}
  // 2. localStorageが無ければIndexedDB
  if(!restored){
    try{
      const entry=await dbGet(AUTOSAVE_KEY);
      if(entry&&entry.data){
        _applyData(entry.data);
        _restoreScenarios(entry.data);  // ★ シナリオも復元
        _autoSaveRestored=true;
      }
    }catch(e){}
  }
}

// ===== パネルUI =====
async function openSlotPanel(){
  document.getElementById('slot-modal')?.remove();
  // ★ 別端末などでブラウザのデータ保存機能(IndexedDB)が使えないと、ここで失敗して
  //   「押しても無反応」に見えていた → 原因と代替手段をわかりやすく案内する
  let slots,totalSize;
  try{
    slots=await dbGetAll();
    totalSize=await dbEstimateSize();
  }catch(err){
    alert('保存/読込の画面を開けませんでした。\n\n'
      +'この端末のブラウザで「データ保存機能(IndexedDB)」が使えない状態の可能性があります。\n'
      +'・プライベート(シークレット)ウィンドウで開いている\n'
      +'・ブラウザ設定でサイトデータの保存がブロックされている\n'
      +'などが主な原因です。\n\n'
      +'代わりに「ファイルに保存」「ファイルから復元」ボタンをご利用ください。\n\n'
      +'（技術情報: '+((err&&err.message)||err)+'）');
    return;
  }
  const rawName=_v('client-name')||'';
  const clientName=rawName&&!rawName.endsWith('様')?rawName+'様':rawName;
  const slotCount=slots.length;

  // ★ クラウド同期（cloud-sync.js、ログイン＋合言葉が済んだ端末だけ）: クラウドの一覧を取り、
  //   端末内より新しいものには「☁ 新しい版あり」、端末内に無いものは「☁ クラウドのみ」として並べる
  const cloudOn=(typeof _csState==='function')&&_csState().ready;
  const cloudList=cloudOn&&(typeof csListCloudSafe==='function')?await csListCloudSafe():null;
  const cloudMap=new Map((cloudList||[]).map(c=>[c.name,c]));
  const _esc=n=>n.replace(/'/g,"\\'");
  const _badge=(text,bg,color)=>`<span style="font-size:9px;font-weight:700;padding:1px 6px;border-radius:999px;background:${bg};color:${color};white-space:nowrap">${text}</span>`;
  const _cloudBtn=(label,fn,title)=>`<button onclick="${fn}" title="${title||''}" style="font-size:11px;padding:4px 10px;background:#eff6ff;color:#1e40af;border:1px solid #bfdbfe;border-radius:5px;cursor:pointer;white-space:nowrap;font-weight:600">${label}</button>`;
  const rows=slots.map(s=>{
    const c=cloudMap.get(s.name);
    let badge='',extra='';
    if(cloudList){
      if(!c){badge=_badge('この端末のみ','#f1f5f9','#64748b');extra=_cloudBtn('↑ クラウドに保存',`csPushSlotByName('${_esc(s.name)}')`,'この端末の内容をクラウドに保存する');}
      else if((c.updatedAt||0)>(s.updatedAt||0)){badge=_badge('☁ 新しい版あり '+_fmtDate(c.updatedAt),'#dbeafe','#1e40af');extra=_cloudBtn('☁ クラウドから取り出す',`csPullSlot('${_esc(s.name)}')`,'クラウドの新しい版を取り出して開く');}
      else if((c.updatedAt||0)<(s.updatedAt||0)){badge=_badge('この端末の方が新しい','#fef3c7','#92400e');extra=_cloudBtn('↑ クラウドに保存',`csPushSlotByName('${_esc(s.name)}')`,'この端末の内容でクラウドを更新する');}
      else{badge=_badge('☁ 同期済み','#dcfce7','#166534');}
    }
    return `
      <div style="display:flex;align-items:center;gap:8px;padding:9px 0;border-bottom:1px solid #f1f5f9">
        <div style="flex:1;min-width:0">
          <div style="font-weight:700;font-size:12px;color:#1e3a5f;white-space:nowrap;overflow:hidden;text-overflow:ellipsis">${s.name}</div>
          <div style="font-size:10px;color:#94a3b8;margin-top:1px;display:flex;gap:6px;align-items:center;flex-wrap:wrap">${_fmtDate(s.updatedAt)} 保存 ${badge}</div>
        </div>
        ${extra}
        <button onclick="loadSlot('${_esc(s.name)}')" style="font-size:11px;padding:4px 12px;background:#2d7dd2;color:#fff;border:none;border-radius:5px;cursor:pointer;white-space:nowrap;font-weight:600">読込</button>
        <button onclick="deleteSlot('${_esc(s.name)}')" style="font-size:11px;padding:4px 8px;background:#fee2e2;color:#dc2626;border:1px solid #fca5a5;border-radius:5px;cursor:pointer" title="削除">削除</button>
      </div>`;
  });
  const localNames=new Set(slots.map(s=>s.name));
  const cloudOnly=(cloudList||[]).filter(c=>!localNames.has(c.name));
  cloudOnly.forEach(c=>{
    rows.push(`
      <div style="display:flex;align-items:center;gap:8px;padding:9px 0;border-bottom:1px solid #f1f5f9;background:#f8fbff">
        <div style="flex:1;min-width:0">
          <div style="font-weight:700;font-size:12px;color:#1e3a5f;white-space:nowrap;overflow:hidden;text-overflow:ellipsis">${c.name}</div>
          <div style="font-size:10px;color:#94a3b8;margin-top:1px;display:flex;gap:6px;align-items:center;flex-wrap:wrap">${_fmtDate(c.updatedAt)} 保存 ${_badge('☁ クラウドのみ','#dbeafe','#1e40af')}</div>
        </div>
        ${_cloudBtn('☁ クラウドから取り出す',`csPullSlot('${_esc(c.name)}')`,'クラウドから取り出して開く')}
      </div>`);
  });
  const listHtml=rows.length===0
    ?'<div style="color:#94a3b8;font-size:12px;padding:16px 0;text-align:center">保存データがありません</div>'
    :rows.join('');
  const cloudNote=!cloudOn?''
    :cloudList?`<div id="slot-cloud-msg" style="font-size:10px;color:#1e40af;margin-top:4px">☁ クラウド同期中（クラウド ${cloudList.length}件）</div>`
    :`<div id="slot-cloud-msg" style="font-size:10px;color:#dc2626;margin-top:4px">☁ クラウドの一覧を取れませんでした${(typeof _cs!=='undefined'&&_cs.cloudError)?'（'+_cs.cloudError+'）':''}。端末内の保存はそのまま使えます</div>`;

  const modal=document.createElement('div');
  modal.id='slot-modal';
  modal.style.cssText='position:fixed;inset:0;background:rgba(15,39,68,.5);z-index:9000;display:flex;align-items:center;justify-content:center;padding:16px';
  modal.innerHTML=`
    <div style="background:#fff;border-radius:14px;padding:24px;width:480px;max-width:100%;max-height:85vh;overflow-y:auto;box-shadow:0 24px 64px rgba(0,0,0,.28);display:flex;flex-direction:column;gap:16px">
      <div style="display:flex;justify-content:space-between;align-items:center">
        <div style="font-weight:800;font-size:15px;color:#1e3a5f">お客様データ管理</div>
        <button onclick="document.getElementById('slot-modal').remove()" style="background:none;border:none;font-size:20px;cursor:pointer;color:#94a3b8;line-height:1;padding:0 4px" title="閉じる">✕</button>
      </div>

      <!-- 保存フォーム -->
      <div style="background:#f8fafc;border:1px solid #e2e8f0;border-radius:10px;padding:14px">
        <div style="font-size:11px;font-weight:700;color:#64748b;margin-bottom:10px;letter-spacing:.04em">現在のデータを保存</div>
        <div style="display:flex;gap:8px">
          <input id="slot-name-input" type="text" value="${clientName}" placeholder="お客様名（例：田中様）"
            style="flex:1;font-size:12px;padding:7px 10px;border:1.5px solid #cbd5e1;border-radius:7px;font-family:inherit;outline:none"
            onkeydown="if(event.key==='Enter')saveSlot()"
            onfocus="this.style.borderColor='#2d7dd2'" onblur="this.style.borderColor='#cbd5e1'">
          <button onclick="saveSlot()" style="font-size:12px;padding:7px 18px;background:#1e3a5f;color:#fff;border:none;border-radius:7px;cursor:pointer;font-weight:700;white-space:nowrap">保存</button>
        </div>
        <div style="font-size:10px;color:#94a3b8;margin-top:6px">同名のデータがある場合は上書き確認が表示されます</div>
        ${cloudNote}
      </div>

      <!-- スロット一覧 -->
      <div>
        <div style="font-size:11px;font-weight:700;color:#64748b;margin-bottom:6px;display:flex;justify-content:space-between">
          <span>保存済みデータ</span>
          <span style="color:#94a3b8">${slotCount}件 / ${_fmtSize(totalSize)}</span>
        </div>
        <div id="slot-list" style="max-height:280px;overflow-y:auto">${listHtml}</div>
      </div>

      <!-- バックアップ -->
      <div style="border-top:1px solid #f1f5f9;padding-top:12px">
        <div style="font-size:11px;font-weight:700;color:#64748b;margin-bottom:8px;letter-spacing:.04em">バックアップ</div>
        <div style="display:flex;gap:8px;flex-wrap:wrap">
          <button onclick="exportAllJSON()" style="font-size:11px;padding:5px 12px;background:#fff7ed;color:#92400e;border:1px solid #fed7aa;border-radius:6px;cursor:pointer;font-weight:600">全件一括バックアップ</button>
          <button onclick="document.getElementById('slot-modal').remove();document.getElementById('json-bulk-import-input').click()" style="font-size:11px;padding:5px 12px;background:#fff7ed;color:#92400e;border:1px solid #fed7aa;border-radius:6px;cursor:pointer;font-weight:600">一括バックアップ復元</button>
        </div>
      </div>
    </div>`;
  modal.addEventListener('click',e=>{if(e.target===modal)modal.remove();});
  document.body.appendChild(modal);
  setTimeout(()=>{const inp=document.getElementById('slot-name-input');if(inp){inp.focus();inp.select();}},60);
}

async function saveSlot(){
  const nameEl=document.getElementById('slot-name-input');
  const name=(nameEl?.value.trim())||(_v('client-name')||'無題');
  if(!name){alert('お客様名を入力してください');return;}

  // 上書き確認
  const existing=await dbGet(name);
  if(existing){
    if(!confirm(`「${name}」は既に保存されています。\n\n前回保存: ${_fmtDate(existing.updatedAt)}\n\n上書きしますか？`))return;
  }

  // 現在のシナリオデータを更新してから全シナリオ保存
  const _curScen=scenarios.find(s=>s.id===activeScenarioId);
  if(_curScen)_curScen.data=_collectSaveData();
  if(typeof scenPurgeForeign==='function')scenPurgeForeign(); // 別のお客様のタブを一緒に保存しない
  const _saveData={..._collectSaveData(),scenarios:JSON.parse(JSON.stringify(scenarios)),activeScenarioId};
  const entry={name, savedAt:existing?.savedAt||_fmtDate(new Date()), updatedAt:Date.now(), data:_saveData};
  try{
    await dbPut(entry);
  }catch(e){alert('保存に失敗しました。');return;}
  // ★ クラウド同期が有効な端末では、端末内に保存したあとクラウドにも送る（失敗しても端末内の保存はそのまま）
  let cloudRes=null;
  if(typeof csAfterLocalSave==='function'){try{cloudRes=await csAfterLocalSave(entry);}catch(e){cloudRes={ok:false,msg:'クラウドへの保存に失敗しました（端末内には保存済み）'};}}
  await openSlotPanel();
  setTimeout(()=>{
    const inp=document.getElementById('slot-name-input');
    if(inp){inp.style.borderColor='#4ade80';inp.style.background='#f0fdf4';}
    const m=document.getElementById('slot-cloud-msg');
    if(m&&cloudRes&&!cloudRes.skipped){m.textContent=cloudRes.ok?'☁ クラウドにも保存しました':cloudRes.msg;m.style.color=cloudRes.ok?'#16a34a':'#dc2626';}
  },30);
}

async function loadSlot(name){
  const entry=await dbGet(name);
  if(!entry){alert('データが見つかりません');return;}
  if(!confirm(`「${name}」を読み込みますか？\n現在の入力内容は上書きされます。`))return;
  _applyData(entry.data);
  // シナリオ復元
  if(entry.data.scenarios&&entry.data.scenarios.length>0){
    scenarios=JSON.parse(JSON.stringify(entry.data.scenarios));
    activeScenarioId=entry.data.activeScenarioId||scenarios[0].id;
    scenarioCnt=Math.max(...scenarios.map(s=>s.id));
  }else{
    scenarios=[{id:1,name:'CF表1',data:entry.data}];
    activeScenarioId=1;scenarioCnt=1;
  }
  renderScenarioTabs();
  document.getElementById('slot-modal')?.remove();
  if(typeof _scenUndoResetAll==='function')_scenUndoResetAll(); // 前のデータの「戻る」履歴を持ち込まない
  if(typeof scenPurgeForeign==='function')scenPurgeForeign(); // 別のお客様のタブが混ざっていたら片づける
  // トークメモウィンドウにクライアント名変更を通知
  if(typeof notifyTalkMemoClient==='function') setTimeout(notifyTalkMemoClient, 200);
}

async function deleteSlot(name){
  const entry=await dbGet(name);
  if(!entry)return;
  if(!confirm(`「${name}」を削除しますか？\nこの操作は元に戻せません。`))return;
  await dbDelete(name);
  // ★ クラウドにも同じ名前があれば、別に確認してから消す（勝手には消さない）
  if((typeof _csState==='function')&&_csState().ready&&typeof csListCloudSafe==='function'){
    const list=await csListCloudSafe();
    if(list&&list.find(c=>c.name===name)){
      if(confirm(`クラウドにも「${name}」があります。クラウドからも削除しますか？\n（削除すると他の端末からも見えなくなります。「キャンセル」ならクラウドには残ります）`)){
        try{await csDeleteCloudSlot(name);}catch(e){alert('クラウドからの削除に失敗しました: '+((e&&e.message)||e));}
      }
    }
  }
  await openSlotPanel();
}

// JSON一括バックアップ
async function exportAllJSON(){
  const slots=await dbGetAll();
  if(slots.length===0){alert('保存データがありません');return;}
  const json=JSON.stringify({version:'11',exportedAt:_fmtDate(new Date()),slots},null,2);
  const fileName=`CF表_全件バックアップ_${new Date().toLocaleDateString('ja-JP').replace(/\//g,'')}.json`;
  if(window.showSaveFilePicker){
    try{
      const fh=await window.showSaveFilePicker({suggestedName:fileName,types:[{description:'CF表バックアップ',accept:{'application/json':['.json']}}]});
      const ws=await fh.createWritable();await ws.write(json);await ws.close();
      document.getElementById('slot-modal')?.remove();
      return;
    }catch(e){if(e.name==='AbortError')return;}
  }
  const blob=new Blob([json],{type:'application/json'});
  const url=URL.createObjectURL(blob);
  const a=document.createElement('a');a.href=url;a.download=fileName;a.click();URL.revokeObjectURL(url);
  document.getElementById('slot-modal')?.remove();
}

function onBulkJSONImport(input){
  const file=input.files[0];if(!file)return;
  const reader=new FileReader();
  reader.onload=async e=>{
    try{
      const d=JSON.parse(e.target.result);
      if(!d.slots||!Array.isArray(d.slots)){alert('一括バックアップファイルではありません');return;}
      let imported=0,skipped=0;
      for(const s of d.slots){
        const existing=await dbGet(s.name);
        if(existing){skipped++;continue;}
        await dbPut({name:s.name,savedAt:s.savedAt||_fmtDate(new Date()),updatedAt:s.updatedAt||Date.now(),data:s.data});
        imported++;
      }
      alert(`復元完了: ${imported}件追加${skipped>0?`、${skipped}件は既に存在するためスキップ`:''}`);
      openSlotPanel();
    }catch(err){alert('復元に失敗しました。正しいバックアップファイルか確認してください。');}
    input.value='';
  };
  reader.readAsText(file);
}
