import { useState, useEffect, useCallback } from 'react';
import { useNavigate } from 'react-router-dom';
import { useAppStore } from '../store/useAppStore';

type Tab = 'BUY' | 'SELL';
type InputMode = 'AMOUNT' | 'QUANTITY';
type DcaPeriod = '1M' | '3M' | '6M' | '1Y';
type DcaFreq = 'DAILY' | 'WEEKLY' | 'MONTHLY';

interface PositionRow {
  ticker: string;
  companyName: string;
  quantity: number;
  avgPrice: number;
  currentPrice: number;
}

interface RiskForm {
  maxPositionRatio: number;
  stopLossPct: number;
  takeProfitPct: number;
  autoTradeOnSignal: boolean;
  autoTradeGrade: string;
}

interface DcaTrade {
  date: string;
  grade: string;
  action: 'BUY' | 'SELL' | 'HOLD';
  price: number;
  qty: number;
  tradeAmt: number;
  totalShares: number;
  pnlSoFar: number;
}

interface DcaResult {
  trades: DcaTrade[];
  buyCount: number;
  sellCount: number;
  holdCount: number;
  totalInvested: number;
  cashReceived: number;
  finalShares: number;
  finalPrice: number;
  unrealizedValue: number;
  netPnL: number;
  returnRate: number;
  periodLabel: string;
}

const DEFAULT_RISK: RiskForm = {
  maxPositionRatio: 10,
  stopLossPct: -5,
  takeProfitPct: 10,
  autoTradeOnSignal: false,
  autoTradeGrade: 'A',
};

const fmt = (n: number) => n.toLocaleString('ko-KR');

function FieldLabel({ children }: { children: React.ReactNode }) {
  return <div style={{ fontSize: 11, color: '#787B86', marginBottom: 4 }}>{children}</div>;
}

const inputStyle: React.CSSProperties = {
  width: '100%', background: '#2A2E39', border: '1px solid #363A45',
  borderRadius: 4, padding: '7px 10px', color: '#D1D4DC',
  fontSize: 13, outline: 'none', boxSizing: 'border-box',
};

const selectStyle: React.CSSProperties = {
  width: '100%', background: '#2A2E39', border: '1px solid #363A45',
  borderRadius: 4, padding: '7px 10px', color: '#D1D4DC',
  fontSize: 13, outline: 'none', cursor: 'pointer',
};

function SimSummaryItem({ label, value, color }: { label: string; value: string; color?: string }) {
  return (
    <div style={{ background: '#161A25', borderRadius: 6, padding: '8px 10px' }}>
      <div style={{ fontSize: 10, color: '#555B6E', marginBottom: 3 }}>{label}</div>
      <div style={{ fontSize: 13, fontWeight: 700, color: color ?? '#D1D4DC' }}>{value}</div>
    </div>
  );
}

