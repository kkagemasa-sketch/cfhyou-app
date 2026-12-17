// utils.js — ユーティリティ関数

// ★ 数値入力欄(type=number)で、マウスホイール/トラックパッドのスクロールにより
//   値が勝手に大きく変わるのを防ぐ。年齢欄などにカーソルを置いたままスクロールすると
//   一気に数字が動く問題への対策（矢印クリック・キーボード↑↓での増減は従来どおり可）。
document.addEventListener('wheel', function(e){
  const a=document.activeElement;
  if(a && a.tagName==='INPUT' && a.type==='number' && a===e.target){
    e.preventDefault(); // この欄の値が変わるのを止める（ページのスクロールには影響しない）
    a.blur();           // フォーカスを外し、以降のスクロールは通常どおりページに効く
  }
}, {passive:false});

function $(id){return document.getElementById(id)}
function _v(id){return $(id)?.value||''}
function iv(id){return parseInt(String($(id)?.value||'').replace(/,/g,''))||0}
function fv(id){return parseFloat(String($(id)?.value||'').replace(/,/g,''))||0}
function tog(h){const b=h.nextElementSibling,t=h.querySelector('.stog'),o=!b.classList.contains('col');b.classList.toggle('col',o);t.classList.toggle('on',!o)}
function ri(n){return Math.round(n)}// 整数丸め（小数点なし）
// 老齢厚生年金相当額を計算（収入ステップ→月収→年金設定から逆算のフォールバック）
function calcKosei(person, startAge, retAge, fallbackPension, kisoAmt){
  const CAREER_FACTOR=0.75;
  const avg=calcAvgHyojun(person, startAge, retAge);
  // 扶養内パート（第3号）の年は厚生年金に入らない。その年があるときは実際の月数（300月みなしなし）
  const _p3=part3Years(person,startAge,retAge);
  const joinM=_p3>0 ? Math.min(480,Math.max(0,(retAge-startAge-_p3)*12)) : Math.min(480,Math.max((retAge-startAge)*12,300));
  if(avg!==null) return avg*5.481/1000*joinM;
  const gM=fv(`${person}-gross-monthly`)||0, gB=fv(`${person}-gross-bonus`)||0;
  if(gM>0){const hyojun=(Math.min(gM,65)*12+Math.min(gB,300))/12*CAREER_FACTOR;return hyojun*5.481/1000*joinM;}
  return Math.max(0,fallbackPension-kisoAmt);
}

// 遺族厚生年金計算用の厚生年金相当額
// 被保険者期間は「就労開始→死亡年齢」で計算し、300月未満なら300月みなし（短期要件）
function calcKoseiForSurvP(person, startAge, deathAge, fallbackPension, kisoAmt, isInsuredAtDeath){
  const CAREER_FACTOR=0.75;
  const avg=calcAvgHyojun(person, startAge, deathAge);
  // ★ B7修正: 「300月みなし」は短期要件（在職中の死亡など）で適用される特例。
  //   退職後の死亡（厚生年金被保険者ではない期間の死亡）では長期要件で計算され、
  //   実加入月数のみが使われる。デフォルト true で後方互換性を維持。
  // 扶養内パート（第3号）の期間中の死亡は厚生年金の被保険者ではない（長期要件＝実月数）
  const _shortTerm = (isInsuredAtDeath !== false) && !isPart3AtAge(person, deathAge);
  const _p3 = part3Years(person, startAge, deathAge);   // 厚生年金に入っていない年
  const joinM = _shortTerm
    ? Math.min(480, Math.max((deathAge-startAge-_p3)*12, 300))   // 短期要件: 300月みなしあり
    : Math.min(480, Math.max((deathAge-startAge-_p3)*12, 0));     // 長期要件: 実加入月数のみ
  if(avg!==null) return avg*5.481/1000*joinM;
  const gM=fv(`${person}-gross-monthly`)||0, gB=fv(`${person}-gross-bonus`)||0;
  if(gM>0){const hyojun=(Math.min(gM,65)*12+Math.min(gB,300))/12*CAREER_FACTOR;return hyojun*5.481/1000*joinM;}
  return Math.max(0,fallbackPension-kisoAmt);
}
// 空欄→デフォルト値、0を明示入力→0を返す（隠れた初期値問題の対策）
// ★ v664: 金額欄(.amt-inp)の「裏の値」(_rawValue) が今の表示と合っているときだけ返す。
//   金額欄は欄を離れるとカンマ表示(例 "8,000")に変わり、元の数値を _rawValue に覚える。
//   その後プログラムが value を書き換える（CF表の切替・読込・新規作成・「戻る」）と、表示は新しい値なのに
//   _rawValue だけ前の値のまま残り、欄をクリックした瞬間に前のCF表（前のお客様）の値に戻っていた。
//   表示と食い違う _rawValue は古いものとして使わない（undefined を返す → 呼び出し側は表示の値を読む）。
function amtRawFresh(el){
  if(!el||el._rawValue===undefined||el._rawValue===null)return undefined;
  const n=Number(el._rawValue);
  if(!isFinite(n))return undefined;
  const shown=String(el.value);
  if(shown===n.toLocaleString()||shown===String(el._rawValue))return el._rawValue;
  return undefined;
}
function ivd(id,def){const el=$(id);if(!el||el.value==='')return def;return parseInt(String(el.value).replace(/,/g,''))||0;}
function fvd(id,def){const el=$(id);if(!el||el.value==='')return def;return parseFloat(String(el.value).replace(/,/g,''))||0;}

// 手取り補間
function gn(g){if(!g||g<=0)return 0;for(let i=0;i<TAX.length-1;i++){if(g<=TAX[i][0])return TAX[i][1];if(g<TAX[i+1][0]){const r=(g-TAX[i][0])/(TAX[i+1][0]-TAX[i][0]);return Math.round(TAX[i][1]+r*(TAX[i+1][1]-TAX[i][1]))}}return TAX[TAX.length-1][1]}

