import { useState, useEffect, useCallback } from 'react';
import { useNavigate } from 'react-router-dom';
import { PieChart, Pie, Cell, Tooltip, ResponsiveContainer } from 'recharts';
import type { Position } from '../types/trading';

const PIE_COLORS = ['#2962FF','#26A69A','#F0B429','#EF5350','#AB47BC','#FF7043','#00BCD4'];

interface AccountInfo {
  initialBalance: number;
  cashBalance: number;
}

interface OrderedPosition extends Position {
  companyName: string;
}

const fmt = (n: number) => n.toLocaleString('ko-KR');
const fmtPct = (n: number) => `${n >= 0 ? '+' : ''}${n.toFixed(2)}%`;

function SummaryCard({ label, value, color }: { label: string; value: string; color?: string }) {
  return (
    <div style={{ background: '#1E222D', border: '1px solid #363A45', borderRadius: 8, padding: '16px 20px', flex: 1 }}>
      <div style={{ fontSize: 12, color: '#787B86', marginBottom: 6 }}>{label}</div>
      <div style={{ fontSize: 22, fontWeight: 700, color: color ?? '#D1D4DC' }}>{value}</div>
    </div>
  );
}

const PaperDashboard = () => {
  const navigate = useNavigate();
  const [account, setAccount]     = useState<AccountInfo | null>(null);
  const [positions, setPositions] = useState<OrderedPosition[]>([]);
  const [loading, setLoading]     = useState(true);
  const [sellModal, setSellModal] = useState<{ ticker: string; name: string; max: number } | null>(null);
  const [sellQty, setSellQty]     = useState('');
  const [toast, setToast]         = useState('');

  const load = useCallback(async () => {
    try {
      const [acc, pos] = await Promise.all([
        window.ipcRenderer.invoke('paper-get-account'),
        window.ipcRenderer.invoke('paper-get-positions'),
      ]);
      setAccount(acc);
      setPositions(pos ?? []);
    } catch (e) {
      console.error('[PaperDashboard] 로드 오류:', e);
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => { load(); }, [load]);

  function showToast(msg: string) {
    setToast(msg);
    setTimeout(() => setToast(''), 3000);
  }

  async function handleReset() {
    if (!confirm('모든 거래 내역이 삭제됩니다. 계속하시겠습니까?')) return;
    await window.ipcRenderer.invoke('account-reset');
    showToast('계좌가 초기화되었습니다.');
    load();
  }

  async function handleSell() {
    if (!sellModal) return;
    const qty = parseInt(sellQty);
    if (!qty || qty <= 0 || qty > sellModal.max) return;
    try {
      await window.ipcRenderer.invoke('paper-sell', sellModal.ticker, qty, sellModal.name);
      showToast(`${sellModal.name} ${qty}주 매도 완료`);
      setSellModal(null);
      setSellQty('');
      load();
    } catch (e: unknown) {
      showToast(`매도 오류: ${e instanceof Error ? e.message : String(e)}`);
    }
  }

  if (loading) {
    return <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'center', height: '100%', color: '#787B86' }}>로딩 중…</div>;
  }

  const cashBalance    = account?.cashBalance    ?? 0;
  const initialBalance = account?.initialBalance ?? 0;
  const evalTotal      = positions.reduce((s, p) => s + p.currentPrice * p.quantity, 0);
  const totalAssets    = cashBalance + evalTotal;
  const totalPnL       = totalAssets - initialBalance;
  const totalPnLRate   = initialBalance > 0 ? totalPnL / initialBalance * 100 : 0;
  const pnlColor       = totalPnL >= 0 ? '#26A69A' : '#EF5350';

  // 파이차트 데이터
  const pieData = [
    { name: '현금', value: cashBalance, color: '#787B86' },
    ...positions.map((p, i) => ({
      name:  p.companyName,
      value: p.currentPrice * p.quantity,
      color: PIE_COLORS[i % PIE_COLORS.length],
    })),
  ].filter(d => d.value > 0);

  return (
    <div style={{ display: 'flex', flexDirection: 'column', height: '100%', padding: 16, gap: 14, overflowY: 'auto' }}>

      {/* 토스트 */}
      {toast && (
        <div style={{ position: 'fixed', top: 60, right: 20, background: '#26A69A', color: '#fff', borderRadius: 6, padding: '8px 16px', zIndex: 999, fontSize: 13 }}>
          {toast}
        </div>
      )}

      {/* 상단 요약 카드 4개 */}
      <div style={{ display: 'flex', gap: 10 }}>
        <SummaryCard label="총 자산" value={`${fmt(Math.round(totalAssets))}원`} />
        <SummaryCard label="투자 원금" value={`${fmt(initialBalance)}원`} />
        <SummaryCard label="총 손익" value={`${totalPnL >= 0 ? '+' : ''}${fmt(Math.round(totalPnL))}원`} color={pnlColor} />
        <SummaryCard label="총 수익률" value={fmtPct(totalPnLRate)} color={pnlColor} />
      </div>

      {/* 포트폴리오 파이차트 */}
      {pieData.length > 0 && (
        <div style={{ background: '#1E222D', border: '1px solid #363A45', borderRadius: 8, padding: 16 }}>
          <div style={{ fontSize: 13, fontWeight: 700, marginBottom: 12 }}>포트폴리오 구성</div>
          <div style={{ display: 'flex', alignItems: 'center', gap: 16 }}>
            <ResponsiveContainer width={160} height={160}>
              <PieChart>
                <Pie data={pieData} dataKey="value" cx="50%" cy="50%" outerRadius={70} innerRadius={35}>
                  {pieData.map((d, i) => <Cell key={i} fill={d.color} />)}
                </Pie>
                <Tooltip
                  formatter={(v) => { const n = Number(v); return [`${fmt(Math.round(n))}원 (${totalAssets > 0 ? (n / totalAssets * 100).toFixed(1) : 0}%)`]; }}
                  contentStyle={{ background: '#1E222D', border: '1px solid #363A45', fontSize: 12 }}
                />
              </PieChart>
            </ResponsiveContainer>
            <div style={{ display: 'flex', flexDirection: 'column', gap: 6 }}>
              {pieData.map((d, i) => (
                <div key={i} style={{ display: 'flex', alignItems: 'center', gap: 6, fontSize: 12 }}>
                  <div style={{ width: 10, height: 10, borderRadius: 2, background: d.color, flexShrink: 0 }} />
                  <span style={{ color: '#787B86' }}>{d.name}</span>
                  <span style={{ marginLeft: 'auto', paddingLeft: 8 }}>
                    {totalAssets > 0 ? (d.value / totalAssets * 100).toFixed(1) : 0}%
                  </span>
                </div>
              ))}
            </div>
          </div>
        </div>
      )}

      {/* 보유 종목 테이블 */}
      <div style={{ background: '#1E222D', border: '1px solid #363A45', borderRadius: 8, overflow: 'hidden' }}>
        <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', padding: '10px 16px', borderBottom: '1px solid #2A2E39' }}>
          <span style={{ fontSize: 13, fontWeight: 700 }}>보유 종목 ({positions.length})</span>
          <span style={{ fontSize: 12, color: '#787B86' }}>가용 현금: {fmt(Math.round(cashBalance))}원</span>
        </div>

        {positions.length === 0 ? (
          <div style={{ padding: 24, textAlign: 'center', color: '#787B86', fontSize: 13 }}>보유 종목이 없습니다</div>
        ) : (
          <table style={{ width: '100%', borderCollapse: 'collapse', fontSize: 12 }}>
            <thead>
              <tr style={{ color: '#787B86', background: '#161A25' }}>
                {['종목명', '수량', '평균단가', '현재가', '평가금액', '손익', '수익률', ''].map(h => (
                  <th key={h} style={{ padding: '8px 12px', textAlign: 'right', borderBottom: '1px solid #2A2E39', fontWeight: 400, whiteSpace: 'nowrap' }}>{h}</th>
                ))}
              </tr>
            </thead>
            <tbody>
              {positions.map(p => {
                const evalAmt  = p.currentPrice * p.quantity;
                const pnlCol   = p.unrealizedPnL >= 0 ? '#26A69A' : '#EF5350';
                return (
                  <tr key={p.ticker} style={{ borderBottom: '1px solid #2A2E39' }}>
                    <td style={{ padding: '10px 12px', textAlign: 'left' }}>
                      <div style={{ fontWeight: 600 }}>{p.companyName}</div>
                      <div style={{ color: '#787B86', fontSize: 11 }}>{p.ticker}</div>
                    </td>
                    <td style={{ padding: '10px 12px', textAlign: 'right' }}>{p.quantity}주</td>
                    <td style={{ padding: '10px 12px', textAlign: 'right' }}>{fmt(Math.round(p.avgPrice))}</td>
                    <td style={{ padding: '10px 12px', textAlign: 'right' }}>{fmt(Math.round(p.currentPrice))}</td>
                    <td style={{ padding: '10px 12px', textAlign: 'right' }}>{fmt(Math.round(evalAmt))}</td>
                    <td style={{ padding: '10px 12px', textAlign: 'right', color: pnlCol }}>
                      {p.unrealizedPnL >= 0 ? '+' : ''}{fmt(Math.round(p.unrealizedPnL))}
                    </td>
                    <td style={{ padding: '10px 12px', textAlign: 'right', color: pnlCol }}>
                      {fmtPct(p.unrealizedPnLRate)}
                    </td>
                    <td style={{ padding: '10px 12px' }}>
                      <button
                        onClick={() => { setSellModal({ ticker: p.ticker, name: p.companyName, max: p.quantity }); setSellQty(''); }}
                        style={{ background: '#EF535022', color: '#EF5350', border: '1px solid #EF535044', borderRadius: 4, padding: '3px 10px', fontSize: 11, cursor: 'pointer' }}>
                        매도
                      </button>
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        )}
      </div>

      {/* 하단 버튼 */}
      <div style={{ display: 'flex', gap: 10 }}>
        <button onClick={() => navigate('/order')} style={{
          flex: 1, background: '#2962FF', color: '#fff', border: 'none',
          borderRadius: 8, padding: '12px 0', fontSize: 14, fontWeight: 700, cursor: 'pointer',
        }}>새 종목 매수하기 →</button>
        <button onClick={handleReset} style={{
          background: '#2A2E39', color: '#EF5350', border: '1px solid #EF535044',
          borderRadius: 8, padding: '12px 20px', fontSize: 13, cursor: 'pointer',
        }}>계좌 초기화</button>
      </div>

      {/* 매도 수량 모달 */}
      {sellModal && (
        <div style={{ position: 'fixed', inset: 0, background: '#00000088', display: 'flex', alignItems: 'center', justifyContent: 'center', zIndex: 1000 }}>
          <div style={{ background: '#1E222D', border: '1px solid #363A45', borderRadius: 10, padding: 24, minWidth: 300 }}>
            <div style={{ fontSize: 15, fontWeight: 700, marginBottom: 16 }}>{sellModal.name} 매도</div>
            <div style={{ fontSize: 12, color: '#787B86', marginBottom: 8 }}>
              보유 수량: {sellModal.max}주
            </div>
            <input
              type="number" min={1} max={sellModal.max}
              value={sellQty}
              onChange={e => setSellQty(e.target.value)}
              placeholder={`1 ~ ${sellModal.max}`}
              style={{ width: '100%', background: '#2A2E39', border: '1px solid #363A45', borderRadius: 4, padding: '8px 10px', color: '#D1D4DC', fontSize: 13, outline: 'none', boxSizing: 'border-box', marginBottom: 16 }}
            />
            <div style={{ display: 'flex', gap: 8 }}>
              <button onClick={() => setSellModal(null)} style={{ flex: 1, background: '#2A2E39', color: '#D1D4DC', border: 'none', borderRadius: 6, padding: 10, cursor: 'pointer' }}>취소</button>
              <button onClick={handleSell} style={{ flex: 1, background: '#EF5350', color: '#fff', border: 'none', borderRadius: 6, padding: 10, cursor: 'pointer', fontWeight: 700 }}>매도 확인</button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
};

export default PaperDashboard;
