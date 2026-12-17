// export.js — Excel・PDF出力

// ===== Excel印刷設定XML注入（xlsx-js-styleはpageSetup非対応のため） =====
// A4横: 印刷可能領域 = 幅:267mm 高:190mm（余白0.3inch左右, 0.4inch上下）
// scale=行数から自動計算してfitToPage相当を実現する
async function _writeXlsxWithPageSetup(wb, fname, sheetName, opts) {
  try {
    if(typeof JSZip === 'undefined') throw new Error('JSZip未ロード');
    // xlsx-js-styleはtype:'binary'対応
    const bin = XLSX.write(wb, {bookType:'xlsx', type:'binary'});
    // binary string → Uint8Array
    const u8 = new Uint8Array(bin.length);
    for(let i=0;i<bin.length;i++) u8[i]=bin.charCodeAt(i)&0xFF;

    const zip = await JSZip.loadAsync(u8);

    // ① メインシート（CF表）: A4横・計算済みscaleで1ページに収め用紙いっぱい
    //    sheetName は配列でもよい（万が一を複数タブまとめて出力するとき。scale は opts.scales[i]）
    const _names = Array.isArray(sheetName) ? sheetName : [sheetName];
    for(let _ni=0; _ni<_names.length; _ni++){
    const sheetIdx = wb.SheetNames.indexOf(_names[_ni]);
    const xmlPath = `xl/worksheets/sheet${sheetIdx+1}.xml`;
    let xml = await zip.file(xmlPath).async('string');
    // fitToPage=0 にして scale を実効させる（fitToPage=1 だと Excel が scale を無視する）
    const sheetPrTag = '<sheetPr><pageSetUpPr fitToPage="0"/></sheetPr>';
    if(/<sheetPr/.test(xml)){
      if(/<pageSetUpPr/.test(xml)){
        xml = xml.replace(/<pageSetUpPr[^/]*\/>/,'<pageSetUpPr fitToPage="0"/>');
      } else {
        xml = xml.replace(/<sheetPr\s*\/>/,sheetPrTag);
        xml = xml.replace(/(<sheetPr(?:\s[^>]*)?>)(?!<pageSetUpPr)/,'$1<pageSetUpPr fitToPage="0"/>');
      }
    } else {
      xml = xml.replace(/(<worksheet[^>]*>)/,'$1'+sheetPrTag);
    }
    // scale は opts.scale で渡される（xlsx-js-style が scale 属性を書き出さないため）
    const _scale = (opts && opts.scales && opts.scales[_ni]) ? opts.scales[_ni] : ((opts && opts.scale) ? opts.scale : 100);
    const setupTag = `<pageSetup paperSize="9" orientation="landscape" scale="${_scale}"/>`;
    if(/<pageSetup/.test(xml)){
      xml = xml.replace(/<pageSetup[^/]*\/>/,setupTag);
    } else if(/<pageMargins/.test(xml)){
      xml = xml.replace(/(<pageMargins[^/]*\/>)/,'$1'+setupTag);
    } else {
      xml = xml.replace(/<\/worksheet>/,setupTag+'</worksheet>');
    }
    zip.file(xmlPath, xml);
    }

    // ② 「ご確認事項」シート: A4縦・幅1ページに収める
    const dcIdx = wb.SheetNames.indexOf('ご確認事項');
    if(dcIdx >= 0){
      const dcPath = `xl/worksheets/sheet${dcIdx+1}.xml`;
      let dcXml = await zip.file(dcPath).async('string');
      const dcSheetPr = '<sheetPr><pageSetUpPr fitToPage="1"/></sheetPr>';
      if(/<sheetPr/.test(dcXml)){
        if(/<pageSetUpPr/.test(dcXml)){
          dcXml = dcXml.replace(/<pageSetUpPr[^/]*\/>/,'<pageSetUpPr fitToPage="1"/>');
        } else {
          dcXml = dcXml.replace(/<sheetPr\s*\/>/,dcSheetPr);
          dcXml = dcXml.replace(/(<sheetPr(?:\s[^>]*)?>)(?!<pageSetUpPr)/,'$1<pageSetUpPr fitToPage="1"/>');
        }
      } else {
        dcXml = dcXml.replace(/(<worksheet[^>]*>)/,'$1'+dcSheetPr);
      }
      // A4縦: paperSize=9, orientation="portrait", 幅1ページに収め、高さは内容に応じて自動
      const dcSetup = `<pageSetup paperSize="9" orientation="portrait" fitToWidth="1" fitToHeight="1"/>`;
      if(/<pageSetup/.test(dcXml)){
        dcXml = dcXml.replace(/<pageSetup[^/]*\/>/,dcSetup);
      } else if(/<pageMargins/.test(dcXml)){
        dcXml = dcXml.replace(/(<pageMargins[^/]*\/>)/,'$1'+dcSetup);
      } else {
        dcXml = dcXml.replace(/<\/worksheet>/,dcSetup+'</worksheet>');
      }
      zip.file(dcPath, dcXml);
    }

    const out = await zip.generateAsync({type:'uint8array'});
    const blob = new Blob([out],{type:'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet'});
    // FileSaver.jsを使ってダウンロード（async内でも確実に動作）
    saveAs(blob, fname);
  } catch(e) {
    console.error('_writeXlsxWithPageSetup error:', e);
    XLSX.writeFile(wb, fname);
  }
}

// ===== 印刷用情報 =====
function getPrintInfo(){
  const notesRaw=($('pi-notes')?.value||'').split('\n').filter(l=>l.trim());
  return{name:_v('pi-name'),company:_v('pi-company'),address:_v('pi-address'),tel:_v('pi-tel'),email:_v('pi-email'),notes:notesRaw};
}
// 出力モーダル用の一時情報（作成日・免責ページ有無）
let _exportExtra = { date:'', includeDisclaimer:true, includeLC:false, ppYears:'auto' };   // includeLC: 印刷・PDFに生活費の内訳ページを入れる / ppYears: 印刷・PDFの1ページの年数('auto'|15|20|25、print.js参照)
function _savePrintInfo(){
  const info=getPrintInfo();
  try{localStorage.setItem(PI_STORAGE_KEY,JSON.stringify(info));}catch(e){}
  try{localStorage.setItem('exportExtra',JSON.stringify(_exportExtra));}catch(e){}
}
function _loadPrintInfo(){
  try{
    const s=localStorage.getItem(PI_STORAGE_KEY);
    if(s){
      const info=JSON.parse(s);
      if(info.name)$('pi-name').value=info.name;
      if(info.company)$('pi-company').value=info.company;
      if(info.address)$('pi-address').value=info.address;
      if(info.tel)$('pi-tel').value=info.tel;
      if(info.email)$('pi-email').value=info.email;
      if(info.notes&&info.notes.length)$('pi-notes').value=info.notes.join('\n');
    }
    const e2=localStorage.getItem('exportExtra');
    if(e2){const v=JSON.parse(e2);if(v){_exportExtra.date=v.date||'';_exportExtra.includeDisclaimer=v.includeDisclaimer!==false;_exportExtra.includeLC=v.includeLC===true;_exportExtra.ppYears=[15,20,25].includes(+v.ppYears)?+v.ppYears:'auto';}}
  }catch(e){}
}

// ===== 出力前モーダル =====
function showExportModal(exportType){
  if(exportType==='mg'||exportType==='print-mg'){
    const mgKey=rTab==='mg-h'?'h':'w';
    if(!window._mgMRStore||!window._mgMRStore[mgKey]){alert('先に万が一CF表を生成してください');return;}
  }else if(!window.lastR){alert('先にCF表を生成してください');return;}
  document.getElementById('export-modal')?.remove();
  _loadPrintInfo();
  const pi=getPrintInfo();
  const modal=document.createElement('div');
  modal.id='export-modal';
  modal.style.cssText='position:fixed;inset:0;background:rgba(15,39,68,.5);z-index:9000;display:flex;align-items:center;justify-content:center;padding:16px';
  const fld=(id,lbl,val,ph,span)=>`
    <div class="fg" ${span?'style="grid-column:span 2"':''}>
      <label style="font-size:10px;font-weight:600;color:#64748b;margin-bottom:2px;display:block">${lbl}</label>
      <input id="em-${id}" value="${(val||'').replace(/"/g,'&quot;')}" placeholder="${ph}"
        style="width:100%;font-size:12px;padding:6px 8px;border:1.5px solid #cbd5e1;border-radius:6px;font-family:inherit;outline:none;box-sizing:border-box"
        onfocus="this.style.borderColor='#2d7dd2'" onblur="this.style.borderColor='#cbd5e1'">
    </div>`;
  const notesText=pi.notes.join('\n');
  modal.innerHTML=`
    <div style="background:#fff;border-radius:14px;padding:24px;width:520px;max-width:100%;max-height:85vh;overflow-y:auto;box-shadow:0 24px 64px rgba(0,0,0,.28);display:flex;flex-direction:column;gap:14px">
      <div style="display:flex;justify-content:space-between;align-items:center">
        <div style="font-weight:800;font-size:15px;color:#1e3a5f">${exportType==='mg'?'万が一CF表 Excel出力':exportType==='excel'?'Excel出力':exportType==='pdf'?'PDF出力':exportType==='print-mg'?'万が一CF表 印刷・PDF':'印刷・PDF'}</div>
        <button onclick="document.getElementById('export-modal').remove()" style="background:none;border:none;font-size:20px;cursor:pointer;color:#94a3b8;line-height:1;padding:0 4px">✕</button>
      </div>
      <div style="background:#f8fafc;border:1px solid #e2e8f0;border-radius:10px;padding:14px">
        <div style="font-size:11px;font-weight:700;color:#64748b;margin-bottom:10px;letter-spacing:.04em">使用者情報</div>
        <div style="display:grid;grid-template-columns:1fr 1fr;gap:8px">
          ${fld('name','氏名・役職',pi.name,'')}
          ${fld('company','会社名',pi.company,'')}
          ${fld('address','住所・支社',pi.address,'',true)}
          ${fld('tel','電話番号',pi.tel,'')}
          ${fld('email','メールアドレス',pi.email,'')}
          <div class="fg">
            <label style="font-size:10px;font-weight:600;color:#64748b;margin-bottom:2px;display:block">作成日</label>
            <input id="em-date" type="date" value="${_exportExtra.date||new Date().toISOString().slice(0,10)}"
              style="width:100%;font-size:12px;padding:6px 8px;border:1.5px solid #cbd5e1;border-radius:6px;font-family:inherit;outline:none;box-sizing:border-box"
              onfocus="this.style.borderColor='#2d7dd2'" onblur="this.style.borderColor='#cbd5e1'">
          </div>
        </div>
      </div>
      ${exportType==='mg'?_mgExportTabPicker(false):(exportType==='print'||exportType==='print-mg')?_mgExportTabPicker(true, exportType==='print'):''}
      ${(exportType==='excel'||exportType==='mg')?`
      <div style="background:#fff5f8;border:1px solid #fbcfe8;border-radius:10px;padding:12px 14px">
        <label style="display:flex;align-items:flex-start;gap:8px;cursor:pointer;font-size:12px;color:#1e3a5f">
          <input type="checkbox" id="em-include-disclaimer" ${_exportExtra.includeDisclaimer!==false?'checked':''} style="margin-top:2px;cursor:pointer">
          <span>
            <span style="font-weight:700">末尾に「ご確認事項」シートを追加する</span>
            <span style="display:block;font-size:10px;color:#64748b;margin-top:2px">お客様提示用の免責事項・注意喚起ページをA4縦の別シートで末尾に追加します</span>
          </span>
        </label>
      </div>`:''}
      ${(exportType==='print'||exportType==='print-mg')?`
      <div style="background:#fffbeb;border:1px solid #fde68a;border-radius:10px;padding:12px 14px">
        <label style="display:flex;align-items:flex-start;gap:8px;cursor:pointer;font-size:12px;color:#1e3a5f">
          <input type="checkbox" id="em-include-lc" ${_exportExtra.includeLC?'checked':''} style="margin-top:2px;cursor:pointer">
          <span>
            <span style="font-weight:700">生活費の内訳を入れる</span>
            <span style="display:block;font-size:10px;color:#64748b;margin-top:2px">生活費タブの内訳（毎月の固定費・年間の変動費・備考）を、表紙の次に1ページ追加します</span>
          </span>
        </label>
      </div>
      <div style="background:#f0f9ff;border:1px solid #bae6fd;border-radius:10px;padding:12px 14px">
        <label for="em-pp-years" style="display:flex;align-items:center;gap:10px;font-size:12px;color:#1e3a5f;flex-wrap:wrap">
          <span style="font-weight:700">CF表の1ページの年数</span>
          <select id="em-pp-years" style="font-size:12px;padding:5px 8px;border:1.5px solid #cbd5e1;border-radius:6px;font-family:inherit;background:#fff;cursor:pointer">
            ${[['auto','自動（20年目安・端数は前のページへ）'],['15','最大15年（ゆとり）'],['20','最大20年'],['25','最大25年（枚数を少なく）']].map(([v,t])=>`<option value="${v}" ${String(_exportExtra.ppYears||'auto')===v?'selected':''}>${t}</option>`).join('')}
          </select>
        </label>
        <div style="font-size:10px;color:#64748b;margin-top:6px">自動は1枚20年を目安に、端数が10年未満なら前のページに振り分けて枚数を減らします（例：62年→21・21・20年の3枚）。年数を選ぶとその上限で枚数を決め、各ページに均等に配ります（例：62年で最大20年→16・16・15・15年の4枚）。縦はどの場合も1枚に収めます</div>
      </div>`:''}
      <div style="display:flex;justify-content:flex-end;gap:8px;margin-top:4px">
        <button onclick="document.getElementById('export-modal').remove()" style="font-size:12px;padding:8px 16px;background:#f1f5f9;color:#64748b;border:1px solid #e2e8f0;border-radius:7px;cursor:pointer;font-weight:600">キャンセル</button>
        <button onclick="_doExport('${exportType}')" style="font-size:12px;padding:8px 24px;background:#1e3a5f;color:#fff;border:none;border-radius:7px;cursor:pointer;font-weight:700">${exportType==='mg'?'Excel出力':exportType==='excel'?'Excel出力':exportType==='pdf'?'PDF出力':'印刷プレビューを開く'}</button>
      </div>
    </div>`;
  modal.addEventListener('click',e=>{if(e.target===modal)modal.remove();});
  document.body.appendChild(modal);
}
function _applyExportModalValues(){
  const ids=['name','company','address','tel','email'];
  ids.forEach(id=>{const el=document.getElementById(`em-${id}`);if(el)$(`pi-${id}`).value=el.value;});
  const dateEl=document.getElementById('em-date');
  if(dateEl)_exportExtra.date=dateEl.value||'';
  const incEl=document.getElementById('em-include-disclaimer');
  if(incEl) _exportExtra.includeDisclaimer = !!incEl.checked;   // チェック欄がある画面（Excel出力）でだけ変更
  const pick=[...document.querySelectorAll('#em-mg-tabs input[type=checkbox]:checked')].map(e=>e.value);
  if(document.getElementById('em-mg-tabs')){ _exportExtra.mgTabs = pick.filter(v=>v!=='cf'); _exportExtra.printCf = pick.includes('cf'); }
  const lcEl=document.getElementById('em-include-lc');
  if(lcEl) _exportExtra.includeLC = !!lcEl.checked;   // 印刷・PDFの画面でだけ変更（他の出力では前回の選択を保持）
  const pyEl=document.getElementById('em-pp-years');
  if(pyEl) _exportExtra.ppYears = [15,20,25].includes(+pyEl.value) ? +pyEl.value : 'auto';   // 印刷・PDFの1ページの年数（覚える）
  _savePrintInfo();
}
function _doExport(type){
  const hadPick = !!document.getElementById('em-mg-cf');   // 印刷の画面で「通常のCF表」も選べる一覧が出ていたか
  _applyExportModalValues();
  document.getElementById('export-modal')?.remove();
  if(type==='excel')exportExcel();
  else if(type==='mg')exportExcelMGTabs(_exportExtra.mgTabs);
  else if(type==='pdf')exportPDF();
  else if(type==='print'||type==='print-mg'){
    if(hadPick && typeof openPrintPreviewAll==='function') openPrintPreviewAll({cf:_exportExtra.printCf, mg:_exportExtra.mgTabs});
    else if(type==='print') openPrintPreview('cf');
    else openPrintPreviewMG(_exportExtra.mgTabs);
  }
  else window.print();
}

