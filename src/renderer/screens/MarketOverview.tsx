import { useState, useEffect, useRef } from 'react';
import { useNavigate } from 'react-router-dom';
import { useAppStore } from '../store/useAppStore';
import { KR_TOP100, US_TOP100 } from '../data/marketStocks';

type Tab = 'KR' | 'US';
type SortKey = 'rank' | 'composite' | 'tech' | 'news';

interface RowData {
  rank:           number;
  ticker:         string;
  name:           string;
  grade:          string;
  compositeScore: number;
  techScore:      number;
  newsScore:      number;
  status:         'pending' | 'loading' | 'done' | 'error';
}

const GRADE_COLOR: Record<string, string> = {
  A: '#69F0AE', B: '#A5D6A7', C: '#FFF176', D: '#FFCDD2', E: '#E1BEE7',
};
const GRADE_BG: Record<string, string> = {
  A: '#1B5E2088', B: '#2E7D3288', C: '#3E272388', D: '#7f101088', E: '#4A148C88',
};

const BATCH = 10; // 동시 요청 수

function MiniBar({ value }: { value: number }) {
  const pct   = Math.max(-100, Math.min(100, value));
  const color = pct > 14 ? '#26A69A' : pct < -14 ? '#EF5350' : '#555B6E';
  const left  = pct >= 0 ? 50 : 50 + pct / 2;
  const w     = Math.max(Math.abs(pct) / 2, 1);
  return (
    <div style={{ position: 'relative', height: 4, background: '#2A2E39', borderRadius: 2, width: 60 }}>
      <div style={{ position: 'absolute', left: '50%', top: 0, bottom: 0, width: 1, background: '#363A45' }} />
      <div style={{ position: 'absolute', top: 0, bottom: 0, borderRadius: 2, left: `${left}%`, width: `${w}%`, background: color }} />
    </div>
  );
}

function ScoreCell({ value }: { value: number }) {
  const color = value > 14 ? '#26A69A' : value < -14 ? '#EF5350' : '#787B86';
  return (
    <div style={{ display: 'flex', flexDirection: 'column', alignItems: 'flex-end', gap: 3 }}>
      <span style={{ fontSize: 12, fontWeight: 600, color }}>{value > 0 ? '+' : ''}{value.toFixed(1)}</span>
      <MiniBar value={value} />
    </div>
  );
}