// ===== 税制・社会保険ヘルパー =====
// 社会保険料率（協会けんぽ標準／従業員負担分）
// 14.37% = 健康保険5.0% + 厚生年金9.15% + 雇用保険0.22% 相当
// 40-64歳は介護保険料（折半後0.8%）加算
function calcShakaiRate(age){
  if(age>=40&&age<=64)return 0.1437+0.008;
  return 0.1437;
}
// 配偶者控除の適用可否判定（税制準拠・簡略）
// - 配偶者の年収123万以下（合計所得58万以下）※令和7年度改正で103万→123万に引き上げ
// - 本人の年収おおむね1,095万以下（合計所得900万以下）
function canApplySpouseDed(selfGross, spouseGross){
  if(spouseGross>123)return false;
  if(selfGross>1095)return false;
  return true;
}
// 給与所得控除（令和7年度改正後、最低保障65万円・上限195万）— 国税庁正規表に準拠
// ※令和7年度改正（2025年分〜）で最低保障が55万→65万に引き上げ（年金シミュレーターと同一式）
function calcKyuyoDed(gross){
  if(gross<=190)return 65;
  if(gross<=360)return gross*0.3+8;
  if(gross<=660)return gross*0.2+44;
  if(gross<=850)return gross*0.1+110;
  return 195; // 850万円超は195万円固定（上限）
}
// 基礎控除（令和7年度改正後）
// - 所得税: 58万円（合計所得132万以下は95万円 → これで「160万円の壁」= 給与65万+基礎95万 を再現）
//   ※2025・2026年分限定の中間所得層の上乗せ特例（88/68/63万円）は2年限りのため
//     長期CFでは恒久ルール（95万/58万）に簡略化している
// - 住民税: 43万円（改正なし）
// - 高所得の逓減: 合計所得2,350万円超で段階的に縮小（所得税）
// 戻り値：[所得税の基礎控除額, 住民税の基礎控除額]
function calcKisoDed(taxableBeforeKiso){
  // 合計所得金額 ≒ taxableBeforeKiso (ほぼ課税所得前＝給与所得)
  if(taxableBeforeKiso<=132)return [95,43];
  if(taxableBeforeKiso<=2350)return [58,43];
  if(taxableBeforeKiso<=2400)return [48,43];
  if(taxableBeforeKiso<=2450)return [32,29];
  if(taxableBeforeKiso<=2500)return [16,15];
  return [0,0];
}
// 所得税額の計算（累進税率＋復興特別所得税 ×1.021）
function calcIncomeTax(taxable){
  if(taxable<=0)return 0;
  let it;
  if(taxable<=195)it=taxable*0.05;
  else if(taxable<=330)it=taxable*0.1-9.75;
  else if(taxable<=695)it=taxable*0.2-42.75;
  else if(taxable<=900)it=taxable*0.23-63.6;
  else if(taxable<=1800)it=taxable*0.33-153.6;
  else if(taxable<=4000)it=taxable*0.4-279.6;
  else it=taxable*0.45-479.6;
  return Math.round(it*1.021*10)/10;
}
// 住民税計算（所得割10% + 均等割5,000円 - 調整控除簡略2,500円）
// juminTaxable は住民税課税所得（基礎控除43万・配偶者控除33万等を差し引き済み）
function calcJuminTax(juminTaxable){
  if(juminTaxable<=0)return 0.5; // 均等割のみ
  const shotokuwari=Math.max(0,juminTaxable*0.1-0.25); // 調整控除（簡略：一律2,500円）
  return Math.round((shotokuwari+0.5)*10)/10; // +均等割5,000円
}

// 退職所得控除額（勤続年数ベース）
// - 20年以下: 40万 × 勤続年数（最低80万）
// - 20年超:   800万 + 70万 × (勤続年数 - 20)
function calcTaishokuDed(kinzokuYears){
  const y=Math.max(1,Math.floor(kinzokuYears||0));
  if(y<=20)return Math.max(80, 40*y);
  return 800 + 70*(y-20);
}
// 退職一時金の税引後手取り額を計算
// - 退職所得控除を差し引き、1/2 課税で所得税・住民税を算出
// - grossBumpWan は同一年の他の給与所得の課税所得（退職所得は分離課税のため原則 0 でOK）
function calcTaishokuNet(lumpSum, kinzokuYears){
  if(!lumpSum||lumpSum<=0)return 0;
  const ded=calcTaishokuDed(kinzokuYears);
  const taxable=Math.max(0,(lumpSum-ded)/2);
  const itax=calcIncomeTax(taxable);
  // 退職所得の住民税は所得割10%のみ（均等割なし・調整控除なし）
  const jumin=Math.round(taxable*0.1*10)/10;
  const tax=itax+jumin;
  return Math.round((lumpSum-tax)*10)/10;
}

// 老齢年金（65歳以上・他所得なし前提）の額面→各控除の詳細計算
// 公的年金等控除・社会保険料（介護保険等概算）・所得税・住民税を算出
function breakdownPension65plus(grossWan){
  if(!grossWan||grossWan<=0)return null;
  // 公的年金等控除（65歳以上、他所得1,000万以下）
  let kokinDed;
  if(grossWan<=330)kokinDed=110;
  else if(grossWan<=410)kokinDed=grossWan*0.25+27.5;
  else if(grossWan<=770)kokinDed=grossWan*0.15+68.5;
  else if(grossWan<=1000)kokinDed=grossWan*0.05+145.5;
  else kokinDed=195.5;
  kokinDed=Math.round(kokinDed*10)/10;
  // 社会保険料相当（介護保険料＋国保等の概算、実態は自治体で±大）
  // 65歳以上公的年金からの天引き概算：年金額×9%前後
  const shakai=Math.round(grossWan*0.09*10)/10;
  // 雑所得（年金所得）
  const grossSyotoku=Math.max(0,grossWan-kokinDed);
  // 所得税（基礎控除は令和7年度改正後: 低所得95万/通常58万 — calcKisoDedと同一基準）
  const _kisoP=grossSyotoku<=132?95:58;
  const taxableIT=Math.max(0,grossSyotoku-shakai-_kisoP);
  const itax=calcIncomeTax(taxableIT);
  // 住民税（基礎控除43万、均等割＋調整控除は calcJuminTax で処理）
  const taxableJU=Math.max(0,grossSyotoku-shakai-43);
  const jumin=calcJuminTax(taxableJU);
  const net=Math.round((grossWan-shakai-itax-jumin)*10)/10;
  return {gross:grossWan, kokinDed, shakai, itax, jumin, net};
}