// opt（複数タブまとめて出力用）: {wb, sheetName, MR, targetIsH, noWrite}
async function exportExcelMG(opt){
  opt=opt||{};
  const mgKey=rTab==='mg-h'?'h':'w';
  const MR=opt.MR||(window._mgMRStore&&window._mgMRStore[mgKey]);
  if(!MR){alert('先に万が一CF表を生成してください');return;}
  const N=window.lastR;
  // 表示年数: 通常CF表(in-app)と同じ disp を使用してExcelとアプリ表示を一致させる
  // window.lastDisp = cf-calc.js で計算された通常CF表の表示年数
  const disp = Math.min(window.lastDisp || MR.yr.length, MR.yr.length);
  const infoSpan=3; // info行1項目あたりの列数（コンパクト化）
  const cLbls=['第一子','第二子','第三子','第四子'];
  const isM=ST.type==='mansion';
  const clientName=(_v('client-name')||'').trim()||'CF表';
  if(!opt.noWrite && !(_v('client-name')||'').trim()){
    if(!confirm('お客様氏名が未入力です。このまま出力しますか？')){
      document.getElementById('client-name')?.focus();
      return;
    }
  }
  const targetIsH=(opt.targetIsH!==undefined)?opt.targetIsH:(rTab==='mg-h');
  const targetLabel=targetIsH?'ご主人様':'奥様';
  // ★ 修正: 旧コードは存在しないID 'ha'/'wa' を読んでおり、常にfallback値（30/28）が使われていた
  //   結果として Excel の「定年」マークが入力退職年齢と乖離していた
  // ★ C6修正: wife-age fallback を contingency.js / mg-qa.js と揃えて 29 に（旧 28 で1歳ずれ）
  const hAge=iv('husband-age')||30, wAge=iv('wife-age')||29;
  // ★ 退職年齢もアプリ側と同じく入力値を使う（旧コードは「定年」を60歳ハードコード）
  //   フォールバックは contingency.js (retAge_mg/wRetAge_mg) と完全一致させる
  const hRetireAge_e=iv('retire-age')||60;
  const wRetireAge_e=iv('w-retire-age')||60;
  // ★ C5修正: 年金開始年齢もアプリ側と同じく入力値を使う（旧コードは 65 ハードコード）
  const hPenRecv_e=iv('pension-h-receive')||65;
  const wPenRecv_e=iv('pension-w-receive')||65;

  const wb=opt.wb||XLSX.utils.book_new();
  const rows=[], types=[], rowKeys=[]; // rowKeys: セル・行の色（cell-color.js）用の行キー
  const push=(data,type,key)=>{rows.push(data);types.push(type);rowKeys.push(key||null);};

  // ── 前提条件情報（通常CFと同じ形式） ──
  const housePrice=fv('house-price')||0;
  const downPay=fv('down-payment')||0;
  const houseCostV=fv('house-cost')||0;
  const movingCostV=fv('moving-cost')||0;
  const furnitureInitV=fv('furniture-init')||0;
  const cashH=fv('cash-h')||0, cashW=fv('cash-w')||0, cashJoint=fv('cash-joint')||0;
  // 財形貯蓄は「その他金融資産」扱いのため、ここには含めない
  const cashTotal=cashH+cashW+cashJoint;
  const costTypeV_mg=document.getElementById('cost-type')?.value||'cash';
  const downFromOwn=(downType==='gift'||downType==='other')?0:downPay;
  const houseCostDeductMG=(costTypeV_mg==='loan'||costTypeV_mg==='other')?0:houseCostV;
  const _moveTypeMG=document.getElementById('move-type')?.value||'own';
  // 引越・家具家電は引き渡し年の支出行に計上するため、購入直後からは差し引かない
  const initialOut=downFromOwn+houseCostDeductMG;
  const _moveOtherTextMG=(()=>{try{return localStorage.getItem('cf_move_other_text')||'その他'}catch(e){return 'その他'}})();
  const cashAfter=cashTotal-initialOut;
  const _isFlat_e=loanCategory==='flat35';
  const _flatPair_e=_isFlat_e&&pairLoanMode;
  // フラット35の場合は flat-loan-amt から、ペア時は h+w 合算
  const loanAmtV=_isFlat_e
    ? (_flatPair_e ? ((fv('flat-loan-h-amt')||0)+(fv('flat-loan-w-amt')||0)) : (fv('loan-amt')||0))
    : (pairLoanMode ? ((fv('loan-h-amt')||0)+(fv('loan-w-amt')||0)) : (fv('loan-amt')||0));
  const loanYrsV=_isFlat_e?(_flatPair_e?Math.max(iv('flat-loan-h-yrs')||35,iv('flat-loan-w-yrs')||35):(iv('flat-loan-yrs')||35)):(iv('loan-yrs')||35);
  const rateBaseV=_isFlat_e?(fv('flat-rate-base')||1.94):(fv('rate-base')||0.5);
  const rates=_isFlat_e?getFlat35Rates():getRates();
  const _flatTypeLabel=`フラット${flat35Sub==='flat50'?'50':flat35Sub==='flat20'?'20':'35'}`;
  // フラット35: ポイント制で割引された当初金利を表示（rates[0].rate = 1年目の実適用金利）
  // 例: ベース1.94%+4pt → 0.94%(フラット35 4pt・ベース1.94%)
  const _flatPt_e=_isFlat_e?calcFlat35Points():0;
  const _flatYr1Rate=_isFlat_e&&rates.length>0?rates[0].rate:rateBaseV;
  const rateDisp=_isFlat_e
    ?`${_flatYr1Rate.toFixed(2)}%(${_flatTypeLabel}${_flatPair_e?' ペア':''} ${_flatPt_e}pt${_flatPt_e>0&&_flatYr1Rate!==rateBaseV?`・ベース${rateBaseV}%`:''})`
    :(rates.length>1?`${rateBaseV}%〜`:`${rateBaseV}%`);
  const deliveryYrV=iv('delivery-year')||0;

  // ── タイトル行（通常CFと同形式 + E列に万が一ラベル） ──
  // ★ C6修正(軽微): タイトル E列に死亡時の年齢を含める（画面の「○○歳で死亡した場合」と整合）
  const _deathAgeForTitle = targetIsH
    ? (hAge + (MR._deathOffset||1) - 1)
    : (wAge + (MR._deathOffset||1) - 1);
  const mgLabel = `${targetLabel} 万が一（${_deathAgeForTitle}歳${MR._isDis?(MR._evLbl||'障害'):'逝去'}）`;
  const titleRow=[`${clientName} 様`,'',isM?'マンション':'戸建て','',mgLabel];
  while(titleRow.length<disp+3)titleRow.push('');
  push(titleRow,'title');

  // ★ B3修正: アプリ画面の万一CFサマリーで最大の売りである「必要保障額」を
  //   Excel にも 1行 info として出力する。営業資料での印象が大きく変わる。
  // 画面の3枚カード（最低限・標準・安心）と同じ値
  // ★ 2026-10-09: 1行の文から「4行（見出し／金額／根拠の年／考え方）×3つの枠」に（年の列を3等分）
  const _nd = MG_NEED_SHOW ? MR.need : null;   // 必要保障額の欄・色枠（出さない設定のときは無し）
  const xlNeed={rows:[], cells:[], legend:-1, label:-1}; // 行番号と枠のセル {r,c0,c1,tier,line}
  if(_nd){
    const _sgl=householdType==='single';
    const _isDisN=!!MR._isDis;
    const pLblN=_isDisN?(_sgl?'ご本人':targetLabel):(_sgl?'':(targetIsH?'奥様':'ご主人様'));
    const ageN=i=>(_isDisN?(targetIsH?hAge:wAge):(targetIsH?wAge:hAge))+i;
    const yr0N=getCfStartYear();
    const basisN=i=>(i==null||i<0)?'':`根拠：${yr0N+i}年${pLblN?`（${pLblN}${ageN(i)}歳）`:''}`;
    const tiers=[
      {color:'FFD97706',bg:'FFFFF7E6',h:'最低限　お金が尽きないために',v:_nd.min,i:_nd.min>0?_nd.iMin:-1,x:'CF表の最後の年に、預貯金と有価証券がマイナスにならない額'},
      {color:'FF0F9D58',bg:'FFEAF7EF',h:`標準（生活費${_nd.years}年分）　暮らしが行き詰まらないために`,v:_nd.std,i:_nd.iStd,x:`どの年も、預貯金と有価証券で生活費${_nd.years}年分を確保できる額`},
      {color:'FF1E3A5F',bg:'FFEEF2F9',h:'安心　今の生活と資産計画を守るために',v:_nd.safe,i:_nd.iSafe,x:'CF表の最後の年に残るお金が、万が一がなかった場合と同じになる額'+(_nd.safeMode==='floor'?'（標準＋生活費2年分）':'')}];
    const nf=2, nl=disp+2, nw=Math.floor((nl-nf+1)/3);
    const spans=[[nf,nf+nw-1],[nf+nw,nf+2*nw-1],[nf+2*nw,nl]];
    for(let line=0;line<4;line++){
      const row=[line===0?'必要保障額':'',''];
      while(row.length<disp+3)row.push('');
      tiers.forEach((t,ti)=>{
        row[spans[ti][0]]=[t.h,`${(t.v||0).toLocaleString()}万円`,basisN(t.i),t.x][line];
      });
      push(row,'need');
      const r=rows.length-1;
      if(line===0)xlNeed.label=r;
      xlNeed.rows.push(r);
      tiers.forEach((t,ti)=>xlNeed.cells.push({r,c0:spans[ti][0],c1:spans[ti][1],tier:t,line}));
    }
    const lg=['',''];
    while(lg.length<disp+3)lg.push('');
    lg[2]='枠の色：■最低限の根拠（オレンジ）　■標準の根拠（緑）　■安心の根拠（青）＝総金融資産のマス。保険金などで万が一の年に受け取る想定の額です';
    push(lg,'need');
    xlNeed.legend=rows.length-1;
  }

  // ── 情報欄（頭金の内訳・住宅ローン条件・その他金融資産）──
  // ★ 2026-10-09: 1項目=3列固定で折り返していたのをやめ、文字の幅から結合列数を決めて1行で並べる
  //   （入りきらない項目は次の行へ送る。xl-layout.js の xlPack）
  const xlInfoCells=[]; // 情報欄の項目セル {r,c0,c1}（結合と書式に使う）
  const pushInfo=(label, items)=>{
    const lines=xlPack(items.filter(Boolean).map(t=>({text:t})), 2, disp+2);
    lines.forEach((ln,li)=>{
      const row=[li===0?label:'',''];
      while(row.length<disp+3)row.push('');
      ln.forEach(c=>{row[c.c0]=c.text;});
      push(row,'info');
      const r=rows.length-1;
      ln.forEach(c=>xlInfoCells.push({r,c0:c.c0,c1:c.c1}));
    });
  };
  const _otherTxt=(k,d)=>{try{return localStorage.getItem(k)||d}catch(e){return d}};
  pushInfo('頭金の内訳',[
    `現預金: ${cashTotal}万円`,
    `${downType==='gift'?'頭金(贈与)':downType==='other'?`頭金(${_otherTxt('cf_down_other_text','その他')})`:'頭金'}: ${downPay}万円`,
    `${costTypeV_mg==='loan'?'諸費用(込)':costTypeV_mg==='other'?`諸費用(${_otherTxt('cf_cost_other_text','その他')})`:'諸費用'}: ${houseCostV}万円`,
    `${(document.getElementById('move-type')?.value||'own')==='other'?`引越家具(${_otherTxt('cf_move_other_text','その他')})`:'引越家具(引渡年に計上)'}: ${(movingCostV+furnitureInitV)}万円`,
    `購入後残高: ${cashAfter}万円`,
  ]);

  // ── 住宅ローン条件 ──
  const loanItems=[`物件価格: ${housePrice}万円`];
  const pairLoanRows=[]; // ペアローン時のご主人様・奥様の行 [label, items]
  if(_flatPair_e){
    const fhAmt=fv('flat-loan-h-amt')||0, fwAmt=fv('flat-loan-w-amt')||0;
    const fhYrs=iv('flat-loan-h-yrs')||35, fwYrs=iv('flat-loan-w-yrs')||35;
    const stepStr=rates.length>1?rates.slice(1).map(s=>` →${s.from+1}年〜${s.rate.toFixed(2)}%`).join(''):'';
    loanItems.push(`借入総額: ${fhAmt+fwAmt}万円`);
    if(deliveryYrV>0)loanItems.push(`引渡し: ${deliveryYrV}年`);
    pairLoanRows.push(['ご主人様のローン',[`借入額: ${fhAmt}万円`,`期間: ${fhYrs}年`,`金利: 1年目〜${rateDisp}${stepStr}`]]);
    pairLoanRows.push(['奥様のローン',[`借入額: ${fwAmt}万円`,`期間: ${fwYrs}年`,`金利: 1年目〜${rateDisp}${stepStr}`]]);
  } else if(pairLoanMode){
    const lhAmt=fv('loan-h-amt')||0, lwAmt=fv('loan-w-amt')||0;
    const rHBase=fv('rate-h-base')||0.5, rWBase=fv('rate-w-base')||0.5;
    const lhYrs=iv('loan-h-yrs')||35, lwYrs=iv('loan-w-yrs')||35;
    const ratesH=getPairRates('h'), ratesW=getPairRates('w');
    loanItems.push(`借入総額: ${lhAmt+lwAmt}万円`);
    if(deliveryYrV>0)loanItems.push(`引渡し: ${deliveryYrV}年`);
    let hRateLabel=`金利: 1年目〜${rHBase}%`;
    if(ratesH.length>1)hRateLabel+=ratesH.slice(1).map(s=>` →${s.from+1}年〜${s.rate.toFixed(2)}%`).join('');
    let wRateLabel=`金利: 1年目〜${rWBase}%`;
    if(ratesW.length>1)wRateLabel+=ratesW.slice(1).map(s=>` →${s.from+1}年〜${s.rate.toFixed(2)}%`).join('');
    pairLoanRows.push(['ご主人様のローン',[`借入額: ${lhAmt}万円`,`期間: ${lhYrs}年`,hRateLabel]]);
    pairLoanRows.push(['奥様のローン',[`借入額: ${lwAmt}万円`,`期間: ${lwYrs}年`,wRateLabel]]);
  } else {
    // 通常ローン — 金額→年数→金利→段階金利→引渡し
    loanItems.push(`借入額: ${loanAmtV}万円`,`期間: ${loanYrsV}年`,`当初金利: ${rateDisp}`);
    if(rates.length>1)rates.slice(1).forEach(s=>loanItems.push(`${s.from+1}年目〜: ${s.rate.toFixed(2)}%`));
    if(deliveryYrV>0)loanItems.push(`引渡し: ${deliveryYrV}年`);
  }
  pushInfo('住宅ローン条件',loanItems);
  pairLoanRows.forEach(([lbl,items])=>pushInfo(lbl,items));

  // その他金融資産の現時点合計
  const _secItems_mg=[];
  ['h','w'].forEach(p=>{
    const pLbl=p==='h'?'ご主人様':'奥様';
    const seen=new Set();
    document.querySelectorAll(`[id^="sec-bal-${p}-"],[id^="sec-stk-bal-${p}-"]`).forEach(el=>{
      const m=el.id.match(new RegExp(`^sec-(?:stk-)?bal-${p}-(\\d+)$`));
      if(!m||seen.has(m[1]))return;
      seen.add(m[1]);
      const sid=m[1];
      const isAcc=document.getElementById(`sec-acc-${p}-${sid}`)?.classList.contains('on');
      const isStock=document.getElementById(`sec-stock-${p}-${sid}`)?.classList.contains('on');
      const isNisa=document.getElementById(`sec-nisa-${p}-${sid}`)?.classList.contains('on');
      const custom=document.getElementById(`sec-label-${p}-${sid}`)?.value?.trim()||'';
      let val=0,catLbl='';
      if(isAcc){val=fv(`sec-bal-${p}-${sid}`)||0; catLbl=isNisa?'積立NISA':'課税積立';}
      else if(isStock){val=fv(`sec-stk-bal-${p}-${sid}`)||0; catLbl=isNisa?'一括NISA':'課税一括投資';}
      else return;
      if(val<=0)return;
      _secItems_mg.push({pLbl,catLbl,custom,val});
    });
  });
  if(_secItems_mg.length>0){
    const _secTotal_mg=_secItems_mg.reduce((s,it)=>s+it.val,0);
    pushInfo('その他金融資産',[..._secItems_mg.map(it=>`${it.custom||`${it.catLbl}(${it.pLbl})`}: ${it.val}万円`),`合計: ${_secTotal_mg}万円`]);
  }

  // 注釈・補足メモ（自由記入欄、localStorage保存）
  const _cfNote_mg = window._cfSummaryNote||''; // ★各CF表(シナリオ)ごとに独立
  let _noteRowIdx_mg = -1;
  if(_cfNote_mg && _cfNote_mg.trim()){
    const noteRow = ['注釈・補足','',_cfNote_mg];
    while(noteRow.length<disp+3)noteRow.push('');
    push(noteRow,'info');
    _noteRowIdx_mg = rows.length-1;
  }

  // 空行
  push(Array(disp+3).fill(''),'blank');

  // ── ヘッダー ──
  push(['カテゴリ','項目',...MR.yr.slice(0,disp).map(String),'合計'],'header');
  // 経過年
  push(['経過年','',...MR.yr.slice(0,disp).map((_,i)=>i+1),'-'],'elapsed');

  // ── 年齢（ご主人様と奥様の両方を表示） ──
  // 死亡者の年齢には ✝ を付与（死亡年以降すべて）
  const _deathOffsetE=MR._deathOffset||0;
  const _hAgeArr=MR.hA.slice(0,disp).map((age,i)=>{
    const dead=targetIsH&&_deathOffsetE>0&&i>=_deathOffsetE-1;
    return dead?`✝${age}`:age;
  });
  const _wAgeArr=MR.wA.slice(0,disp).map((age,i)=>{
    const dead=!targetIsH&&_deathOffsetE>0&&i>=_deathOffsetE-1;
    return dead?`✝${age}`:age;
  });
  push(['年齢','ご主人様',..._hAgeArr,''],'age');
  push(['','奥様',..._wAgeArr,''],'age');

  // 子ども年齢
  const children=[];
  document.querySelectorAll('[id^="ca-"]').forEach(el=>{children.push({age:parseInt(el.value)||0});});
  children.forEach((c,ci)=>{
    push(['',cLbls[ci],...MR.yr.slice(0,disp).map((_,i)=>c.age+i),''],'age');
  });

  // ── イベント（ご主人様と奥様の両方を表示） ──
  // ご主人様イベント
  push(['イベント','ご主人様',...MR.yr.slice(0,disp).map((_,i)=>{
    const ha=hAge+i;
    if(targetIsH&&MR._deathOffset&&i===MR._deathOffset-1)return MR._evLbl||'ご逝去';
    if(targetIsH&&MR._isDis&&MR._deathOffset&&i===MR._deathOffset)return '障害認定';
    if(ha===hRetireAge_e)return '定年'; // ★ 入力された退職年齢に追従
    if(ha===hPenRecv_e)return '年金開始'; // ★ C5: 入力された年金開始年齢に追従（旧:65固定）
    return '';
  }),''],'event');
  // 奥様イベント
  push(['','奥様',...MR.yr.slice(0,disp).map((_,i)=>{
    const wa=wAge+i;
    if(!targetIsH&&MR._deathOffset&&i===MR._deathOffset-1)return MR._evLbl||'ご逝去';
    if(!targetIsH&&MR._isDis&&MR._deathOffset&&i===MR._deathOffset)return '障害認定';
    if(wa===wRetireAge_e)return '定年'; // ★ 入力された退職年齢に追従
    if(wa===wPenRecv_e)return '年金開始'; // ★ C5: 入力された年金開始年齢に追従（旧:65固定）
    return '';
  }),''],'event');

  // 子どもイベント
  const childEvRows2=[];
  children.forEach((c,ci)=>{
    const ages=MR.yr.slice(0,disp).map((_,i)=>c.age+i);
    const hStartAge_mg=(x=>isNaN(x)?1:x)(parseInt(document.getElementById(`hoiku-start-${ci+1}`)?.value));
    childEvRows2.push({rowIdx:rows.length,ages,hStartAge:hStartAge_mg});
    const un=_v(`cu-${ci+1}`)||'plit_h';
    const hSA=(x=>isNaN(x)?1:x)(parseInt(document.getElementById(`hoiku-start-${ci+1}`)?.value));
    const hTp=_v(`hoiku-type-${ci+1}`)||'hoikuen';
    const hLb=hTp==='youchien'?'幼稚園入園':'保育園入園';
    const _ul=(EDU.univ[un]||[]).length;
    const _gPath=_v(`cgrad-path-${ci+1}`)||'none';
    const _gCourse=_v(`cgrad-course-${ci+1}`)||'psci_h';
    let _mL=0,_dL=0,_medL=0;
    if(_gPath==='master'){_mL=(EDU.grad?.master?.[_gCourse]||[]).length;}
    else if(_gPath==='both'){_mL=(EDU.grad?.master?.[_gCourse]||[]).length;_dL=(EDU.grad?.doctor?.[_gCourse]||[]).length;}
    else if(_gPath==='doctor'){_dL=(EDU.grad?.doctor?.[_gCourse]||[]).length;}
    else if(_gPath==='med'){const __mc=['nat_h','nat_b','med_h','med_b'].includes(_gCourse)?_gCourse:'med_h';_medL=(EDU.grad?.medical?.[__mc]||[]).length;}
    push(['',cLbls[ci],...ages.map(ca=>{
      if(ca===0)return '誕生';
      if(ca===hSA&&ca<=6)return hLb;
      if(ca===7)return '小学入学';
      if(ca===13)return '中学入学';
      if(ca===16)return '高校入学';
      if(_ul>0 && ca===19)return un.startsWith('senmon')?'専門入学':'大学入学';
      if(_mL>0 && ca===19+_ul)return '修士入学';
      if(_dL>0 && ca===19+_ul+_mL)return '博士入学';
      if(_medL>0 && ca===19+_ul)return '医歯博士入学';
      return '';
    }),''],'event');
  });

  // ── 収入 ──
  push(['収　入','',...Array(disp).fill(''),''],'incCat');
  // 万が一では消失項目も0で表示（通常CFと同じ項目構成）
  const addI=(lbl,arr)=>{
    if(!arr){arr=Array(disp).fill(0);}
    const tot=arr.slice(0,disp).reduce((a,b)=>a+b,0);
    push(['',lbl,...arr.slice(0,disp).map(v=>ri(v)),ri(tot)],'inc');
  };
  const addISkip=(lbl,arr,normalArr)=>{
    if(!arr)return;const tot=arr.slice(0,disp).reduce((a,b)=>a+b,0);
    const nTot=normalArr?normalArr.slice(0,disp).reduce((a,b)=>a+b,0):0;
    if(tot===0&&nTot===0)return;
    push(['',lbl,...arr.slice(0,disp).map(v=>ri(v)),ri(tot)],'inc');
  };
  // 収入行順序：万が一CF表(contingency.js)と同じ順序で出力
  addI('ご主人様手取年収',MR.hInc);
  addI('奥様手取年収',MR.wInc);
  addISkip('iDeCo/DC節税(ご主人様)',MR.dcTaxSavingH,N.dcTaxSavingH);
  addISkip('iDeCo/DC節税(奥様)',MR.dcTaxSavingW,N.dcTaxSavingW);
  // 障害タブ：傷病手当金・障害年金は収入のすぐ下（画面と同じ順）
  if(MR.sickBenefit&&MR.sickBenefit.some(v=>v>0)) addI(_rl('mg-sickBenefit','傷病手当金'),MR.sickBenefit);
  if(MR.disPension&&MR.disPension.some(v=>v>0)) addI(_rl('mg-disPension','障害年金'),MR.disPension);
  addISkip('副業・その他収入',MR.otherInc,N.otherInc);
  addISkip('退職金（ご主人様）',MR.rPay,N.rPay);
  addISkip('退職金（奥様）',MR.wRPay,N.wRPay);
  // ★ B4修正: 万一CFも 2行構造（ご主人様年金受給額 / 奥様年金受給額）に統一
  //   旧コードは 本人/配偶者/遺族 の3行構造で、画面（contingency.js renderContingency）と
  //   行単位で食い違っていた。MR.pTotalH/pTotalW は contingency.js で合算済み（pS+survPH等）。
  addISkip('ご主人様年金受給額', MR.pTotalH, N.pTotalH);
  addISkip('奥様年金受給額', MR.pTotalW, N.pTotalW);
  addISkip(_rl('mg-insPayArr',(MR.insAnnuityRows&&MR.insAnnuityRows.length>0)?'死亡保険金(一時金)':'死亡保険金'),MR.insPayArr);  // 画面と同じ行名
  // 年金型保険（個別行：実額がある契約のみ）
  if(MR.insAnnuityRows&&MR.insAnnuityRows.length>0){
    MR.insAnnuityRows.forEach(row=>{if(row.vals.slice(0,disp).some(v=>v>0))addISkip(row.name||'収入保障保険',row.vals);});
  }
  addISkip('金融資産現金化',MR.finLiquid);
  addISkip('DC受取(ご主人様)',MR.dcReceiptH,N.dcReceiptH);
  addISkip('DC受取(奥様)',MR.dcReceiptW,N.dcReceiptW);
  addISkip('iDeCo受取(ご主人様)',MR.idecoReceiptH,N.idecoReceiptH);
  addISkip('iDeCo受取(奥様)',MR.idecoReceiptW,N.idecoReceiptW);
  addISkip('保険満期金',MR.insMat,N.insMat);
  if(MR.secDrawRows)MR.secDrawRows.forEach(row=>{if(row.vals.slice(0,disp).some(v=>v>0))addISkip(row.lbl,row.vals);});
  if(MR.bondIntRows)MR.bondIntRows.forEach(row=>{if(row.vals.slice(0,disp).some(v=>v>0))addISkip(row.lbl,row.vals);});
  if(MR.secRedeemRows)MR.secRedeemRows.forEach(row=>{if(row.vals.slice(0,disp).some(v=>v>0))addISkip(row.lbl,row.vals);});
  // 財形解約（個別行：実額がある人のみ）
  if(N.zaikeiRedeemRows&&N.zaikeiRedeemRows.length>0){N.zaikeiRedeemRows.forEach(row=>{if(row.vals.some(v=>v>0))addISkip(row.lbl,row.vals);});}
  addISkip('奨学金',MR.scholarship,N.scholarship);
  addI('児童手当',MR.teate||N.teate);
  addI('住宅ローン控除',MR.lCtrl||N.lCtrl);
  if(MR.houseSale&&MR.houseSale.some(v=>v!==0)) addI(_rl('mg-houseSale','住宅売却（売却額−費用−残債）'),MR.houseSale);
  // 自動資産取崩し（万一CF用）
  if(MR.autoLiq&&MR.autoLiq.some(v=>v>0)) addI('自動資産取崩し',MR.autoLiq);
  mgCustomRows.filter(r=>r.type==='inc').forEach(r=>{const vals=Array.from({length:disp},(_,i)=>mgOverrides[r.id]?.[i]||0);addI(r.label,vals);});
  push(['収入合計','',...MR.incT.slice(0,disp).map(v=>ri(v)),ri(MR.incT.slice(0,disp).reduce((a,b)=>a+b,0))],'incTotal');

  // ── 支出 ──
  push(['支　出','',...Array(disp).fill(''),''],'expCat');
  const addE=(lbl,arr)=>{
    if(!arr){arr=Array(disp).fill(0);}
    const tot=arr.slice(0,disp).reduce((a,b)=>a+b,0);
    push(['',lbl,...arr.slice(0,disp).map(v=>ri(v)),ri(tot)],'exp');
  };
  const addESkip=(lbl,arr,normalArr)=>{
    if(!arr)return;const tot=arr.slice(0,disp).reduce((a,b)=>a+b,0);
    const nTot=normalArr?normalArr.slice(0,disp).reduce((a,b)=>a+b,0):0;
    if(tot===0&&nTot===0)return;
    push(['',lbl,...arr.slice(0,disp).map(v=>ri(v)),ri(tot)],'exp');
  };
  addE(_rl('mg-lc','生活費'),MR.lc);
  addESkip(_rl('mg-rent',(window._mgHouse&&window._mgHouse.sell&&window._mgHouse.next==='rent')?'家賃':'家賃（引渡前）'),MR.rent,null);
  if(MR.houseBuy&&MR.houseBuy.some(v=>v>0)) addE(_rl('mg-houseBuy','住み替え購入（頭金・諸費用）'),MR.houseBuy);
  addESkip(_rl('mg-moveInCost','引越・家具家電'),MR.moveInCost,null);
  if(pairLoanMode){addE(_rl('mg-lRepH','ローン返済(ご主人様)'),MR.lRepH);addE(_rl('mg-lRepW','ローン返済(奥様)'),MR.lRepW);}
  else{addE(_rl('mg-lRep','住宅ローン返済'),MR.lRep);}
  if(MR.prepayExp&&MR.prepayExp.some(v=>v>0))addE(_rl('mg-prepayExp','繰上返済'),MR.prepayExp);
  // 定期借地権付き物件：地代・解体準備金
  if(MR.chidai&&MR.chidai.some(v=>v>0))addE(_rl('mg-chidai','地代'),MR.chidai);
  if(MR.kaitai&&MR.kaitai.some(v=>v>0))addE(_rl('mg-kaitai','解体準備金'),MR.kaitai);
  if(isM)addE(_rl('mg-rep','修繕積立金'),MR.rep);
  addE(_rl('mg-ptx','固定資産税'),MR.ptx);
  if(MR.retireTax&&MR.retireTax.some(v=>v>0))addE(_rl('mg-retireTax','退職後の税・社保'),MR.retireTax);
  addESkip(_rl('mg-furn','家具家電買替'),MR.furn,null);
  addESkip(_rl('mg-senyu',isM?'専有部分修繕費':'修繕費'),MR.senyu,null);
  children.forEach((c,ci)=>{
    if(MR.edu&&MR.edu[ci]){
      const arr=MR.edu[ci];
      const tot=arr.slice(0,disp).reduce((a,b)=>a+b,0);if(tot===0)return;
      const ages=arr.map((_,i)=>c.age+i);
      push(['',_rl('mg-edu'+ci,`${cLbls[ci]}教育費`),...arr.slice(0,disp).map(v=>ri(v)),ri(tot)],{type:'edu',ages,ci:ci+1});
    }
  });
  addE(_rl('mg-carTotal','車両費・車検'),MR.carTotal);
  addE(_rl('mg-prk','駐車場代'),MR.prk);
  // 積立投資額：個別行（死亡者の行は死亡年以降を0にして表示）
  const _expDeadP=targetIsH?'h':'w';
  const _expDeathOff=MR._deathOffset||0;
  const _zeroAfter=(vals,isDeadOwner)=>{
    if(!isDeadOwner||_expDeathOff<=0)return vals;
    return vals.map((v,idx)=>idx>=_expDeathOff-1?0:v);
  };
  if(N.secInvestRows&&N.secInvestRows.length>=1){
    N.secInvestRows.forEach(row=>{
      const k=row.key||'';const p2=k.includes('-h-')?'h':k.includes('-w-')?'w':'both';
      const isDeadOwner=p2===_expDeadP;
      const _mr=(MR.secInvestRows||[]).find(r=>r.key===row.key);
      const displayVals=_mr?_mr.vals:_zeroAfter(row.vals,isDeadOwner);
      addESkip(row.lbl,displayVals,row.vals);
    });
  }else{addESkip(_rl('mg-secInvest','積立投資額'),MR.secInvest,N.secInvest);}
  addESkip(_rl('mg-secBuy','一括投資額'),MR.secBuy,N.secBuy);
  // 保険料（積立）：個別行（死亡者の行は死亡年以降を0にして表示）
  if(N.insMonthlyRows&&N.insMonthlyRows.length>=1){
    N.insMonthlyRows.forEach(row=>{
      const k=row.key||'';const isDeadOwner=k.includes(`-${_expDeadP}-`);
      const displayVals=_zeroAfter(row.vals,isDeadOwner);
      addESkip(row.lbl,displayVals,row.vals);
    });
  }else{addESkip(_rl('mg-insMonthly','保険料（積立）'),MR.insMonthly,N.insMonthly);}
  // 一時払い保険：個別行（死亡者の行は死亡年以降を0にして表示）
  if(N.insLumpExpRows&&N.insLumpExpRows.length>=1){
    N.insLumpExpRows.forEach(row=>{
      const k=row.key||'';const isDeadOwner=k.includes(`-${_expDeadP}-`);
      const displayVals=_zeroAfter(row.vals,isDeadOwner);
      addESkip(row.lbl,displayVals,row.vals);
    });
  }else{addESkip(_rl('mg-insLumpExp','一時払い保険'),MR.insLumpExp,N.insLumpExp);}
  addESkip(_rl('mg-wedding','結婚のお祝い'),MR.wedding,null);
  addESkip(_rl('mg-dcMatchExpH','DC拠出(ご主人様)'),MR.dcMatchExpH,N.dcMatchExpH);
  addESkip(_rl('mg-dcMatchExpW','DC拠出(奥様)'),MR.dcMatchExpW,N.dcMatchExpW);
  addESkip(_rl('mg-idecoExpH','iDeCo拠出(ご主人様)'),MR.idecoExpH,N.idecoExpH);
  addESkip(_rl('mg-idecoExpW','iDeCo拠出(奥様)'),MR.idecoExpW,N.idecoExpW);
  // 財形積立（個別行：実額がある人のみ）
  if(N.zaikeiRows&&N.zaikeiRows.length>0){N.zaikeiRows.forEach(row=>{if(row.vals.some(v=>v>0))addESkip(row.lbl,row.vals,row.vals);});}
  // 特別支出：個別行
  if(N.extRows&&N.extRows.length>1){N.extRows.forEach(row=>{addESkip(row.lbl,row.vals,row.vals);});}
  else if(N.extRows&&N.extRows.length===1){addESkip(N.extRows[0].lbl,N.extRows[0].vals,N.extRows[0].vals);}
  else{addESkip(_rl('mg-ext','特別支出'),MR.ext,null);}
  // 譲渡益課税（自動取崩しに伴う 20.315% 課税）— 万一CF
  if(MR.autoLiqTax&&MR.autoLiqTax.some(v=>v>0)) addE('譲渡益課税(自動取崩し)',MR.autoLiqTax);
  mgCustomRows.filter(r=>r.type==='exp').forEach(r=>{const vals=Array.from({length:disp},(_,i)=>mgOverrides[r.id]?.[i]||0);addE(r.label,vals);});
  push(['支出合計','',...MR.expT.slice(0,disp).map(v=>ri(v)),ri(MR.expT.slice(0,disp).reduce((a,b)=>a+b,0))],'expTotal');

  // ── 収支・残高 ──
  push(['年間収支','',...MR.bal.slice(0,disp).map(v=>ri(v)),ri(MR.bal.slice(0,disp).reduce((a,b)=>a+b,0))],'balance');
  const _mgInitSavForXls=ri(window._purchaseInitSav||0);
  push(['預貯金残高',_mgInitSavForXls,...MR.sav.slice(0,disp).map(v=>ri(v)),ri(MR.sav[disp-1])],'savings');
  // 預貯金マイナス警告行は廃止（旧デザイン統一・取り崩し機能実装前の見た目に合わせる）
  // その他金融資産（通常CFと同じ型タグを使用: 'fin', 'finTotal'）
  const _hasFAMG=MR.finAsset&&MR.finAsset.some(v=>v>0);
  if(_hasFAMG){
    // ラベル別の現時点残高マップ（死亡者の資産は除外）
    const _deadPExp=targetIsH?'h':'w';
    const _curByLbl_mg={};
    let _curTotal_mg=0;
    ['h','w'].forEach(p=>{
      if(p===_deadPExp)return; // 死亡者の資産は集計しない
      const pLbl=p==='h'?'ご主人様':'奥様';
      const seen=new Set();
      document.querySelectorAll(`[id^="sec-bal-${p}-"],[id^="sec-stk-bal-${p}-"]`).forEach(el=>{
        const m=el.id.match(new RegExp(`^sec-(?:stk-)?bal-${p}-(\\d+)$`));
        if(!m||seen.has(m[1]))return;
        seen.add(m[1]);
        const sid=m[1];
        const isAcc=document.getElementById(`sec-acc-${p}-${sid}`)?.classList.contains('on');
        const isStock=document.getElementById(`sec-stock-${p}-${sid}`)?.classList.contains('on');
        const isNisa=document.getElementById(`sec-nisa-${p}-${sid}`)?.classList.contains('on');
        const custom=document.getElementById(`sec-label-${p}-${sid}`)?.value?.trim()||'';
        let val=0, lbl='';
        if(isAcc){val=fv(`sec-bal-${p}-${sid}`)||0; lbl=secRowLabel(p,sid,'課税積立');}
        else if(isStock){val=fv(`sec-stk-bal-${p}-${sid}`)||0; lbl=secRowLabel(p,sid,'課税一括投資');}
        else return;
        if(val<=0)return;
        _curByLbl_mg[lbl]=(_curByLbl_mg[lbl]||0)+val;
        _curTotal_mg+=val;
      });
    });
    const _finRowsE=MR.finAssetRowsBase||N.finAssetRows;
    if(_finRowsE&&_finRowsE.length>0){
      _finRowsE.forEach(row=>{
        if(row.person===_deadPExp)return;
        if(!row.vals.slice(0,disp).some(v=>v>0))return;
        const _cur=_curByLbl_mg[row.lbl]||0;
        // 個別行：ラベルと現時点をB列にまとめて表示（A列は空）
        const _lblWithCur = _cur>0 ? `${row.lbl}　現時点 ${_cur}万円` : row.lbl;
        push(['',_lblWithCur,...row.vals.slice(0,disp).map(v=>ri(v||0)),ri(row.vals[disp-1]||0)],'fin');
      });
    }
    push(['その他金融資産合計',_curTotal_mg>0?`現時点 ${_curTotal_mg}万円`:'',...MR.finAsset.slice(0,disp).map(v=>ri(v)),ri(MR.finAsset[disp-1])],'finTotal');
  }
  // 総金融資産（通常CFと同じ型タグ: 'totalAsset'）
  if(MR.totalAsset)push(['総金融資産','',...MR.totalAsset.slice(0,disp).map(v=>ri(v)),ri(MR.totalAsset[disp-1])],'totalAsset');
  // （参考）通常の総金融資産・通常との差の2行は出力しない（2026-10-06 ユーザー指示で削除）
  // ローン残高
  if(pairLoanMode){
    if(MR.lBalH&&MR.lBalH.some(v=>v>0))push(['ローン残高(ご主人様)','',...MR.lBalH.slice(0,disp).map(v=>ri(v)),ri(MR.lBalH[disp-1]||0)],'balance');
    if(MR.lBalW&&MR.lBalW.some(v=>v>0))push(['ローン残高(奥様)','',...MR.lBalW.slice(0,disp).map(v=>ri(v)),ri(MR.lBalW[disp-1]||0)],'balance');
  } else {
    if(MR.lBal&&MR.lBal.some(v=>v>0))push(['ローン残高','',...MR.lBal.slice(0,disp).map(v=>ri(v)),ri(MR.lBal[disp-1]||0)],'balance');
  }

  // ── 使用者情報は非表示（免責事項は別シート「ご確認事項」に集約） ──
  const footerStartRow=rows.length;
  const footerRowCount=0;
  const piEndCol=4;

  const ws=XLSX.utils.aoa_to_sheet(rows);

  // ===== Excel関数化（レベル1：主要な合計を関数にする） =====
  (function applyFormulasMG(){
    const firstYearCol = 2;
    const lastYearCol = 2+disp-1;
    const totalCol = 2+disp;
    let firstIncRow=-1,lastIncRow=-1,firstExpRow=-1,lastExpRow=-1;
    let incTotalRow=-1,expTotalRow=-1,balanceRow=-1,savingsRow=-1;
    let finTotalRow=-1,totalAssetRow=-1;
    types.forEach((t,i)=>{
      const tStr = typeof t==='object' ? t?.type : t;
      if(tStr==='inc'){if(firstIncRow<0)firstIncRow=i; lastIncRow=i;}
      else if(tStr==='exp'||tStr==='edu'){if(firstExpRow<0)firstExpRow=i; lastExpRow=i;}
      else if(tStr==='incTotal')incTotalRow=i;
      else if(tStr==='expTotal')expTotalRow=i;
      else if(tStr==='balance' && balanceRow<0)balanceRow=i;
      else if(tStr==='savings')savingsRow=i;
      else if(tStr==='finTotal')finTotalRow=i;
      else if(tStr==='totalAsset')totalAssetRow=i;
    });

    const col = c => XLSX.utils.encode_col(c);
    const R = r => r + 1;
    const setFormula = (r, c, formula) => {
      const addr = col(c) + R(r);
      if(!ws[addr]) ws[addr] = {t:'n'};
      ws[addr].f = formula;
    };

    // 各収入行の合計列
    if(firstIncRow>=0){
      for(let r=firstIncRow; r<=lastIncRow; r++){
        setFormula(r, totalCol, `SUM(${col(firstYearCol)}${R(r)}:${col(lastYearCol)}${R(r)})`);
      }
    }
    if(firstExpRow>=0){
      for(let r=firstExpRow; r<=lastExpRow; r++){
        setFormula(r, totalCol, `SUM(${col(firstYearCol)}${R(r)}:${col(lastYearCol)}${R(r)})`);
      }
    }
    // 収入合計
    if(incTotalRow>=0 && firstIncRow>=0){
      for(let c=firstYearCol; c<=lastYearCol; c++){
        setFormula(incTotalRow, c, `SUM(${col(c)}${R(firstIncRow)}:${col(c)}${R(lastIncRow)})`);
      }
      setFormula(incTotalRow, totalCol, `SUM(${col(firstYearCol)}${R(incTotalRow)}:${col(lastYearCol)}${R(incTotalRow)})`);
    }
    // 支出合計
    if(expTotalRow>=0 && firstExpRow>=0){
      for(let c=firstYearCol; c<=lastYearCol; c++){
        setFormula(expTotalRow, c, `SUM(${col(c)}${R(firstExpRow)}:${col(c)}${R(lastExpRow)})`);
      }
      setFormula(expTotalRow, totalCol, `SUM(${col(firstYearCol)}${R(expTotalRow)}:${col(lastYearCol)}${R(expTotalRow)})`);
    }
    // 年間収支
    if(balanceRow>=0 && incTotalRow>=0 && expTotalRow>=0){
      for(let c=firstYearCol; c<=lastYearCol; c++){
        setFormula(balanceRow, c, `${col(c)}${R(incTotalRow)}-${col(c)}${R(expTotalRow)}`);
      }
      setFormula(balanceRow, totalCol, `SUM(${col(firstYearCol)}${R(balanceRow)}:${col(lastYearCol)}${R(balanceRow)})`);
    }
    // 預貯金残高
    if(savingsRow>=0 && balanceRow>=0){
      setFormula(savingsRow, firstYearCol, `B${R(savingsRow)}+${col(firstYearCol)}${R(balanceRow)}`);
      for(let c=firstYearCol+1; c<=lastYearCol; c++){
        setFormula(savingsRow, c, `${col(c-1)}${R(savingsRow)}+${col(c)}${R(balanceRow)}`);
      }
      setFormula(savingsRow, totalCol, `${col(lastYearCol)}${R(savingsRow)}`);
    }
    // 総金融資産 = 預貯金残高 + その他金融資産（通常CFと同じ）
    // 万が一時も死亡者の金融資産は現金化で処理済みなので、finTotal は生存者のみ
    if(totalAssetRow>=0 && savingsRow>=0){
      for(let c=firstYearCol; c<=lastYearCol; c++){
        if(finTotalRow>=0){
          setFormula(totalAssetRow, c, `${col(c)}${R(savingsRow)}+${col(c)}${R(finTotalRow)}`);
        } else {
          setFormula(totalAssetRow, c, `${col(c)}${R(savingsRow)}`);
        }
      }
      setFormula(totalAssetRow, totalCol, `${col(lastYearCol)}${R(totalAssetRow)}`);
    }
  })();

  // ── セル結合（通常CFと同じ + 万が一ラベル結合） ──
  if(!ws['!merges'])ws['!merges']=[];
  // title行(row0)のA+B結合、C+D結合（物件タイプ）
  ws['!merges'].push({s:{r:0,c:0},e:{r:0,c:1}});
  ws['!merges'].push({s:{r:0,c:2},e:{r:0,c:3}});
  // title行E列の万が一ラベル結合（4セル分、中央揃え）
  ws['!merges'].push({s:{r:0,c:4},e:{r:0,c:7}});
  // info行(row1,row2)のA+B結合＋各項目をinfoSpan列統合
  const infoRowIndices=[];
  types.forEach((t,i)=>{if(t==='info')infoRowIndices.push(i);});
  infoRowIndices.forEach(ri=>{ ws['!merges'].push({s:{r:ri,c:0},e:{r:ri,c:1}}); });
  xlInfoCells.forEach(x=>{ if(x.c1>x.c0) ws['!merges'].push({s:{r:x.r,c:x.c0},e:{r:x.r,c:x.c1}}); });
  // 注釈行：col 2 から行末までマージ
  if(_noteRowIdx_mg>=0){
    ws['!merges'].push({s:{r:_noteRowIdx_mg,c:2},e:{r:_noteRowIdx_mg,c:disp+2}});
    const ref=XLSX.utils.encode_cell({r:_noteRowIdx_mg,c:2});
    if(ws[ref]){
      ws[ref].s = ws[ref].s || {};
      ws[ref].s.alignment = {wrapText:true, vertical:'center', horizontal:'left'};
      ws[ref].s.font = {sz:10, name:'游ゴシック'};
      ws[ref].s.fill = {patternType:'solid', fgColor:{rgb:'FFFEF7E0'}};
    }
    if(!ws['!rows']) ws['!rows']=[];
    ws['!rows'][_noteRowIdx_mg] = {hpt:Math.max(30, Math.min(120, 18 + Math.ceil(_cfNote_mg.length/30)*14))};
  }
  // 使用者情報の結合（左のみ、注意文右側は削除済み）
  for(let i=0;i<footerRowCount;i++){
    const r=footerStartRow+i;
    ws['!merges'].push({s:{r,c:0},e:{r,c:piEndCol}});
  }

  // ── 列幅 ──
  ws['!cols']=[{wch:14},{wch:34},...Array(disp).fill({wch:7}),{wch:8}];

  // ── 行高さ（通常CF Excelと統一）──
  ws['!rows']=types.map((t,ri)=>{
    if(t==='event'||t==='age'||t==='elapsed')return{hpt:14};
    if(t==='blank')return{hpt:6};
    if(t==='footer')return{hpt:13};
    if(t==='savings')return{hpt:30};
    if(t==='savWarn')return{hpt:28};
    if(t==='incTotal'||t==='expTotal')return{hpt:24};
    if(t==='info'){
      // 情報欄は折り返さないので1行分。注釈・補足は書いた改行の行数に合わせる
      if(ri===_noteRowIdx_mg)return{hpt:Math.max(20,Math.min(120,8+(_cfNote_mg.split('\n').length)*14))};
      return{hpt:20};
    }
    return{hpt:18};
  });

  // savWarn行: 全列を結合し、赤い警告スタイルを適用
  {
    const _swIdx=types.indexOf('savWarn');
    if(_swIdx>=0){
      ws['!merges']=ws['!merges']||[];
      ws['!merges'].push({s:{r:_swIdx,c:0},e:{r:_swIdx,c:disp+2}});
      const _ref=XLSX.utils.encode_cell({r:_swIdx,c:0});
      if(ws[_ref]){
        ws[_ref].s=ws[_ref].s||{};
        ws[_ref].s.fill={patternType:'solid',fgColor:{rgb:'FFFFF5F5'}};
        ws[_ref].s.font={sz:10,bold:true,color:{rgb:'FF7A1A1A'},name:'游ゴシック'};
        ws[_ref].s.alignment={vertical:'center',horizontal:'left',wrapText:true};
        ws[_ref].s.border={left:{style:'thick',color:{rgb:'FFDC2626'}},top:{style:'thin',color:{rgb:'FFDC2626'}},bottom:{style:'thin',color:{rgb:'FFDC2626'}}};
      }
    }
  }

  // 行固定＋左2列固定
  const headerRowIdx=types.indexOf('header');
  ws['!freeze']={xSplit:2,ySplit:headerRowIdx+1,topLeftCell:XLSX.utils.encode_cell({r:headerRowIdx+1,c:2}),state:'frozen'};

  // ── 印刷設定：A4横・全行を縦1ページに収めつつ用紙いっぱいに拡大 ──
  // 「行が1枚に収まる」= 縦方向のみ1ページ、横は複数ページ分割OK
  // A4横 印刷可能高さ：210mm − 上下0.15"余白 ≒ 573pt
  const _printH=573;
  const _totalH=(ws['!rows']||[]).reduce((s,r)=>s+((r&&r.hpt)||15),0);
  const _scaleRaw=(_printH/Math.max(1,_totalH))*100;
  // 安全マージン0.98（境界はみ出し防止）、Excel許容範囲10-400
  const _printScale=Math.max(10,Math.min(400,Math.floor(_scaleRaw*0.98)));
  ws['!pageSetup']={paperSize:9,orientation:'landscape',scale:_printScale,fitToPage:false};
  ws['!margins']={left:0.2,right:0.2,top:0.15,bottom:0.15,header:0.1,footer:0.1};
  wb.Workbook=wb.Workbook||{};
  wb.Workbook.Names=wb.Workbook.Names||[];
  wb.Workbook.Names.push({
    Name:'_xlnm.Print_Titles',
    Ref:`'万が一CF表'!$1:$${headerRowIdx+1}`,
    Sheet:0
  });

  // ── スタイル定義（通常CFと同じ + col0対応） ──
  const styleDefs={
    title:     {fill:C.navy, font:{sz:12,bold:true,color:C.white}},
    info:      {fill:'FFeef5ff', font:{sz:12,color:'FF2d5282'}, col0:{fill:'FF2d5282',font:{sz:12,bold:true,color:C.white}}},
    blank:     {fill:null, font:{sz:10,color:C.white}, noBorder:true},
    footer:    {fill:C.white, font:{sz:8,color:C.black}, noBorder:true},
    header:    {fill:C.navy, font:{sz:10,bold:true,color:C.white}, align:'center'},
    elapsed:   {fill:C.navyD, font:{sz:8,color:'FFa0b4c8'}, align:'center'},
    age:       {fill:C.ageBg, font:{sz:8,color:C.ageFg}, align:'center', col0:{fill:C.ageBgL,font:{sz:8,bold:true,color:C.ageFgD}}},
    event:     {fill:C.evBg, font:{sz:8,color:C.evFg}, align:'center', col0:{fill:C.evHdr,font:{sz:8,bold:true,color:C.evHdrFg}}},
    incCat:    {fill:C.incCat, font:{sz:10,bold:true,color:C.white}},
    inc:       {fill:C.incBg, font:{sz:10,color:C.black}, col0:{fill:'FFe8f2fc',font:{sz:10,bold:true,color:C.incFg}}},
    incTotal:  {fill:C.blue, font:{sz:10,bold:true,color:C.white}},
    expCat:    {fill:C.expCat, font:{sz:10,bold:true,color:C.white}},
    exp:       {fill:C.expBg, font:{sz:10,color:C.black}, col0:{fill:'FFfdecea',font:{sz:10,bold:true,color:C.expFg}}},
    expTotal:  {fill:C.redL, font:{sz:10,bold:true,color:C.white}},
    balance:   {fill:C.white, font:{sz:10,bold:true,color:C.black}},
    savings:   {fill:C.green, font:{sz:11,bold:true,color:C.white}},
    fin:       {fill:C.finBg, font:{sz:10,bold:true,color:C.finFg}},
    finTotal:  {fill:'FFdbeeff', font:{sz:10,bold:true,color:C.finFg}},
    totalAsset:{fill:C.finHdrBg, font:{sz:10,bold:true,color:C.white}},
  };

  // 子どもイベント行マップ（入園年齢を含む）
  const childEvMapMG={};
  childEvRows2.forEach((cr,idx)=>{childEvMapMG[cr.rowIdx]={ages:cr.ages,hStartAge:cr.hStartAge,ci:idx+1};});
  // 教育費行マップ
  const eduRowMapMG={};
  types.forEach((tp,r)=>{
    if(tp&&typeof tp==='object'&&tp.type==='edu'){eduRowMapMG[r]={ages:tp.ages,ci:tp.ci||1};}
  });

  const lastCol=disp+2; // 合計列index
  // ★ バグ修正: 預貯金残高セルはExcel上「購入直後＋年間収支」の数式で表示されるため、
  //   色判定も同じ積み上げ値で行う（内部配列の値で判定すると、表示がプラスなのに赤になる年が出る）
  let _savColorChain=null;
  {
    const _tpOf=t=>(t&&typeof t==='object')?t.type:t;
    const _sr=types.findIndex(t=>_tpOf(t)==='savings');
    const _br=types.findIndex(t=>_tpOf(t)==='balance');
    if(_sr>=0&&_br>=0){
      _savColorChain={}; let acc=Number(rows[_sr][1])||0;
      for(let c=2;c<=disp+1;c++){acc+=Number(rows[_br][c])||0;_savColorChain[c]=acc;}
      _savColorChain[disp+2]=_savColorChain[disp+1];
    }
  }
  const _ccMgLbl=(typeof ccMgLabelMap==='function')?ccMgLabelMap():{}; // セル・行の色: 行名→rowKey
  rows.forEach((row,r)=>{
    const rawTp=types[r];
    const tp=(rawTp&&typeof rawTp==='object')?rawTp.type:rawTp;
    const def=styleDefs[tp]||styleDefs['exp']||{};
    row.forEach((_,c)=>{
      const addr=XLSX.utils.encode_cell({r,c});
      if(!ws[addr])ws[addr]={t:'s',v:''};
      const cell=ws[addr];
      const isFixed=c<=1;
      const isLastCol=c===lastCol;
      // フォント（col0対応）
      const fDef=(isFixed&&def.col0)?def.col0.font:def.font;
      const fObj={name:'Yu Gothic',sz:fDef?.sz||10};
      if(fDef?.bold)fObj.bold=true;
      if(fDef?.color)fObj.color={rgb:fDef.color};
      // info行：ラベルセルは太字、値セル（万円等）は強調
      if(tp==='info'&&c===0){fObj.bold=true;fObj.sz=9;fObj.color={rgb:C.white};}
      if(tp==='info'&&c>=2){
        if(!xlInfoCells.some(x=>x.r===r&&c>=x.c0&&c<=x.c1)){
          cell._noFill=true;
        }else{
          const v=String(cell.v||'');
          if(v.includes('万円')||v.includes('%')||v.includes('年')){
            fObj.bold=true;fObj.sz=12;fObj.color={rgb:C.navy};
          }else if(v&&v!=='▶'){
            fObj.bold=true;fObj.color={rgb:'FF5a6a7e'};
          }
          if(v.includes('購入後残高')){
            if(v.includes('万円')){
              fObj.bold=true;fObj.sz=12;
              fObj.color={rgb:cashAfter>=0?'FF0d8a20':C.red};
            }else{
              fObj.bold=true;fObj.color={rgb:'FF2d5282'};
            }
          }
        }
      }
      // title行：データ範囲外は塗りつぶしなし（E列の万が一ラベルは除く）
      if(tp==='title'&&c>=3){
        if(c!==4||!String(cell.v||'').includes('万が一')){
          cell._noFill=true;
        }
      }
      // title行の物件タイプ（C列）
      if(tp==='title'&&c===2){fObj.sz=10;}
      // title行：データ範囲外は罫線なし（万が一ラベル範囲を除く）
      if(tp==='title'&&c>=4){
        if(!String(cell.v||'').includes('万が一')){
          cell._noBorder=true;cell._noFill=true;
        }
      }
      // info行：データ範囲外は罫線なし
      if(tp==='info'&&cell._noFill){cell._noBorder=true;}
      // 年間収支の赤/緑
      if(tp==='balance'&&c>=2&&typeof cell.v==='number'){
        fObj.color={rgb:cell.v<0?C.red:'FF0d8a20'};
      }
      // 預貯金残高の赤字（赤文字）
      if(tp==='savings'&&c>=2){
        // ★ Excelに表示される値（数式の積み上げ）でマイナス判定。プラスは白のまま
        const _sv=(_savColorChain&&_savColorChain[c]!==undefined)?_savColorChain[c]:cell.v;
        if(typeof _sv==='number'&&_sv<0){fObj.color={rgb:C.red};}
      }
      // 0値はグレー
      if((tp==='inc'||tp==='exp'||tp==='edu')&&c>=2&&typeof cell.v==='number'&&cell.v===0){
        fObj.color={rgb:C.zero};
      }
      // 背景色（col0対応）
      let bgColor=(isFixed&&def.col0)?def.col0.fill:def.fill;
      // ペアローン行: ご主人様(青)/奥様(ピンク)
      if(tp==='info'&&row[0]){
        const r0=String(row[0]);
        if(/ご主人様/.test(r0)){
          if(isFixed)bgColor='FF2563a6'; // ご主人様 = 少し明るめ青
          else bgColor='FFe8f2fc';
        }else if(/奥様/.test(r0)){
          if(isFixed)bgColor='FFc53d5a'; // 奥様 = ピンク
          else bgColor='FFfce8ef';
        }
      }
      const fillObj=bgColor?{patternType:'solid',fgColor:{rgb:bgColor}}:undefined;
      // 合計列の特別背景
      let lastFill=fillObj;
      if(isLastCol){
        if(tp==='header')lastFill={patternType:'solid',fgColor:{rgb:'FF1a2e4a'}};
        else if(tp==='incTotal'||tp==='inc')lastFill={patternType:'solid',fgColor:{rgb:C.blue}};
        else if(tp==='expTotal'||tp==='exp'||tp==='edu')lastFill={patternType:'solid',fgColor:{rgb:C.redL}};
        else if(tp==='savings')lastFill={patternType:'solid',fgColor:{rgb:C.green}};
        if(tp==='inc'||tp==='exp'||tp==='edu'||tp==='incTotal'||tp==='expTotal'||tp==='savings'){
          fObj.color={rgb:C.white};fObj.bold=true;
        }
      }
      // ボーダー（blank/footer行はボーダーなし）
      const noBorder=def.noBorder||cell._noBorder||false;
      const border=noBorder?{}:{...baseBorder};
      if(!noBorder&&isFixed&&c===1){border.right=bdrH;}

      // 水平揃え
      let hAlign=(tp==='event'||tp==='age'||tp==='elapsed'||tp==='header')
        ? 'center'
        : (c>=2?'right':'left');
      if(tp==='footer'){hAlign='left';}
      if(tp==='title'&&c===2){hAlign='center';}
      if(tp==='info'&&c>=2){hAlign='left';}
      let cellFill=isLastCol&&lastFill?lastFill:fillObj;

      // 子どもイベント行：教育段階ごとの色分け（入園年齢を考慮）
      if(childEvMapMG[r]&&c>=2&&c<lastCol){
        const {ages,hStartAge=1,ci:_cid=1}=childEvMapMG[r];
        const colIdx=c-2;
        if(ages&&ages[colIdx]!==undefined){
          const age=ages[colIdx];
          let stage=null;
          if(age>=hStartAge&&age<=6)stage='hoiku';
          else if(age>=7)stage=(typeof getEduStageForChild==='function'?getEduStageForChild(age,_cid):getEduStage(age));
          if(stage&&eduColors[stage]){
            cellFill={patternType:'solid',fgColor:{rgb:eduColors[stage].bg}};
            fObj.color={rgb:eduColors[stage].fg};
            fObj.bold=true;
          }
        }
      }
      // 教育費行：費用>0のセルのみ年齢に応じた色分け（入園前の0円セルは色なし）
      if(eduRowMapMG[r]&&c>=2&&c<lastCol&&typeof cell.v==='number'&&cell.v>0){
        const {ages,ci:_cid=1}=eduRowMapMG[r];
        const colIdx=c-2;
        if(ages&&ages[colIdx]!==undefined){
          const stage=(typeof getEduStageForChild==='function'?getEduStageForChild(ages[colIdx],_cid):getEduStage(ages[colIdx]));
          if(stage&&eduColors[stage]){
            cellFill={patternType:'solid',fgColor:{rgb:eduColors[stage].bg}};
            fObj.color={rgb:eduColors[stage].fg};
          }
        }
      }

      // ★ 万が一特有：タイトル行E列の万が一ラベル（赤背景・白文字太字）
      if(tp==='title'&&c===4&&String(cell.v||'').includes('万が一')){
        cellFill={patternType:'solid',fgColor:{rgb:'FFdc2626'}};
        fObj.color={rgb:'FFFFFFFF'};fObj.bold=true;fObj.sz=12;
        cell._centerAlign=true;
      }

      // ★ 万が一特有：通常CF表との差分色分け（文字色を赤に変更）
      // 年間収支(balance)は計算結果のため、変更ありでも色変更しない（収入/支出/savingsのみ対象）
      if((tp==='inc'||tp==='exp'||tp==='savings')&&c>=2&&c<lastCol&&typeof cell.v==='number'){
        const colIdx=c-2;
        let normalVal=null;
        const label=row[1]||row[0]||'';
        if(label==='ご主人様手取年収'&&N.hInc)normalVal=N.hInc[colIdx];
        else if(label==='奥様手取年収'&&N.wInc)normalVal=N.wInc[colIdx];
        else if(label==='住宅ローン返済'&&N.lRep)normalVal=N.lRep[colIdx];
        else if(label==='生活費'&&N.lc)normalVal=N.lc[colIdx];
        else if(label==='遺族年金'&&N.survPension)normalVal=N.survPension[colIdx];
        else if(label==='駐車場代'&&N.prk)normalVal=N.prk[colIdx];
        else if(label==='車両費・車検'&&N.carTotal)normalVal=N.carTotal[colIdx];
        // ★ 預貯金残高は「通常CFとの差分赤強調」の対象から除外（ユーザー要望:
        //   プラス=白/マイナス=赤のみ。差分強調が効くと「プラスなのに赤」に見えるため）
        if(normalVal!==null&&Math.round(normalVal)!==Math.round(cell.v)){
          fObj.color={rgb:C.red};fObj.bold=true;
        }
      }

      // blank/footer行・範囲外セルは塗りつぶしなし
      // セル・行の色（cell-color.js）: 行名一致で万が一表の rowKey を引く。合計列は対象外
      if(typeof ccExcelColor==='function'&&c>=1&&c<lastCol&&(tp==='inc'||tp==='exp'||tp==='edu')){
        const _lblTxt=String(row[1]||'').replace(/\s+/g,' ').trim();
        const _rkey=rowKeys[r]||_ccMgLbl[_lblTxt];
        const _cc=_rkey?ccExcelColor('mg',_rkey,c===1?'*':(c-2)):null;
        if(_cc){if(_cc.bg)cellFill={patternType:'solid',fgColor:{rgb:_cc.bg}};if(_cc.fg)fObj.color={rgb:_cc.fg};}
      }
      const finalFill=(noBorder||cell._noFill)?undefined:cellFill;
      const finalAlign=cell._centerAlign?'center':hAlign;
      // ペアローン行（/）は1行表示にしたいのでwrap無効＋shrinkで縮小
      // 情報欄は折り返さない（文字の幅に合わせて結合済み）。注釈・補足だけ改行を保つため wrapText
      const wrapText=(tp==='info'&&c>=2&&r===_noteRowIdx_mg);
      // 念のため：幅の見積りより長い文字は縮小して1行に収める
      const shrinkToFit=(tp==='info'&&c>=2&&r!==_noteRowIdx_mg);
      cell.s={
        font:fObj,
        fill:finalFill,
        alignment:{vertical:'center',horizontal:finalAlign,wrapText,shrinkToFit},
        border:border,
      };
      // 数値フォーマット（年齢・経過年は通常数字）
      if(typeof cell.v==='number'&&c>=2){
        if(tp==='age'||tp==='elapsed'){
          cell.z='0';
        }else{
          cell.z='#,##0;▲#,##0;"-"';
        }
      }
    });
  });

  // ── 必要保障額の枠（4行×3）と、総金融資産の根拠のマスの色枠 ──
  if(xlNeed.rows.length){
    const bd=(rgb,style)=>({style:style||'thin',color:{rgb}});
    const hpts=[18,24,16,16];
    if(!ws['!rows'])ws['!rows']=[];
    xlNeed.rows.forEach((r,li)=>{ ws['!rows'][r]={hpt:hpts[li]}; });
    ws['!rows'][xlNeed.legend]={hpt:16};
    // A列の「必要保障額」を4行で縦に結合
    ws['!merges'].push({s:{r:xlNeed.label,c:0},e:{r:xlNeed.label+3,c:1}});
    for(let r=xlNeed.label;r<=xlNeed.label+3;r++)for(let c=0;c<=1;c++){
      const a=XLSX.utils.encode_cell({r,c}); if(!ws[a])ws[a]={t:'s',v:''};
      ws[a].s={font:{name:'Yu Gothic',sz:10,bold:true,color:{rgb:C.white}},fill:{patternType:'solid',fgColor:{rgb:'FF2d5282'}},
        alignment:{vertical:'center',horizontal:'center'},border:{top:bd('FFc8d6e8'),bottom:bd('FFc8d6e8'),left:bd('FFc8d6e8'),right:bd('FFc8d6e8')}};
    }
    xlNeed.cells.forEach(x=>{
      if(x.c1>x.c0) ws['!merges'].push({s:{r:x.r,c:x.c0},e:{r:x.r,c:x.c1}});
      const t=x.tier;
      const font=[{sz:10,bold:true,color:{rgb:t.color}},{sz:15,bold:true,color:{rgb:'FF1E3A5F'}},{sz:9,color:{rgb:'FF475569'}},{sz:9,color:{rgb:'FF334155'}}][x.line];
      for(let c=x.c0;c<=x.c1;c++){
        const a=XLSX.utils.encode_cell({r:x.r,c}); if(!ws[a])ws[a]={t:'s',v:''};
        const border={};
        if(x.line===0)border.top=bd(t.color,'medium');
        if(x.line===3)border.bottom=bd('FFcbd5e1');
        if(c===x.c0)border.left=bd('FFcbd5e1');
        if(c===x.c1)border.right=bd('FFcbd5e1');
        ws[a].s={font:{name:'Yu Gothic',...font},fill:{patternType:'solid',fgColor:{rgb:t.bg}},
          alignment:{vertical:'center',horizontal:'left',indent:1,wrapText:false,shrinkToFit:true},border};
      }
    });
    for(let c=0;c<=disp+2;c++){
      const a=XLSX.utils.encode_cell({r:xlNeed.legend,c}); if(!ws[a])ws[a]={t:'s',v:''};
      ws[a].s={font:{name:'Yu Gothic',sz:9,color:{rgb:'FF64748b'}},alignment:{vertical:'center',horizontal:'left',wrapText:false}};
    }
    ws['!merges'].push({s:{r:xlNeed.legend,c:2},e:{r:xlNeed.legend,c:disp+2}});
    // 総金融資産の根拠のマス（画面と同じ色：最低限 オレンジ／標準 緑／安心 青）
    const _taR=types.findIndex(t=>((t&&typeof t==='object')?t.type:t)==='totalAsset');
    if(_taR>=0){
      [[_nd.min>0?_nd.iMin:-1,'FFF59E0B'],[_nd.iStd,'FF0F9D58'],[_nd.iSafe,'FF60A5FA']].forEach(([i,rgb])=>{
        if(i==null||i<0||i>=disp)return;
        const a=XLSX.utils.encode_cell({r:_taR,c:2+i}); if(!ws[a])return;
        ws[a].s=Object.assign({},ws[a].s,{border:{top:bd(rgb,'medium'),bottom:bd(rgb,'medium'),left:bd(rgb,'medium'),right:bd(rgb,'medium')}});
      });
    }
  }
  XLSX.utils.book_append_sheet(wb,ws,opt.sheetName||'万が一CF表');
  if(opt.noWrite) return {scale:_printScale};
  // 末尾に「ご確認事項」シート（A4縦）を追加
  if(_exportExtra.includeDisclaimer!==false) _appendDisclaimerSheet(wb, clientName);
  const cnSama=clientName.endsWith('様')?clientName:clientName+'様';
  const fname=`万が一_${cnSama}_${targetLabel}_${new Date().toISOString().slice(0,10).replace(/-/g,'')}.xlsx`;
  await _writeXlsxWithPageSetup(wb,fname,'万が一CF表',{scale:_printScale});
}

