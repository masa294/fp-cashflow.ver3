import React, { useState, useEffect } from 'react';
import educationCostsData from './education_costs.json';

// ============================================
// 税金・社会保険計算ロジック
// ============================================

const calculateTax = (income) => {
  let deduction = 0;
  if (income <= 1625000) deduction = 550000;
  else if (income <= 1800000) deduction = income * 0.4 - 100000;
  else if (income <= 3600000) deduction = income * 0.3 + 80000;
  else if (income <= 6600000) deduction = income * 0.2 + 440000;
  else if (income <= 8500000) deduction = income * 0.1 + 1100000;
  else deduction = 1950000;
  
  const earnedIncome = Math.max(0, income - deduction);
  let basicDeduction = 480000;
  if (earnedIncome > 25000000) basicDeduction = 0;
  else if (earnedIncome > 24500000) basicDeduction = 160000;
  else if (earnedIncome > 24000000) basicDeduction = 320000;
  
  const taxableIncome = Math.max(0, earnedIncome - basicDeduction);
  let incomeTax = 0;
  if (taxableIncome <= 1950000) incomeTax = taxableIncome * 0.05;
  else if (taxableIncome <= 3300000) incomeTax = taxableIncome * 0.1 - 97500;
  else if (taxableIncome <= 6950000) incomeTax = taxableIncome * 0.2 - 427500;
  else if (taxableIncome <= 9000000) incomeTax = taxableIncome * 0.23 - 636000;
  else if (taxableIncome <= 18000000) incomeTax = taxableIncome * 0.33 - 1536000;
  else if (taxableIncome <= 40000000) incomeTax = taxableIncome * 0.40 - 2796000;
  else incomeTax = taxableIncome * 0.45 - 4796000;
  
  incomeTax = Math.floor(incomeTax * 1.021);
  const residenceTax = Math.floor(Math.max(0, earnedIncome - 430000) * 0.1 + 5000);
  
  return { incomeTax: Math.max(0, incomeTax), residenceTax: Math.max(0, residenceTax), earnedIncome };
};

const calculateSocialInsurance = (income) => {
  const health = Math.floor(income * 0.05);
  const pension = Math.floor(Math.min(income, 7800000) * 0.0915);
  const employment = Math.floor(income * 0.006);
  return { total: health + pension + employment };
};

const calculateSpouseDeduction = (mainIncome, spouseIncome) => {
  let spouseDed = spouseIncome <= 1625000 ? 550000 : spouseIncome <= 1800000 ? spouseIncome * 0.4 - 100000 : spouseIncome * 0.3 + 80000;
  const spouseEarned = Math.max(0, spouseIncome - spouseDed);
  const mainEarned = calculateTax(mainIncome).earnedIncome;
  if (mainEarned > 10000000) return 0;
  if (spouseEarned <= 480000) return mainEarned <= 9000000 ? 380000 : mainEarned <= 9500000 ? 260000 : 130000;
  if (spouseEarned <= 950000) return mainEarned <= 9000000 ? 380000 : mainEarned <= 9500000 ? 260000 : 130000;
  return 0;
};

const calculateAnnualNetIncome = (selfIncome, spouseIncome) => {
  const mainTax = calculateTax(selfIncome);
  const mainSI = calculateSocialInsurance(selfIncome);
  let spouseTax = { incomeTax: 0, residenceTax: 0 }, spouseSI = { total: 0 };
  if (spouseIncome > 0) {
    spouseTax = calculateTax(spouseIncome);
    spouseSI = calculateSocialInsurance(spouseIncome);
  }
  const spouseDed = calculateSpouseDeduction(selfIncome, spouseIncome);
  const taxReduction = Math.floor(spouseDed * 0.15);
  const totalTax = Math.max(0, mainTax.incomeTax + spouseTax.incomeTax - taxReduction) + mainTax.residenceTax + spouseTax.residenceTax;
  return selfIncome + spouseIncome - totalTax - mainSI.total - spouseSI.total;
};

// ============================================
// 教育費計算ロジック
// ============================================

const getStageFromAge = (age) => {
  const { stageMapping } = educationCostsData;
  for (const [stage, info] of Object.entries(stageMapping)) {
    if (age >= info.minAge && age <= info.maxAge) return stage;
  }
  return null;
};

const getChildEducationCostAtYear = (childAge, scenario, yearOffset, eduInflation) => {
  const stage = getStageFromAge(childAge + yearOffset);
  if (!stage) return 0;
  return Math.floor(educationCostsData.scenarios[scenario].costs[stage] * Math.pow(1 + eduInflation, yearOffset));
};

const getTotalEducationCostAtYear = (children, yearOffset, eduInflation) => {
  return children.reduce((t, c) => t + getChildEducationCostAtYear(c.age, c.scenario, yearOffset, eduInflation), 0);
};