// 60〜64歳（繰上げ受給）の年金手取り詳細計算
// 65歳以上との違いは公的年金等控除のみ（最低保障 110万→60万円）
function breakdownPensionUnder65(grossWan){
  if(!grossWan||grossWan<=0)return null;
  // 公的年金等控除（65歳未満、他所得1,000万以下）
  let kokinDed;
  if(grossWan<=130)kokinDed=60;
  else if(grossWan<=410)kokinDed=grossWan*0.25+27.5;
  else if(grossWan<=770)kokinDed=grossWan*0.15+68.5;
  else if(grossWan<=1000)kokinDed=grossWan*0.05+145.5;
  else kokinDed=195.5;
  kokinDed=Math.round(kokinDed*10)/10;
  const shakai=Math.round(grossWan*0.09*10)/10;
  const grossSyotoku=Math.max(0,grossWan-kokinDed);
  const _kisoP=grossSyotoku<=132?95:58;
  const taxableIT=Math.max(0,grossSyotoku-shakai-_kisoP);
  const itax=calcIncomeTax(taxableIT);
  const taxableJU=Math.max(0,grossSyotoku-shakai-43);
  const jumin=calcJuminTax(taxableJU);
  const net=Math.round((grossWan-shakai-itax-jumin)*10)/10;
  return {gross:grossWan, kokinDed, shakai, itax, jumin, net};
}
// 年齢に応じた年金手取り詳細計算（65歳未満は控除60万版）
function breakdownPensionAt(grossWan, age){
  return (age<65)?breakdownPensionUnder65(grossWan):breakdownPension65plus(grossWan);
}

// ===== 額面年収 → 手取り年収（年次計算・額面入力モード用） =====
// workType: 'kaishain'(会社員) | 'komuin'(公務員・雇用保険なし) | 'part'(扶養内パート・社保なし)
// spouseDed: 配偶者控除を適用するか / fuyoIt・fuyoJu: 扶養控除（所得税・住民税）
// 手取り計算機(calcTakeHomeBase)と同じ式の純関数版。CF表の年次ループから毎年呼ばれる
function grossToNetBreakdown(gross, age, workType, spouseDed, fuyoIt, fuyoJu){
  if(!gross||gross<=0)return null;
  const kyuyo=calcKyuyoDed(gross);
  const gs=Math.max(0,gross-kyuyo);
  const [kisoIt,kisoJu]=calcKisoDed(gs);
  if(workType==='part'){
    // 扶養内パート: 配偶者の社保に加入（本人負担なし）。
    // 160万まで所得税0・110万まで住民税0（令和7年度改正後）
    let itax=0,jumin=0;
    if(gross>160)itax=calcIncomeTax(Math.max(0,gs-kisoIt));
    if(gross>110)jumin=calcJuminTax(Math.max(0,gs-kisoJu));
    const net=Math.round((gross-itax-jumin)*10)/10;
    return {gross, workType, age, shakai:0, shakaiRate:0, kyuyo, grossSyotoku:gs,
      kisoIt, kisoJu, spIt:0, spJu:0, fuyoIt:0, fuyoJu:0,
      taxable:gross>160?Math.max(0,gs-kisoIt):0, itax, jumin, net};
  }
  // 会社員/公務員: 公務員は雇用保険料(0.6%相当)がないぶん社保率を下げる
  const shakaiRate=calcShakaiRate(age)-(workType==='komuin'?0.006:0);
  const shakai=Math.round(gross*shakaiRate*10)/10;
  const spIt=spouseDed?38:0, spJu=spouseDed?33:0;
  const taxable=Math.max(0,gs-shakai-kisoIt-spIt-(fuyoIt||0));
  const itax=calcIncomeTax(taxable);
  const jumin=calcJuminTax(Math.max(0,gs-shakai-kisoJu-spJu-(fuyoJu||0)));
  const net=Math.round((gross-shakai-itax-jumin)*10)/10;
  return {gross, workType, age, shakai, shakaiRate, kyuyo, grossSyotoku:gs,
    kisoIt, kisoJu, spIt, spJu, fuyoIt:fuyoIt||0, fuyoJu:fuyoJu||0,
    taxable, itax, jumin, net};
}
function grossToNetYearly(gross, age, workType, spouseDed, fuyoIt, fuyoJu){
  const bd=grossToNetBreakdown(gross, age, workType, spouseDed, fuyoIt, fuyoJu);
  return bd?bd.net:0;
}
// 収入の入力モード（'net'=手取り入力・従来 / 'gross'=額面入力）
// 2026-09-13: 世帯一括(income-input-mode)から夫婦別({h,w}-income-mode)に変更。
// person('h'|'w')指定でその人のモードを返す。省略時は「どちらかが額面ならtrue」（総括判定用）。
function isGrossInputMode(person){
  if(person)return document.getElementById(`${person}-income-mode`)?.value==='gross';
  return isGrossInputMode('h')||isGrossInputMode('w');
}
// 働き方区分（額面入力モードで使用）
function getWorkType(person){
  return document.getElementById(`${person}-work-type`)?.value||'kaishain';
}
// ★ 2026-10-09: 収入の段階ごとの働き方（奥様の途中からパート等）
//   段階の働き方 'kaishain'|'komuin'|'part'(扶養内パート)|'shaho-part'(社保ありパート) を優先。
//   空（古いデータ）は人ごとの働き方（額面入力のときだけ。手取り入力は会社員扱い＝従来どおり）
const WORK_TYPE_LABELS={kaishain:'会社員',komuin:'公務員',part:'扶養内パート','shaho-part':'社保ありパート'};
// その年齢を受け持つ段階（getIncomeAtAge と同じ決まり。最初の段階より前は最初、最後より後は最後）
function getIncomeStepAtAge(steps,age){
  if(!steps||!steps.length)return null;
  for(let si=0;si<steps.length;si++){
    const s=steps[si], isLast=si===steps.length-1;
    const nextFrom=isLast?Infinity:steps[si+1].ageFrom;
    if(age>=s.ageFrom&&(isLast?age<=s.ageTo:age<nextFrom))return s;
  }
  return age<steps[0].ageFrom?steps[0]:steps[steps.length-1];
}
function getWorkTypeAtAge(p,age,steps){
  const s=getIncomeStepAtAge(steps||getIncomeSteps(p),age);
  if(s&&s.workType)return s.workType;
  return isGrossInputMode(p)?getWorkType(p):'kaishain';
}
// 年金で「扶養内パート（第3号・厚生年金なし）」の年か。段階で明示したときだけ（古いファイルの数字を変えない）
function isPart3AtAge(p,age,steps){
  const s=getIncomeStepAtAge(steps||getIncomeSteps(p),age);
  if(!s||s.legacy)return false;
  return (s.workType||(isGrossInputMode(p)?getWorkType(p):'kaishain'))==='part';
}
// startAge〜endAge-1 のうち扶養内パート（第3号）の年数
function part3Years(p,startAge,endAge,steps){
  const st=steps||getIncomeSteps(p); let n=0;
  for(let a=startAge;a<endAge;a++){ if(isPart3AtAge(p,a,st)) n++; }
  return n;
}
// 段階の画面の働き方（空なら人ごとの設定）
function stepWorkType(stepId){
  const p=stepId.startsWith('h-is')?'h':'w';
  return document.getElementById(`${stepId}-wt`)?.value||(isGrossInputMode(p)?getWorkType(p):'kaishain');
}