// ===== 「ご確認事項」の文面（Excel出力・印刷/PDF共通。文面の修正はここだけで行う） =====
// taxBaseDate: 税制基準日の表示（例「2026年9月」）
function getDisclaimerContent(taxBaseDate){
  return {
    title: 'ライフプラン シミュレーション結果 ― ご確認事項',
    lead: '本資料は、お客様からご提供いただいた情報および作成時点で確認可能な情報をもとに作成した、将来の家計収支・資産推移等のシミュレーション資料です。今後のライフプランを考える際の参考資料としてご活用いただくことを目的としており、税制、社会保障制度、金利、物価、保険内容、運用環境、収入・支出、ご家族の状況等の変化により、将来の結果は実際と異なる場合があります。重要なご判断にあたっては、最新の制度、契約内容、商品資料等をご確認ください。',
    alert: '本資料は将来の一定の前提に基づく試算結果であり、実際の金額を保証するものではありません。投資・契約・購入等の最終判断は、お客様ご自身の責任において行ってください。',
    sections: [
      {title:'1.  本シミュレーションの位置づけ', items:[
        '本資料は、住まい・家計・保障・資産形成等について考えるための参考資料です',
        '個別商品の勧誘、契約締結の推奨、投資判断の提供そのものを目的とするものではありません',
        '金融商品取引法上の「投資助言」「投資勧誘」「金融商品の販売」には該当しません',
        '税理士法上の「税務相談」「税務代理」「税務書類作成」には該当しません',
        '宅地建物取引業法上の「不動産の売買・媒介」、社会保険労務士法上の「年金等の事務代理・相談」にも該当しません']},
      {title:'2.  試算の前提とご確認事項', items:[
        '本資料は、お客様からのご申告内容および作成時点で確認できる情報を前提に作成しています',
        '収入、支出、物価上昇率、昇給率、運用利回り、住宅関連費用等は、入力情報または一定の前提条件に基づいて試算しています',
        'ご申告内容の変更や未反映事項がある場合、また税制・社会保障制度・金利水準・物価動向等が変動した場合は、結果が変わることがあります',
        '出産、転職、退職、相続、介護、病気、失業、扶養状況の変更等により、家計状況が変わる可能性があります']},
      {title:'3.  税金・社会保障に関するご案内', items:[
        `本資料は${taxBaseDate}現在の税制（所得税・住民税・相続税・贈与税・社会保険料率等）に基づく概算であり、法律上または税務上の助言ではありません`,
        '所得税、住民税、社会保険料、住宅ローン控除、相続税、贈与税、各種税制優遇制度（ふるさと納税・NISA・iDeCo 等）は、適用要件や制度改正、ご家族・所得状況により実際の適用可否や金額が異なる場合があります',
        '退職金・年金・保険金等の受取時の課税区分（一時所得／雑所得／退職所得等）は、実際の受取方法・契約形態により異なります',
        '個別具体的な税務・社会保険上の判断が必要な場合は、税理士、社会保険労務士、所轄官公署等の専門機関へご確認ください']},
      {title:'4.  住宅ローン・保険・資産運用に関するご案内', items:[
        '住宅ローン金利、借入条件、諸費用、団体信用生命保険の内容、物件価格、維持費、修繕費等は、金融機関・物件条件・契約内容により異なります',
        '保険料、保障内容、給付金、解約返戻金等は、商品内容や契約条件、告知内容、支払事由への該当有無等により異なる場合があります。各保険会社の契約締結前交付書面等で必ずご確認ください',
        '運用シミュレーションを含む場合、想定利回り・過去実績・指数データ等は将来の運用成果を保証するものではなく、市場環境・為替・手数料・税制等の影響により実際の結果は変動します',
        '教育費は公的統計の平均値で、学校・コース・地域により大きく異なります',
        '年金受給額は現行給付水準による概算で、将来の改定は反映していません']},
      {title:'5.  本資料のご活用にあたって', items:[
        '本資料は、現時点での見通しを整理するための資料です。前提条件に変更があった場合は、再試算により結果が変わる場合があります',
        'ご不明点や前提条件の確認事項がありましたら、その都度ご相談ください',
        '本資料の内容に関する著作権は作成者に帰属し、無断複製・二次利用を禁じます。本資料の利用により生じたいかなる損害についても、作成者は一切の責任を負いません']}
    ]
  };
}