const calculateEducationByStage = (children, years, eduInflation) => {
  const stageLabels = { preschool: '幼稚園', elementary: '小学校', juniorHigh: '中学校', highSchool: '高校', university: '大学' };
  const stageTotals = { preschool: 0, elementary: 0, juniorHigh: 0, highSchool: 0, university: 0 };
  
  for (const child of children) {
    for (let y = 0; y < years; y++) {
      const stage = getStageFromAge(child.age + y);
      if (stage && stageTotals.hasOwnProperty(stage)) {
        stageTotals[stage] += getChildEducationCostAtYear(child.age, child.scenario, y, eduInflation);
      }
    }
  }
  
  return Object.entries(stageTotals)
    .filter(([_, cost]) => cost > 0)
    .map(([stage, cost]) => ({ stage, label: stageLabels[stage], cost }));
};

const calculateChildEducationTotals = (children, years, eduInflation) => {
  return children.map(child => {
    let total = 0;
    const byStage = {};
    for (let y = 0; y < years; y++) {
      const cost = getChildEducationCostAtYear(child.age, child.scenario, y, eduInflation);
      const stage = getStageFromAge(child.age + y);
      if (stage) byStage[stage] = (byStage[stage] || 0) + cost;
      total += cost;
    }
    return { ...child, totalCost: total, byStage };
  });
};

// ============================================
// ★ ピーク計算関数
// ============================================

const calculatePeaks = (rows) => {
  let eduPeakYear = rows[0]?.year || 0;
  let eduPeakAmount = 0;
  let balancePeakYear = rows[0]?.year || 0;
  let balancePeakAmount = rows[0]?.endBalance || 0;
  
  for (const row of rows) {
    if (row.educationCost > eduPeakAmount) {
      eduPeakAmount = row.educationCost;
      eduPeakYear = row.year;
    }
    if (row.endBalance < balancePeakAmount) {
      balancePeakAmount = row.endBalance;
      balancePeakYear = row.year;
    }
  }
  
  return {
    educationPeak: { year: eduPeakYear, amount: eduPeakAmount },
    balancePeak: { year: balancePeakYear, amount: balancePeakAmount, isDeficit: balancePeakAmount < 0 }
  };
};

// ============================================
// ★ リスク判定関数
// ============================================

const calculateRiskStatus = (rows, firstYearLivingCost) => {
  const hasDeficit = rows.some(r => r.endBalance < 0);
  if (hasDeficit) {
    return {
      status: 'danger',
      icon: '❌',
      label: '危険',
      color: '#f87171',
      bgColor: 'rgba(248, 113, 113, 0.15)',
      borderColor: 'rgba(248, 113, 113, 0.5)',
      message: '将来の資金不足が見込まれます。対策が必要です'
    };
  }
  
  const minBalance = Math.min(...rows.map(r => r.endBalance));
  const threshold = firstYearLivingCost * 0.5;
  
  if (minBalance < threshold) {
    return {
      status: 'warning',
      icon: '⚠️',
      label: '注意',
      color: '#fbbf24',
      bgColor: 'rgba(251, 191, 36, 0.15)',
      borderColor: 'rgba(251, 191, 36, 0.5)',
      message: '資金不足は見込まれませんが、余裕資金は大きくありません'
    };
  }
  
  return {
    status: 'safe',
    icon: '✅',
    label: '安全',
    color: '#34d399',
    bgColor: 'rgba(52, 211, 153, 0.15)',
    borderColor: 'rgba(52, 211, 153, 0.5)',
    message: '教育費ピークを含めても、現時点の前提では資金不足は見込まれません'
  };
};

// ============================================
// キャッシュフロー計算（メイン）
// ============================================

const calculateCashFlow = (household) => {
  const { startYear, years, initialSavings, assumptions, income, expensesMonthly, children } = household;
  const annualNet = calculateAnnualNetIncome(income.self, income.spouse);
  const monthlyLiving = expensesMonthly.fixed + expensesMonthly.variable + expensesMonthly.special;
  const firstYearLivingCost = monthlyLiving * 12;
  
  const rows = [];
  let balance = initialSavings;
  
  for (let y = 0; y < years; y++) {
    const year = startYear + y;
    const netIncome = Math.floor(annualNet * Math.pow(1 + assumptions.inflation, y));
    const livingCost = Math.floor(monthlyLiving * 12 * Math.pow(1 + assumptions.inflation, y));
    const eduCost = getTotalEducationCostAtYear(children, y, assumptions.educationInflation);
    const surplus = netIncome - livingCost - eduCost;
    balance += surplus;
    
    rows.push({ year, netIncome, livingCost, educationCost: eduCost, surplus, endBalance: balance, isDeficit: balance < 0 });
  }
  
  const peaks = calculatePeaks(rows);
  const riskStatus = calculateRiskStatus(rows, firstYearLivingCost);
  const totalEdu = rows.reduce((s, r) => s + r.educationCost, 0);
  const educationByStage = calculateEducationByStage(children, years, assumptions.educationInflation);
  
  const maxDeficit = peaks.balancePeak.isDeficit ? Math.abs(peaks.balancePeak.amount) : 0;
  const currentYear = new Date().getFullYear();
  const monthsUntilPeak = Math.max(1, (peaks.balancePeak.year - currentYear) * 12);
  const requiredMonthlySaving = maxDeficit > 0 ? Math.ceil(maxDeficit / monthsUntilPeak) : 0;
  
  return {
    rows,
    summary: {
      grossIncome: income.self + income.spouse,
      annualNetIncome: annualNet,
      monthlyNetIncome: Math.floor(annualNet / 12),
      monthlyLivingCost: monthlyLiving,
      totalEducationCost: totalEdu,
      finalBalance: balance,
      requiredMonthlySaving,
      peaks,
      riskStatus,
      educationByStage
    }
  };
};