// ===== 有価証券のCF行ラベル共通生成（2026-09-13統一） =====
// 規則: 行名の末尾に必ず所有者「(ご主人様)/(奥様)」を付ける。
//  - 銘柄名あり → 「銘柄名(ご主人様)」（suffix指定時は「銘柄名解約(ご主人様)」）
//  - 銘柄名なし+NISA → 枠に応じて「NISA成長枠」「NISAつみたて枠」
//  - 銘柄名なし+課税 → baseLbl（'課税積立' / '課税一括投資' 等）
// 画面(cf-table)・CF行(cf-calc)・万一(contingency)・Excel(export)・
// 運用シミュ(market-sim)すべてがこの関数を使う（表記ゆれ・所有者の付け漏れ防止）
function secRowLabel(p, sid, baseLbl, suffix){
  const owner = p==='h' ? '(ご主人様)' : '(奥様)';
  const custom = document.getElementById(`sec-label-${p}-${sid}`)?.value?.trim() || '';
  let name = custom;
  if(!name){
    const isBond = document.getElementById(`sec-bond-${p}-${sid}`)?.classList.contains('on');
    const isNisa = document.getElementById(`sec-nisa-${p}-${sid}`)?.classList.contains('on');
    if(isBond){
      name = '債券'; // 債券は課税口座のみ対応（NISA枠名は使わない）
    } else if(isNisa){
      const isGrow = document.getElementById(`sec-frame-grow-${p}-${sid}`)?.classList.contains('on');
      name = isGrow ? 'NISA成長枠' : 'NISAつみたて枠';
    } else {
      name = baseLbl || '有価証券';
    }
  }
  return name + (suffix||'') + owner;
}

// 扶養控除（子の年齢ベース・令和7年度改正後）
// - 16〜18歳: 一般扶養 38万円（住民税33万円）
// - 19〜22歳: 特定親族特別控除 63万円（住民税45万円）※子の収入150万以下を前提とした簡略
// children: [{age:現在年齢}...], yearOffset: 何年後か
// 戻り値: {it:所得税控除計, ju:住民税控除計, n16_18, n19_22}
// ★ 自動適用スイッチ（2026-09-17 メンバー要望でOFF）
//   「お子様が16/19/23歳になる年に手取りが変わり、お客様への説明がややこしい」ため停止中。
//   false の間は控除0を返し、額面モードの変換・手取り計算機・🔍計算フローサマリー・
//   CF表ⓘの扶養控除表示がすべて連動して消える（表示側は控除額>0ガード済み）。
//   復活させるときはこの1行を true に戻すだけ。配偶者控除・扶養内パートは対象外（従来どおり）。
var FUYO_DED_AUTO = false;
function calcFuyoDed(children, yearOffset){
  if(!FUYO_DED_AUTO) return {it:0, ju:0, n16_18:0, n19_22:0};
  let n16_18=0, n19_22=0;
  (children||[]).forEach(c=>{
    const a=(c.age||0)+(yearOffset||0);
    if(a>=16&&a<=18)n16_18++;
    else if(a>=19&&a<=22)n19_22++;
  });
  return {it:n16_18*38+n19_22*63, ju:n16_18*33+n19_22*45, n16_18, n19_22};
}

// ═══ 有価証券の取り崩しプラン（定率/定額）═══
// 通常CF(cf-calc.js)・万一CF(contingency.js)共通の純粋関数。
// 取り崩し開始前の残高推移は既存の閉形式（積立=月複利・endAge inclusive、一括=年複利・
// 投資年は成長なし）と厳密一致する逐次計算 → 設定を入れても開始前の数字は変わらない。
// 年末に「成長 → 取り崩し」の順。課税口座は利益按分に20.315%課税・取得原価も按分減少。
// 解約年齢の年は取り崩しせず残額を一括受取（redeemGross/Net/Cost）。
// cfg: {type:'accum'|'stock', bal, monthly, endAge, rate(年率小数), baseAge, investAge,
//       drawStart, drawEnd(0=尽きるまで), drawMode('pct'|'amt'), drawPct, drawAmt,
//       redeemAge, isNisa, basisInput, totalYrs, returnAt(任意: k=>年次利回り|null)}
function computeSecDrawPlan(cfg){
  const N=cfg.totalYrs;
  const balPre=new Array(N).fill(0), balEnd=new Array(N).fill(0), costEnd=new Array(N).fill(0);
  const costPre=new Array(N).fill(0); // その年の取り崩し前の取得原価（死亡時現金化の課税用）
  const drawGross=new Array(N).fill(0), drawNet=new Array(N).fill(0);
  let bal=0, cost=0, started=false, done=false;
  let redeemYear=-1, redeemGross=0, redeemNet=0, redeemCost=0;
  const isStock=cfg.type==='stock';
  if(!isStock){ bal=cfg.bal; cost=(cfg.basisInput>0?cfg.basisInput:cfg.bal); started=true; }
  for(let k=0;k<N;k++){
    const pAge=cfg.baseAge+k;
    if(isStock&&!started){
      if(cfg.investAge>0&&pAge<cfg.investAge)continue; // 未投資
      bal=cfg.bal; cost=(cfg.basisInput>0?cfg.basisInput:cfg.bal); started=true;
    }
    if(done)continue;
    // 成長
    const _rRaw=cfg.returnAt?cfg.returnAt(k):null;
    const r=(_rRaw!==null&&_rRaw!==undefined)?_rRaw:cfg.rate;
    if(isStock){
      if(!(cfg.investAge>0&&pAge===cfg.investAge))bal=bal*(1+r);
    }else{
      const mr=r/12; const cpd=Math.pow(1+mr,12);
      const contrib=((cfg.endAge===0||pAge<=cfg.endAge)&&(cfg.drawStart===0||pAge<cfg.drawStart))?cfg.monthly:0;
      bal=bal*cpd+(mr>0?contrib*(cpd-1)/mr:contrib*12);
      cost+=contrib*12;
    }
    balPre[k]=bal; costPre[k]=cost;
    // 解約年: 残額一括受取
    if(cfg.redeemAge>0&&pAge===cfg.redeemAge){
      redeemYear=k; redeemGross=bal; redeemCost=cost;
      const gain=Math.max(0,bal-cost);
      redeemNet=cfg.isNisa?bal:(bal-gain*0.20315);
      bal=0; cost=0; done=true;
      balEnd[k]=0; costEnd[k]=0;
      continue;
    }
    // 取り崩し
    if(cfg.drawStart>0&&pAge>=cfg.drawStart&&(cfg.drawEnd===0||pAge<=cfg.drawEnd)&&bal>0){
      const g=cfg.drawMode==='amt'?Math.min(cfg.drawAmt,bal):bal*cfg.drawPct/100;
      if(g>0.01){
        const gainRatio=bal>0?Math.max(0,(bal-cost)/bal):0;
        const tax=cfg.isNisa?0:g*gainRatio*0.20315;
        drawGross[k]=g; drawNet[k]=g-tax;
        cost=Math.max(0,cost-cost*(g/bal));
        bal-=g;
        if(bal<0.01){bal=0;cost=0;}
      }
    }
    balEnd[k]=bal; costEnd[k]=cost;
  }
  return {drawStart:cfg.drawStart,balPre,balEnd,costEnd,costPre,drawGross,drawNet,redeemYear,redeemGross,redeemNet,redeemCost,isNisa:cfg.isNisa};
}
window.computeSecDrawPlan=computeSecDrawPlan;