// ===== 免責事項：CF表シート末尾に連結（印刷時に連続してページ出力される） =====
// 戻り値: 免責事項タイトルの行インデックス（0-based、pageBreakRow 用）
function _appendDisclaimerToCFSheet(ws, startRow, lastCol, clientName){
  const pi = getPrintInfo();
  const dateStr = _exportExtra.date
    ? new Date(_exportExtra.date).toLocaleDateString('ja-JP',{year:'numeric',month:'long',day:'numeric'})
    : new Date().toLocaleDateString('ja-JP',{year:'numeric',month:'long',day:'numeric'});
  const cn = clientName ? (clientName.endsWith('様')?clientName:clientName+'様') : '—';
  const company = pi.company || '—';
  const fpName = pi.name || '—';
  const contact = [pi.address, pi.tel, pi.email].filter(Boolean).join(' / ') || '';

  // 税制基準日（作成日の年月を使用）
  const _dObj2 = _exportExtra.date ? new Date(_exportExtra.date) : new Date();
  const taxBaseDate2 = `${_dObj2.getFullYear()}年${_dObj2.getMonth()+1}月`;

  // 文面は getDisclaimerContent（印刷・PDFと共通）から組み立てる
  const _dc = getDisclaimerContent(taxBaseDate2);
  const L = [
    ['title', _dc.title],
    ['meta', `お客様：${cn}　／　作成日：${dateStr}`],
    ['meta', `作成者：${company}${fpName!=='—'?'　（'+fpName+'）':''}${contact?'　'+contact:''}`],
    ['spacer', ''],
    ['lead', _dc.lead],
    ['spacer', ''],
    ['alert', ' '+_dc.alert],
    ['spacer', ''],
    ..._dc.sections.flatMap(s=>[['section', s.title], ...s.items.map(t=>['body-bullet', '・'+t]), ['spacer', '']]),
    ['footer-dc', `${company}${contact?'　'+contact:''}`]
  ];

  const _bdr = (style,rgb)=>({style, color:{rgb}});
  const S = {
    title: {
      font:{bold:true, sz:18, color:{rgb:'FFFFFFFF'}, name:'Meiryo'},
      fill:{patternType:'solid', fgColor:{rgb:'FF1E3A5F'}},
      alignment:{horizontal:'center', vertical:'center', wrapText:true},
      border:{top:_bdr('medium','FF0D2340'),bottom:_bdr('medium','FF0D2340')}
    },
    meta: {
      font:{sz:10, color:{rgb:'FF1E3A5F'}, name:'Meiryo'},
      fill:{patternType:'solid', fgColor:{rgb:'FFF1F5FA'}},
      alignment:{horizontal:'center', vertical:'center', wrapText:true}
    },
    lead: {
      font:{sz:10, color:{rgb:'FF1F2937'}, name:'Meiryo'},
      fill:{patternType:'solid', fgColor:{rgb:'FFF5F8FD'}},
      alignment:{vertical:'center', wrapText:true, indent:2},
      border:{left:_bdr('medium','FF1E3A5F'),top:_bdr('thin','FFD0DAE7'),bottom:_bdr('thin','FFD0DAE7'),right:_bdr('thin','FFD0DAE7')}
    },
    alert: {
      font:{bold:true, sz:11, color:{rgb:'FF92400E'}, name:'Meiryo'},
      fill:{patternType:'solid', fgColor:{rgb:'FFFEF3C7'}},
      alignment:{vertical:'center', wrapText:true, indent:2},
      border:{left:_bdr('thick','FFF59E0B'),top:_bdr('thin','FFE6C177'),bottom:_bdr('thin','FFE6C177'),right:_bdr('thin','FFE6C177')}
    },
    section: {
      font:{bold:true, sz:12, color:{rgb:'FFFFFFFF'}, name:'Meiryo'},
      fill:{patternType:'solid', fgColor:{rgb:'FF1E3A5F'}},
      alignment:{vertical:'center', indent:1},
      border:{left:_bdr('thick','FFD4A84B')}
    },
    body: {
      font:{sz:10, color:{rgb:'FF333333'}, name:'Meiryo'},
      alignment:{vertical:'top', wrapText:true, indent:2}
    },
    'body-bullet': {
      font:{sz:10, color:{rgb:'FF333333'}, name:'Meiryo'},
      alignment:{vertical:'top', wrapText:true, indent:2}
    },
    'footer-dc': {
      font:{sz:9, color:{rgb:'FFFFFFFF'}, name:'Meiryo'},
      fill:{patternType:'solid', fgColor:{rgb:'FF1E3A5F'}},
      alignment:{horizontal:'center', vertical:'center'}
    },
    spacer: {}
  };

  // 折り返し高さ動的計算（列幅 wch:92 想定、1行 約46文字、10pt で1行約13pt）
  const _wrapH = (txt, cpl, lh, pad)=>{
    const len=(txt||'').length||1;
    const lines=Math.max(1, Math.ceil(len/cpl));
    return lines*lh + pad;
  };
  const rhFor = (type, txt)=>{
    if(type==='title')return 38;
    if(type==='meta')return 20;
    if(type==='section')return 26;
    if(type==='spacer')return 6;
    if(type==='footer-dc')return 20;
    if(type==='alert')return _wrapH(txt,42,15,14);
    if(type==='lead')return _wrapH(txt,44,14,14);
    if(type==='body-bullet')return _wrapH(txt,44,14,8);
    if(type==='body')return _wrapH(txt,44,14,10);
    return 18;
  };

  // セル書き込み・結合・行高
  if(!ws['!merges']) ws['!merges'] = [];
  if(!ws['!rows']) ws['!rows'] = [];

  L.forEach((row,i)=>{
    const r = startRow + i;
    const addr = XLSX.utils.encode_cell({r, c:0});
    ws[addr] = { t:'s', v: row[1]||'', s: S[row[0]] || S.body };
    // 全列結合
    ws['!merges'].push({s:{r, c:0}, e:{r, c:lastCol}});
    // 行高
    while(ws['!rows'].length <= r) ws['!rows'].push({});
    ws['!rows'][r] = {hpt: rhFor(row[0], row[1])};
  });

  // ref範囲拡張
  const ref = ws['!ref'];
  if(ref){
    const range = XLSX.utils.decode_range(ref);
    range.e.r = Math.max(range.e.r, startRow + L.length - 1);
    range.e.c = Math.max(range.e.c, lastCol);
    ws['!ref'] = XLSX.utils.encode_range(range);
  }

  return startRow;  // タイトル行 = 改ページ開始位置
}