// ============================================
// ユーティリティ
// ============================================

const formatCurrency = (n) => new Intl.NumberFormat('ja-JP').format(Math.floor(n));
const formatMan = (n) => {
  const man = n / 10000;
  if (Math.abs(man) >= 100) return `${Math.round(man)}万`;
  return `${man.toFixed(1)}万`;
};
const formatShort = (n) => {
  if (n < 0) return '-' + formatShort(Math.abs(n));
  if (n >= 100000000) return `${(n/100000000).toFixed(1)}億`;
  if (n >= 10000) return `${Math.floor(n/10000)}万`;
  return formatCurrency(n);
};
const genId = () => Math.random().toString(36).substr(2, 9);
const STORAGE_KEY = 'fp-cashflow-household-v3';

// ============================================
// メインコンポーネント
// ============================================

export default function App() {
  const currentYear = new Date().getFullYear();
  const initial = {
    householdName: '',
    startYear: currentYear,
    years: 30,
    initialSavings: 0,
    assumptions: { inflation: 0, educationInflation: 0, returnRate: 0 },
    income: { self: 0, spouse: 0 },
    expensesMonthly: { fixed: 0, variable: 0, special: 0 },
    children: []
  };
  
  const [household, setHousehold] = useState(initial);
  const [step, setStep] = useState(1);
  const [result, setResult] = useState(null);
  const [eduDetails, setEduDetails] = useState([]);
  
  useEffect(() => {
    const saved = localStorage.getItem(STORAGE_KEY);
    if (saved) try { setHousehold({ ...initial, ...JSON.parse(saved) }); } catch {}
  }, []);
  
  useEffect(() => { localStorage.setItem(STORAGE_KEY, JSON.stringify(household)); }, [household]);
  
  const update = (path, val) => {
    setHousehold(prev => {
      const keys = path.split('.'), newState = { ...prev };
      let cur = newState;
      for (let i = 0; i < keys.length - 1; i++) { cur[keys[i]] = { ...cur[keys[i]] }; cur = cur[keys[i]]; }
      cur[keys[keys.length - 1]] = val;
      return newState;
    });
  };
  
  const numInput = (path, val) => {
    const num = val.replace(/[^0-9]/g, '');
    update(path, num === '' ? 0 : parseInt(num, 10));
  };
  
  const percentInput = (path, val) => {
    const num = val.replace(/[^0-9.]/g, '');
    update(path, num === '' ? 0 : parseFloat(num) / 100);
  };
  
  const addChild = () => setHousehold(p => ({ ...p, children: [...p.children, { id: genId(), name: `子ども${p.children.length + 1}`, age: 0, scenario: 'A' }] }));
  const removeChild = (id) => setHousehold(p => ({ ...p, children: p.children.filter(c => c.id !== id) }));
  const updateChild = (id, field, val) => setHousehold(p => ({ ...p, children: p.children.map(c => c.id === id ? { ...c, [field]: val } : c) }));
  
  const calculate = () => {
    setResult(calculateCashFlow(household));
    setEduDetails(calculateChildEducationTotals(household.children, household.years, household.assumptions.educationInflation));
    setStep(3);
  };
  
  const reset = () => { if (window.confirm('リセットしますか？')) { setHousehold(initial); setResult(null); setStep(1); localStorage.removeItem(STORAGE_KEY); } };

  const s = {
    container: { minHeight: '100vh', background: 'linear-gradient(165deg, #0f1419 0%, #1a2332 50%, #0d1117 100%)', fontFamily: '"Noto Sans JP", sans-serif', color: '#e8eaed', padding: '24px 16px' },
    card: { background: 'rgba(22, 27, 34, 0.9)', borderRadius: '14px', padding: '20px', marginBottom: '12px', border: '1px solid rgba(48, 54, 61, 0.8)' },
    label: { display: 'block', fontSize: '12px', fontWeight: '600', color: '#8b949e', marginBottom: '8px' },
    input: { width: '100%', padding: '12px 16px', fontSize: '16px', fontWeight: '500', background: 'rgba(13, 17, 23, 0.8)', border: '2px solid rgba(48, 54, 61, 0.8)', borderRadius: '10px', color: '#e8eaed', outline: 'none', boxSizing: 'border-box' },
    btn: { width: '100%', padding: '16px', fontSize: '15px', fontWeight: '700', background: 'linear-gradient(135deg, #fbbf24 0%, #f59e0b 100%)', border: 'none', borderRadius: '12px', color: '#0d1117', cursor: 'pointer' },
    btn2: { width: '100%', padding: '14px', fontSize: '14px', fontWeight: '600', background: 'transparent', border: '2px solid rgba(48, 54, 61, 0.8)', borderRadius: '10px', color: '#8b949e', cursor: 'pointer' },
    title: { fontSize: '12px', fontWeight: '700', color: '#fbbf24', marginBottom: '14px', letterSpacing: '0.08em', textTransform: 'uppercase' }
  };

  return (
    <div style={s.container}>
      <div style={{ maxWidth: '800px', margin: '0 auto' }}>
        <header className="no-print" style={{ textAlign: 'center', marginBottom: '28px' }}>
          <div style={{ width: '40px', height: '40px', borderRadius: '10px', background: 'linear-gradient(135deg, #fbbf24, #f59e0b)', display: 'inline-flex', alignItems: 'center', justifyContent: 'center', fontSize: '20px', marginBottom: '10px' }}>📊</div>
          <h1 style={{ fontSize: '20px', fontWeight: '700', margin: '0 0 4px 0' }}>教育費キャッシュフロー</h1>
          <p style={{ fontSize: '12px', color: '#8b949e', margin: 0 }}>FPレポート風シミュレーション</p>
        </header>

        {step < 3 && (
          <div className="no-print" style={{ display: 'flex', justifyContent: 'center', gap: '8px', marginBottom: '20px' }}>
            {[1, 2].map(n => <div key={n} style={{ width: '36px', height: '4px', borderRadius: '2px', background: step >= n ? 'linear-gradient(90deg, #fbbf24, #f59e0b)' : 'rgba(48, 54, 61, 0.8)' }} />)}
          </div>
        )}

        {step === 1 && (
          <div>
            <div style={s.card}>
              <p style={s.title}>世帯情報</p>
              <div style={{ marginBottom: '14px' }}>
                <label style={s.label}>世帯名（任意）</label>
                <input type="text" value={household.householdName} onChange={e => update('householdName', e.target.value)} placeholder="山田家" style={s.input} />
              </div>
              <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: '10px', marginBottom: '14px' }}>
                <div><label style={s.label}>推計開始年</label><input type="number" value={household.startYear} onChange={e => update('startYear', parseInt(e.target.value) || currentYear)} style={s.input} /></div>
                <div><label style={s.label}>推計年数</label><input type="number" value={household.years} onChange={e => update('years', parseInt(e.target.value) || 30)} style={s.input} /></div>
              </div>
              <div><label style={s.label}>初期貯蓄残高（円）</label><input type="text" inputMode="numeric" value={household.initialSavings > 0 ? formatCurrency(household.initialSavings) : ''} onChange={e => numInput('initialSavings', e.target.value)} placeholder="0" style={s.input} /></div>
            </div>
            
            <div style={s.card}>
              <p style={s.title}>前提条件（任意）</p>
              <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr 1fr', gap: '10px' }}>
                <div><label style={s.label}>物価上昇率（%）</label><input type="text" inputMode="decimal" value={household.assumptions.inflation > 0 ? (household.assumptions.inflation * 100).toFixed(1) : ''} onChange={e => percentInput('assumptions.inflation', e.target.value)} placeholder="0" style={s.input} /></div>
                <div><label style={s.label}>教育費上昇率（%）</label><input type="text" inputMode="decimal" value={household.assumptions.educationInflation > 0 ? (household.assumptions.educationInflation * 100).toFixed(1) : ''} onChange={e => percentInput('assumptions.educationInflation', e.target.value)} placeholder="0" style={s.input} /></div>
                <div><label style={s.label}>運用利回り（%）</label><input type="text" inputMode="decimal" value={household.assumptions.returnRate > 0 ? (household.assumptions.returnRate * 100).toFixed(1) : ''} onChange={e => percentInput('assumptions.returnRate', e.target.value)} placeholder="0" style={s.input} /></div>
              </div>
            </div>

            <div style={s.card}>
              <p style={s.title}>収入（年収・税込）</p>
              <div style={{ marginBottom: '14px' }}><label style={s.label}>本人年収</label><input type="text" inputMode="numeric" value={household.income.self > 0 ? formatCurrency(household.income.self) : ''} onChange={e => numInput('income.self', e.target.value)} placeholder="5,000,000" style={s.input} /></div>
              <div><label style={s.label}>配偶者年収（0可）</label><input type="text" inputMode="numeric" value={household.income.spouse > 0 ? formatCurrency(household.income.spouse) : ''} onChange={e => numInput('income.spouse', e.target.value)} placeholder="0" style={s.input} /></div>
            </div>

            <div style={s.card}>
              <p style={s.title}>支出（月額）</p>
              <div style={{ marginBottom: '14px' }}><label style={s.label}>固定費（住居・保険・通信等）</label><input type="text" inputMode="numeric" value={household.expensesMonthly.fixed > 0 ? formatCurrency(household.expensesMonthly.fixed) : ''} onChange={e => numInput('expensesMonthly.fixed', e.target.value)} placeholder="150,000" style={s.input} /></div>
              <div style={{ marginBottom: '14px' }}><label style={s.label}>変動費（食費・日用品等）</label><input type="text" inputMode="numeric" value={household.expensesMonthly.variable > 0 ? formatCurrency(household.expensesMonthly.variable) : ''} onChange={e => numInput('expensesMonthly.variable', e.target.value)} placeholder="100,000" style={s.input} /></div>
              <div><label style={s.label}>特別費（月額換算・旅行等）</label><input type="text" inputMode="numeric" value={household.expensesMonthly.special > 0 ? formatCurrency(household.expensesMonthly.special) : ''} onChange={e => numInput('expensesMonthly.special', e.target.value)} placeholder="20,000" style={s.input} /></div>
            </div>

            <button onClick={() => setStep(2)} disabled={household.income.self === 0} style={{ ...s.btn, opacity: household.income.self === 0 ? 0.5 : 1 }}>教育費設定へ →</button>
          </div>
        )}

        {step === 2 && (
          <div>
            <div style={s.card}>
              <p style={s.title}>子ども情報</p>
              {household.children.length === 0 ? (
                <p style={{ color: '#6e7681', fontSize: '14px', textAlign: 'center', padding: '16px 0' }}>子どもを追加してください</p>
              ) : (
                household.children.map((c, i) => (
                  <div key={c.id} style={{ padding: '14px', background: 'rgba(13, 17, 23, 0.6)', borderRadius: '10px', marginBottom: '10px', border: '1px solid rgba(48, 54, 61, 0.5)' }}>
                    <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: '10px' }}>
                      <span style={{ fontSize: '13px', fontWeight: '600', color: '#fbbf24' }}>{c.name || `子ども${i + 1}`}</span>
                      <button onClick={() => removeChild(c.id)} style={{ padding: '4px 10px', fontSize: '11px', background: 'rgba(248, 113, 113, 0.2)', border: '1px solid rgba(248, 113, 113, 0.3)', borderRadius: '6px', color: '#f87171', cursor: 'pointer' }}>削除</button>
                    </div>
                    <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: '10px', marginBottom: '10px' }}>
                      <div><label style={s.label}>名前</label><input type="text" value={c.name} onChange={e => updateChild(c.id, 'name', e.target.value)} placeholder="太郎" style={{ ...s.input, padding: '10px 12px', fontSize: '14px' }} /></div>
                      <div><label style={s.label}>現在の年齢</label><input type="number" value={c.age} onChange={e => updateChild(c.id, 'age', parseInt(e.target.value) || 0)} min="0" max="22" style={{ ...s.input, padding: '10px 12px', fontSize: '14px' }} /></div>
                    </div>
                    <div>
                      <label style={s.label}>教育シナリオ</label>
                      <div style={{ display: 'flex', gap: '6px' }}>
                        {['A', 'B', 'C'].map(sc => (
                          <button key={sc} onClick={() => updateChild(c.id, 'scenario', sc)} style={{ flex: 1, padding: '10px 6px', fontSize: '12px', fontWeight: '600', background: c.scenario === sc ? 'linear-gradient(135deg, #fbbf24, #f59e0b)' : 'rgba(13, 17, 23, 0.8)', border: `2px solid ${c.scenario === sc ? '#fbbf24' : 'rgba(48, 54, 61, 0.8)'}`, borderRadius: '8px', color: c.scenario === sc ? '#0d1117' : '#8b949e', cursor: 'pointer' }}>{educationCostsData.scenarios[sc].name}</button>
                        ))}
                      </div>
                    </div>
                  </div>
                ))
              )}
              <button onClick={addChild} style={{ ...s.btn2, marginTop: '6px' }}>＋ 子どもを追加</button>
            </div>
            <div style={{ display: 'flex', gap: '10px' }}>
              <button onClick={() => setStep(1)} style={{ ...s.btn2, flex: 1 }}>← 戻る</button>
              <button onClick={calculate} style={{ ...s.btn, flex: 2 }}>試算する</button>
            </div>
          </div>
        )}

        {step === 3 && result && (
          <div className="print-container">
            <div className="print-only print-header">
              <h1>家計キャッシュフローレポート</h1>
              <p>{household.householdName || '世帯'} ｜ {new Date().toLocaleDateString('ja-JP')}作成</p>
            </div>

            <div className="page-1">
              {/* ① 総合判定カード */}
              <div style={{ background: result.summary.riskStatus.bgColor, borderRadius: '14px', padding: '20px', marginBottom: '12px', border: `2px solid ${result.summary.riskStatus.borderColor}`, textAlign: 'center' }} className="print-card print-verdict">
                <div style={{ fontSize: '40px', lineHeight: 1, marginBottom: '6px' }}>{result.summary.riskStatus.icon}</div>
                <div style={{ fontSize: '22px', fontWeight: '800', color: result.summary.riskStatus.color, marginBottom: '6px' }}>{result.summary.riskStatus.label}</div>
                <div style={{ fontSize: '13px', color: '#8b949e', lineHeight: 1.4 }}>{result.summary.riskStatus.message}</div>
              </div>

              {/* ② KPIサマリー */}
              <div style={{ display: 'grid', gridTemplateColumns: 'repeat(4, 1fr)', gap: '8px', marginBottom: '12px' }} className="print-kpi-grid">
                <div style={{ background: 'rgba(13, 17, 23, 0.7)', borderRadius: '10px', padding: '12px', textAlign: 'center' }} className="print-kpi-card">
                  <div style={{ fontSize: '10px', color: '#8b949e', marginBottom: '4px' }}>年間手取り</div>
                  <div style={{ fontSize: '18px', fontWeight: '700' }}>{formatMan(result.summary.annualNetIncome)}</div>
                </div>
                <div style={{ background: 'rgba(13, 17, 23, 0.7)', borderRadius: '10px', padding: '12px', textAlign: 'center' }} className="print-kpi-card">
                  <div style={{ fontSize: '10px', color: '#8b949e', marginBottom: '4px' }}>月間手取り</div>
                  <div style={{ fontSize: '18px', fontWeight: '700' }}>¥{formatCurrency(result.summary.monthlyNetIncome)}</div>
                </div>
                <div style={{ background: 'rgba(251, 191, 36, 0.15)', borderRadius: '10px', padding: '12px', textAlign: 'center', border: '1px solid rgba(251, 191, 36, 0.3)' }} className="print-kpi-card">
                  <div style={{ fontSize: '10px', color: '#fbbf24', marginBottom: '4px' }}>教育費総額</div>
                  <div style={{ fontSize: '18px', fontWeight: '700', color: '#fbbf24' }}>{formatMan(result.summary.totalEducationCost)}</div>
                </div>
                <div style={{ background: result.summary.requiredMonthlySaving > 0 ? 'rgba(248, 113, 113, 0.15)' : 'rgba(52, 211, 153, 0.15)', borderRadius: '10px', padding: '12px', textAlign: 'center', border: `1px solid ${result.summary.requiredMonthlySaving > 0 ? 'rgba(248, 113, 113, 0.3)' : 'rgba(52, 211, 153, 0.3)'}` }} className="print-kpi-card">
                  <div style={{ fontSize: '10px', color: result.summary.requiredMonthlySaving > 0 ? '#f87171' : '#34d399', marginBottom: '4px' }}>必要積立/月</div>
                  <div style={{ fontSize: '18px', fontWeight: '700', color: result.summary.requiredMonthlySaving > 0 ? '#f87171' : '#34d399' }}>
                    {result.summary.requiredMonthlySaving > 0 ? `¥${formatCurrency(result.summary.requiredMonthlySaving)}` : '不要'}
                  </div>
                </div>
              </div>

              {/* ③ ピーク比較 */}
              <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: '8px', marginBottom: '12px' }} className="print-peak-grid">
                <div style={{ background: 'rgba(22, 27, 34, 0.9)', borderRadius: '10px', padding: '14px', border: '1px solid rgba(48, 54, 61, 0.8)' }} className="print-card">
                  <div style={{ fontSize: '10px', color: '#8b949e', marginBottom: '8px', fontWeight: '600' }}>📚 教育費ピーク</div>
                  <div style={{ fontSize: '20px', fontWeight: '700', marginBottom: '2px' }}>{result.summary.peaks.educationPeak.year}年</div>
                  <div style={{ fontSize: '13px', color: '#fbbf24' }}>{formatMan(result.summary.peaks.educationPeak.amount)}/年</div>
                </div>
                <div style={{ background: result.summary.peaks.balancePeak.isDeficit ? 'rgba(248, 113, 113, 0.1)' : 'rgba(22, 27, 34, 0.9)', borderRadius: '10px', padding: '14px', border: `1px solid ${result.summary.peaks.balancePeak.isDeficit ? 'rgba(248, 113, 113, 0.4)' : 'rgba(48, 54, 61, 0.8)'}` }} className="print-card">
                  <div style={{ fontSize: '10px', color: '#8b949e', marginBottom: '8px', fontWeight: '600' }}>
                    {result.summary.peaks.balancePeak.isDeficit ? '⚠️ 資金不足ピーク' : '💰 資金余力が最小の年'}
                  </div>
                  <div style={{ fontSize: '20px', fontWeight: '700', marginBottom: '2px', color: result.summary.peaks.balancePeak.isDeficit ? '#f87171' : '#e8eaed' }}>{result.summary.peaks.balancePeak.year}年</div>
                  <div style={{ fontSize: '13px', color: result.summary.peaks.balancePeak.isDeficit ? '#f87171' : '#34d399' }}>
                    {result.summary.peaks.balancePeak.isDeficit ? `不足 ${formatMan(Math.abs(result.summary.peaks.balancePeak.amount))}` : `残高 ${formatMan(result.summary.peaks.balancePeak.amount)}`}
                  </div>
                </div>
              </div>

              {/* ④ 前提条件 */}
              <div style={{ background: 'rgba(13, 17, 23, 0.5)', borderRadius: '8px', padding: '10px 14px', marginBottom: '12px', fontSize: '11px', color: '#6e7681' }} className="print-assumptions">
                <span style={{ marginRight: '16px' }}>推計: {household.startYear}〜{household.startYear + household.years - 1}年（{household.years}年）</span>
                <span style={{ marginRight: '16px' }}>初期貯蓄: {formatMan(household.initialSavings)}</span>
                <span style={{ marginRight: '16px' }}>物価↑{(household.assumptions.inflation * 100).toFixed(1)}%</span>
                <span style={{ marginRight: '16px' }}>教育費↑{(household.assumptions.educationInflation * 100).toFixed(1)}%</span>
                <span>利回り{(household.assumptions.returnRate * 100).toFixed(1)}%</span>
              </div>

              {/* ⑤ 教育費内訳 */}
              {result.summary.educationByStage.length > 0 && (
                <div style={{ background: 'rgba(22, 27, 34, 0.9)', borderRadius: '10px', padding: '14px', marginBottom: '12px', border: '1px solid rgba(48, 54, 61, 0.8)' }} className="print-card">
                  <div style={{ fontSize: '10px', color: '#8b949e', marginBottom: '10px', fontWeight: '600' }}>教育費内訳（ステージ別）</div>
                  <div style={{ display: 'flex', gap: '6px', flexWrap: 'wrap' }}>
                    {result.summary.educationByStage.map(({ stage, label, cost }) => (
                      <div key={stage} style={{ background: 'rgba(251, 191, 36, 0.1)', borderRadius: '6px', padding: '8px 12px', border: '1px solid rgba(251, 191, 36, 0.2)' }}>
                        <span style={{ fontSize: '11px', color: '#8b949e' }}>{label}</span>
                        <span style={{ fontSize: '13px', fontWeight: '600', marginLeft: '8px', color: '#fbbf24' }}>{formatMan(cost)}</span>
                      </div>
                    ))}
                  </div>
                </div>
              )}

              {/* 最終残高 */}
              <div style={{ background: result.summary.finalBalance >= 0 ? 'rgba(52, 211, 153, 0.1)' : 'rgba(248, 113, 113, 0.1)', borderRadius: '10px', padding: '14px', textAlign: 'center', border: `1px solid ${result.summary.finalBalance >= 0 ? 'rgba(52, 211, 153, 0.3)' : 'rgba(248, 113, 113, 0.3)'}` }} className="print-card">
                <div style={{ fontSize: '11px', color: '#8b949e', marginBottom: '4px' }}>{household.startYear + household.years - 1}年末 最終残高</div>
                <div style={{ fontSize: '26px', fontWeight: '800', color: result.summary.finalBalance >= 0 ? '#34d399' : '#f87171' }}>{formatMan(result.summary.finalBalance)}</div>
              </div>

              <div className="page-break" />
            </div>

            <div className="page-2">
              <div style={{ ...s.card, padding: '16px' }} className="print-card print-table-card">
                <p style={{ ...s.title, marginBottom: '10px' }}>年次キャッシュフロー</p>
                <div style={{ overflowX: 'auto' }}>
                  <table style={{ width: '100%', borderCollapse: 'collapse', fontSize: '10px' }} className="print-table">
                    <thead>
                      <tr style={{ borderBottom: '2px solid rgba(48, 54, 61, 0.8)' }}>
                        <th style={{ padding: '6px 3px', textAlign: 'left', color: '#8b949e' }}>年</th>
                        <th style={{ padding: '6px 3px', textAlign: 'right', color: '#8b949e' }}>手取り</th>
                        <th style={{ padding: '6px 3px', textAlign: 'right', color: '#8b949e' }}>生活費</th>
                        <th style={{ padding: '6px 3px', textAlign: 'right', color: '#8b949e' }}>教育費</th>
                        <th style={{ padding: '6px 3px', textAlign: 'right', color: '#8b949e' }}>収支</th>
                        <th style={{ padding: '6px 3px', textAlign: 'right', color: '#8b949e' }}>残高</th>
                      </tr>
                    </thead>
                    <tbody>
                      {result.rows.map(r => (
                        <tr key={r.year} style={{ borderBottom: '1px solid rgba(48, 54, 61, 0.3)', background: r.isDeficit ? 'rgba(248, 113, 113, 0.08)' : 'transparent' }}>
                          <td style={{ padding: '4px 3px', fontWeight: '500' }}>{r.year}</td>
                          <td style={{ padding: '4px 3px', textAlign: 'right' }}>{formatShort(r.netIncome)}</td>
                          <td style={{ padding: '4px 3px', textAlign: 'right' }}>{formatShort(r.livingCost)}</td>
                          <td style={{ padding: '4px 3px', textAlign: 'right' }}>{formatShort(r.educationCost)}</td>
                          <td style={{ padding: '4px 3px', textAlign: 'right', color: r.surplus >= 0 ? '#34d399' : '#f87171' }}>{r.surplus >= 0 ? '+' : ''}{formatShort(r.surplus)}</td>
                          <td style={{ padding: '4px 3px', textAlign: 'right', fontWeight: '600', color: r.endBalance >= 0 ? '#e8eaed' : '#f87171' }}>{formatShort(r.endBalance)}</td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              </div>

              {eduDetails.length > 0 && (
                <div style={{ ...s.card, padding: '16px' }} className="print-card">
                  <p style={{ ...s.title, marginBottom: '10px' }}>教育費内訳（子ども別）</p>
                  {eduDetails.map((c, i) => (
                    <div key={c.id} style={{ padding: '10px', background: 'rgba(13, 17, 23, 0.5)', borderRadius: '8px', marginBottom: i < eduDetails.length - 1 ? '6px' : 0 }}>
                      <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: '4px' }}>
                        <span style={{ fontWeight: '600', fontSize: '12px' }}>{c.name || `子ども${i + 1}`}<span style={{ fontSize: '10px', color: '#8b949e', marginLeft: '6px' }}>({educationCostsData.scenarios[c.scenario].name})</span></span>
                        <span style={{ fontWeight: '700', color: '#fbbf24', fontSize: '13px' }}>{formatMan(c.totalCost)}</span>
                      </div>
                      <div style={{ display: 'flex', flexWrap: 'wrap', gap: '6px', fontSize: '10px', color: '#6e7681' }}>
                        {Object.entries(c.byStage).map(([stage, cost]) => <span key={stage}>{educationCostsData.stageMapping[stage]?.label}: {formatShort(cost)}</span>)}
                      </div>
                    </div>
                  ))}
                </div>
              )}

              <div style={{ padding: '12px', background: 'rgba(13, 17, 23, 0.5)', borderRadius: '8px', border: '1px solid rgba(48, 54, 61, 0.5)' }} className="print-disclaimer">
                <p style={{ fontSize: '9px', color: '#6e7681', margin: 0, lineHeight: 1.6 }}>
                  ⚠️ 本試算は目安です。税・教育費は家庭/地域/制度で変動します。教育費テーブル: {educationCostsData.status}（{educationCostsData.lastUpdated}）。詳細はFP等の専門家にご相談ください。
                </p>
              </div>
            </div>

            <div className="no-print" style={{ marginTop: '20px', display: 'flex', gap: '10px' }}>
              <button onClick={() => setStep(1)} style={{ ...s.btn2, flex: 1 }}>入力に戻る</button>
              <button onClick={() => window.print()} style={{ ...s.btn, flex: 2 }}>印刷 / PDF</button>
            </div>
            <div className="no-print" style={{ marginTop: '10px' }}>
              <button onClick={reset} style={{ ...s.btn2, color: '#f87171', borderColor: 'rgba(248, 113, 113, 0.3)' }}>リセット</button>
            </div>
          </div>
        )}

        <footer className="no-print" style={{ marginTop: '40px', textAlign: 'center', paddingBottom: '20px' }}>
          <p style={{ fontSize: '10px', color: '#484f58', margin: 0 }}>個人利用専用・ライフプラン検討用</p>
        </footer>
      </div>

      <style>{`
        @import url('https://fonts.googleapis.com/css2?family=Noto+Sans+JP:wght@400;500;600;700;800&display=swap');
        * { box-sizing: border-box; }
        input::placeholder { color: #484f58; }
        input:focus { border-color: #fbbf24; box-shadow: 0 0 0 3px rgba(251, 191, 36, 0.1); }
        .print-only { display: none !important; }
        
        @media print {
          body { background: white !important; -webkit-print-color-adjust: exact; print-color-adjust: exact; font-size: 10px; }
          .no-print { display: none !important; }
          .print-only { display: block !important; }
          .print-container { background: white !important; color: #1a1a1a !important; padding: 0 !important; max-width: 100% !important; }
          .print-header { text-align: center; margin-bottom: 10px; padding-top: 2px; }
          .print-header h1 { font-size: 14px; font-weight: 700; margin: 0 0 2px 0; color: #1a1a1a; }
          .print-header p { font-size: 9px; color: #666; margin: 0; }
          .print-card { background: #f8f9fa !important; border: 1px solid #dee2e6 !important; color: #1a1a1a !important; page-break-inside: avoid; margin-bottom: 6px !important; padding: 8px !important; border-radius: 4px !important; }
          .print-verdict { padding: 12px !important; margin-bottom: 8px !important; }
          .print-verdict div { color: #1a1a1a !important; }
          .print-kpi-grid { gap: 4px !important; margin-bottom: 6px !important; }
          .print-kpi-card { padding: 6px !important; background: #f0f0f0 !important; }
          .print-kpi-card div { color: #1a1a1a !important; font-size: 9px !important; }
          .print-kpi-card div:last-child { font-size: 12px !important; }
          .print-peak-grid { gap: 4px !important; margin-bottom: 6px !important; }
          .print-assumptions { padding: 4px 8px !important; margin-bottom: 6px !important; font-size: 8px !important; color: #555 !important; background: #f5f5f5 !important; }
          .print-table { font-size: 7px !important; }
          .print-table th, .print-table td { color: #1a1a1a !important; padding: 2px 2px !important; border-bottom: 1px solid #ddd !important; }
          .print-disclaimer { background: #f8f9fa !important; border: 1px solid #dee2e6 !important; padding: 6px !important; }
          .print-disclaimer p { color: #666 !important; font-size: 7px !important; }
          .page-break { break-after: page; page-break-after: always; height: 0; margin: 0; padding: 0; }
          @page { size: A4; margin: 8mm; }
        }
      `}</style>
    </div>
  );
}