// 老齢年金の手取り → 額面 逆算（65歳以上想定）
// breakdownPension65plus を使い二分探索で厳密逆算
// ★ 旧: 110万以下は「非課税相当」として額面=手取りのショートカットがあったが、
//   breakdownPension65plus は非課税でも社保9%を引くため往復が一致せず、
//   手取り入力した少額年金がCF表で約9%目減りする副作用があった → 常に厳密逆算
function estimatePensionGrossFromNet(netWan){
  if(!netWan||netWan<=0)return 0;
  let lo=netWan, hi=netWan*1.6;
  for(let iter=0;iter<30;iter++){
    const mid=(lo+hi)/2;
    const bd=breakdownPension65plus(mid);
    if(!bd)break;
    if(bd.net>=netWan)hi=mid;else lo=mid;
  }
  return Math.round((lo+hi)/2*10)/10;
}

function getLCtrlRow(yr, tp, isKosodate){
  const key = `${Math.min(Math.max(yr,2024),2030)}_${isKosodate?'kosodate':'general'}`;
  const row = (LCTRL_TABLE[key]||LCTRL_TABLE['2025_general'])[tp]||[0,0];
  return row;
}

function selectAll(el){
  // contenteditable td のテキストを全選択
  try{
    const range=document.createRange();
    range.selectNodeContents(el);
    const sel=window.getSelection();
    sel.removeAllRanges();
    sel.addRange(range);
  }catch(e){}
}
function _getAutoCellValue(row,col,isMG){
  const R=isMG?window.lastMR:window.lastR;
  if(!R)return undefined;
  if(Array.isArray(R[row]))return R[row][col];
  const m=row.match(/^edu(\d+)$/);
  if(m&&Array.isArray(R.edu)){const ci=parseInt(m[1]);return R.edu[ci]?.[col];}
  const dynCollections=['carRows','secInvestRows','secRedeemRows','insMonthlyRows','insLumpExpRows','extRows','insAnnuityRows','finAssetRows'];
  for(const dc of dynCollections){
    const coll=R[dc];if(!coll)continue;
    const found=coll.find(r=>r.key===row);
    if(found)return found.vals?.[col];
  }
  return undefined;
}
function cellEdit(td){
  const row=td.dataset.row, col=parseInt(td.dataset.col);
  if(!row&&row!=='0')return;
  const isMG=td.dataset.mg==='1';
  const ovr=isMG?mgOverrides:cfOverrides;
  const raw=td.textContent.replace(/,/g,'').trim();
  const num=parseFloat(raw);
  const hadOvr=ovr[row]?.[col]!==undefined;
  if(raw===''){
    // 明示的に空にした → 0として上書き（自動計算値に戻さない）
    // ただし、自動値が既に0で上書きも無い場合は何もしない（ただのクリックで0化しない）
    const autoE=_getAutoCellValue(row,col,isMG);
    if(!hadOvr&&(autoE===undefined||ri(autoE)===0))return;
    if(!ovr[row])ovr[row]={};
    ovr[row][col]=0;
    td.classList.add('cell-ovr');
    td.textContent='0';
  } else if(raw==='-'){
    // '-' のまま blur（変更なし） → 既存上書きは維持、無ければ何もしない
    if(!hadOvr)return;
  } else if(!isNaN(num)){
    // 数値が自動計算値と一致し、かつ既存上書きも無い場合はクリック扱いとしてスキップ
    if(!hadOvr){
      const auto=_getAutoCellValue(row,col,isMG);
      if(auto!==undefined&&ri(num)===ri(auto))return;
    }
    if(!ovr[row])ovr[row]={};
    ovr[row][col]=num;
    td.classList.add('cell-ovr');
    td.textContent=num.toLocaleString();
  } else {
    return;
  }
  pushUndoSnap();
  if(isMG){
    // Q&A万が一タブがアクティブなら該当タブを再計算
    if(window._mgQA_activeTabId && typeof mgQA_tabs!=='undefined'){
      const tab=mgQA_tabs.find(t=>t.id===window._mgQA_activeTabId);
      if(tab && typeof mgQA_calcAndRender==='function'){mgQA_calcAndRender(tab,true);return;}
    }
    renderContingency();
  } else render();
}
function resetOverrides(){
  if(!confirm('CF表の手動上書きをすべてリセットしますか？'))return;
  cfOverrides={};mgOverrides={};
  // 万が一タブは上書きをタブごとに持つ。従来どおり「すべて」リセット＝全タブ分を消す
  if(typeof mgQA_tabs!=='undefined'){
    mgQA_tabs.forEach(t=>{t.mgOverrides={};});
    const _act=typeof mgQA_activeTab==='function'?mgQA_activeTab():null;
    if(_act) mgQA_loadOverrides(_act);
  }
  // Q&A万が一タブがアクティブなら該当タブを再計算、それ以外は文脈に合わせて再描画
  if(window._mgQA_activeTabId && typeof mgQA_tabs!=='undefined'){
    const tab=mgQA_tabs.find(t=>t.id===window._mgQA_activeTabId);
    if(tab && typeof mgQA_calcAndRender==='function'){mgQA_calcAndRender(tab,true);return;}
  }
  if(rTab==='mg-h'||rTab==='mg-w')renderContingency();
  else render();
}
function rowLabelEdit(td){
  const key=td.dataset.rowlbl;if(!key)return;
  const txt=td.textContent.trim();
  const def=td.dataset.default||'';
  if(!txt||txt===def){delete _cfRowLabels[key];}
  else{_cfRowLabels[key]=txt;}
  scheduleAutoSave();
}
// 一括投資の取得原価（買った値段）。「これから買う」（買う歳あり／切替がbuy）は投資額＝買値なので取得価格欄は使わない（2026-11-09）
function secStkBasisInput(p,sid){
  if((iv(`sec-stk-age-${p}-${sid}`)||0)>0)return 0;
  if((document.getElementById(`sec-stk-mode-${p}-${sid}`)||{}).value==='buy')return 0;
  return fv(`sec-basis-${p}-${sid}`)||0;
}
// ===== CF表 収入・支出の行の並び替え =====
// rows=初期の並びで集めた {key,...} の配列。保存した並び _cfRowOrder[section] の順に並べ直す。
// 保存にない行（後から増えた行）は、初期の並びで直前にある「並べ終わった行」のすぐ後ろに入れる。
// 保存にあるが今はない行は無視する（消さない）。画面(cf-table.js)とExcel(export.js)の両方で使う
function cfOrderRows(section,rows){
  const S=(typeof _cfRowOrder==='object'&&_cfRowOrder&&Array.isArray(_cfRowOrder[section]))?_cfRowOrder[section]:[];
  if(!S.length)return rows.slice();
  const used=new Set();const out=[];
  S.forEach(k=>{rows.forEach(r=>{if(r.key===k&&!used.has(r)){used.add(r);out.push(r);}});});
  rows.forEach((r,idx)=>{
    if(used.has(r))return;
    let pos=-1;
    for(let j=idx-1;j>=0;j--){const p=out.indexOf(rows[j]);if(p>=0){pos=p;break;}}
    out.splice(pos+1,0,r);used.add(r);
  });
  return out;
}
// ▲▼ボタン：いま画面に出ている並び（window._cfRowKeysShown は cf-table.js が設定）で隣と入れ替えて保存し、作り直す
function moveCfRow(section,key,dir){
  const shown=(window._cfRowKeysShown||{})[section]||[];
  const keys=shown.slice();const i=keys.indexOf(key);const j=i+dir;
  if(i<0||j<0||j>=keys.length)return;
  keys[i]=keys[j];keys[j]=key;
  if(typeof _cfRowOrder!=='object'||!_cfRowOrder)_cfRowOrder={inc:[],exp:[]};
  _cfRowOrder[section]=keys;
  render();
  scheduleAutoSave();
}
function resetCfRowOrder(section){
  if(typeof _cfRowOrder!=='object'||!_cfRowOrder)_cfRowOrder={inc:[],exp:[]};
  _cfRowOrder[section]=[];
  render();
  scheduleAutoSave();
}