// ===== (旧)免責事項シート追加 — 未使用だが互換のため残置 =====
function _appendDisclaimerSheet(wb, clientName){
  const pi = getPrintInfo();
  const dateStr = _exportExtra.date
    ? new Date(_exportExtra.date).toLocaleDateString('ja-JP',{year:'numeric',month:'long',day:'numeric'})
    : new Date().toLocaleDateString('ja-JP',{year:'numeric',month:'long',day:'numeric'});
  const cn = clientName ? (clientName.endsWith('様')?clientName:clientName+'様') : '—';
  const company = pi.company || '—';
  const fpName = pi.name || '—';
  const contact = [pi.address, pi.tel, pi.email].filter(Boolean).join(' / ') || '';

  // 税制基準日（作成日の年月を使用）
  const _dObj = _exportExtra.date ? new Date(_exportExtra.date) : new Date();
  const taxBaseDate = `${_dObj.getFullYear()}年${_dObj.getMonth()+1}月`;

  // 行データ: [type, text]  type: title/meta/lead/alert/section/body-bullet/footer/spacer
  // ★ 使用者情報は3行構成（スクショ仕様）：
  //   1行目: 会社名 ＋ 担当者名（「会社名　担当：氏名」）
  //   2行目: 住所
  //   3行目: 電話番号 ＋ メールアドレス
  const footerLine1 = [company, (fpName && fpName!=='—') ? `担当：${fpName}` : ''].filter(Boolean).join('　');
  const footerLine2 = pi.address || '';
  const footerLine3 = [pi.tel, pi.email].filter(Boolean).join('　');
  const L = [
    ['title', 'ライフプラン シミュレーション結果 ― ご確認事項'],
    ['meta', `お客様：${cn}　／　作成日：${dateStr}`],
    ['spacer', ''],
    ['lead', '本資料は、お客様からご提供いただいた情報および作成時点で確認可能な情報をもとに作成した、将来の家計収支・資産推移等のシミュレーション資料です。今後のライフプランを考える際の参考資料としてご活用いただくことを目的としており、税制、社会保障制度、金利、物価、保険内容、運用環境、収入・支出、ご家族の状況等の変化により、将来の結果は実際と異なる場合があります。重要なご判断にあたっては、最新の制度、契約内容、商品資料等をご確認ください。'],
    ['spacer', ''],
    ['alert', ' 本資料は将来の一定の前提に基づく試算結果であり、実際の金額を保証するものではありません。投資・契約・購入等の最終判断は、お客様ご自身の責任において行ってください。'],
    ['spacer', ''],
    ['section', '1.  本シミュレーションの位置づけ'],
    ['body-bullet', '・本資料は、住まい・家計・保障・資産形成等について考えるための参考資料です'],
    ['body-bullet', '・個別商品の勧誘、契約締結の推奨、投資判断の提供そのものを目的とするものではありません'],
    ['body-bullet', '・金融商品取引法上の「投資助言」「投資勧誘」「金融商品の販売」には該当しません'],
    ['body-bullet', '・税理士法上の「税務相談」「税務代理」「税務書類作成」には該当しません'],
    ['body-bullet', '・宅地建物取引業法上の「不動産の売買・媒介」、社会保険労務士法上の「年金等の事務代理・相談」にも該当しません'],
    ['spacer', ''],
    ['section', '2.  試算の前提とご確認事項'],
    ['body-bullet', '・本資料は、お客様からのご申告内容および作成時点で確認できる情報を前提に作成しています'],
    ['body-bullet', '・収入、支出、物価上昇率、昇給率、運用利回り、住宅関連費用等は、入力情報または一定の前提条件に基づいて試算しています'],
    ['body-bullet', '・ご申告内容の変更や未反映事項がある場合、また税制・社会保障制度・金利水準・物価動向等が変動した場合は、結果が変わることがあります'],
    ['body-bullet', '・出産、転職、退職、相続、介護、病気、失業、扶養状況の変更等により、家計状況が変わる可能性があります'],
    ['spacer', ''],
    ['section', '3.  税金・社会保障に関するご案内'],
    ['body-bullet', `・本資料は${taxBaseDate}現在の税制（所得税・住民税・相続税・贈与税・社会保険料率等）に基づく概算であり、法律上または税務上の助言ではありません`],
    ['body-bullet', '・所得税、住民税、社会保険料、住宅ローン控除、相続税、贈与税、各種税制優遇制度（ふるさと納税・NISA・iDeCo 等）は、適用要件や制度改正、ご家族・所得状況により実際の適用可否や金額が異なる場合があります'],
    ['body-bullet', '・退職金・年金・保険金等の受取時の課税区分（一時所得／雑所得／退職所得等）は、実際の受取方法・契約形態により異なります'],
    ['body-bullet', '・個別具体的な税務・社会保険上の判断が必要な場合は、税理士、社会保険労務士、所轄官公署等の専門機関へご確認ください'],
    ['spacer', ''],
    ['section', '4.  住宅ローン・保険・資産運用に関するご案内'],
    ['body-bullet', '・住宅ローン金利、借入条件、諸費用、団体信用生命保険の内容、物件価格、維持費、修繕費等は、金融機関・物件条件・契約内容により異なります'],
    ['body-bullet', '・保険料、保障内容、給付金、解約返戻金等は、商品内容・契約条件・告知内容・支払事由への該当有無等により異なる場合があります。各保険会社の契約締結前交付書面等で必ずご確認ください'],
    ['body-bullet', '・運用シミュレーションを含む場合、想定利回り・過去実績・指数データ等は将来の運用成果を保証するものではなく、市場環境・為替・手数料・税制等の影響により実際の結果は変動します'],
    ['body-bullet', '・教育費は公的統計の平均値で、学校・コース・地域により大きく異なります'],
    ['body-bullet', '・年金受給額は現行給付水準による概算で、将来の改定は反映していません'],
    ['spacer', ''],
    ['section', '5.  本資料のご活用にあたって'],
    ['body-bullet', '・本資料は、現時点での見通しを整理するための資料です。前提条件に変更があった場合は、再試算により結果が変わる場合があります'],
    ['body-bullet', '・ご不明点や前提条件の確認事項がありましたら、その都度ご相談ください'],
    ['body-bullet', '・本資料の内容に関する著作権は作成者に帰属し、無断複製・二次利用を禁じます。本資料の利用により生じたいかなる損害についても、作成者は一切の責任を負いません'],
    ['spacer', ''],
    ['footer', footerLine1],
    ['footer', footerLine2],
    ['footer', footerLine3]
  ];

  // 行データのみの配列（AOA）
  const rows = L.map(r=>[r[1]]);
  const ws = XLSX.utils.aoa_to_sheet(rows);

  // スタイル定義
  const _bdr = (style,rgb)=>({style, color:{rgb}});
  const S = {
    title: {
      font:{bold:true, sz:15, color:{rgb:'FFFFFF'}, name:'Meiryo'},
      fill:{patternType:'solid', fgColor:{rgb:'1E3A5F'}},
      alignment:{horizontal:'center', vertical:'center', wrapText:true},
      border:{top:_bdr('medium','0D2340'),bottom:_bdr('medium','0D2340')}
    },
    meta: {
      font:{sz:9, color:{rgb:'1E3A5F'}, name:'Meiryo'},
      fill:{patternType:'solid', fgColor:{rgb:'F1F5FA'}},
      alignment:{horizontal:'center', vertical:'center', wrapText:true}
    },
    lead: {
      font:{sz:9, color:{rgb:'1F2937'}, name:'Meiryo'},
      fill:{patternType:'solid', fgColor:{rgb:'F5F8FD'}},
      alignment:{vertical:'center', wrapText:true, indent:2},
      border:{left:_bdr('medium','1E3A5F'),top:_bdr('thin','D0DAE7'),bottom:_bdr('thin','D0DAE7'),right:_bdr('thin','D0DAE7')}
    },
    alert: {
      font:{bold:true, sz:10, color:{rgb:'92400E'}, name:'Meiryo'},
      fill:{patternType:'solid', fgColor:{rgb:'FEF3C7'}},
      alignment:{vertical:'center', wrapText:true, indent:2},
      border:{left:_bdr('thick','F59E0B'),top:_bdr('thin','E6C177'),bottom:_bdr('thin','E6C177'),right:_bdr('thin','E6C177')}
    },
    section: {
      font:{bold:true, sz:11, color:{rgb:'FFFFFF'}, name:'Meiryo'},
      fill:{patternType:'solid', fgColor:{rgb:'1E3A5F'}},
      alignment:{vertical:'center', indent:1},
      border:{left:_bdr('thick','D4A84B')}
    },
    'body-bullet': {
      font:{sz:9, color:{rgb:'333333'}, name:'Meiryo'},
      alignment:{vertical:'center', wrapText:true, indent:2}
    },
    footer: {
      font:{sz:8, color:{rgb:'FFFFFF'}, name:'Meiryo'},
      fill:{patternType:'solid', fgColor:{rgb:'1E3A5F'}},
      alignment:{horizontal:'center', vertical:'center'}
    },
    spacer: {}
  };

  // 行高さ: 1ページに収まるようコンパクトに計算
  // 列幅 wch:92 ≒ 日本語約44文字/行、font 9pt で1行約12pt
  const calcWrapHeight = (txt, charsPerLine, lineHeight, padding)=>{
    const len = (txt||'').length || 1;
    const lines = Math.max(1, Math.ceil(len / charsPerLine));
    return lines * lineHeight + padding;
  };
  const rowsArr = [];
  L.forEach((r,i)=>{
    const t = r[0], txt = r[1]||'';
    let h;
    if(t==='title')            h = 26;
    else if(t==='meta')        h = 15;
    else if(t==='section')     h = 19;
    else if(t==='spacer')      h = 3;
    else if(t==='footer')      h = 15;
    else if(t==='alert')       h = calcWrapHeight(txt, 42, 14, 6);
    else if(t==='lead')        h = calcWrapHeight(txt, 46, 13, 5);
    else if(t==='body-bullet') h = calcWrapHeight(txt, 46, 13, 4);
    else h = 13;
    rowsArr[i] = { hpt: h };
  });
  ws['!rows'] = rowsArr;

  // 列幅: A4縦 印刷可能幅 約190mm = wch 約92（マージン0.3inで拡大）
  ws['!cols'] = [{wch:92}];

  // スタイル適用
  L.forEach((row,i)=>{
    const addr = XLSX.utils.encode_cell({r:i, c:0});
    if(!ws[addr]) ws[addr] = { t:'s', v: row[1]||'' };
    ws[addr].s = S[row[0]] || S['body-bullet'];
  });

  // 印刷設定: A4縦・1ページ(幅・高さとも)に収める
  ws['!pageSetup'] = { paperSize:9, orientation:'portrait', fitToWidth:1, fitToHeight:1 };
  ws['!margins']   = { left:0.3, right:0.3, top:0.3, bottom:0.3, header:0.2, footer:0.2 };

  XLSX.utils.book_append_sheet(wb, ws, 'ご確認事項');
}