const MarketOverview = () => {
  const navigate           = useNavigate();
  const setSelectedTicker  = useAppStore(s => s.setSelectedTicker);
  const setSelectedCompany = useAppStore(s => s.setSelectedCompanyName);

  const [tab, setTab]           = useState<Tab>('KR');
  const [sortKey, setSortKey]   = useState<SortKey>('rank');
  const [sortAsc, setSortAsc]   = useState(true);

  const [krRows, setKrRows] = useState<RowData[]>([]);
  const [usRows, setUsRows] = useState<RowData[]>([]);
  const [krProgress, setKrProgress] = useState(0);
  const [usProgress, setUsProgress] = useState(0);

  const mountedRef = useRef(true);
  useEffect(() => { mountedRef.current = true; return () => { mountedRef.current = false; }; }, []);

  // 종목 리스트 → 배치 분석
  async function loadMarket(
    list: typeof KR_TOP100,
    setRows: React.Dispatch<React.SetStateAction<RowData[]>>,
    setProgress: React.Dispatch<React.SetStateAction<number>>,
  ) {
    const initial: RowData[] = list.map((s, i) => ({
      rank: i + 1, ticker: s.ticker, name: s.name,
      grade: '', compositeScore: 0, techScore: 0, newsScore: 0,
      status: 'pending',
    }));
    setRows(initial);
    setProgress(0);

    let done = 0;
    for (let i = 0; i < list.length; i += BATCH) {
      if (!mountedRef.current) return;
      if (i > 0) await new Promise(r => setTimeout(r, 500)); // 배치 간 딜레이로 rate limit 방지
      const batch = list.slice(i, i + BATCH);

      // 배치 내 로딩 상태
      setRows(prev => prev.map((r, idx) =>
        idx >= i && idx < i + BATCH ? { ...r, status: 'loading' } : r
      ));

      await Promise.allSettled(batch.map(async (s, bi) => {
        const idx = i + bi;
        let success = false;

        for (let attempt = 0; attempt < 2 && !success; attempt++) {
          try {
            if (attempt > 0) await new Promise(r => setTimeout(r, 1500)); // 재시도 전 대기
            const candles = await window.ipcRenderer.invoke('fetch-yahoo-candles', s.ticker, '3M') ?? [];
            if (!candles || candles.length === 0) throw new Error('no data');
            const [indicators, newsScore] = await Promise.all([
              window.ipcRenderer.invoke('calculate-indicators', candles),
              window.ipcRenderer.invoke('fetch-news-score', s.ticker, s.name),
            ]);
            const prediction = await window.ipcRenderer.invoke('calculate-final-score', indicators, newsScore ?? 0);
            if (!mountedRef.current) return;
            setRows(prev => prev.map((r, ri) => ri !== idx ? r : {
              ...r,
              grade:          prediction.grade,
              compositeScore: prediction.compositeScore,
              techScore:      prediction.technicalScore,
              newsScore:      prediction.newsScore,
              status:         'done',
            }));
            success = true;
          } catch {
            // 마지막 시도 실패 시 error 표시
            if (attempt === 1 && mountedRef.current) {
              setRows(prev => prev.map((r, ri) => ri !== idx ? r : { ...r, status: 'error' }));
            }
          }
        }

        done++;
        if (mountedRef.current) setProgress(Math.round((done / list.length) * 100));
      }));
    }
  }

  useEffect(() => {
    loadMarket(KR_TOP100, setKrRows, setKrProgress);
    loadMarket(US_TOP100, setUsRows, setUsProgress);
  }, []);

  function goToChart(ticker: string, name: string) {
    setSelectedTicker(ticker);
    setSelectedCompany(name);
    navigate('/chart');
  }

  function handleSort(key: SortKey) {
    if (sortKey === key) setSortAsc(a => !a);
    else { setSortKey(key); setSortAsc(false); }
  }

  const rows = tab === 'KR' ? krRows : usRows;
  const progress = tab === 'KR' ? krProgress : usProgress;

  const sorted = [...rows].sort((a, b) => {
    if (sortKey === 'rank')      return sortAsc ? a.rank - b.rank : b.rank - a.rank;
    if (sortKey === 'composite') return sortAsc ? a.compositeScore - b.compositeScore : b.compositeScore - a.compositeScore;
    if (sortKey === 'tech')      return sortAsc ? a.techScore - b.techScore : b.techScore - a.techScore;
    if (sortKey === 'news')      return sortAsc ? a.newsScore - b.newsScore : b.newsScore - a.newsScore;
    return 0;
  });

  const doneCount = rows.filter(r => r.status === 'done' || r.status === 'error').length;

  function SortIcon({ k }: { k: SortKey }) {
    if (sortKey !== k) return <span style={{ color: '#363A45', marginLeft: 4 }}>⇅</span>;
    return <span style={{ color: '#2962FF', marginLeft: 4 }}>{sortAsc ? '↑' : '↓'}</span>;
  }

  const thStyle = (k: SortKey): React.CSSProperties => ({
    padding: '8px 12px', textAlign: 'right', fontSize: 11, color: '#787B86',
    cursor: 'pointer', userSelect: 'none', whiteSpace: 'nowrap',
    background: sortKey === k ? '#252932' : 'transparent',
  });

  return (
    <div style={{ display: 'flex', flexDirection: 'column', height: '100%' }}>

      {/* 헤더 */}
      <div style={{
        padding: '10px 16px', background: '#1E222D', borderBottom: '1px solid #363A45',
        flexShrink: 0, display: 'flex', alignItems: 'center', gap: 16,
      }}>
        {/* 탭 */}
        <div style={{ display: 'flex', gap: 4 }}>
          {(['KR', 'US'] as Tab[]).map(t => (
            <button key={t} onClick={() => setTab(t)} style={{
              padding: '5px 16px', borderRadius: 6, border: 'none', fontSize: 13, fontWeight: 600,
              cursor: 'pointer',
              background: tab === t ? '#2962FF' : '#2A2E39',
              color: tab === t ? '#fff' : '#787B86',
            }}>
              {t === 'KR' ? '🇰🇷 국내' : '🌎 해외'}
            </button>
          ))}
        </div>

        {/* 진행 상태 */}
        <div style={{ flex: 1, display: 'flex', alignItems: 'center', gap: 10 }}>
          <div style={{ flex: 1, height: 4, background: '#2A2E39', borderRadius: 2 }}>
            <div style={{
              height: '100%', borderRadius: 2, background: '#2962FF',
              width: `${progress}%`, transition: 'width 0.3s ease',
            }} />
          </div>
          <span style={{ fontSize: 11, color: '#555B6E', whiteSpace: 'nowrap' }}>
            {doneCount} / {rows.length} 분석완료
          </span>
        </div>
      </div>

      {/* 테이블 */}
      <div style={{ flex: 1, overflowY: 'auto' }}>
        <table style={{ width: '100%', borderCollapse: 'collapse', fontSize: 13 }}>
          <thead style={{ position: 'sticky', top: 0, background: '#1A1D27', zIndex: 10 }}>
            <tr style={{ borderBottom: '1px solid #363A45' }}>
              <th onClick={() => handleSort('rank')} style={{ ...thStyle('rank'), textAlign: 'left', width: 44 }}>
                # <SortIcon k="rank" />
              </th>
              <th style={{ padding: '8px 12px', textAlign: 'left', fontSize: 11, color: '#787B86' }}>종목</th>
              <th style={{ padding: '8px 12px', textAlign: 'center', fontSize: 11, color: '#787B86', width: 60 }}>등급</th>
              <th onClick={() => handleSort('composite')} style={{ ...thStyle('composite'), width: 110 }}>
                종합 점수 <SortIcon k="composite" />
              </th>
              <th onClick={() => handleSort('tech')} style={{ ...thStyle('tech'), width: 110 }}>
                기술 분석 <SortIcon k="tech" />
              </th>
              <th onClick={() => handleSort('news')} style={{ ...thStyle('news'), width: 110 }}>
                뉴스 분석 <SortIcon k="news" />
              </th>
            </tr>
          </thead>
          <tbody>
            {sorted.map(row => {
              const gc = GRADE_COLOR[row.grade];
              const gb = GRADE_BG[row.grade];
              const isPending = row.status === 'pending' || row.status === 'loading';
              const isError   = row.status === 'error';

              return (
                <tr
                  key={row.ticker}
                  onClick={() => !isPending && goToChart(row.ticker, row.name)}
                  style={{
                    borderBottom: '1px solid #1E222D',
                    cursor: isPending ? 'default' : 'pointer',
                    transition: 'background 0.1s',
                  }}
                  onMouseOver={e => { if (!isPending) (e.currentTarget as HTMLTableRowElement).style.background = '#1E222D'; }}
                  onMouseOut={e  => { (e.currentTarget as HTMLTableRowElement).style.background = 'transparent'; }}
                >
                  {/* 순위 */}
                  <td style={{ padding: '9px 12px', color: '#555B6E', fontSize: 12 }}>{row.rank}</td>

                  {/* 종목명 */}
                  <td style={{ padding: '9px 12px' }}>
                    <div style={{ fontWeight: 600, color: '#D1D4DC' }}>{row.name}</div>
                    <div style={{ fontSize: 10, color: '#555B6E', marginTop: 1 }}>{row.ticker}</div>
                  </td>

                  {/* 등급 */}
                  <td style={{ padding: '9px 12px', textAlign: 'center' }}>
                    {isPending ? (
                      <span style={{ fontSize: 11, color: '#363A45' }}>
                        {row.status === 'loading' ? '…' : '–'}
                      </span>
                    ) : isError ? (
                      <span style={{ fontSize: 11, color: '#363A45' }}>–</span>
                    ) : (
                      <span style={{
                        display: 'inline-block', padding: '2px 10px', borderRadius: 6,
                        background: gb, color: gc, fontWeight: 700, fontSize: 13,
                      }}>
                        {row.grade}
                      </span>
                    )}
                  </td>

                  {/* 종합 */}
                  <td style={{ padding: '9px 12px', textAlign: 'right' }}>
                    {isPending || isError ? <span style={{ color: '#363A45' }}>–</span> : <ScoreCell value={row.compositeScore} />}
                  </td>

                  {/* 기술 */}
                  <td style={{ padding: '9px 12px', textAlign: 'right' }}>
                    {isPending || isError ? <span style={{ color: '#363A45' }}>–</span> : <ScoreCell value={row.techScore} />}
                  </td>

                  {/* 뉴스 */}
                  <td style={{ padding: '9px 12px', textAlign: 'right' }}>
                    {isPending || isError ? <span style={{ color: '#363A45' }}>–</span> : <ScoreCell value={row.newsScore} />}
                  </td>
                </tr>
              );
            })}
          </tbody>
        </table>
      </div>
    </div>
  );
};

export default MarketOverview;