// CF表の詳細ボックス（自己資金内訳・住宅ローン条件）の折りたたみトグル
// 注釈・補足メモ（★各CF表＝シナリオごとに独立。保存データ d.cfSummaryNote に含める）
// 旧版は localStorage 1本でブラウザ共有だったため、初回のみ移行読み込みする。
if(window._cfSummaryNote===undefined){
  try{window._cfSummaryNote=localStorage.getItem('cf_summary_note')||''}catch(e){window._cfSummaryNote=''}
}
function saveCfSummaryNote(text){
  window._cfSummaryNote=text||'';
  if(typeof scheduleAutoSave==='function')scheduleAutoSave(); // 再描画はしない（入力中のフォーカス維持）
}
window.saveCfSummaryNote = saveCfSummaryNote;
// 自動資産取崩しのON/OFF切替
function toggleAutoLiq(){
  try{
    const off = localStorage.getItem('cf_auto_liq_off')==='1';
    localStorage.setItem('cf_auto_liq_off', off?'0':'1');
  }catch(e){}
  if(typeof live==='function')live(true);
}
window.toggleAutoLiq = toggleAutoLiq;

// 自動資産取崩しの計算ルールを説明するモーダル
function showAutoLiqHelp(){
  // 既存モーダルを削除
  document.getElementById('auto-liq-help-modal')?.remove();
  const modal=document.createElement('div');
  modal.id='auto-liq-help-modal';
  modal.style.cssText='position:fixed;inset:0;background:rgba(0,0,0,.5);z-index:99999;display:flex;align-items:center;justify-content:center;padding:20px;font-family:-apple-system,BlinkMacSystemFont,"Segoe UI","Yu Gothic UI","Meiryo",sans-serif';
  modal.innerHTML=`
    <div style="background:#fff;border-radius:10px;max-width:780px;width:100%;max-height:90vh;overflow-y:auto;box-shadow:0 20px 60px rgba(0,0,0,.3)">
      <div style="background:linear-gradient(135deg,#1e40af,#2563eb);color:#fff;padding:16px 24px;border-radius:10px 10px 0 0;display:flex;align-items:center;justify-content:space-between">
        <div style="font-size:16px;font-weight:700">自動資産取崩しの計算ルール</div>
        <button onclick="document.getElementById('auto-liq-help-modal').remove()" style="background:transparent;color:#fff;border:1px solid #fff;border-radius:4px;padding:4px 12px;font-size:12px;cursor:pointer">✕ 閉じる</button>
      </div>
      <div style="padding:20px 24px;font-size:13px;line-height:1.7;color:#1a3a6a">

        <h3 style="font-size:14px;font-weight:700;color:#dc2626;border-left:4px solid #dc2626;padding-left:10px;margin:0 0 12px">▍ 機能の概要</h3>
        <p style="margin:0 0 16px">預貯金残高がマイナスになる年に、<strong>有価証券から自動的に取崩して補填</strong>します。
        借入による補填を避け、現実的な「資産取崩し計画」をシミュレーションします。</p>

        <h3 style="font-size:14px;font-weight:700;color:#dc2626;border-left:4px solid #dc2626;padding-left:10px;margin:24px 0 12px">▍ 取崩しの優先順位</h3>
        <ol style="margin:0 0 16px;padding-left:24px">
          <li style="margin-bottom:6px"><strong>課税口座</strong>（一括投資・課税積立）から先に取崩し</li>
          <li style="margin-bottom:6px"><strong>NISA口座</strong>は最後まで温存（非課税枠を長く活かす）</li>
          <li style="margin-bottom:6px">同じ優先順位内では、ご主人/奥様問わず<strong>残高比例で配分</strong></li>
        </ol>

        <h3 style="font-size:14px;font-weight:700;color:#dc2626;border-left:4px solid #dc2626;padding-left:10px;margin:24px 0 12px">▍ 譲渡益課税の計算</h3>
        <div style="background:#fef7ed;border:1px solid #fcd34d;border-radius:6px;padding:12px;margin-bottom:16px">
          <div style="font-weight:700;margin-bottom:8px">課税口座の場合（NISAは非課税で計算スキップ）</div>
          <div style="font-family:'Cascadia Code',Consolas,monospace;font-size:11px;background:#fff;border:1px solid #e2e8f0;border-radius:4px;padding:10px;margin-bottom:8px">
            含み益率 = max(0, (現在評価額 − 取得原価) / 現在評価額)<br>
            税率 = 含み益率 × 20.315%<br>
            <small style="color:#475569">※20.315% = 所得税15% + 住民税5% + 復興特別所得税0.315%</small>
          </div>
          <div style="font-size:11px;color:#475569">取得原価は「取得価格累計（basis）」が入力されていればそれを使用、なければ現在評価額で代用（含み益0で計算）</div>
        </div>

        <h3 style="font-size:14px;font-weight:700;color:#dc2626;border-left:4px solid #dc2626;padding-left:10px;margin:24px 0 12px">▍ 取崩し額の計算フロー</h3>
        <div style="background:#eff6ff;border:1px solid #93c5fd;border-radius:6px;padding:12px;margin-bottom:16px">
          <div style="margin-bottom:8px"><strong>① 不足額（shortfall）の計算</strong></div>
          <div style="font-family:'Cascadia Code',Consolas,monospace;font-size:11px;background:#fff;border:1px solid #e2e8f0;border-radius:4px;padding:8px;margin-bottom:12px">
            shortfall = 当年支出 − 当年収入 − 前年預貯金残高
          </div>

          <div style="margin-bottom:8px"><strong>② 取崩し総額（gross）の算出（税込み逆算）</strong></div>
          <div style="font-family:'Cascadia Code',Consolas,monospace;font-size:11px;background:#fff;border:1px solid #e2e8f0;border-radius:4px;padding:8px;margin-bottom:12px">
            net = take × (1 − 税率)<br>
            合計net = shortfall を満たすには：<br>
            ratio = shortfall / Σ(評価額 × (1 − 税率))<br>
            各証券からの取崩し額 = 評価額 × ratio
          </div>

          <div style="margin-bottom:8px"><strong>③ 結果</strong></div>
          <div style="font-family:'Cascadia Code',Consolas,monospace;font-size:11px;background:#fff;border:1px solid #e2e8f0;border-radius:4px;padding:8px">
            CF表上の収入「自動資産取崩し」 = gross（取崩し総額）<br>
            CF表上の支出「譲渡益課税」 = gross × 税率<br>
            預貯金残高への補填額 = gross − 税額（= 当初の不足額）
          </div>
        </div>

        <h3 style="font-size:14px;font-weight:700;color:#dc2626;border-left:4px solid #dc2626;padding-left:10px;margin:24px 0 12px">▍ 取崩し後の残高への影響</h3>
        <p style="margin:0 0 12px">取崩した有価証券は、翌年以降も<strong>取崩し分の複利成長を失った状態</strong>で表示されます。</p>
        <div style="background:#f0f9ff;border:1px solid #7dd3fc;border-radius:6px;padding:12px;margin-bottom:16px;font-size:12px">
          <strong>計算式:</strong><br>
          <span style="font-family:'Cascadia Code',Consolas,monospace;font-size:11px">
          年N時点の残高 = 元のFV − Σ(取崩し額 × (1 + 利回り)^(N − 取崩し年))
          </span>
        </div>

        <h3 style="font-size:14px;font-weight:700;color:#dc2626;border-left:4px solid #dc2626;padding-left:10px;margin:24px 0 12px">▍ 計算例</h3>
        <div style="background:#fff;border:1px solid #e2e8f0;border-radius:6px;padding:12px;margin-bottom:16px;font-size:12px">
          <p style="margin:0 0 8px"><strong>シナリオ:</strong> 課税口座 評価額 2,040万 / 取得原価 1,600万 / 不足額 100万</p>
          <ol style="margin:8px 0;padding-left:20px">
            <li>含み益率 = (2,040 − 1,600) / 2,040 = <strong>21.6%</strong></li>
            <li>税率 = 21.6% × 20.315% = <strong>4.4%</strong></li>
            <li>取崩し額 = 100 / (1 − 0.044) = <strong>104.6万円</strong></li>
            <li>税額 = 104.6 × 4.4% = <strong>4.6万円</strong></li>
            <li>手取り = 104.6 − 4.6 = <strong>100万円</strong> ✓ 不足額をカバー</li>
            <li>取崩し後の残高 = 2,040 − 104.6 = <strong>1,935.4万円</strong></li>
          </ol>
        </div>

        <h3 style="font-size:14px;font-weight:700;color:#dc2626;border-left:4px solid #dc2626;padding-left:10px;margin:24px 0 12px">▍ 注意事項</h3>
        <ul style="margin:0;padding-left:24px">
          <li style="margin-bottom:6px">課税口座の<strong>取得原価（basis）が未入力</strong>の場合、現在評価額を取得原価として近似します（=含み益0 = 税金0で計算されます）。実態と乖離する可能性があります。</li>
          <li style="margin-bottom:6px">解約年齢（redeemAge）に達した有価証券は自動取崩しの対象外。その年に通常解約処理されます。</li>
          <li style="margin-bottom:6px">有価証券の評価額が不足を満たせない場合は、預貯金がマイナスのまま残ります（借入が必要）。</li>
          <li style="margin-bottom:6px">本機能はあくまでシミュレーション。実際の運用では証券担保ローンや部分取崩しなど多様な選択肢があります。</li>
        </ul>

      </div>
    </div>
  `;
  modal.addEventListener('click',e=>{if(e.target===modal)modal.remove();});
  document.body.appendChild(modal);
}
window.showAutoLiqHelp = showAutoLiqHelp;