// ===== Excel出力 =====
function exportCurrentTab(){
  // 万が一Q&Aタブがアクティブな場合も万が一用として扱う
  const _isMgActive=(rTab==='mg-h'||rTab==='mg-w')||!!window._mgQA_activeTabId;
  if(_isMgActive)showExportModal('mg');
  else if(rTab==='lctab')exportLCTabExcel();
  else if(rTab==='loan')exportLoanExcel();
  else if(rTab==='graph')showExportModal('excel');
  else showExportModal('excel');
}
async function exportExcel(){
  // 万が一タブ（旧 or Q&A）が開いている場合は万が一用Excel出力
  const _isMgActive=(rTab==='mg-h'||rTab==='mg-w')||!!window._mgQA_activeTabId;
  if(_isMgActive&&window.lastMR){
    exportExcelMG();return;
  }
  if(!window.lastR){alert('先にCF表を生成してください');return;}
  const R=window.lastR, disp=window.lastDisp, cYear=window.lastCYear;
  const infoSpan=3; // info行1項目あたりの列数（コンパクト化）
  const cLbls=['第一子','第二子','第三子','第四子'];
  const isM=ST.type==='mansion';
  const clientName=_v('client-name')||'';
  if(!clientName.trim()){
    if(!confirm('お客様氏名が未入力です。このまま出力しますか？')){
      document.getElementById('client-name')?.focus();
      return;
    }
  }

  const wb=XLSX.utils.book_new();
  // rows配列: [data, rowType] のペアで管理
  const rows=[], types=[], rowKeys=[]; // rowKeys: セル・行の色（cell-color.js）用の行キー
  const push=(data,type,key)=>{rows.push(data);types.push(type);rowKeys.push(key||null);};

  // ── 前提条件情報 ──
  const housePrice=fv('house-price')||0;
  const downPay=fv('down-payment')||0;
  const houseCostV=fv('house-cost')||0;
  const movingCostV=fv('moving-cost')||0;
  const furnitureInitV=fv('furniture-init')||0;
  const cashH=fv('cash-h')||0, cashW=fv('cash-w')||0, cashJoint=fv('cash-joint')||0;
  // 財形貯蓄は「その他金融資産」扱いのため、ここには含めない
  const cashTotal=cashH+cashW+cashJoint;
  const costTypeV=document.getElementById('cost-type')?.value||'cash';
  const downFromOwn=(downType==='gift'||downType==='other')?0:downPay;
  const houseCostDeductE=(costTypeV==='loan'||costTypeV==='other')?0:houseCostV;
  const _moveTypeE=document.getElementById('move-type')?.value||'own';
  // 引越・家具家電は引き渡し年の支出行に計上するため、購入直後からは差し引かない
  const initialOut=downFromOwn+houseCostDeductE;
  const cashAfter=cashTotal-initialOut;
  const _isFlat_e=loanCategory==='flat35';
  const _flatPair_e=_isFlat_e&&pairLoanMode;
  // フラット35の場合は flat-loan-amt から、ペア時は h+w 合算
  const loanAmtV=_isFlat_e
    ? (_flatPair_e ? ((fv('flat-loan-h-amt')||0)+(fv('flat-loan-w-amt')||0)) : (fv('loan-amt')||0))
    : (pairLoanMode ? ((fv('loan-h-amt')||0)+(fv('loan-w-amt')||0)) : (fv('loan-amt')||0));
  const loanYrsV=_isFlat_e?(_flatPair_e?Math.max(iv('flat-loan-h-yrs')||35,iv('flat-loan-w-yrs')||35):(iv('flat-loan-yrs')||35)):(iv('loan-yrs')||35);
  const rateBaseV=_isFlat_e?(fv('flat-rate-base')||1.94):(fv('rate-base')||0.5);
  const rates=_isFlat_e?getFlat35Rates():getRates();
  const _flatTypeLabel=`フラット${flat35Sub==='flat50'?'50':flat35Sub==='flat20'?'20':'35'}`;
  // フラット35: ポイント制で割引された当初金利を表示（rates[0].rate = 1年目の実適用金利）
  // 例: ベース1.94%+4pt → 0.94%(フラット35 4pt・ベース1.94%)
  const _flatPt_e=_isFlat_e?calcFlat35Points():0;
  const _flatYr1Rate=_isFlat_e&&rates.length>0?rates[0].rate:rateBaseV;
  const rateDisp=_isFlat_e
    ?`${_flatYr1Rate.toFixed(2)}%(${_flatTypeLabel}${_flatPair_e?' ペア':''} ${_flatPt_e}pt${_flatPt_e>0&&_flatYr1Rate!==rateBaseV?`・ベース${rateBaseV}%`:''})`
    :(rates.length>1?`${rateBaseV}%〜`:`${rateBaseV}%`);
  const deliveryYrV=iv('delivery-year')||0;
  const emptyFill=Array(disp-1).fill('');

  // お客様名（左上）- A+B結合、C+D結合で物件タイプ
  const titleRow=[`${clientName} 様`,'',isM?'マンション':'戸建て',''];
  while(titleRow.length<disp+3)titleRow.push('');
  push(titleRow,'title');

  // ── 情報欄（頭金の内訳・住宅ローン条件・その他金融資産）──
  // ★ 2026-10-09: 1項目=3列固定で折り返していたのをやめ、文字の幅から結合列数を決めて1行で並べる
  //   （入りきらない項目は次の行へ送る。xl-layout.js の xlPack）。ペアローンの見出しもA列に置く（以前は結合で隠れていた）
  const xlInfoCells=[]; // 情報欄の項目セル {r,c0,c1}（結合と書式に使う）
  const pushInfo=(label, items)=>{
    const lines=xlPack(items.filter(Boolean).map(t=>({text:t})), 2, disp+2);
    lines.forEach((ln,li)=>{
      const row=[li===0?label:'',''];
      while(row.length<disp+3)row.push('');
      ln.forEach(c=>{row[c.c0]=c.text;});
      push(row,'info');
      const r=rows.length-1;
      ln.forEach(c=>xlInfoCells.push({r,c0:c.c0,c1:c.c1}));
    });
  };
  const _otherTxt=(k,d)=>{try{return localStorage.getItem(k)||d}catch(e){return d}};
  pushInfo('頭金の内訳',[
    `現預金: ${cashTotal}万円`,
    `${downType==='gift'?'頭金(贈与)':downType==='other'?`頭金(${_otherTxt('cf_down_other_text','その他')})`:'頭金'}: ${downPay}万円`,
    `${costTypeV==='loan'?'諸費用(込)':costTypeV==='other'?`諸費用(${_otherTxt('cf_cost_other_text','その他')})`:'諸費用'}: ${houseCostV}万円`,
    `${(document.getElementById('move-type')?.value||'own')==='other'?`引越家具(${_otherTxt('cf_move_other_text','その他')})`:'引越家具(引渡年に計上)'}: ${(movingCostV+furnitureInitV)}万円`,
    `購入後残高: ${cashAfter}万円`,
  ]);

  // 住宅ローン条件
  const loanItems=[`物件価格: ${housePrice}万円`];
  const pairLoanRows=[]; // ペアローン時のご主人様・奥様の行 [label, items]
  if(_flatPair_e){
    const fhAmt=fv('flat-loan-h-amt')||0, fwAmt=fv('flat-loan-w-amt')||0;
    const fhYrs=iv('flat-loan-h-yrs')||35, fwYrs=iv('flat-loan-w-yrs')||35;
    const stepStr=rates.length>1?rates.slice(1).map(s=>` →${s.from+1}年〜${s.rate.toFixed(2)}%`).join(''):'';
    loanItems.push(`借入総額: ${fhAmt+fwAmt}万円`);
    if(deliveryYrV>0)loanItems.push(`引渡し: ${deliveryYrV}年`);
    pairLoanRows.push(['ご主人様のローン',[`借入額: ${fhAmt}万円`,`期間: ${fhYrs}年`,`金利: 1年目〜${rateDisp}${stepStr}`]]);
    pairLoanRows.push(['奥様のローン',[`借入額: ${fwAmt}万円`,`期間: ${fwYrs}年`,`金利: 1年目〜${rateDisp}${stepStr}`]]);
  } else if(pairLoanMode){
    const lhAmt=fv('loan-h-amt')||0, lwAmt=fv('loan-w-amt')||0;
    const rHBase=fv('rate-h-base')||0.5, rWBase=fv('rate-w-base')||0.5;
    const lhYrs=iv('loan-h-yrs')||35, lwYrs=iv('loan-w-yrs')||35;
    const ratesH=getPairRates('h'), ratesW=getPairRates('w');
    loanItems.push(`借入総額: ${lhAmt+lwAmt}万円`);
    if(deliveryYrV>0)loanItems.push(`引渡し: ${deliveryYrV}年`);
    let hRateLabel=`金利: 1年目〜${rHBase}%`;
    if(ratesH.length>1)hRateLabel+=ratesH.slice(1).map(s=>` →${s.from+1}年〜${s.rate.toFixed(2)}%`).join('');
    let wRateLabel=`金利: 1年目〜${rWBase}%`;
    if(ratesW.length>1)wRateLabel+=ratesW.slice(1).map(s=>` →${s.from+1}年〜${s.rate.toFixed(2)}%`).join('');
    pairLoanRows.push(['ご主人様のローン',[`借入額: ${lhAmt}万円`,`期間: ${lhYrs}年`,hRateLabel]]);
    pairLoanRows.push(['奥様のローン',[`借入額: ${lwAmt}万円`,`期間: ${lwYrs}年`,wRateLabel]]);
  } else {
    loanItems.push(`借入額: ${loanAmtV}万円`,`期間: ${loanYrsV}年`,`当初金利: ${rateDisp}`);
    if(rates.length>1)rates.slice(1).forEach(s=>loanItems.push(`${s.from+1}年目〜: ${s.rate.toFixed(2)}%`));
    if(deliveryYrV>0)loanItems.push(`引渡し: ${deliveryYrV}年`);
  }
  pushInfo('住宅ローン条件',loanItems);
  pairLoanRows.forEach(([lbl,items])=>pushInfo(lbl,items));

  // その他金融資産の現時点合計
  const _secItems_e=[];
  ['h','w'].forEach(p=>{
    const pLbl=p==='h'?'ご主人様':'奥様';
    const seen=new Set();
    document.querySelectorAll(`[id^="sec-bal-${p}-"],[id^="sec-stk-bal-${p}-"]`).forEach(el=>{
      const m=el.id.match(new RegExp(`^sec-(?:stk-)?bal-${p}-(\\d+)$`));
      if(!m||seen.has(m[1]))return;
      seen.add(m[1]);
      const sid=m[1];
      const isAcc=document.getElementById(`sec-acc-${p}-${sid}`)?.classList.contains('on');
      const isStock=document.getElementById(`sec-stock-${p}-${sid}`)?.classList.contains('on');
      const isNisa=document.getElementById(`sec-nisa-${p}-${sid}`)?.classList.contains('on');
      const custom=document.getElementById(`sec-label-${p}-${sid}`)?.value?.trim()||'';
      let val=0,catLbl='';
      if(isAcc){val=fv(`sec-bal-${p}-${sid}`)||0; catLbl=isNisa?'積立NISA':'課税積立';}
      else if(isStock){val=fv(`sec-stk-bal-${p}-${sid}`)||0; catLbl=isNisa?'一括NISA':'課税一括投資';}
      else return;
      if(val<=0)return;
      _secItems_e.push({pLbl,catLbl,custom,val});
    });
  });
  if(_secItems_e.length>0){
    const _secTotal_e=_secItems_e.reduce((s,it)=>s+it.val,0);
    pushInfo('その他金融資産',[..._secItems_e.map(it=>`${it.custom||`${it.catLbl}(${it.pLbl})`}: ${it.val}万円`),`合計: ${_secTotal_e}万円`]);
  }

  // 注釈・補足メモ（自由記入欄、localStorage保存）
  const _cfNote_e = window._cfSummaryNote||''; // ★各CF表(シナリオ)ごとに独立
  let _noteRowIdx_n = -1;
  if(_cfNote_e && _cfNote_e.trim()){
    const noteRow = ['注釈・補足','',_cfNote_e];
    while(noteRow.length<disp+3)noteRow.push('');
    push(noteRow,'info');
    _noteRowIdx_n = rows.length-1;
  }

  // 空行（塗りつぶしなし）
  push(Array(disp+3).fill(''),'blank');

  // ── 行データ構築 ──
  // 年ヘッダー
  push(['カテゴリ','項目',...R.yr.slice(0,disp).map(String),'合計'],'header');
  // 経過年数
  push(['経過年','',... R.yr.slice(0,disp).map((_,i)=>i+1),'-'],'elapsed');
  // 年齢
  const _isSingle_e=householdType==='single';
  // 退職・逝去列インデックス計算（CF表と同じ色分け）
  // ★ M4修正: cf-table.js と同様、奥様欄未入力時に列が誤ハイライトされる問題を防ぐ
  const _hAgeX=iv('husband-age')||30, _wAgeX=iv('wife-age')||0;
  const _retAgeX=iv('retire-age')||60, _wRetAgeX=iv('w-retire-age')||60;
  const _hDthX=iv('h-death-age')||83, _wDthX=_isSingle_e?0:(iv('w-death-age')||88);
  const hDeathColE=_hDthX>_hAgeX?_hDthX-_hAgeX:-1;
  const wDeathColE=(!_isSingle_e&&_wAgeX>0&&_wDthX>_wAgeX)?(_wDthX-_wAgeX):-1;
  const hRetireColE=_retAgeX>_hAgeX?_retAgeX-_hAgeX:-1;
  const wRetireColE=(!_isSingle_e&&_wAgeX>0&&_wRetAgeX>_wAgeX)?(_wRetAgeX-_wAgeX):-1;
  push(['年齢',_isSingle_e?'ご本人':'ご主人様',...R.hA.slice(0,disp),''],'age');
  if(!_isSingle_e)push(['','奥様',...R.wA.slice(0,disp),''],'age');
  // 子ども年齢
  const children=[];
  document.querySelectorAll('[id^="ca-"]').forEach(el=>{children.push({age:parseInt(el.value)||0});});
  children.forEach((c,ci)=>{
    if(R.cA&&R.cA[ci])push(['',cLbls[ci],...R.cA[ci].slice(0,disp),''],'age');
  });
  // イベント
  push(['イベント',_isSingle_e?'ご本人':'ご主人様',...R.evH.slice(0,disp),''],'event');
  if(!_isSingle_e)push(['','奥様',...R.evW.slice(0,disp),''],'event');
  // 子どもイベント行の行番号と年齢配列を記録（教育段階色分け用）
  const childEvRows=[];
  if(R.evC)R.evC.forEach((ev,ci)=>{
    const hStartAge=(x=>isNaN(x)?1:x)(parseInt(document.getElementById(`hoiku-start-${ci+1}`)?.value));
    childEvRows.push({rowIdx:rows.length, ages:R.cA?R.cA[ci]:null, hStartAge});
    push(['',cLbls[ci],...ev.slice(0,disp),''],'event');
  });

  // ── 収入 ──
  push(['収　入','',...Array(disp).fill(''),''],'incCat');
  const _incX=[];   // ★ 行の並び替え: {key,row,type} で集めて cfOrderRows で並べ直す
  const addI=(lbl,arr,key)=>{
    if(!arr)return;const tot=arr.slice(0,disp).reduce((a,b)=>a+b,0);
    if(tot===0)return;
    _incX.push({key:String(key||lbl),row:['',lbl,...arr.slice(0,disp).map(v=>ri(v)),ri(tot)],type:'inc'});
  };
  // 収入行順序：CF表(cf-table.js)と同じ順序で集め、保存した並び（cfOrderRows）で並べ直してから出力
  addI(_rl('hInc',_isSingle_e?'手取年収':'ご主人様手取年収'),R.hInc,'hInc');
  if(!_isSingle_e)addI(_rl('wInc','奥様手取年収'),R.wInc,'wInc');
  addI(_rl('dcTaxSavingH',_isSingle_e?'iDeCo/DC節税':'iDeCo/DC節税(ご主人様)'),R.dcTaxSavingH,'dcTaxSavingH');
  if(!_isSingle_e)addI(_rl('dcTaxSavingW','iDeCo/DC節税(奥様)'),R.dcTaxSavingW,'dcTaxSavingW');
  addI(_rl('otherInc','副業・その他収入'),R.otherInc,'otherInc');
  addI(_rl('rPay',_isSingle_e?'退職金':'退職金（ご主人様）'),R.rPay,'rPay');
  if(!_isSingle_e)addI(_rl('wRPay','退職金（奥様）'),R.wRPay,'wRPay');
  // ★ B4修正: アプリ画面と同じ「ご主人様年金受給額 / 奥様年金受給額」の2行構造に統一
  //   旧コードは 本人年金/配偶者年金/遺族年金 の3行で出していたため、ご主人逝去後の年で
  //   行単位で見るとアプリと食い違って見えていた。合計値は元から一致。
  if(_isSingle_e){
    addI(_rl('pS','老齢年金'),R.pS,'pS');
  } else {
    addI(_rl('pTotalH','ご主人様年金受給額'), R.pTotalH,'pTotalH');
    addI(_rl('pTotalW','奥様年金受給額'), R.pTotalW,'pTotalW');
  }
  addI(_rl('dcReceiptH',_isSingle_e?'DC受取':'DC受取(ご主人様)'),R.dcReceiptH,'dcReceiptH');
  if(!_isSingle_e)addI(_rl('dcReceiptW','DC受取(奥様)'),R.dcReceiptW,'dcReceiptW');
  addI(_rl('idecoReceiptH',_isSingle_e?'iDeCo受取':'iDeCo受取(ご主人様)'),R.idecoReceiptH,'idecoReceiptH');
  if(!_isSingle_e)addI(_rl('idecoReceiptW','iDeCo受取(奥様)'),R.idecoReceiptW,'idecoReceiptW');
  addI(_rl('insMat','保険満期金'),R.insMat,'insMat');
  // ★ B5修正: 個別行も _rl で行ラベル編集を反映
  if(R.secDrawRows)R.secDrawRows.forEach(row=>{addI(_rl(row.key||row.lbl,row.lbl),row.vals,row.key||row.lbl);});
  if(R.bondIntRows)R.bondIntRows.forEach(row=>{addI(_rl(row.key||row.lbl,row.lbl),row.vals,row.key||row.lbl);});
  if(R.secRedeemRows)R.secRedeemRows.forEach(row=>{addI(_rl(row.key||row.lbl,row.lbl),row.vals,row.key||row.lbl);});
  // 財形解約（個別行：実額がある人のみ）
  if(R.zaikeiRedeemRows&&R.zaikeiRedeemRows.length>0){R.zaikeiRedeemRows.forEach(row=>{if(row.vals.some(v=>v>0))addI(_rl(row.key||row.lbl,row.lbl),row.vals,row.key||row.lbl);});}
  addI(_rl('scholarship','奨学金'),R.scholarship,'scholarship');addI(_rl('teate','児童手当'),R.teate,'teate');addI(_rl('lCtrl','住宅ローン控除'),R.lCtrl,'lCtrl');
  // 自動資産取崩し（預貯金マイナス補填）
  if(R.autoLiq&&R.autoLiq.some(v=>v>0)) addI('自動資産取崩し',R.autoLiq,'autoLiq');
  // ★ A2修正: 買い替えイベントの収入行（旧住宅売却額）— アプリ画面と同じ
  if(R.swapSell&&R.swapSell.some(v=>v>0)) addI('旧住宅売却額',R.swapSell,'swapSell');
  cfCustomRows.filter(r=>r.type==='inc').forEach(r=>{const vals=Array.from({length:disp},(_,i)=>cfOverrides[r.id]?.[i]||0);addI(r.label,vals,r.id);});
  cfOrderRows('inc',_incX).forEach(x=>push(x.row,x.type,x.key));   // ★ 保存した並びで出力
  push(['収入合計','',...R.incT.slice(0,disp).map(v=>ri(v)),ri(R.incT.slice(0,disp).reduce((a,b)=>a+b,0))],'incTotal');

  // ── 支出 ──
  push(['支　出','',...Array(disp).fill(''),''],'expCat');
  const _expX=[];   // ★ 行の並び替え: {key,row,type} で集めて cfOrderRows で並べ直す
  const addE=(lbl,arr,key)=>{
    if(!arr)return;const tot=arr.slice(0,disp).reduce((a,b)=>a+b,0);
    if(tot===0)return;
    _expX.push({key:String(key||lbl),row:['',lbl,...arr.slice(0,disp).map(v=>ri(v)),ri(tot)],type:'exp'});
  };
  // 支出行順序：CF表(cf-table.js)と同じ順序で集め、保存した並び（cfOrderRows）で並べ直してから出力
  addE(_rl('lc','生活費'),R.lc,'lc');
  addE(_rl('rent','家賃（引渡前）'),R.rent,'rent');
  addE(_rl('moveInCost','引越・家具家電'),R.moveInCost,'moveInCost');
  if(pairLoanMode&&!_isSingle_e){addE(_rl('lRepH','ローン返済(ご主人様)'),R.lRepH,'lRepH');addE(_rl('lRepW','ローン返済(奥様)'),R.lRepW,'lRepW');}
  else{addE(_rl('lRep','住宅ローン返済'),R.lRep,'lRep');}
  // 繰上返済（画面と同一行構成）
  if(pairLoanMode&&!_isSingle_e){
    if(R.prepayExpH&&R.prepayExpH.some(v=>v>0)) addE(_rl('prepayExpH','繰上返済(ご主人様)'),R.prepayExpH,'prepayExpH');
    if(R.prepayExpW&&R.prepayExpW.some(v=>v>0)) addE(_rl('prepayExpW','繰上返済(奥様)'),R.prepayExpW,'prepayExpW');
  } else if(R.prepayExp&&R.prepayExp.some(v=>v>0)){
    addE(_rl('prepayExp','繰上返済'),R.prepayExp,'prepayExp');
  }
  if(R.housePurchase&&R.housePurchase.some(v=>v>0)) addE('住宅購入（一括）',R.housePurchase,'housePurchase');
  // 定期借地権付き物件：地代・解体準備金
  if(R.chidai&&R.chidai.some(v=>v>0))addE(_rl('chidai','地代'),R.chidai,'chidai');
  if(R.kaitai&&R.kaitai.some(v=>v>0))addE(_rl('kaitai','解体準備金'),R.kaitai,'kaitai');
  // ★ A2修正: 買い替えイベントの支出行（旧ローン一括返済・譲渡所得税・新居買付）
  if(R.swapPayoff&&R.swapPayoff.some(v=>v>0)) addE('旧ローン一括返済',R.swapPayoff,'swapPayoff');
  if(R.swapTax&&R.swapTax.some(v=>v>0)) addE('譲渡所得税',R.swapTax,'swapTax');
  if(R.swapBuy&&R.swapBuy.some(v=>v>0)) addE('新居買付費用',R.swapBuy,'swapBuy');
  if(isM||(R.rep&&R.rep.some(v=>v>0)))addE(_rl('rep','修繕積立金'),R.rep,'rep');
  addE(_rl('ptx','固定資産税'),R.ptx,'ptx');addE(_rl('furn','家具家電買替'),R.furn,'furn');
  addE(_rl('senyu',isM?'専有部分修繕費':'修繕費'),R.senyu,'senyu');
  if(R.retireTax&&R.retireTax.some(v=>v>0))addE(_rl('retireTax','退職後の税・社保'),R.retireTax,'retireTax');
  children.forEach((c,ci)=>{
    const arr=R.edu[ci];if(!arr)return;
    const tot=arr.slice(0,disp).reduce((a,b)=>a+b,0);if(tot===0)return;
    const ages=arr.slice(0,disp).map((_,i)=>c.age+i);
    _expX.push({key:'edu'+ci,row:['',_rl('edu'+ci,`${cLbls[ci]}教育費`),...arr.slice(0,disp).map(v=>ri(v)),ri(tot)],type:{type:'edu',ages,ci:ci+1}});
  });
  // 車両費: 所有者(ご主人様/奥様/共用)設定車は所有者別の行、未設定は従来の1行（画面と同一構成）
  {
    const _anyOwnerX=['carTotalH','carTotalW','carTotalS'].some(k=>R[k]&&R[k].some(v=>v>0));
    addE(_rl('carTotal','車両費・車検'), _anyOwnerX?R.carTotalNone:R.carTotal,'carTotal');
    if(R.carTotalH&&R.carTotalH.some(v=>v>0)) addE(_rl('carTotalH','車両費・車検（ご主人様）'),R.carTotalH,'carTotalH');
    if(R.carTotalW&&R.carTotalW.some(v=>v>0)) addE(_rl('carTotalW','車両費・車検（奥様）'),R.carTotalW,'carTotalW');
    if(R.carTotalS&&R.carTotalS.some(v=>v>0)) addE(_rl('carTotalS','車両費・車検（共用）'),R.carTotalS,'carTotalS');
  }
  addE(_rl('prk','駐車場代'),R.prk,'prk');
  // ★ B5修正: 個別行も _rl で行ラベル編集を反映
  if(R.secInvestRows&&R.secInvestRows.length>0){R.secInvestRows.forEach(row=>{addE(_rl(row.key||row.lbl,row.lbl),row.vals,row.key||row.lbl);});}else{addE(_rl('secInvest','積立投資額'),R.secInvest,'secInvest');}
  addE(_rl('secBuy','一括投資額'),R.secBuy,'secBuy');
  if(R.insMonthlyRows&&R.insMonthlyRows.length>0){R.insMonthlyRows.forEach(row=>{addE(_rl(row.key||row.lbl,row.lbl),row.vals,row.key||row.lbl);});}else{addE('保険料（積立）',R.insMonthly,'insMonthly');}
  if(R.insLumpExpRows&&R.insLumpExpRows.length>0){R.insLumpExpRows.forEach(row=>{addE(_rl(row.key||row.lbl,row.lbl),row.vals,row.key||row.lbl);});}else{addE('一時払い保険',R.insLumpExp,'insLumpExp');}
  addE('結婚のお祝い',R.wedding,'wedding');
  addE(_isSingle_e?'DC拠出':'DC拠出(ご主人様)',R.dcMatchExpH,'dcMatchExpH');
  if(!_isSingle_e)addE('DC拠出(奥様)',R.dcMatchExpW,'dcMatchExpW');
  addE(_isSingle_e?'iDeCo拠出':'iDeCo拠出(ご主人様)',R.idecoExpH,'idecoExpH');
  if(!_isSingle_e)addE('iDeCo拠出(奥様)',R.idecoExpW,'idecoExpW');
  // 財形積立（個別行：実額がある人のみ）
  // ★ B5修正: 個別行も _rl で行ラベル編集を反映
  if(R.zaikeiRows&&R.zaikeiRows.length>0){R.zaikeiRows.forEach(row=>{if(row.vals.some(v=>v>0))addE(_rl(row.key||row.lbl,row.lbl),row.vals,row.key||row.lbl);});}
  if(R.extRows&&R.extRows.length>0){R.extRows.forEach(row=>{addE(_rl(row.key||row.lbl,row.lbl),row.vals,row.key||row.lbl);});}else{addE('特別支出',R.ext,'ext');}
  // 譲渡益課税（自動取崩しに伴う 20.315% 課税）
  if(R.autoLiqTax&&R.autoLiqTax.some(v=>v>0)) addE('譲渡益課税(自動取崩し)',R.autoLiqTax,'autoLiqTax');
  cfCustomRows.filter(r=>r.type==='exp').forEach(r=>{const vals=Array.from({length:disp},(_,i)=>cfOverrides[r.id]?.[i]||0);addE(r.label,vals,r.id);});
  cfOrderRows('exp',_expX).forEach(x=>push(x.row,x.type,x.key));   // ★ 保存した並びで出力
  push(['支出合計','',...R.expT.slice(0,disp).map(v=>ri(v)),ri(R.expT.slice(0,disp).reduce((a,b)=>a+b,0))],'expTotal');

  // ── 収支・残高 ──
  push(['年間収支','',...R.bal.slice(0,disp).map(v=>ri(v)),ri(R.bal.slice(0,disp).reduce((a,b)=>a+b,0))],'balance');
  const _initSavForXls=ri(window._purchaseInitSav||0);
  push(['預貯金残高',_initSavForXls,...R.sav.slice(0,disp).map(v=>ri(v)),ri(R.sav[disp-1])],'savings');
  // 預貯金マイナス警告行は廃止（旧デザイン統一・取り崩し機能実装前の見た目に合わせる）
  // 金融資産（finAssetVisibleがfalseの場合は出力しない）
  if(typeof finAssetVisible==='undefined'||finAssetVisible!==false){
    // ラベル別の現時点残高マップ
    const _curByLbl_e={};
    let _curTotal_e=0;
    ['h','w'].forEach(p=>{
      const pLbl=p==='h'?'ご主人様':'奥様';
      const seen=new Set();
      document.querySelectorAll(`[id^="sec-bal-${p}-"],[id^="sec-stk-bal-${p}-"]`).forEach(el=>{
        const m=el.id.match(new RegExp(`^sec-(?:stk-)?bal-${p}-(\\d+)$`));
        if(!m||seen.has(m[1]))return;
        seen.add(m[1]);
        const sid=m[1];
        const isAcc=document.getElementById(`sec-acc-${p}-${sid}`)?.classList.contains('on');
        const isStock=document.getElementById(`sec-stock-${p}-${sid}`)?.classList.contains('on');
        const isNisa=document.getElementById(`sec-nisa-${p}-${sid}`)?.classList.contains('on');
        const custom=document.getElementById(`sec-label-${p}-${sid}`)?.value?.trim()||'';
        let val=0, lbl='';
        if(isAcc){val=fv(`sec-bal-${p}-${sid}`)||0; lbl=secRowLabel(p,sid,'課税積立');}
        else if(isStock){val=fv(`sec-stk-bal-${p}-${sid}`)||0; lbl=secRowLabel(p,sid,'課税一括投資');}
        else return;
        if(val<=0)return;
        _curByLbl_e[lbl]=(_curByLbl_e[lbl]||0)+val;
        _curTotal_e+=val;
      });
    });
    if(R.finAssetRows)R.finAssetRows.forEach(row=>{
      if(row.vals.slice(0,disp).some(v=>v>0)){
        const _cur=_curByLbl_e[row.lbl]||0;
        // 個別行：ラベルと現時点をB列にまとめて表示（A列は空）
        const _lblWithCur = _cur>0 ? `${row.lbl}　現時点 ${_cur}万円` : row.lbl;
        push(['',_lblWithCur,...row.vals.slice(0,disp).map(v=>ri(v)),ri(row.vals[disp-1]||0)],'fin');
      }
    });
    if(R.finAsset.some(v=>v>0))push(['その他金融資産合計',_curTotal_e>0?`現時点 ${_curTotal_e}万円`:'',...R.finAsset.slice(0,disp).map(v=>ri(v)),ri(R.finAsset[disp-1])],'finTotal');
    push(['総金融資産','',...R.totalAsset.slice(0,disp).map(v=>ri(v)),ri(R.totalAsset[disp-1])],'totalAsset');
    // 下落シナリオ適用中は通常値（下落なし）を比較行として追加
    const _shocksOnExp=(typeof marketShocks!=='undefined'&&marketShocks.length>0)
      && (typeof marketShockEnabled==='undefined'||marketShockEnabled);
    if(_shocksOnExp && R.totalAssetBase && R.totalAssetBase.some(v=>v>0)){
      push(['　└ 通常（下落なし比較）','',...R.totalAssetBase.slice(0,disp).map(v=>ri(v)),ri(R.totalAssetBase[disp-1])],'totalAssetCmp');
    }
  }
  if(pairLoanMode&&!_isSingle_e){
    if(R.lBalH&&R.lBalH.some(v=>v>0))push(['ローン残高(ご主人様)','',...R.lBalH.slice(0,disp).map(v=>ri(v)),''],'loan');
    if(R.lBalW&&R.lBalW.some(v=>v>0))push(['ローン残高(奥様)','',...R.lBalW.slice(0,disp).map(v=>ri(v)),''],'loan');
  } else if(loanAmtV>0||(R.lBal&&R.lBal.some(v=>v>0))){
    // フラット35単独/連帯債務にも対応（loanAmtVは _isFlat_e/pairLoanMode を加味して取得済）
    push(['ローン残高','',...R.lBal.slice(0,disp).map(v=>ri(v)),''],'loan');
  }

  // ── 使用者情報は非表示（免責事項は別シート「ご確認事項」に集約） ──
  const footerStartRow=rows.length;
  const footerRowCount=0;
  const piEndCol=4;

  const ws=XLSX.utils.aoa_to_sheet(rows);

  // ===== Excel関数化（レベル1：主要な合計を関数にする） =====
  // ユーザーが個別セルを編集したら合計が自動で再計算されるように
  (function applyFormulas(){
    const firstYearCol = 2;      // C列（0-indexed）
    const lastYearCol = 2+disp-1; // 最終年列
    const totalCol = 2+disp;      // 合計列

    // 各typeの行インデックス収集
    let firstIncRow=-1,lastIncRow=-1,firstExpRow=-1,lastExpRow=-1;
    let incTotalRow=-1,expTotalRow=-1,balanceRow=-1,savingsRow=-1;
    let finTotalRow=-1,totalAssetRow=-1;
    types.forEach((t,i)=>{
      const tStr = typeof t==='object' ? t?.type : t;
      if(tStr==='inc'){if(firstIncRow<0)firstIncRow=i; lastIncRow=i;}
      else if(tStr==='exp'||tStr==='edu'){if(firstExpRow<0)firstExpRow=i; lastExpRow=i;}
      else if(tStr==='incTotal')incTotalRow=i;
      else if(tStr==='expTotal')expTotalRow=i;
      else if(tStr==='balance')balanceRow=i;
      else if(tStr==='savings')savingsRow=i;
      else if(tStr==='finTotal')finTotalRow=i;
      else if(tStr==='totalAsset')totalAssetRow=i;
    });

    const col = c => XLSX.utils.encode_col(c);
    const R = r => r + 1;  // Excel は1-indexed
    const setFormula = (r, c, formula) => {
      const addr = col(c) + R(r);
      if(!ws[addr]) ws[addr] = {t:'n'};
      ws[addr].f = formula;
    };

    // 各収入行の合計列 = SUM(年度セル)
    if(firstIncRow>=0){
      for(let r=firstIncRow; r<=lastIncRow; r++){
        setFormula(r, totalCol, `SUM(${col(firstYearCol)}${R(r)}:${col(lastYearCol)}${R(r)})`);
      }
    }
    // 各支出行の合計列
    if(firstExpRow>=0){
      for(let r=firstExpRow; r<=lastExpRow; r++){
        setFormula(r, totalCol, `SUM(${col(firstYearCol)}${R(r)}:${col(lastYearCol)}${R(r)})`);
      }
    }

    // 収入合計: 年度列 = SUM(収入各行の同列)、合計列 = SUM(年度列)
    if(incTotalRow>=0 && firstIncRow>=0){
      for(let c=firstYearCol; c<=lastYearCol; c++){
        setFormula(incTotalRow, c, `SUM(${col(c)}${R(firstIncRow)}:${col(c)}${R(lastIncRow)})`);
      }
      setFormula(incTotalRow, totalCol, `SUM(${col(firstYearCol)}${R(incTotalRow)}:${col(lastYearCol)}${R(incTotalRow)})`);
    }

    // 支出合計
    if(expTotalRow>=0 && firstExpRow>=0){
      for(let c=firstYearCol; c<=lastYearCol; c++){
        setFormula(expTotalRow, c, `SUM(${col(c)}${R(firstExpRow)}:${col(c)}${R(lastExpRow)})`);
      }
      setFormula(expTotalRow, totalCol, `SUM(${col(firstYearCol)}${R(expTotalRow)}:${col(lastYearCol)}${R(expTotalRow)})`);
    }

    // 年間収支: 各列 = 収入合計 - 支出合計
    if(balanceRow>=0 && incTotalRow>=0 && expTotalRow>=0){
      for(let c=firstYearCol; c<=lastYearCol; c++){
        setFormula(balanceRow, c, `${col(c)}${R(incTotalRow)}-${col(c)}${R(expTotalRow)}`);
      }
      setFormula(balanceRow, totalCol, `SUM(${col(firstYearCol)}${R(balanceRow)}:${col(lastYearCol)}${R(balanceRow)})`);
    }

    // 預貯金残高: 最初の年 = B列(初期値) + balance、以降 = 前年 + balance
    if(savingsRow>=0 && balanceRow>=0){
      // 最初の年 (C列)
      setFormula(savingsRow, firstYearCol, `B${R(savingsRow)}+${col(firstYearCol)}${R(balanceRow)}`);
      for(let c=firstYearCol+1; c<=lastYearCol; c++){
        setFormula(savingsRow, c, `${col(c-1)}${R(savingsRow)}+${col(c)}${R(balanceRow)}`);
      }
      // 合計列 = 最終年の値
      setFormula(savingsRow, totalCol, `${col(lastYearCol)}${R(savingsRow)}`);
    }

    // 総金融資産: 預貯金残高 + その他金融資産
    if(totalAssetRow>=0 && savingsRow>=0){
      for(let c=firstYearCol; c<=lastYearCol; c++){
        if(finTotalRow>=0){
          setFormula(totalAssetRow, c, `${col(c)}${R(savingsRow)}+${col(c)}${R(finTotalRow)}`);
        } else {
          setFormula(totalAssetRow, c, `${col(c)}${R(savingsRow)}`);
        }
      }
      setFormula(totalAssetRow, totalCol, `${col(lastYearCol)}${R(totalAssetRow)}`);
    }
  })();

  // セル結合
  if(!ws['!merges'])ws['!merges']=[];
  // title行(row0)のA+B結合、C+D結合（物件タイプ）
  ws['!merges'].push({s:{r:0,c:0},e:{r:0,c:1}});
  ws['!merges'].push({s:{r:0,c:2},e:{r:0,c:3}});
  // 情報欄：A+B結合（ラベル）と、項目セルの結合（xlInfoCells）
  const infoRowIndices=[];
  types.forEach((t,i)=>{if(t==='info')infoRowIndices.push(i);});
  infoRowIndices.forEach(ri=>{ ws['!merges'].push({s:{r:ri,c:0},e:{r:ri,c:1}}); });
  xlInfoCells.forEach(x=>{ if(x.c1>x.c0) ws['!merges'].push({s:{r:x.r,c:x.c0},e:{r:x.r,c:x.c1}}); });
  // 注釈行：col 2 から行末まで1つにマージ（長文対応）
  if(_noteRowIdx_n>=0){
    ws['!merges'].push({s:{r:_noteRowIdx_n,c:2},e:{r:_noteRowIdx_n,c:disp+2}});
    // 注釈セル(col 2)の wrapText とフォント設定
    const ref=XLSX.utils.encode_cell({r:_noteRowIdx_n,c:2});
    if(ws[ref]){
      ws[ref].s = ws[ref].s || {};
      ws[ref].s.alignment = {wrapText:true, vertical:'center', horizontal:'left'};
      ws[ref].s.font = {sz:10, name:'游ゴシック'};
      ws[ref].s.fill = {patternType:'solid', fgColor:{rgb:'FFFEF7E0'}};
    }
    // 行高を自動拡張のため、複数行用に高さを増やす
    if(!ws['!rows']) ws['!rows']=[];
    ws['!rows'][_noteRowIdx_n] = {hpt:Math.max(30, Math.min(120, 18 + Math.ceil(_cfNote_e.length/30)*14))};
  }
  // 使用者情報の結合（左のみ、注意文右側は削除済み）
  for(let i=0;i<footerRowCount;i++){
    const r=footerStartRow+i;
    ws['!merges'].push({s:{r,c:0},e:{r,c:piEndCol}});
  }

  // 列幅
  ws['!cols']=[{wch:14},{wch:34},...Array(disp).fill({wch:7}),{wch:8}];

  // 行高さ（イベント/年齢/経過年は低め、データ行は高め）
  ws['!rows']=types.map((t,ri)=>{
    if(t==='event'||t==='age'||t==='elapsed')return{hpt:14};
    if(t==='blank')return{hpt:6};
    if(t==='footer')return{hpt:13};
    if(t==='savings')return{hpt:30};
    if(t==='savWarn')return{hpt:28};
    if(t==='incTotal'||t==='expTotal')return{hpt:24};
    if(t==='info'){
      // 情報欄は折り返さないので1行分。注釈・補足は書いた改行の行数に合わせる
      if(ri===_noteRowIdx_n)return{hpt:Math.max(20,Math.min(120,8+(_cfNote_e.split('\n').length)*14))};
      return{hpt:20};
    }
    return{hpt:18};
  });

  // savWarn行: 全列を結合し、赤い警告スタイルを適用
  {
    const _swIdx=types.indexOf('savWarn');
    if(_swIdx>=0){
      ws['!merges']=ws['!merges']||[];
      ws['!merges'].push({s:{r:_swIdx,c:0},e:{r:_swIdx,c:disp+2}});
      const _ref=XLSX.utils.encode_cell({r:_swIdx,c:0});
      if(ws[_ref]){
        ws[_ref].s=ws[_ref].s||{};
        ws[_ref].s.fill={patternType:'solid',fgColor:{rgb:'FFFFF5F5'}};
        ws[_ref].s.font={sz:10,bold:true,color:{rgb:'FF7A1A1A'},name:'游ゴシック'};
        ws[_ref].s.alignment={vertical:'center',horizontal:'left',wrapText:true};
        ws[_ref].s.border={left:{style:'thick',color:{rgb:'FFDC2626'}},top:{style:'thin',color:{rgb:'FFDC2626'}},bottom:{style:'thin',color:{rgb:'FFDC2626'}}};
      }
    }
  }

  // 行固定＋左2列固定
  const headerRowIdx=types.indexOf('header');
  ws['!freeze']={xSplit:2,ySplit:headerRowIdx+1,topLeftCell:XLSX.utils.encode_cell({r:headerRowIdx+1,c:2}),state:'frozen'};

  // ── 印刷設定：A4横・全行を縦1ページに収めつつ用紙いっぱいに拡大 ──
  // 「行が1枚に収まる」= 縦方向のみ1ページ、横は複数ページ分割OK
  // A4横 印刷可能高さ：210mm − 上下0.15"余白 ≒ 573pt
  const _printH=573;
  const _totalH=(ws['!rows']||[]).reduce((s,r)=>s+((r&&r.hpt)||15),0);
  const _scaleRaw=(_printH/Math.max(1,_totalH))*100;
  // 安全マージン0.98（境界はみ出し防止）、Excel許容範囲10-400
  const _printScale=Math.max(10,Math.min(400,Math.floor(_scaleRaw*0.98)));
  ws['!pageSetup']={paperSize:9,orientation:'landscape',scale:_printScale,fitToPage:false};
  ws['!margins']={left:0.2,right:0.2,top:0.15,bottom:0.15,header:0.1,footer:0.1};

  // 印刷タイトル行：前提条件＋ヘッダー行を各ページ上部に繰り返し
  wb.Workbook=wb.Workbook||{};
  wb.Workbook.Names=wb.Workbook.Names||[];
  wb.Workbook.Names.push({
    Name:'_xlnm.Print_Titles',
    Ref:`CF表!$1:$${headerRowIdx+1}`,
    Sheet:0
  });

  // ── スタイル適用 ──
  const styleDefs={
    title:     {fill:C.navy, font:{sz:12,bold:true,color:C.white}},
    info:      {fill:'FFeef5ff', font:{sz:12,color:'FF2d5282'}, col0:{fill:'FF2d5282',font:{sz:12,bold:true,color:C.white}}},
    blank:     {fill:null, font:{sz:10,color:C.white}, noBorder:true},
    footer:    {fill:C.white, font:{sz:8,color:C.black}, noBorder:true},
    header:    {fill:C.navy, font:{sz:10,bold:true,color:C.white}, align:'center'},
    elapsed:   {fill:C.navyD, font:{sz:8,color:'FFa0b4c8'}, align:'center'},
    age:       {fill:C.ageBg, font:{sz:8,color:C.ageFg}, align:'center', col0:{fill:C.ageBgL,font:{sz:8,bold:true,color:C.ageFgD}}},
    event:     {fill:C.evBg, font:{sz:8,color:C.evFg}, align:'center', col0:{fill:C.evHdr,font:{sz:8,bold:true,color:C.evHdrFg}}},
    incCat:    {fill:C.incCat, font:{sz:10,bold:true,color:C.white}},
    inc:       {fill:C.incBg, font:{sz:10,color:C.black}, col0:{fill:'FFe8f2fc',font:{sz:10,bold:true,color:C.incFg}}},
    incTotal:  {fill:C.blue, font:{sz:10,bold:true,color:C.white}},
    expCat:    {fill:C.expCat, font:{sz:10,bold:true,color:C.white}},
    exp:       {fill:C.expBg, font:{sz:10,color:C.black}, col0:{fill:'FFfdecea',font:{sz:10,bold:true,color:C.expFg}}},
    expTotal:  {fill:C.redL, font:{sz:10,bold:true,color:C.white}},
    balance:   {fill:C.white, font:{sz:10,bold:true,color:C.black}},
    savings:   {fill:C.green, font:{sz:11,bold:true,color:C.white}},
    fin:       {fill:C.finBg, font:{sz:10,bold:true,color:C.finFg}},
    finTotal:  {fill:'FFdbeeff', font:{sz:10,bold:true,color:C.finFg}},
    totalAsset:{fill:C.finHdrBg, font:{sz:10,bold:true,color:C.white}},
    loan:      {fill:C.loanBg, font:{sz:10,color:C.muted}},
  };

  // 子どもイベント行の行番号→{ages, hStartAge}マップ
  const childEvMap={};
  childEvRows.forEach((cr,idx)=>{childEvMap[cr.rowIdx]={ages:cr.ages,hStartAge:cr.hStartAge,ci:idx+1};});

  // 教育費行マップ（行番号→年齢配列）
  const eduRowMap={};
  types.forEach((tp,r)=>{
    if(tp&&typeof tp==='object'&&tp.type==='edu'){eduRowMap[r]={ages:tp.ages,ci:tp.ci||1};}
  });

  const lastCol=disp+2; // 合計列index
  // ★ バグ修正: 預貯金残高セルはExcel上「購入直後＋年間収支」の数式で表示されるため、
  //   色判定も同じ積み上げ値で行う（内部配列の値で判定すると、表示がプラスなのに赤になる年が出る）
  let _savColorChain=null;
  {
    const _tpOf=t=>(t&&typeof t==='object')?t.type:t;
    const _sr=types.findIndex(t=>_tpOf(t)==='savings');
    const _br=types.findIndex(t=>_tpOf(t)==='balance');
    if(_sr>=0&&_br>=0){
      _savColorChain={}; let acc=Number(rows[_sr][1])||0;
      for(let c=2;c<=disp+1;c++){acc+=Number(rows[_br][c])||0;_savColorChain[c]=acc;}
      _savColorChain[disp+2]=_savColorChain[disp+1];
    }
  }
  rows.forEach((row,r)=>{
    const rawTp=types[r];
    const tp=(rawTp&&typeof rawTp==='object')?rawTp.type:rawTp;
    const def=styleDefs[tp]||styleDefs['exp']||{};
    row.forEach((_,c)=>{
      const addr=XLSX.utils.encode_cell({r,c});
      if(!ws[addr])ws[addr]={t:'s',v:''};
      const cell=ws[addr];
      const isFixed=c<=1;
      const isLastCol=c===lastCol;
      // フォント
      const fDef=(isFixed&&def.col0)?def.col0.font:def.font;
      const fObj={name:'Yu Gothic',sz:fDef?.sz||10};
      if(fDef?.bold)fObj.bold=true;
      if(fDef?.color)fObj.color={rgb:fDef.color};
      // info行：ラベルセルは太字、値セル（万円等）は強調
      if(tp==='info'&&c===0){fObj.bold=true;fObj.sz=9;fObj.color={rgb:C.white};}
      // ペアローン行のB列（ご主人様/奥様）ラベルも白文字太字
      if(tp==='info'&&c===1){
        const r01p=String(row[0]||'')+String(row[1]||'');
        if(/[\u{1F454}\u{1F469}]/u.test(r01p)){fObj.bold=true;fObj.sz=10;fObj.color={rgb:C.white};}
      }
      if(tp==='info'&&c>=2){
        // infoデータ範囲外は塗りつぶしなし
        if(!xlInfoCells.some(x=>x.r===r&&c>=x.c0&&c<=x.c1)){
          // 範囲外：塗りつぶしなし扱い
          cell._noFill=true;
        }else{
          const v=String(cell.v||'');
          if(v.includes('万円')||v.includes('%')||v.includes('年')){
            fObj.bold=true;fObj.sz=12;fObj.color={rgb:C.navy};
          }else if(v&&v!=='▶'){
            fObj.bold=true;fObj.color={rgb:'FF5a6a7e'};
          }
          // 購入後残高の色分け
          if(v.includes('購入後残高')){
            if(v.includes('万円')){
              fObj.bold=true;fObj.sz=12;
              fObj.color={rgb:cashAfter>=0?'FF0d8a20':C.red};
            }else{
              fObj.bold=true;fObj.color={rgb:'FF2d5282'};
            }
          }
        }
      }
      // title行：データ範囲外は塗りつぶしなし
      if(tp==='title'&&c>=3){cell._noFill=true;}
      // title行の物件タイプ（C列）中央揃え
      if(tp==='title'&&c===2){fObj.sz=10;}
      // title行：データ範囲外は罫線なし
      if(tp==='title'&&c>=4){cell._noBorder=true;cell._noFill=true;}
      // info行：データ範囲外は罫線なし
      if(tp==='info'&&cell._noFill){cell._noBorder=true;}
      // 年間収支の赤/緑
      if(tp==='balance'&&c>=2&&typeof cell.v==='number'){
        fObj.color={rgb:cell.v<0?C.red:'FF0d8a20'};
      }
      // 預貯金残高の赤字（赤文字）
      // ★ Excelに表示される値（数式の積み上げ）でマイナス判定。プラスは白のまま
      //   c=1(購入直後)は数式でないため従来どおり実値で判定
      if(tp==='savings'&&c>=1){
        const _sv=(c>=2&&_savColorChain&&_savColorChain[c]!==undefined)?_savColorChain[c]:cell.v;
        if(typeof _sv==='number'&&_sv<0){fObj.color={rgb:C.red};}
      }
      // 0値はグレー
      if((tp==='inc'||tp==='exp'||tp==='edu')&&c>=2&&typeof cell.v==='number'&&cell.v===0){
        fObj.color={rgb:C.zero};
      }
      // 背景色
      let bgColor=(isFixed&&def.col0)?def.col0.fill:def.fill;
      // ペアローン行: ご主人様(青)/奥様(ピンク)
      if(tp==='info'){
        const r01=String(row[0]||'')+String(row[1]||'');
        if(/[\u{1F454}\u{1F469}]/u.test(r01)){
          if(c===0){
            // A列(A4/A5)は塗りつぶしなし
            bgColor=undefined;
            cell._noBorder=true;
          }else if(/\u{1F454}/u.test(r01)){
            if(isFixed)bgColor='FF2563a6';
            else bgColor='FFe8f2fc';
          }else if(/\u{1F469}/u.test(r01)){
            if(isFixed)bgColor='FFc53d5a';
            else bgColor='FFfce8ef';
          }
        }
      }
      // 退職・逝去列ハイライト（age/event行＋収入・支出・教育費行、CF表と同じ色）
      if((tp==='age'||tp==='event'||tp==='inc'||tp==='exp'||tp==='edu')&&c>=2&&c<lastCol){
        const _colIdx=c-2;
        if(_colIdx===hDeathColE||_colIdx===wDeathColE){
          if(tp==='age')bgColor='FFd8dde2';
          else if(tp==='event')bgColor='FFeae3d8';
          else bgColor='FFececec'; // 収入/支出/教育費行の逝去列: 薄いグレー
        } else if(_colIdx===hRetireColE||_colIdx===wRetireColE){
          if(tp==='age')bgColor='FFf0ebc8';
          else if(tp==='event')bgColor='FFfff2c8';
          else bgColor='FFfff8d6'; // 収入/支出/教育費行の退職列: 薄い黄色
        }
      }
      const fillObj=bgColor?{patternType:'solid',fgColor:{rgb:bgColor}}:undefined;
      // 合計列は特別な背景
      let lastFill=fillObj;
      if(isLastCol){
        if(tp==='header')lastFill={patternType:'solid',fgColor:{rgb:'FF1a2e4a'}};
        else if(tp==='incTotal'||tp==='inc')lastFill={patternType:'solid',fgColor:{rgb:C.blue}};
        else if(tp==='expTotal'||tp==='exp'||tp==='edu')lastFill={patternType:'solid',fgColor:{rgb:C.redL}};
        else if(tp==='savings')lastFill={patternType:'solid',fgColor:{rgb:C.green}};
        else if(tp==='totalAsset')lastFill={patternType:'solid',fgColor:{rgb:'FF0d2a4a'}};
        if(tp==='inc'||tp==='exp'||tp==='edu'||tp==='incTotal'||tp==='expTotal'||tp==='savings'||tp==='totalAsset'){
          fObj.color={rgb:C.white};fObj.bold=true;
        }
      }
      // ボーダー（blank/footer行はボーダーなし）
      const noBorder=def.noBorder||cell._noBorder||false;
      const border=noBorder?{}:{...baseBorder};
      if(!noBorder&&isFixed&&c===1){border.right=bdrH;}

      // 水平揃え
      let hAlign=(tp==='event'||tp==='age'||tp==='elapsed'||tp==='header')
        ? 'center'
        : (c>=2?'right':'left');
      // footer行：すべて左寄せ
      if(tp==='footer'){hAlign='left';}
      // title行C列（マンション/戸建て）：中央揃え
      if(tp==='title'&&c===2){hAlign='center';}
      if(tp==='info'&&c>=2){hAlign='left';}
      let cellFill=isLastCol&&lastFill?lastFill:fillObj;

      // 子どもイベント行：教育段階ごとの色分け（入園年齢を考慮）
      if(childEvMap[r]&&c>=2&&c<lastCol){
        const {ages,hStartAge=1,ci:_cid=1}=childEvMap[r];
        const colIdx=c-2;
        if(ages&&ages[colIdx]!==undefined){
          const age=ages[colIdx];
          let stage=null;
          if(age>=hStartAge&&age<=6)stage='hoiku';
          else if(age>=7)stage=(typeof getEduStageForChild==='function'?getEduStageForChild(age,_cid):getEduStage(age));
          if(stage&&eduColors[stage]){
            cellFill={patternType:'solid',fgColor:{rgb:eduColors[stage].bg}};
            fObj.color={rgb:eduColors[stage].fg};
            fObj.bold=true;
          }
        }
      }
      // 教育費行：費用>0のセルのみ年齢に応じた色分け（入園前の0円セルは色なし）
      if(eduRowMap[r]&&c>=2&&c<lastCol&&typeof cell.v==='number'&&cell.v>0){
        const {ages,ci:_cid=1}=eduRowMap[r];
        const colIdx=c-2;
        if(ages&&ages[colIdx]!==undefined){
          const stage=(typeof getEduStageForChild==='function'?getEduStageForChild(ages[colIdx],_cid):getEduStage(ages[colIdx]));
          if(stage&&eduColors[stage]){
            cellFill={patternType:'solid',fgColor:{rgb:eduColors[stage].bg}};
            fObj.color={rgb:eduColors[stage].fg};
          }
        }
      }

      // blank/footer行・範囲外セルは塗りつぶしなし
      // セル・行の色（cell-color.js）: 行キー（rowKeys）で引く。合計列は対象外
      if(typeof ccExcelColor==='function'&&c>=1&&c<lastCol&&rowKeys[r]&&(tp==='inc'||tp==='exp'||tp==='edu')){
        const _cc=ccExcelColor('cf',rowKeys[r],c===1?'*':(c-2));
        if(_cc){if(_cc.bg)cellFill={patternType:'solid',fgColor:{rgb:_cc.bg}};if(_cc.fg)fObj.color={rgb:_cc.fg};}
      }
      const finalFill=(noBorder||cell._noFill)?undefined:cellFill;
      // 情報欄は折り返さない（文字の幅に合わせて結合済み）。注釈・補足だけ改行を保つため wrapText
      const shrinkToFit=(tp==='info'&&c>=2&&!cell._noFill&&r!==_noteRowIdx_n);
      const wrapText=(tp==='info'&&c>=2&&r===_noteRowIdx_n);
      cell.s={
        font:fObj,
        fill:finalFill,
        alignment:{vertical:'center',horizontal:hAlign,wrapText,shrinkToFit:(tp==='info'&&c>=2&&!cell._noFill)},
        border:border,
      };
      // 数値フォーマット（年齢・経過年は通常数字）
      if(typeof cell.v==='number'&&c>=2){
        if(tp==='age'||tp==='elapsed'){
          cell.z='0';
        }else{
          cell.z='#,##0;▲#,##0;"-"';
        }
      }
    });
  });

  XLSX.utils.book_append_sheet(wb,ws,'CF表');
  // 末尾に「ご確認事項」シート（A4縦）を追加
  if(_exportExtra.includeDisclaimer!==false) _appendDisclaimerSheet(wb, clientName);
  const cnSama2=clientName.endsWith('様')?clientName:clientName+'様';
  await _writeXlsxWithPageSetup(wb,`CF表_${cnSama2}_${new Date().toLocaleDateString('ja-JP').replace(/\//g,'')}.xlsx`,'CF表',{scale:_printScale});
}