function DcaResultPanel({ result }: { result: DcaResult }) {
  const pnlColor = result.netPnL >= 0 ? '#26A69A' : '#EF5350';

  const actionColor = (a: DcaTrade['action']) =>
    a === 'BUY' ? '#2962FF' : a === 'SELL' ? '#EF5350' : '#555B6E';
  const actionLabel = (a: DcaTrade['action']) =>
    a === 'BUY' ? '매수' : a === 'SELL' ? '매도' : '유지';

  return (
    <div style={{ marginTop: 16 }}>
      <div style={{ fontSize: 11, color: '#555B6E', marginBottom: 10 }}>
        📅 시뮬레이션 기간: <span style={{ color: '#787B86' }}>{result.periodLabel}</span>
        <span style={{ marginLeft: 8, color: '#363A45' }}>(과거 실제 캔들 기반)</span>
      </div>
      <div style={{ display: 'grid', gridTemplateColumns: 'repeat(4, 1fr)', gap: 6, marginBottom: 6 }}>
        <SimSummaryItem label="매수 횟수" value={`${result.buyCount}회`} color="#2962FF" />
        <SimSummaryItem label="매도 횟수" value={`${result.sellCount}회`} color="#EF5350" />
        <SimSummaryItem label="유지 횟수" value={`${result.holdCount}회`} color="#787B86" />
        <SimSummaryItem label="총 투자금" value={`${fmt(Math.round(result.totalInvested))}원`} />
      </div>
      <div style={{ display: 'grid', gridTemplateColumns: 'repeat(3, 1fr)', gap: 6, marginBottom: 12 }}>
        <SimSummaryItem label="최종 보유" value={`${result.finalShares}주`} />
        <SimSummaryItem label="미실현 평가" value={`${fmt(Math.round(result.unrealizedValue))}원`} />
        <SimSummaryItem
          label="순 손익"
          value={`${result.netPnL >= 0 ? '+' : ''}${fmt(Math.round(result.netPnL))}원 (${result.returnRate >= 0 ? '+' : ''}${result.returnRate.toFixed(1)}%)`}
          color={pnlColor}
        />
      </div>

      <div style={{ border: '1px solid #2A2E39', borderRadius: 6, overflow: 'hidden', maxHeight: 280, overflowY: 'auto' }}>
        <table style={{ width: '100%', borderCollapse: 'collapse', fontSize: 11 }}>
          <thead style={{ position: 'sticky', top: 0, background: '#0F1218', zIndex: 1 }}>
            <tr>
              {['날짜', '등급', '행동', '가격(원)', '수량', '누적손익'].map(h => (
                <th key={h} style={{ padding: '6px 8px', textAlign: h === '날짜' || h === '등급' || h === '행동' ? 'center' : 'right', color: '#555B6E', fontWeight: 400, whiteSpace: 'nowrap', borderBottom: '1px solid #2A2E39' }}>
                  {h}
                </th>
              ))}
            </tr>
          </thead>
          <tbody>
            {result.trades.map((t, i) => (
              <tr key={i} style={{ borderBottom: '1px solid #1A1D27' }}>
                <td style={{ padding: '5px 8px', textAlign: 'center', color: '#787B86' }}>{t.date}</td>
                <td style={{ padding: '5px 8px', textAlign: 'center', fontWeight: 700, color: '#D1D4DC' }}>{t.grade || '–'}</td>
                <td style={{ padding: '5px 8px', textAlign: 'center', fontWeight: 600, color: actionColor(t.action) }}>
                  {actionLabel(t.action)}
                </td>
                <td style={{ padding: '5px 8px', textAlign: 'right', color: '#D1D4DC' }}>{fmt(Math.round(t.price))}</td>
                <td style={{ padding: '5px 8px', textAlign: 'right', color: '#787B86' }}>{t.qty > 0 ? `${t.qty}주` : '–'}</td>
                <td style={{ padding: '5px 8px', textAlign: 'right', color: t.pnlSoFar >= 0 ? '#26A69A' : '#EF5350', fontWeight: 600 }}>
                  {t.pnlSoFar >= 0 ? '+' : ''}{fmt(Math.round(t.pnlSoFar))}
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </div>
  );
}

const OrderScreen = () => {
  const navigate       = useNavigate();
  const selectedTicker = useAppStore(s => s.selectedTicker);

  const [tab, setTab]             = useState<Tab>('BUY');
  const [inputMode, setInputMode] = useState<InputMode>('AMOUNT');
  const [amountStr, setAmountStr] = useState('');
  const [qtyStr, setQtyStr]       = useState('');
  const [balance, setBalance]     = useState(0);
  const [positions, setPositions] = useState<PositionRow[]>([]);
  const [ticker, setTicker]       = useState(selectedTicker ?? '');
  const [companyName, setCompanyName] = useState('');
  const [risk, setRisk]           = useState<RiskForm>(DEFAULT_RISK);
  const [riskLoaded, setRiskLoaded] = useState(false);
  const [toast, setToast]         = useState('');
  const [busy, setBusy]           = useState(false);

  // DCA state
  const [dcaPeriod, setDcaPeriod] = useState<DcaPeriod>('3M');
  const [dcaFreq, setDcaFreq]     = useState<DcaFreq>('WEEKLY');
  const [dcaAmount, setDcaAmount] = useState('100000');
  const [dcaUseAi, setDcaUseAi]   = useState(true);
  const [dcaResult, setDcaResult] = useState<DcaResult | null>(null);
  const [dcaRunning, setDcaRunning] = useState(false);
  const [dcaError, setDcaError]   = useState('');

  const showToast = (msg: string) => {
    setToast(msg);
    setTimeout(() => setToast(''), 3000);
  };

  const reload = useCallback(async () => {
    const [bal, pos] = await Promise.all([
      window.ipcRenderer.invoke('paper-get-balance'),
      window.ipcRenderer.invoke('paper-get-positions'),
    ]);
    setBalance(bal ?? 0);
    setPositions(pos ?? []);
  }, []);

  useEffect(() => { reload(); }, [reload]);

  useEffect(() => {
    if (!ticker) { setRiskLoaded(false); return; }
    window.ipcRenderer.invoke('risk-get-config', 'default', ticker)
      .then((cfg: RiskForm | null) => {
        setRisk(cfg ?? DEFAULT_RISK);
        setRiskLoaded(true);
      });
  }, [ticker]);

  const held = positions.find(p => p.ticker === ticker);

  async function handleBuy() {
    if (!ticker) return showToast('종목코드를 입력하세요.');
    const raw = inputMode === 'AMOUNT' ? parseInt(amountStr, 10) : parseInt(qtyStr) * (held?.currentPrice ?? 0);
    if (!raw || raw <= 0) return showToast('금액을 입력하세요.');
    if (raw > balance) return showToast('가용 현금이 부족합니다.');
    setBusy(true);
    try {
      await window.ipcRenderer.invoke('paper-buy', ticker, raw, companyName || ticker);
      showToast('매수 주문 완료');
      setAmountStr(''); setQtyStr('');
      reload();
    } catch (e: unknown) {
      showToast(`매수 오류: ${e instanceof Error ? e.message : String(e)}`);
    } finally { setBusy(false); }
  }

  async function handleSell() {
    if (!ticker) return showToast('종목코드를 입력하세요.');
    const qty = parseInt(qtyStr);
    if (!qty || qty <= 0) return showToast('수량을 입력하세요.');
    if (!held || qty > held.quantity) return showToast('보유 수량이 부족합니다.');
    setBusy(true);
    try {
      await window.ipcRenderer.invoke('paper-sell', ticker, qty, companyName || held.companyName || ticker);
      showToast('매도 주문 완료');
      setQtyStr('');
      reload();
    } catch (e: unknown) {
      showToast(`매도 오류: ${e instanceof Error ? e.message : String(e)}`);
    } finally { setBusy(false); }
  }

  async function handleSaveRisk() {
    if (!ticker) return showToast('종목코드를 입력하세요.');
    await window.ipcRenderer.invoke('risk-save-config', { accountId: 'default', ticker, ...risk });
    showToast('리스크 설정이 저장되었습니다.');
  }

  // DCA 시뮬레이션 실행
  async function runDcaSim() {
    if (!ticker) return showToast('종목코드를 입력하세요.');
    const amt = parseInt(dcaAmount, 10);
    if (!amt || amt <= 0) return showToast('1회 투자금액을 입력하세요.');

    setDcaRunning(true);
    setDcaResult(null);
    setDcaError('');

    try {
      const candles: { timestamp: number; close: number }[] =
        await window.ipcRenderer.invoke('fetch-yahoo-candles', ticker, dcaPeriod) ?? [];
      if (!candles || candles.length < 5) throw new Error('캔들 데이터를 불러올 수 없습니다. 종목코드를 확인해주세요.');

      // 주기별 스텝 (일봉 기준)
      const step = dcaFreq === 'DAILY' ? 1 : dcaFreq === 'WEEKLY' ? 5 : 20;

      const trades: DcaTrade[] = [];
      let shares = 0;
      let costBasis = 0;   // 현재 보유 주식의 총 취득원가
      let cashInvested = 0; // 매수에 사용한 총 현금
      let cashReceived = 0; // 매도로 받은 총 현금

      for (let i = step; i <= candles.length; i += step) {
        const slice = candles.slice(0, i);
        const lastCandle = slice[slice.length - 1];
        const price = lastCandle.close;
        const d = new Date(lastCandle.timestamp);
        const date = `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;

        let grade = '';
        let action: DcaTrade['action'] = 'BUY';

        if (dcaUseAi) {
          const indicators = await window.ipcRenderer.invoke('calculate-indicators', slice);
          const prediction = await window.ipcRenderer.invoke('calculate-final-score', indicators, 0);
          grade = prediction.grade as string;
          if (['A', 'B'].includes(grade)) action = 'BUY';
          else if (grade === 'C') action = 'HOLD';
          else action = 'SELL';
        }

        let qty = 0;
        let tradeAmt = 0;

        if (action === 'BUY') {
          qty = Math.floor(amt / price);
          if (qty > 0) {
            tradeAmt = qty * price;
            cashInvested += tradeAmt;
            costBasis += tradeAmt;
            shares += qty;
          } else {
            action = 'HOLD'; // 가격이 너무 높아 1주도 못 사는 경우
          }
        } else if (action === 'SELL' && shares > 0) {
          // 1회 금액만큼 분할 매도 (최소 1주)
          qty = Math.min(shares, Math.max(1, Math.floor(amt / price)));
          tradeAmt = qty * price;
          const avgCost = shares > 0 ? costBasis / shares : 0;
          cashReceived += tradeAmt;
          costBasis -= avgCost * qty;
          shares -= qty;
        } else if (action === 'SELL') {
          action = 'HOLD'; // 보유 없으면 유지로 전환
        }

        const evalValue = shares * price;
        const pnlSoFar = cashReceived + evalValue - cashInvested;

        trades.push({ date, grade, action, price, qty, tradeAmt, totalShares: shares, pnlSoFar });
      }

      const finalPrice = candles[candles.length - 1].close;
      const unrealizedValue = shares * finalPrice;
      const netPnL = cashReceived + unrealizedValue - cashInvested;

      const firstDate = new Date(candles[0].timestamp);
      const lastDate  = new Date(candles[candles.length - 1].timestamp);
      const fmtD = (d: Date) => `${d.getFullYear()}-${String(d.getMonth()+1).padStart(2,'0')}-${String(d.getDate()).padStart(2,'0')}`;
      const periodLabel = `${fmtD(firstDate)} ~ ${fmtD(lastDate)}`;

      setDcaResult({
        trades,
        buyCount:  trades.filter(t => t.action === 'BUY').length,
        sellCount: trades.filter(t => t.action === 'SELL').length,
        holdCount: trades.filter(t => t.action === 'HOLD').length,
        totalInvested: cashInvested,
        cashReceived,
        finalShares: shares,
        finalPrice,
        unrealizedValue,
        netPnL,
        returnRate: cashInvested > 0 ? netPnL / cashInvested * 100 : 0,
        periodLabel,
      });
    } catch (e) {
      setDcaError(e instanceof Error ? e.message : String(e));
    } finally {
      setDcaRunning(false);
    }
  }

  const tabBtn = (t: Tab, label: string, color: string) => (
    <button
      onClick={() => setTab(t)}
      style={{
        flex: 1, padding: '10px 0', fontSize: 14, fontWeight: 700,
        border: 'none', cursor: 'pointer',
        background: tab === t ? color : '#2A2E39',
        color: tab === t ? '#fff' : '#787B86',
      }}
    >{label}</button>
  );

  const pctBtn = (pct: number, max: number, setter: (v: string) => void) => (
    <button key={pct} onClick={() => setter(String(Math.floor(max * pct / 100)))}
      style={{ flex: 1, fontSize: 11, padding: '4px 0', borderRadius: 4, border: '1px solid #363A45', background: '#2A2E39', color: '#787B86', cursor: 'pointer' }}>
      {pct}%
    </button>
  );

  return (
    <div style={{ display: 'flex', flexDirection: 'column', height: '100%', padding: 16, gap: 14, overflowY: 'auto' }}>

      {toast && (
        <div style={{ position: 'fixed', top: 60, right: 20, background: '#26A69A', color: '#fff', borderRadius: 6, padding: '8px 16px', zIndex: 999, fontSize: 13 }}>
          {toast}
        </div>
      )}

      {/* 종목 입력 */}
      <div style={{ background: '#1E222D', border: '1px solid #363A45', borderRadius: 8, padding: 16 }}>
        <div style={{ fontSize: 13, fontWeight: 700, marginBottom: 12 }}>종목 선택</div>
        <div style={{ display: 'flex', gap: 8 }}>
          <div style={{ flex: 1 }}>
            <FieldLabel>종목코드</FieldLabel>
            <input value={ticker} onChange={e => setTicker(e.target.value.toUpperCase())}
              placeholder="005930" style={inputStyle} />
          </div>
          <div style={{ flex: 2 }}>
            <FieldLabel>종목명 (선택)</FieldLabel>
            <input value={companyName} onChange={e => setCompanyName(e.target.value)}
              placeholder="삼성전자" style={inputStyle} />
          </div>
        </div>
        {held && (
          <div style={{ marginTop: 10, fontSize: 12, color: '#787B86' }}>
            보유 {held.quantity}주 · 평균단가 {fmt(Math.round(held.avgPrice))}원 · 현재가 {fmt(Math.round(held.currentPrice))}원
          </div>
        )}
      </div>

      {/* 매수/매도 패널 */}
      <div style={{ background: '#1E222D', border: '1px solid #363A45', borderRadius: 8, overflow: 'hidden' }}>
        <div style={{ display: 'flex' }}>
          {tabBtn('BUY', '매수', '#2962FF')}
          {tabBtn('SELL', '매도', '#EF5350')}
        </div>
        <div style={{ padding: 16 }}>
          <div style={{ fontSize: 12, color: '#787B86', marginBottom: 12 }}>
            가용 현금: <span style={{ color: '#D1D4DC', fontWeight: 600 }}>{fmt(Math.round(balance))}원</span>
          </div>

          {tab === 'BUY' ? (
            <>
              <div style={{ display: 'flex', gap: 8, marginBottom: 12 }}>
                {(['AMOUNT', 'QUANTITY'] as InputMode[]).map(m => (
                  <button key={m} onClick={() => setInputMode(m)} style={{
                    padding: '5px 14px', fontSize: 12, borderRadius: 4, cursor: 'pointer', border: '1px solid #363A45',
                    background: inputMode === m ? '#2962FF22' : 'transparent',
                    color: inputMode === m ? '#2962FF' : '#787B86',
                  }}>{m === 'AMOUNT' ? '금액 입력' : '수량 입력'}</button>
                ))}
              </div>

              {inputMode === 'AMOUNT' ? (
                <div style={{ marginBottom: 12 }}>
                  <FieldLabel>투자 금액 (원)</FieldLabel>
                  <input type="text" value={amountStr}
                    onChange={e => setAmountStr(e.target.value.replace(/[^0-9]/g, ''))}
                    placeholder="예) 500000" style={inputStyle} />
                  <div style={{ display: 'flex', gap: 6, marginTop: 6 }}>
                    {[10, 25, 50, 100].map(pct => pctBtn(pct, balance, setAmountStr))}
                  </div>
                </div>
              ) : (
                <div style={{ marginBottom: 12 }}>
                  <FieldLabel>수량 (주)</FieldLabel>
                  <input type="number" min={1} value={qtyStr}
                    onChange={e => setQtyStr(e.target.value)}
                    placeholder="1" style={inputStyle} />
                </div>
              )}

              <button onClick={handleBuy} disabled={busy} style={{
                width: '100%', background: busy ? '#1A3A8F' : '#2962FF', color: '#fff',
                border: 'none', borderRadius: 6, padding: '11px 0', fontSize: 14,
                fontWeight: 700, cursor: busy ? 'not-allowed' : 'pointer',
              }}>{busy ? '처리 중…' : '매수 주문'}</button>
            </>
          ) : (
            <>
              <div style={{ marginBottom: 12 }}>
                <FieldLabel>매도 수량 (주)</FieldLabel>
                <input type="number" min={1} max={held?.quantity}
                  value={qtyStr} onChange={e => setQtyStr(e.target.value)}
                  placeholder={held ? `최대 ${held.quantity}주` : '보유 종목 없음'}
                  disabled={!held} style={inputStyle} />
                {held && (
                  <div style={{ display: 'flex', gap: 6, marginTop: 6 }}>
                    {[25, 50, 75, 100].map(pct => pctBtn(pct, held.quantity, setQtyStr))}
                  </div>
                )}
              </div>
              <button onClick={handleSell} disabled={busy || !held} style={{
                width: '100%', background: busy || !held ? '#6B2020' : '#EF5350', color: '#fff',
                border: 'none', borderRadius: 6, padding: '11px 0', fontSize: 14,
                fontWeight: 700, cursor: busy || !held ? 'not-allowed' : 'pointer',
              }}>{busy ? '처리 중…' : '매도 주문'}</button>
            </>
          )}
        </div>
      </div>

      {/* 분할매매 시뮬레이션 */}
      <div style={{ background: '#1E222D', border: '1px solid #363A45', borderRadius: 8, padding: 16 }}>
        <div style={{ fontSize: 13, fontWeight: 700, marginBottom: 4 }}>분할매매 시뮬레이션</div>
        <div style={{ fontSize: 11, color: '#555B6E', marginBottom: 14 }}>
          과거 캔들 데이터로 분할매매 전략의 수익률을 시뮬레이션합니다.
        </div>

        <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr 1fr', gap: 10, marginBottom: 14 }}>
          <div>
            <FieldLabel>기간</FieldLabel>
            <select value={dcaPeriod} onChange={e => setDcaPeriod(e.target.value as DcaPeriod)} style={selectStyle}>
              <option value="1M">1개월</option>
              <option value="3M">3개월</option>
              <option value="6M">6개월</option>
              <option value="1Y">1년</option>
            </select>
          </div>
          <div>
            <FieldLabel>매매 주기</FieldLabel>
            <select value={dcaFreq} onChange={e => setDcaFreq(e.target.value as DcaFreq)} style={selectStyle}>
              <option value="DAILY">매일</option>
              <option value="WEEKLY">매주</option>
              <option value="MONTHLY">매월</option>
            </select>
          </div>
          <div>
            <FieldLabel>1회 금액 (원)</FieldLabel>
            <input
              type="text"
              value={dcaAmount}
              onChange={e => setDcaAmount(e.target.value.replace(/[^0-9]/g, ''))}
              placeholder="100000"
              style={inputStyle}
            />
          </div>
        </div>

        {/* AI 필터 체크박스 */}
        <label style={{ display: 'flex', alignItems: 'flex-start', gap: 10, marginBottom: 14, cursor: 'pointer' }}>
          <input
            type="checkbox"
            checked={dcaUseAi}
            onChange={e => setDcaUseAi(e.target.checked)}
            style={{ width: 15, height: 15, marginTop: 1, flexShrink: 0, cursor: 'pointer' }}
          />
          <div>
            <div style={{ fontSize: 13, color: '#D1D4DC', fontWeight: 600 }}>차트 분석 기반 자동매매</div>
            <div style={{ fontSize: 11, color: '#555B6E', marginTop: 3, lineHeight: 1.6 }}>
              <span style={{ color: '#2962FF' }}>A/B등급 → 매수</span>
              {'  ·  '}
              <span style={{ color: '#787B86' }}>C등급 → 유지</span>
              {'  ·  '}
              <span style={{ color: '#EF5350' }}>D/E등급 → 매도</span>
            </div>
            {!dcaUseAi && (
              <div style={{ fontSize: 11, color: '#F0B429', marginTop: 2 }}>
                체크 해제 시: 등급 무관하게 매 주기마다 매수 (순수 분할매수)
              </div>
            )}
          </div>
        </label>

        <button
          onClick={runDcaSim}
          disabled={dcaRunning || !ticker}
          style={{
            width: '100%', border: 'none', borderRadius: 6, padding: '11px 0',
            fontSize: 14, fontWeight: 700, cursor: dcaRunning || !ticker ? 'not-allowed' : 'pointer',
            background: dcaRunning || !ticker ? '#252932' : '#26A69A',
            color: dcaRunning || !ticker ? '#555B6E' : '#fff',
          }}
        >
          {dcaRunning ? '시뮬레이션 중…' : '시뮬레이션 실행'}
        </button>

        {dcaError && (
          <div style={{ marginTop: 10, fontSize: 12, color: '#EF5350', padding: '8px 10px', background: '#EF535011', borderRadius: 6 }}>
            {dcaError}
          </div>
        )}

        {dcaResult && <DcaResultPanel result={dcaResult} />}
      </div>

      {/* 리스크 설정 */}
      {riskLoaded && (
        <div style={{ background: '#1E222D', border: '1px solid #363A45', borderRadius: 8, padding: 16 }}>
          <div style={{ fontSize: 13, fontWeight: 700, marginBottom: 14 }}>
            리스크 설정 — <span style={{ color: '#2962FF' }}>{ticker}</span>
          </div>

          <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr 1fr', gap: 12, marginBottom: 14 }}>
            <div>
              <FieldLabel>최대 비중 (%)</FieldLabel>
              <input type="number" min={1} max={100} value={risk.maxPositionRatio}
                onChange={e => setRisk(r => ({ ...r, maxPositionRatio: Number(e.target.value) }))}
                style={inputStyle} />
            </div>
            <div>
              <FieldLabel>손절 기준 (%)</FieldLabel>
              <input type="number" min={-50} max={0} value={risk.stopLossPct}
                onChange={e => setRisk(r => ({ ...r, stopLossPct: Number(e.target.value) }))}
                style={inputStyle} />
            </div>
            <div>
              <FieldLabel>익절 기준 (%)</FieldLabel>
              <input type="number" min={0} max={200} value={risk.takeProfitPct}
                onChange={e => setRisk(r => ({ ...r, takeProfitPct: Number(e.target.value) }))}
                style={inputStyle} />
            </div>
          </div>

          <div style={{ display: 'flex', alignItems: 'center', gap: 16, marginBottom: 14 }}>
            <label style={{ display: 'flex', alignItems: 'center', gap: 8, fontSize: 13, cursor: 'pointer' }}>
              <input type="checkbox" checked={risk.autoTradeOnSignal}
                onChange={e => setRisk(r => ({ ...r, autoTradeOnSignal: e.target.checked }))}
                style={{ width: 15, height: 15 }} />
              신호 감지 시 자동 매수
            </label>
            {risk.autoTradeOnSignal && (
              <div>
                <FieldLabel>최소 등급</FieldLabel>
                <select value={risk.autoTradeGrade}
                  onChange={e => setRisk(r => ({ ...r, autoTradeGrade: e.target.value }))}
                  style={{ background: '#2A2E39', border: '1px solid #363A45', borderRadius: 4, padding: '5px 8px', color: '#D1D4DC', fontSize: 13, outline: 'none' }}>
                  {['A', 'B', 'C', 'D', 'E'].map(g => <option key={g} value={g}>{g}등급 이상</option>)}
                </select>
              </div>
            )}
          </div>

          <div style={{ display: 'flex', gap: 8 }}>
            <button onClick={handleSaveRisk} style={{
              flex: 1, background: '#2962FF', color: '#fff', border: 'none',
              borderRadius: 6, padding: '9px 0', fontSize: 13, fontWeight: 700, cursor: 'pointer',
            }}>저장</button>
            <button onClick={() => navigate('/paper')} style={{
              background: '#2A2E39', color: '#787B86', border: '1px solid #363A45',
              borderRadius: 6, padding: '9px 16px', fontSize: 13, cursor: 'pointer',
            }}>대시보드로</button>
          </div>
        </div>
      )}
    </div>
  );
};

export default OrderScreen;