function toggleCfSummaryDetail(){
  const box=document.getElementById('cf-summary-detail');
  const btn=document.getElementById('cf-summary-toggle');
  if(!box||!btn) return;
  const hidden=box.style.display==='none';
  if(hidden){
    box.style.display='';
    btn.textContent='▾ 詳細を隠す';
    try{localStorage.setItem('cf_summary_collapsed','0')}catch(e){}
  }else{
    box.style.display='none';
    btn.textContent='▸ 詳細を表示';
    try{localStorage.setItem('cf_summary_collapsed','1')}catch(e){}
  }
}

// 万が一CF表の詳細ボックス折りたたみトグル
// 万が一：必要保障額のカードを隠す／表示する（画面だけ。CF表の根拠の色枠も一緒に隠す）
function toggleMgNeed(){
  const box=document.getElementById('mg-need-wrap');
  const btn=document.getElementById('mg-need-toggle');
  if(!box||!btn) return;
  const hide=box.style.display!=='none';
  box.style.display=hide?'none':'';
  btn.textContent=hide?'▸ 必要保障額を表示':'▾ 必要保障額を隠す';
  document.body.classList.toggle('mg-need-hide', hide);
  try{localStorage.setItem('mg_need_collapsed',hide?'1':'0')}catch(e){}
}
function toggleMgSummaryDetail(){
  const box=document.getElementById('mg-summary-detail');
  const btn=document.getElementById('mg-summary-toggle');
  if(!box||!btn) return;
  const hidden=box.style.display==='none';
  if(hidden){
    box.style.display='';
    btn.textContent='▾ 詳細を隠す';
    try{localStorage.setItem('mg_summary_collapsed','0')}catch(e){}
  }else{
    box.style.display='none';
    btn.textContent='▸ 詳細を表示';
    try{localStorage.setItem('mg_summary_collapsed','1')}catch(e){}
  }
}