// ===== 生活費タブExcel出力 =====
function exportLCTabExcel(){
  const wb=XLSX.utils.book_new();
  const isM=ST.type==='mansion';
  const clientName=_v('client-name')||'';
  const dispName=clientName&&!clientName.endsWith('様')?clientName+'様':clientName;

  function gv(id){const el=document.getElementById(id);if(!el)return 0;return parseFloat(String(el.value).replace(/,/g,''))||0;}
  function gn(id){const el=document.getElementById(id);return el?el.value:'';}
  function bk(id){return _lcBikou[id]||'';}

  const rows=[];
  // ヘッダー色
  const hdrFill={patternType:'solid',fgColor:{rgb:'FFFFF8C4'}};
  const hdrFont={bold:true,sz:12,color:{rgb:'FF000000'}};
  const subFill={patternType:'solid',fgColor:{rgb:'FFF0F0E8'}};
  const totalFill={patternType:'solid',fgColor:{rgb:'FFFFF8C4'}};
  const totalFont={bold:true,sz:12,color:{rgb:'FF0D6A0D'}};
  const border={top:{style:'thin',color:{rgb:'FFC5C5C5'}},bottom:{style:'thin',color:{rgb:'FFC5C5C5'}},left:{style:'thin',color:{rgb:'FFC5C5C5'}},right:{style:'thin',color:{rgb:'FFC5C5C5'}}};
  const baseFont={sz:11};

  function addHeader(label){
    rows.push([
      {v:label,s:{font:hdrFont,fill:hdrFill,border}},
      {v:'円',s:{font:hdrFont,fill:hdrFill,border,alignment:{horizontal:'center'}}},
      {v:'備考',s:{font:hdrFont,fill:hdrFill,border,alignment:{horizontal:'center'}}}
    ]);
  }
  function addItem(label,val,bikou){
    rows.push([
      {v:label,s:{font:baseFont,border}},
      {v:val||'',t:val?'n':'s',s:{font:baseFont,border,numFmt:'¥#,##0',alignment:{horizontal:'right'}}},
      {v:bikou,s:{font:{sz:10,color:{rgb:'FF555555'}},border}}
    ]);
  }
  function addSubtotal(val){
    rows.push([
      {v:'小計',s:{font:{bold:true,sz:11},fill:subFill,border}},
      {v:val,t:'n',s:{font:{bold:true,sz:11},fill:subFill,border,numFmt:'¥#,##0',alignment:{horizontal:'right'}}},
      {v:'',s:{fill:subFill,border}}
    ]);
  }
  function addTotal(label,val){
    rows.push([
      {v:label,s:{font:totalFont,fill:totalFill,border}},
      {v:val,t:'n',s:{font:totalFont,fill:totalFill,border,numFmt:'¥#,##0',alignment:{horizontal:'right'}}},
      {v:'',s:{fill:totalFill,border}}
    ]);
  }

  // === 毎月の固定費 ===
  addHeader('毎月の固定費');
  LC_MONTHLY_ITEMS.forEach(item=>{
    if(item.cond==='mansion'&&!isM)return;
    const label=item.other?'その他（'+(gn(item.nameId)||'')+' ）':item.label;
    addItem(label,gv(item.id),bk(item.id));
  });
  let mTotal=0;
  LC_MONTHLY_ITEMS.forEach(item=>{if(item.cond==='mansion'&&!isM)return;mTotal+=gv(item.id);});
  addSubtotal(mTotal);
  const mYearTotal=mTotal*12;
  addTotal('合計（年間）',mYearTotal);

  // 空行
  rows.push([{v:'',s:{}},{v:'',s:{}},{v:'',s:{}}]);

  // === 年間の変動費 ===
  addHeader('年間の変動費');
  LC_YEARLY_ITEMS.forEach(item=>{
    const label=item.other?'その他（'+(gn(item.nameId)||'')+' ）':item.label;
    addItem(label,gv(item.id),bk(item.id));
  });
  let yTotal=0;
  LC_YEARLY_ITEMS.forEach(item=>{yTotal+=gv(item.id);});
  addSubtotal(yTotal);
  addTotal('合計（固定費＋変動費）',mYearTotal+yTotal);

  // シート作成
  const ws=XLSX.utils.aoa_to_sheet(rows.map(r=>r.map(c=>c.v)));
  // スタイル適用
  for(let r=0;r<rows.length;r++){
    for(let c=0;c<3;c++){
      const addr=XLSX.utils.encode_cell({r,c});
      if(ws[addr])ws[addr].s=rows[r][c].s;
      if(rows[r][c].t)ws[addr].t=rows[r][c].t;
    }
  }
  // 列幅
  ws['!cols']=[{wch:30},{wch:16},{wch:28}];

  XLSX.utils.book_append_sheet(wb,ws,'生活費');
  const fname=(dispName?dispName+'_':'')+'生活費一覧.xlsx';
  XLSX.writeFile(wb,fname);
}

