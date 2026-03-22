import { useState, useEffect, useCallback } from 'react';

type Period = '오늘' | '1주' | '1개월' | '전체';
type TypeFilter = '전체' | 'BUY' | 'SELL';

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
const fmtDate = (ts: number) => new Date(ts).toLocaleString('ko-KR', { month: '2-digit', day: '2-digit', hour: '2-digit', minute: '2-digit' });

const PERIODS: Period[]     = ['오늘', '1주', '1개월', '전체'];
const TYPE_FILTERS: TypeFilter[] = ['전체', 'BUY', 'SELL'];

function FilterBtn({ label, active, onClick }: { label: string; active: boolean; onClick: () => void }) {
  return (
    <button onClick={onClick} style={{
      padding: '5px 14px', fontSize: 12, borderRadius: 4, cursor: 'pointer', border: '1px solid #363A45',
      background: active ? '#2962FF22' : 'transparent',
      color: active ? '#2962FF' : '#787B86',
    }}>{label}</button>
  );
}

const TradeHistory = () => {
  const [rows, setRows]     = useState<OrderRow[]>([]);
  const [period, setPeriod] = useState<Period>('전체');
  const [typeF, setTypeF]   = useState<TypeFilter>('전체');
  const [search, setSearch] = useState('');
  const [loading, setLoading] = useState(true);

  const load = useCallback(async () => {
    setLoading(true);
    try {
      const data = await window.ipcRenderer.invoke('paper-get-orders', {
        period,
        ticker: search.trim() || undefined,
        type: typeF !== '전체' ? typeF : undefined,
      });
      setRows(data ?? []);
    } finally {
      setLoading(false);
    }
  }, [period, typeF, search]);

  useEffect(() => { load(); }, [load]);

  function exportCsv() {
    const header = ['날짜', '종목코드', '종목명', '구분', '수량', '체결가', '거래대금', '수수료', '세금', '실현손익', '신호'];
    const lines = [
      header.join(','),
      ...rows.map(r => [
        fmtDate(r.executedAt),
        r.ticker,
        r.companyName,
        r.type === 'BUY' ? '매수' : '매도',
        r.quantity,
        r.price,
        r.amount,
        r.commission.toFixed(0),
        r.tax.toFixed(0),
        r.realizedPnl.toFixed(0),
        r.triggeredBySignal ?? '',
      ].join(',')),
    ];
    const blob = new Blob(['\uFEFF' + lines.join('\n')], { type: 'text/csv;charset=utf-8;' });
    const url  = URL.createObjectURL(blob);
    const a    = document.createElement('a');
    a.href = url; a.download = `trade_history_${Date.now()}.csv`; a.click();
    URL.revokeObjectURL(url);
  }

  const totalBuy  = rows.filter(r => r.type === 'BUY').reduce((s, r) => s + r.amount, 0);
  const totalSell = rows.filter(r => r.type === 'SELL').reduce((s, r) => s + r.amount, 0);
  const totalPnl  = rows.filter(r => r.type === 'SELL').reduce((s, r) => s + r.realizedPnl, 0);

  return (
    <div style={{ display: 'flex', flexDirection: 'column', height: '100%', padding: 16, gap: 14, overflowY: 'auto' }}>

      {/* 필터 바 */}
      <div style={{ background: '#1E222D', border: '1px solid #363A45', borderRadius: 8, padding: '12px 16px' }}>
        <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap', alignItems: 'center' }}>
          <div style={{ display: 'flex', gap: 6 }}>
            {PERIODS.map(p => <FilterBtn key={p} label={p} active={period === p} onClick={() => setPeriod(p)} />)}
          </div>
          <div style={{ width: 1, height: 20, background: '#363A45' }} />
          <div style={{ display: 'flex', gap: 6 }}>
            {TYPE_FILTERS.map(t => <FilterBtn key={t} label={t === 'BUY' ? '매수' : t === 'SELL' ? '매도' : t} active={typeF === t} onClick={() => setTypeF(t)} />)}
          </div>
          <div style={{ width: 1, height: 20, background: '#363A45' }} />
          <input
            value={search}
            onChange={e => setSearch(e.target.value.toUpperCase())}
            placeholder="종목 검색"
            style={{ background: '#2A2E39', border: '1px solid #363A45', borderRadius: 4, padding: '5px 10px', color: '#D1D4DC', fontSize: 12, outline: 'none', width: 120 }}
          />
          <button onClick={load} style={{ padding: '5px 12px', fontSize: 12, borderRadius: 4, border: '1px solid #363A45', background: '#2A2E39', color: '#D1D4DC', cursor: 'pointer' }}>조회</button>
          <div style={{ marginLeft: 'auto' }}>
            <button onClick={exportCsv} disabled={rows.length === 0} style={{
              padding: '5px 14px', fontSize: 12, borderRadius: 4, cursor: rows.length ? 'pointer' : 'not-allowed',
              border: '1px solid #363A45', background: '#2A2E39', color: rows.length ? '#26A69A' : '#787B86',
            }}>CSV 내보내기</button>
          </div>
        </div>
      </div>

      {/* 요약 카드 */}
      <div style={{ display: 'flex', gap: 10 }}>
        {[
          { label: '총 거래', value: `${rows.length}건` },
          { label: '총 매수', value: `${fmt(Math.round(totalBuy))}원` },
          { label: '총 매도', value: `${fmt(Math.round(totalSell))}원` },
          { label: '실현 손익', value: `${totalPnl >= 0 ? '+' : ''}${fmt(Math.round(totalPnl))}원`, color: totalPnl >= 0 ? '#26A69A' : '#EF5350' },
        ].map(c => (
          <div key={c.label} style={{ background: '#1E222D', border: '1px solid #363A45', borderRadius: 8, padding: '12px 16px', flex: 1 }}>
            <div style={{ fontSize: 11, color: '#787B86', marginBottom: 4 }}>{c.label}</div>
            <div style={{ fontSize: 16, fontWeight: 700, color: c.color ?? '#D1D4DC' }}>{c.value}</div>
          </div>
        ))}
      </div>

      {/* 거래 테이블 */}
      <div style={{ background: '#1E222D', border: '1px solid #363A45', borderRadius: 8, overflow: 'hidden', flex: 1 }}>
        {loading ? (
          <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'center', height: 120, color: '#787B86' }}>로딩 중…</div>
        ) : rows.length === 0 ? (
          <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'center', height: 120, color: '#787B86', fontSize: 13 }}>거래 내역이 없습니다</div>
        ) : (
          <table style={{ width: '100%', borderCollapse: 'collapse', fontSize: 12 }}>
            <thead>
              <tr style={{ color: '#787B86', background: '#161A25' }}>
                {['날짜', '종목', '구분', '수량', '체결가', '거래대금', '수수료+세금', '실현손익', '신호'].map(h => (
                  <th key={h} style={{ padding: '8px 12px', textAlign: 'right', borderBottom: '1px solid #2A2E39', fontWeight: 400, whiteSpace: 'nowrap' }}>{h}</th>
                ))}
              </tr>
            </thead>
            <tbody>
              {rows.map(r => {
                const isBuy  = r.type === 'BUY';
                const typeColor = isBuy ? '#2962FF' : '#EF5350';
                const pnlColor  = r.realizedPnl >= 0 ? '#26A69A' : '#EF5350';
                return (
                  <tr key={r.id} style={{ borderBottom: '1px solid #2A2E39' }}>
                    <td style={{ padding: '9px 12px', textAlign: 'right', color: '#787B86', whiteSpace: 'nowrap' }}>{fmtDate(r.executedAt)}</td>
                    <td style={{ padding: '9px 12px', textAlign: 'left' }}>
                      <div style={{ fontWeight: 600 }}>{r.companyName}</div>
                      <div style={{ color: '#787B86', fontSize: 11 }}>{r.ticker}</div>
                    </td>
                    <td style={{ padding: '9px 12px', textAlign: 'right', color: typeColor, fontWeight: 700 }}>{isBuy ? '매수' : '매도'}</td>
                    <td style={{ padding: '9px 12px', textAlign: 'right' }}>{fmt(r.quantity)}주</td>
                    <td style={{ padding: '9px 12px', textAlign: 'right' }}>{fmt(Math.round(r.price))}</td>
                    <td style={{ padding: '9px 12px', textAlign: 'right' }}>{fmt(Math.round(r.amount))}</td>
                    <td style={{ padding: '9px 12px', textAlign: 'right', color: '#787B86' }}>{fmt(Math.round(r.commission + r.tax))}</td>
                    <td style={{ padding: '9px 12px', textAlign: 'right', color: isBuy ? '#787B86' : pnlColor }}>
                      {isBuy ? '-' : `${r.realizedPnl >= 0 ? '+' : ''}${fmt(Math.round(r.realizedPnl))}`}
                    </td>
                    <td style={{ padding: '9px 12px', textAlign: 'right' }}>
                      {r.triggeredBySignal
                        ? <span style={{ background: '#2962FF22', color: '#2962FF', padding: '2px 7px', borderRadius: 4, fontSize: 11 }}>{r.triggeredBySignal}</span>
                        : <span style={{ color: '#363A45' }}>—</span>
                      }
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        )}
      </div>
    </div>
  );
};

export default TradeHistory;
