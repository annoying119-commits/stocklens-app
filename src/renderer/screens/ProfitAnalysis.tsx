import { useState, useEffect } from 'react';
import {
  LineChart, Line, XAxis, YAxis, Tooltip, ResponsiveContainer,
  BarChart, Bar, Cell,
} from 'recharts';

interface OrderRow {
  id: string;
  ticker: string;
  companyName: string;
  type: string;
  quantity: number;
  price: number;
  amount: number;
  commission: number;
  tax: number;
  realizedPnl: number;
  triggeredBySignal: string | null;
  executedAt: number;
}

const fmt = (n: number) => n.toLocaleString('ko-KR');
const fmtPct = (n: number) => `${n >= 0 ? '+' : ''}${n.toFixed(2)}%`;

// 월 키 생성 (YYYY-MM)
function monthKey(ts: number) {
  const d = new Date(ts);
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}`;
}

// 월 표시용
function monthLabel(key: string) {
  const [y, m] = key.split('-');
  return `${y.slice(2)}년 ${parseInt(m)}월`;
}

function MetricCard({ label, value, color }: { label: string; value: string; color?: string }) {
  return (
    <div style={{ background: '#1E222D', border: '1px solid #363A45', borderRadius: 8, padding: '16px 20px', flex: 1 }}>
      <div style={{ fontSize: 12, color: '#787B86', marginBottom: 6 }}>{label}</div>
      <div style={{ fontSize: 20, fontWeight: 700, color: color ?? '#D1D4DC' }}>{value}</div>
    </div>
  );
}

const ProfitAnalysis = () => {
  const [orders, setOrders]   = useState<OrderRow[]>([]);
  const [account, setAccount] = useState<{ initialBalance: number; cashBalance: number } | null>(null);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    Promise.all([
      window.ipcRenderer.invoke('paper-get-orders', {}),
      window.ipcRenderer.invoke('paper-get-account'),
    ]).then(([ord, acc]) => {
      setOrders(ord ?? []);
      setAccount(acc);
      setLoading(false);
    });
  }, []);

  if (loading) {
    return <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'center', height: '100%', color: '#787B86' }}>로딩 중…</div>;
  }

  const sells = orders.filter(o => o.type === 'SELL');
  const buys  = orders.filter(o => o.type === 'BUY');

  // ── 핵심 지표 계산 ──────────────────────────────────────────────────────────
  const totalRealizedPnl = sells.reduce((s, o) => s + o.realizedPnl, 0);
  const winSells   = sells.filter(o => o.realizedPnl > 0);
  const lossSells  = sells.filter(o => o.realizedPnl <= 0);
  const winRate    = sells.length > 0 ? winSells.length / sells.length * 100 : 0;
  const avgWin     = winSells.length > 0 ? winSells.reduce((s, o) => s + o.realizedPnl, 0) / winSells.length : 0;
  const avgLoss    = lossSells.length > 0 ? lossSells.reduce((s, o) => s + o.realizedPnl, 0) / lossSells.length : 0;
  const profitFactor = avgLoss !== 0 ? Math.abs(avgWin / avgLoss) : 0;

  const initialBalance = account?.initialBalance ?? 10_000_000;
  const totalPnlRate   = initialBalance > 0 ? totalRealizedPnl / initialBalance * 100 : 0;
  const pnlColor       = totalRealizedPnl >= 0 ? '#26A69A' : '#EF5350';

  // ── MDD 계산 (누적 손익 기준) ──────────────────────────────────────────────
  let peak = 0;
  let mdd  = 0;
  let cum  = 0;
  for (const o of [...sells].sort((a, b) => a.executedAt - b.executedAt)) {
    cum += o.realizedPnl;
    if (cum > peak) peak = cum;
    const dd = peak > 0 ? (peak - cum) / (initialBalance + peak) * 100 : 0;
    if (dd > mdd) mdd = dd;
  }

  // ── 누적 수익률 라인차트 ───────────────────────────────────────────────────
  const sorted = [...sells].sort((a, b) => a.executedAt - b.executedAt);
  let cumPnl   = 0;
  const lineData = sorted.map(o => {
    cumPnl += o.realizedPnl;
    return {
      date: new Date(o.executedAt).toLocaleDateString('ko-KR', { month: 'numeric', day: 'numeric' }),
      pnl:  Math.round(cumPnl),
      rate: initialBalance > 0 ? parseFloat((cumPnl / initialBalance * 100).toFixed(2)) : 0,
    };
  });
  if (lineData.length === 0) lineData.push({ date: '—', pnl: 0, rate: 0 });

  // ── 종목별 실현 손익 바차트 ───────────────────────────────────────────────
  const tickerMap: Record<string, { pnl: number; name: string }> = {};
  for (const o of sells) {
    if (!tickerMap[o.ticker]) tickerMap[o.ticker] = { pnl: 0, name: o.companyName };
    tickerMap[o.ticker].pnl += o.realizedPnl;
  }
  const barData = Object.entries(tickerMap)
    .map(([ticker, v]) => ({ ticker, name: v.name || ticker, pnl: Math.round(v.pnl) }))
    .sort((a, b) => b.pnl - a.pnl);

  // ── 예측 등급별 실현 손익 분석 ───────────────────────────────────────────
  const gradeMap: Record<string, { count: number; totalPnl: number; wins: number }> = {};
  for (const o of sells) {
    const g = o.triggeredBySignal ?? '수동';
    if (!gradeMap[g]) gradeMap[g] = { count: 0, totalPnl: 0, wins: 0 };
    gradeMap[g].count++;
    gradeMap[g].totalPnl += o.realizedPnl;
    if (o.realizedPnl > 0) gradeMap[g].wins++;
  }
  const gradeRows = Object.entries(gradeMap).map(([grade, v]) => ({
    grade,
    count: v.count,
    totalPnl: Math.round(v.totalPnl),
    avgPnl: Math.round(v.totalPnl / v.count),
    winRate: parseFloat((v.wins / v.count * 100).toFixed(1)),
  })).sort((a, b) => b.totalPnl - a.totalPnl);

  // ── 월별 손익 히트맵 ─────────────────────────────────────────────────────
  const monthMap: Record<string, number> = {};
  for (const o of sells) {
    const k = monthKey(o.executedAt);
    monthMap[k] = (monthMap[k] ?? 0) + o.realizedPnl;
  }
  const monthKeys   = Object.keys(monthMap).sort();
  const monthValues = monthKeys.map(k => monthMap[k]);
  const maxAbs      = Math.max(...monthValues.map(Math.abs), 1);

  function heatColor(val: number) {
    const ratio = Math.abs(val) / maxAbs;
    if (val > 0) return `rgba(38,166,154,${0.2 + ratio * 0.8})`;
    if (val < 0) return `rgba(239,83,80,${0.2 + ratio * 0.8})`;
    return '#2A2E39';
  }

  const noData = sells.length === 0;

  return (
    <div style={{ display: 'flex', flexDirection: 'column', height: '100%', padding: 16, gap: 14, overflowY: 'auto' }}>

      {/* 핵심 지표 카드 */}
      <div style={{ display: 'flex', gap: 10 }}>
        <MetricCard label="총 실현 손익" value={`${totalRealizedPnl >= 0 ? '+' : ''}${fmt(Math.round(totalRealizedPnl))}원`} color={pnlColor} />
        <MetricCard label="총 수익률" value={fmtPct(totalPnlRate)} color={pnlColor} />
        <MetricCard label="MDD" value={sells.length > 0 ? `-${mdd.toFixed(2)}%` : '—'} color={mdd > 0 ? '#EF5350' : '#787B86'} />
        <MetricCard label="승률" value={sells.length > 0 ? `${winRate.toFixed(1)}%` : '—'} color={winRate >= 50 ? '#26A69A' : '#EF5350'} />
      </div>

      {noData ? (
        <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'center', flex: 1, color: '#787B86', fontSize: 13 }}>
          매도 거래 내역이 없습니다. 모의 투자를 시작해보세요.
        </div>
      ) : (
        <>
          {/* 누적 수익률 라인차트 */}
          <div style={{ background: '#1E222D', border: '1px solid #363A45', borderRadius: 8, padding: 16 }}>
            <div style={{ fontSize: 13, fontWeight: 700, marginBottom: 12 }}>누적 실현 손익</div>
            <ResponsiveContainer width="100%" height={160}>
              <LineChart data={lineData} margin={{ top: 4, right: 8, left: 0, bottom: 0 }}>
                <XAxis dataKey="date" tick={{ fill: '#787B86', fontSize: 11 }} axisLine={false} tickLine={false} />
                <YAxis tick={{ fill: '#787B86', fontSize: 11 }} axisLine={false} tickLine={false}
                  tickFormatter={v => `${v >= 0 ? '+' : ''}${(v / 10000).toFixed(0)}만`} />
                <Tooltip
                  contentStyle={{ background: '#1E222D', border: '1px solid #363A45', fontSize: 12 }}
                  formatter={(v) => { const n = Number(v); return [`${n >= 0 ? '+' : ''}${fmt(n)}원`]; }}
                />
                <Line type="monotone" dataKey="pnl" stroke={totalRealizedPnl >= 0 ? '#26A69A' : '#EF5350'}
                  strokeWidth={2} dot={false} />
              </LineChart>
            </ResponsiveContainer>
          </div>

          {/* 종목별 실현 손익 */}
          {barData.length > 0 && (
            <div style={{ background: '#1E222D', border: '1px solid #363A45', borderRadius: 8, padding: 16 }}>
              <div style={{ fontSize: 13, fontWeight: 700, marginBottom: 12 }}>종목별 실현 손익</div>
              <ResponsiveContainer width="100%" height={Math.max(80, barData.length * 36)}>
                <BarChart data={barData} layout="vertical" margin={{ top: 0, right: 60, left: 60, bottom: 0 }}>
                  <XAxis type="number" tick={{ fill: '#787B86', fontSize: 11 }} axisLine={false} tickLine={false}
                    tickFormatter={v => `${(v / 10000).toFixed(0)}만`} />
                  <YAxis type="category" dataKey="name" tick={{ fill: '#D1D4DC', fontSize: 12 }} axisLine={false} tickLine={false} width={60} />
                  <Tooltip contentStyle={{ background: '#1E222D', border: '1px solid #363A45', fontSize: 12 }}
                    formatter={(v) => { const n = Number(v); return [`${n >= 0 ? '+' : ''}${fmt(n)}원`]; }} />
                  <Bar dataKey="pnl" radius={[0, 3, 3, 0]}>
                    {barData.map((d, i) => <Cell key={i} fill={d.pnl >= 0 ? '#26A69A' : '#EF5350'} />)}
                  </Bar>
                </BarChart>
              </ResponsiveContainer>
            </div>
          )}

          {/* 예측 신호 등급별 분석 테이블 */}
          {gradeRows.length > 0 && (
            <div style={{ background: '#1E222D', border: '1px solid #363A45', borderRadius: 8, overflow: 'hidden' }}>
              <div style={{ padding: '10px 16px', borderBottom: '1px solid #2A2E39', fontSize: 13, fontWeight: 700 }}>
                예측 신호 등급별 실현 손익
              </div>
              <table style={{ width: '100%', borderCollapse: 'collapse', fontSize: 12 }}>
                <thead>
                  <tr style={{ color: '#787B86', background: '#161A25' }}>
                    {['등급', '거래수', '총 실현 손익', '평균 손익', '승률'].map(h => (
                      <th key={h} style={{ padding: '8px 16px', textAlign: 'right', fontWeight: 400, borderBottom: '1px solid #2A2E39' }}>{h}</th>
                    ))}
                  </tr>
                </thead>
                <tbody>
                  {gradeRows.map(r => (
                    <tr key={r.grade} style={{ borderBottom: '1px solid #2A2E39' }}>
                      <td style={{ padding: '9px 16px', textAlign: 'right' }}>
                        <span style={{ background: '#2962FF22', color: '#2962FF', padding: '2px 8px', borderRadius: 4 }}>{r.grade}</span>
                      </td>
                      <td style={{ padding: '9px 16px', textAlign: 'right' }}>{r.count}건</td>
                      <td style={{ padding: '9px 16px', textAlign: 'right', color: r.totalPnl >= 0 ? '#26A69A' : '#EF5350' }}>
                        {r.totalPnl >= 0 ? '+' : ''}{fmt(r.totalPnl)}
                      </td>
                      <td style={{ padding: '9px 16px', textAlign: 'right', color: r.avgPnl >= 0 ? '#26A69A' : '#EF5350' }}>
                        {r.avgPnl >= 0 ? '+' : ''}{fmt(r.avgPnl)}
                      </td>
                      <td style={{ padding: '9px 16px', textAlign: 'right', color: r.winRate >= 50 ? '#26A69A' : '#EF5350' }}>
                        {r.winRate}%
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}

          {/* 월별 손익 히트맵 */}
          {monthKeys.length > 0 && (
            <div style={{ background: '#1E222D', border: '1px solid #363A45', borderRadius: 8, padding: 16 }}>
              <div style={{ fontSize: 13, fontWeight: 700, marginBottom: 12 }}>월별 손익 히트맵</div>
              <div style={{ display: 'flex', flexWrap: 'wrap', gap: 8 }}>
                {monthKeys.map(k => {
                  const val = monthMap[k];
                  return (
                    <div key={k} title={`${monthLabel(k)}: ${val >= 0 ? '+' : ''}${fmt(Math.round(val))}원`}
                      style={{
                        background: heatColor(val),
                        border: '1px solid #363A45',
                        borderRadius: 6,
                        padding: '10px 14px',
                        minWidth: 90,
                        cursor: 'default',
                      }}>
                      <div style={{ fontSize: 11, color: '#D1D4DC', marginBottom: 4 }}>{monthLabel(k)}</div>
                      <div style={{ fontSize: 13, fontWeight: 700, color: val >= 0 ? '#26A69A' : '#EF5350' }}>
                        {val >= 0 ? '+' : ''}{fmt(Math.round(val / 10000))}만
                      </div>
                    </div>
                  );
                })}
              </div>
            </div>
          )}

          {/* 거래 통계 */}
          <div style={{ background: '#1E222D', border: '1px solid #363A45', borderRadius: 8, padding: 16 }}>
            <div style={{ fontSize: 13, fontWeight: 700, marginBottom: 12 }}>거래 통계</div>
            <div style={{ display: 'grid', gridTemplateColumns: 'repeat(4,1fr)', gap: 12, fontSize: 13 }}>
              {[
                { label: '총 매수 횟수', value: `${buys.length}회` },
                { label: '총 매도 횟수', value: `${sells.length}회` },
                { label: '수익 거래', value: `${winSells.length}회`, color: '#26A69A' },
                { label: '손실 거래', value: `${lossSells.length}회`, color: '#EF5350' },
                { label: '평균 수익', value: avgWin > 0 ? `+${fmt(Math.round(avgWin))}원` : '—', color: '#26A69A' },
                { label: '평균 손실', value: avgLoss < 0 ? `${fmt(Math.round(avgLoss))}원` : '—', color: '#EF5350' },
                { label: '손익비 (P/F)', value: profitFactor > 0 ? profitFactor.toFixed(2) : '—', color: profitFactor >= 1 ? '#26A69A' : '#EF5350' },
              ].map(item => (
                <div key={item.label} style={{ background: '#161A25', borderRadius: 6, padding: '10px 14px' }}>
                  <div style={{ fontSize: 11, color: '#787B86', marginBottom: 4 }}>{item.label}</div>
                  <div style={{ fontWeight: 700, color: item.color ?? '#D1D4DC' }}>{item.value}</div>
                </div>
              ))}
            </div>
          </div>
        </>
      )}
    </div>
  );
};

export default ProfitAnalysis;