// ===== PDF出力（印刷ダイアログ経由） =====
function exportPDF(){
  // 入力パネルを一時的に隠して印刷
  const pl=document.querySelector('.panel-l');
  const wasHidden=pl.classList.contains('hidden');
  if(!wasHidden){
    pl.classList.add('hidden');
  }
  // 少し待ってから印刷（レイアウト安定のため）
  setTimeout(()=>{
    window.print();
    // 印刷後に復元
    setTimeout(()=>{
      if(!wasHidden)pl.classList.remove('hidden');
    },500);
  },200);
}


// ===== 万が一CF表：出力するタブを選ぶ（複数選ぶとまとめて出力。PDFは続けて、Excelはシート別） =====
function _mgExportTabPicker(withCf, cfChecked){
  if(typeof mgQA_tabs==='undefined' || !mgQA_tabs.length) return '';
  const act = window._mgQA_activeTabId;
  const K = {death:['死亡','#c2185b'], dis1:['1級','#3459ca'], dis2:['2級','#159ea3']};
  const row=(val,checked,badge,color,name,id)=>`<label style="display:flex;align-items:center;gap:8px;cursor:pointer;font-size:12px;color:#1e3a5f">
      <input type="checkbox" value="${val}" ${checked?'checked':''} ${id?`id="${id}"`:''} style="cursor:pointer">
      <span style="font-size:10px;font-weight:800;color:#fff;background:${color};border-radius:4px;padding:1px 6px">${badge}</span>${name}</label>`;
  const cfRow = withCf ? row('cf', !!cfChecked, '通常', '#1e3a5f', '通常のCF表', 'em-mg-cf') : '';
  const allBtn = `<button type="button" onclick="(function(){const b=[...document.querySelectorAll('#em-mg-tabs input[type=checkbox]')];const all=b.every(e=>e.checked);b.forEach(e=>e.checked=!all);})()" style="font-size:10px;padding:2px 8px;background:#fff;color:#1e3a5f;border:1px solid #cbd5e1;border-radius:5px;cursor:pointer;font-family:inherit">すべて選ぶ／外す</button>`;
  return `<div style="background:#f6f8fc;border:1px solid #dbe3ee;border-radius:10px;padding:12px 14px">
    <div style="display:flex;justify-content:space-between;align-items:center;margin-bottom:8px"><div style="font-size:11px;font-weight:700;color:#64748b;letter-spacing:.04em">${withCf?'印刷するCF表（複数選ぶとまとめて1つに）':'出力する万が一のタブ（複数選ぶとまとめて出力）'}</div>${allBtn}</div>
    <div id="em-mg-tabs" style="display:flex;flex-direction:column;gap:6px">${cfRow}${mgQA_tabs.map(t=>{const k=K[t.kind]||K.death;return row(t.id, t.id===act, k[0], k[1], _ppEsc?_ppEsc(t.name):t.name);}).join('')}</div>
    <div style="font-size:10px;color:#64748b;margin-top:6px">${withCf?'通常のCF表→万が一のタブの並び順に、表紙とCF表を続けて1つのPDFにします（ご確認事項は最後に1回）':'PDFはタブの並び順に続けて1つに、Excelはタブごとのシートにして1つのファイルにします'}</div>
  </div>`;
}
function _mgPickIds(ids){
  const all = (typeof mgQA_tabs!=='undefined') ? mgQA_tabs.map(t=>t.id) : [];
  const list = (Array.isArray(ids)?ids:[]).filter(id=>all.includes(id));
  if(!list.length && window._mgQA_activeTabId) list.push(window._mgQA_activeTabId);
  return list;
}
// Excelのシート名（31文字まで・使えない記号を除く・重複しない）
function _mgSheetName(name, used){
  let b = String(name||'万が一').replace(/[\\\/\?\*\[\]:]/g,'').slice(0,28) || '万が一';
  let n = b, k = 2;
  while(used.includes(n)) n = `${b.slice(0,26)}(${k++})`;
  used.push(n); return n;
}
async function exportExcelMGTabs(ids){
  const list = _mgPickIds(ids);
  if(list.length<=1 && list[0]===window._mgQA_activeTabId){ return exportExcelMG(); }
  if(!list.length){ alert('出力する万が一のタブを選んでください'); return; }
  const clientName=(_v('client-name')||'').trim()||'CF表';
  if(!(_v('client-name')||'').trim()){
    if(!confirm('お客様氏名が未入力です。このまま出力しますか？')){ document.getElementById('client-name')?.focus(); return; }
  }
  const act = window._mgQA_activeTabId;
  const wb = XLSX.utils.book_new(), names = [], scales = [], used = ['ご確認事項'];
  try{
    for(const id of list){
      const t = mgQA_tabs.find(x=>x.id===id); if(!t) continue;
      window.lastMR = null;
      mgQA_switchTab(id);   // 計算（即時）して、そのタブの結果で1シート作る
      if(!window.lastMR || window._mgQA_activeTabId!==id){ alert(`「${t.name}」を計算できなかったため出力から外しました`); continue; }
      const nm = _mgSheetName(t.name, used); names.push(nm);
      const r = await exportExcelMG({wb, sheetName:nm, MR:window.lastMR, targetIsH:t.target==='h', noWrite:true});
      scales.push(r&&r.scale||100);
    }
  }finally{ if(act) mgQA_switchTab(act); }
  if(_exportExtra.includeDisclaimer!==false) _appendDisclaimerSheet(wb, clientName);
  const cnSama=clientName.endsWith('様')?clientName:clientName+'様';
  const fname=`万が一_${cnSama}_${names.length}パターン_${new Date().toISOString().slice(0,10).replace(/-/g,'')}.xlsx`;
  await _writeXlsxWithPageSetup(wb,fname,names,{scales});
}
