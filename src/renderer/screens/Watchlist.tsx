import { useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { useAppStore, type WatchlistItem } from '../store/useAppStore';
import { getRealtimePrice } from '../services/kisApi';

const GRADE_COLOR: Record<string, string> = {
  A: '#69F0AE', B: '#A5D6A7', C: '#FFF176', D: '#FFCDD2', E: '#E1BEE7',
};
const GRADE_BG: Record<string, string> = {
  A: '#1B5E20', B: '#2E7D32', C: '#3E2723', D: '#7f1010', E: '#4A148C',
};

function GradeBadge({ grade }: { grade: string | null }) {
  if (!grade) return <span style={{ color: '#787B86', fontSize: 12 }}>—</span>;
  return (
    <span style={{
      background: GRADE_BG[grade] ?? '#2A2E39',
      color: GRADE_COLOR[grade] ?? '#D1D4DC',
      borderRadius: 4, padding: '2px 10px', fontSize: 12, fontWeight: 700,
    }}>{grade}</span>
  );
}

const Watchlist = () => {
  const navigate = useNavigate();
  const watchlistItems      = useAppStore(s => s.watchlistItems);
  const addToWatchlist      = useAppStore(s => s.addToWatchlist);
  const removeFromWatchlist = useAppStore(s => s.removeFromWatchlist);
  const updateWatchlistItem = useAppStore(s => s.updateWatchlistItem);
  const setSelectedTicker   = useAppStore(s => s.setSelectedTicker);

  const [inputTicker, setInputTicker]   = useState('');
  const [inputName, setInputName]       = useState('');
  const [adding, setAdding]             = useState(false);

  async function handleAdd() {
    const ticker = inputTicker.trim().toUpperCase();
    const name   = inputName.trim() || ticker;
    if (!ticker) return;
    if (watchlistItems.some(w => w.ticker === ticker)) return;

    setAdding(true);
    let price = 0, changeRate = 0;
    try {
      price = await getRealtimePrice(ticker);
      changeRate = 0; // 별도 API 호출 필요 (현재는 현재가만 조회)
    } catch { /* API 미설정 시 0으로 */ }

    const item: WatchlistItem = {
      ticker, companyName: name, currentPrice: price,
      changeRate, grade: null, lastUpdated: null, alertEnabled: true,
    };
    addToWatchlist(item);
    setInputTicker('');
    setInputName('');
    setAdding(false);
  }

  async function refreshPrice(ticker: string) {
    try {
      const price = await getRealtimePrice(ticker);
      updateWatchlistItem(ticker, {
        currentPrice: price,
        lastUpdated:  new Date().toISOString(),
      });
    } catch { /* ignore */ }
  }

  function handleRowClick(item: WatchlistItem) {
    setSelectedTicker(item.ticker);
    navigate('/');
  }

  return (
    <div style={{ display: 'flex', flexDirection: 'column', height: '100%', padding: 16, gap: 16 }}>
      <h2 style={{ fontSize: 18, fontWeight: 700, margin: 0 }}>관심종목</h2>

      {/* 종목 추가 */}
      <div style={{ background: '#1E222D', border: '1px solid #363A45', borderRadius: 8, padding: 14,
        display: 'flex', gap: 8, alignItems: 'flex-end' }}>
        <div style={{ display: 'flex', flexDirection: 'column', gap: 4, flex: 1 }}>
          <label style={{ fontSize: 11, color: '#787B86' }}>종목코드</label>
          <input
            style={{ background: '#2A2E39', border: '1px solid #363A45', borderRadius: 4,
              padding: '7px 10px', color: '#D1D4DC', fontSize: 13, outline: 'none' }}
            placeholder="005930"
            value={inputTicker}
            onChange={e => setInputTicker(e.target.value.toUpperCase())}
            onKeyDown={e => e.key === 'Enter' && handleAdd()}
          />
        </div>
        <div style={{ display: 'flex', flexDirection: 'column', gap: 4, flex: 2 }}>
          <label style={{ fontSize: 11, color: '#787B86' }}>종목명 (선택)</label>
          <input
            style={{ background: '#2A2E39', border: '1px solid #363A45', borderRadius: 4,
              padding: '7px 10px', color: '#D1D4DC', fontSize: 13, outline: 'none' }}
            placeholder="삼성전자"
            value={inputName}
            onChange={e => setInputName(e.target.value)}
            onKeyDown={e => e.key === 'Enter' && handleAdd()}
          />
        </div>
        <button
          onClick={handleAdd} disabled={adding || !inputTicker}
          style={{ background: '#2962FF', color: '#fff', border: 'none', borderRadius: 6,
            padding: '8px 20px', fontSize: 13, fontWeight: 600, cursor: 'pointer',
            opacity: adding || !inputTicker ? 0.6 : 1, flexShrink: 0 }}>
          추가
        </button>
      </div>

      {/* 종목 목록 */}
      {watchlistItems.length === 0 ? (
        <div style={{ flex: 1, display: 'flex', alignItems: 'center', justifyContent: 'center',
          color: '#787B86', flexDirection: 'column', gap: 8 }}>
          <span style={{ fontSize: 28 }}>★</span>
          <span>관심종목을 추가하세요</span>
        </div>
      ) : (
        <div style={{ flex: 1, overflowY: 'auto' }}>
          <table style={{ width: '100%', borderCollapse: 'collapse', fontSize: 13 }}>
            <thead>
              <tr style={{ background: '#1E222D', color: '#787B86', fontSize: 11 }}>
                {['종목명', '현재가', '등락률', '등급', '갱신', '알림', ''].map(h => (
                  <th key={h} style={{ padding: '8px 12px', textAlign: 'left',
                    borderBottom: '1px solid #363A45', fontWeight: 400 }}>{h}</th>
                ))}
              </tr>
            </thead>
            <tbody>
              {watchlistItems.map(item => {
                const changeColor = item.changeRate >= 0 ? '#26A69A' : '#EF5350';
                return (
                  <tr key={item.ticker}
                    style={{ borderBottom: '1px solid #2A2E39', cursor: 'pointer' }}
                    onMouseEnter={e => (e.currentTarget.style.background = '#2A2E39')}
                    onMouseLeave={e => (e.currentTarget.style.background = 'transparent')}>
                    {/* 종목명 */}
                    <td style={{ padding: '10px 12px' }} onClick={() => handleRowClick(item)}>
                      <div style={{ fontWeight: 600 }}>{item.companyName}</div>
                      <div style={{ fontSize: 11, color: '#787B86' }}>{item.ticker}</div>
                    </td>
                    {/* 현재가 */}
                    <td style={{ padding: '10px 12px' }}>
                      {item.currentPrice > 0
                        ? item.currentPrice.toLocaleString('ko-KR') + '원'
                        : '—'}
                    </td>
                    {/* 등락률 */}
                    <td style={{ padding: '10px 12px', color: changeColor }}>
                      {item.currentPrice > 0
                        ? `${item.changeRate >= 0 ? '+' : ''}${item.changeRate.toFixed(2)}%`
                        : '—'}
                    </td>
                    {/* 등급 */}
                    <td style={{ padding: '10px 12px' }}><GradeBadge grade={item.grade} /></td>
                    {/* 마지막 갱신 */}
                    <td style={{ padding: '10px 12px', fontSize: 11, color: '#787B86' }}>
                      {item.lastUpdated
                        ? new Date(item.lastUpdated).toLocaleTimeString('ko-KR', { hour: '2-digit', minute: '2-digit' })
                        : '—'}
                      <button
                        onClick={e => { e.stopPropagation(); refreshPrice(item.ticker); }}
                        style={{ marginLeft: 6, background: 'none', border: 'none',
                          color: '#2962FF', cursor: 'pointer', fontSize: 11 }}>↻</button>
                    </td>
                    {/* 알림 토글 */}
                    <td style={{ padding: '10px 12px' }}>
                      <button
                        onClick={e => {
                          e.stopPropagation();
                          updateWatchlistItem(item.ticker, { alertEnabled: !item.alertEnabled });
                        }}
                        style={{
                          background: item.alertEnabled ? '#26A69A22' : '#2A2E39',
                          color: item.alertEnabled ? '#26A69A' : '#787B86',
                          border: `1px solid ${item.alertEnabled ? '#26A69A' : '#363A45'}`,
                          borderRadius: 4, padding: '2px 10px', fontSize: 11, cursor: 'pointer',
                        }}>
                        {item.alertEnabled ? 'ON' : 'OFF'}
                      </button>
                    </td>
                    {/* 삭제 */}
                    <td style={{ padding: '10px 12px' }}>
                      <button
                        onClick={e => { e.stopPropagation(); removeFromWatchlist(item.ticker); }}
                        style={{ background: 'none', border: 'none', color: '#EF5350',
                          cursor: 'pointer', fontSize: 16 }}>✕</button>
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      )}
    </div>
  );
};

export default Watchlist;