// CF表の先頭年ヘッダーをクリック編集で変更
function setCfStartYearFromCell(th){
  const raw=String(th.textContent||'').trim();
  const y=parseInt(raw.replace(/[^\d]/g,''));
  const cur=getCfStartYear();
  if(isNaN(y) || y<1900 || y>2200){
    // 無効値は元に戻す
    th.textContent=cur;
    return;
  }
  if(y===cur){
    th.textContent=y;
    return;
  }
  _cfStartYear=y;
  pushUndoSnap();
  scheduleAutoSave();
  // 現在表示中のCF表を即座に再描画（通常・万が一の両方に対応）
  // live() は遅延なのでここでは直接呼ぶ
  const isQATab=!!window._mgQA_activeTabId;
  const isMg=isQATab || ((typeof rTab!=='undefined')&&(rTab==='mg-h'||rTab==='mg-w'));
  if(isQATab && typeof mgQA_tabs!=='undefined'){
    // 万が一Q&Aタブ: 該当タブの再計算・再描画
    const tab=mgQA_tabs.find(t=>t.id===window._mgQA_activeTabId);
    if(tab && typeof mgQA_calcAndRender==='function'){
      mgQA_calcAndRender(tab, true);
    } else if(typeof renderContingency==='function'){
      renderContingency();
    }
  } else if(isMg && typeof renderContingency==='function'){
    renderContingency();
  } else if(typeof render==='function'){
    render();
  }
  if(typeof live==='function') live();
}

// カスタム行操作
function addCustomRow(type){
  _cfCustomId++;
  // Q&A万が一タブがアクティブな場合も MG 文脈として扱う
  const isMG=(rTab==='mg-h'||rTab==='mg-w')||!!window._mgQA_activeTabId;
  const prefix=isMG?'m':'c';
  const id=type==='inc'?prefix+'inc_'+_cfCustomId:prefix+'exp_'+_cfCustomId;
  const target=isMG?mgCustomRows:cfCustomRows;
  target.push({id:id,type:type,label:type==='inc'?'カスタム収入':'カスタム支出'});
  pushUndoSnap();
  if(isMG){
    if(window._mgQA_activeTabId && typeof mgQA_tabs!=='undefined'){
      const tab=mgQA_tabs.find(t=>t.id===window._mgQA_activeTabId);
      if(tab && typeof mgQA_calcAndRender==='function'){mgQA_calcAndRender(tab,true);return;}
    }
    renderContingency();
  } else render();
}
function customLabelEdit(td){
  const id=td.dataset.customId;
  const row=cfCustomRows.find(r=>r.id===id)||mgCustomRows.find(r=>r.id===id);
  if(!row)return;
  const txt=td.textContent.trim();
  row.label=txt||(row.type==='inc'?'カスタム収入':'カスタム支出');
  pushUndoSnap();
  scheduleAutoSave();
}
function deleteCustomRow(id){
  if(!confirm('この行を削除しますか？'))return;
  const inMg=mgCustomRows.some(r=>r.id===id);
  if(inMg){mgCustomRows=mgCustomRows.filter(r=>r.id!==id);delete mgOverrides[id];if(typeof mgQA_stashOverrides==='function')mgQA_stashOverrides();}
  else{cfCustomRows=cfCustomRows.filter(r=>r.id!==id);delete cfOverrides[id];}
  pushUndoSnap();
  // Q&A万が一タブがアクティブなら該当タブを再計算
  if(window._mgQA_activeTabId && typeof mgQA_tabs!=='undefined'){
    const tab=mgQA_tabs.find(t=>t.id===window._mgQA_activeTabId);
    if(tab && typeof mgQA_calcAndRender==='function'){mgQA_calcAndRender(tab,true);return;}
  }
  if(rTab==='mg-h'||rTab==='mg-w')renderContingency();else render();
}

function _getInputHash(){
  let s='';
  document.querySelectorAll('input,select').forEach(el=>{
    if(!el.id)return;
    // チェックボックスは .value が常に "on" なので .checked を見る必要がある
    // （これを見ないと「自動調整なし」等のトグルでCF表が再計算されない）
    const v = el.type==='checkbox' ? (el.checked?'1':'0') : el.value;
    s += el.id + '=' + v + '|';
  });
  // ★ トグルボタンのON状態もハッシュに含める。
  //   これが無いと「自由入力⇄割合」等のモード切替ボタンを押しただけでは
  //   「入力が変わっていない」と判定され、再計算がスキップされていた
  //   （実例: 生活費の段階で「割合」に切り替えてもCF表が反応しない）
  document.querySelectorAll('.btn-tog.on,.tc.on').forEach(el=>{
    if(el.id)s+=el.id+'=on|';
  });
  return s;
}
