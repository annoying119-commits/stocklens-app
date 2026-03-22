import { useState, useEffect, useRef } from 'react';
import { useNavigate } from 'react-router-dom';
import { useAppStore } from '../store/useAppStore';
import { KR_TOP100, US_TOP100 } from '../data/marketStocks';

interface FavItem { ticker: string; name: string; }

interface StockCard {
  ticker:         string;
  name:           string;
  grade:          string;
  compositeScore: number;
  techScore:      number;
  newsScore:      number;
  loading:        boolean;
  error:          boolean;
}

const BATCH = 10;

const GRADE_COLOR: Record<string, string> = {
  A: '#69F0AE', B: '#A5D6A7', C: '#FFF176', D: '#FFCDD2', E: '#E1BEE7',
};
const GRADE_BG: Record<string, string> = {
  A: '#1B5E20', B: '#2E7D32', C: '#3E2723', D: '#7f1010', E: '#4A148C',
};
const GRADE_LABEL: Record<string, string> = {
  A: '강한 매수', B: '매수 우위', C: '중립 관망', D: '매도 우위', E: '강한 매도',
};

function ScoreBar({ value, color }: { value: number; color: string }) {
  const pct  = Math.max(-100, Math.min(100, value));
  const left = pct >= 0 ? 50 : 50 + pct / 2;
  const w    = Math.max(Math.abs(pct) / 2, 1);
  return (
    <div style={{ position: 'relative', height: 5, background: '#2A2E39', borderRadius: 3 }}>
      <div style={{ position: 'absolute', left: '50%', top: 0, bottom: 0, width: 1, background: '#363A45' }} />
      <div style={{ position: 'absolute', top: 0, bottom: 0, borderRadius: 3, left: `${left}%`, width: `${w}%`, background: color }} />
    </div>
  );
}

function StockCardUI({ card, onClick }: { card: StockCard; onClick: () => void }) {
  const gc = GRADE_COLOR[card.grade] ?? '#787B86';
  const gb = GRADE_BG[card.grade]   ?? '#2A2E39';
  const gl = GRADE_LABEL[card.grade] ?? '';
  const tc = card.techScore      > 14 ? '#26A69A' : card.techScore      < -14 ? '#EF5350' : '#787B86';
  const nc = card.newsScore      > 14 ? '#26A69A' : card.newsScore      < -14 ? '#EF5350' : '#787B86';
  const cc = card.compositeScore > 14 ? '#26A69A' : card.compositeScore < -14 ? '#EF5350' : '#787B86';

  if (card.loading) return (
    <div style={{ background: '#1E222D', border: '1px solid #363A45', borderRadius: 10,
      padding: 20, display: 'flex', alignItems: 'center', justifyContent: 'center',
      minHeight: 150, color: '#555B6E', fontSize: 12 }}>
      <span style={{ marginRight: 8 }}>⏳</span>{card.name || card.ticker} 분석 중…
    </div>
  );

  if (card.error) return (
    <div style={{ background: '#1E222D', border: '1px solid #363A45', borderRadius: 10,
      padding: 20, display: 'flex', alignItems: 'center', justifyContent: 'center',
      minHeight: 150, color: '#555B6E', fontSize: 12 }}>
      {card.name || card.ticker} — 데이터 없음
    </div>
  );

  return (
    <div onClick={onClick} style={{
      background: '#1E222D', border: '1px solid #363A45', borderRadius: 10,
      padding: 18, cursor: 'pointer', transition: 'border-color 0.15s',
      display: 'flex', flexDirection: 'column', gap: 14,
    }}
      onMouseOver={e => (e.currentTarget.style.borderColor = '#4A4E5A')}
      onMouseOut={e  => (e.currentTarget.style.borderColor = '#363A45')}
    >
      <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'flex-start' }}>
        <div>
          <div style={{ fontSize: 14, fontWeight: 700, color: '#D1D4DC' }}>{card.name || card.ticker}</div>
          <div style={{ fontSize: 11, color: '#787B86', marginTop: 2 }}>{card.ticker}</div>
        </div>
        <div style={{ background: gb, borderRadius: 8, padding: '6px 12px', textAlign: 'center', flexShrink: 0 }}>
          <div style={{ fontSize: 22, fontWeight: 900, color: gc, lineHeight: 1 }}>{card.grade}</div>
          <div style={{ fontSize: 9, color: gc, marginTop: 2, whiteSpace: 'nowrap' }}>{gl}</div>
        </div>
      </div>

      <div>
        <div style={{ display: 'flex', justifyContent: 'space-between', marginBottom: 4 }}>
          <span style={{ fontSize: 11, color: '#787B86' }}>종합 점수</span>
          <span style={{ fontSize: 13, fontWeight: 700, color: cc }}>
            {card.compositeScore > 0 ? '+' : ''}{card.compositeScore.toFixed(1)}
          </span>
        </div>
        <ScoreBar value={card.compositeScore} color={cc} />
      </div>

      <div style={{ display: 'flex', flexDirection: 'column', gap: 8 }}>
        <div>
          <div style={{ display: 'flex', justifyContent: 'space-between', marginBottom: 3 }}>
            <span style={{ fontSize: 10, color: '#555B6E' }}>기술 분석 (60%)</span>
            <span style={{ fontSize: 11, color: tc }}>{card.techScore > 0 ? '+' : ''}{card.techScore.toFixed(1)}</span>
          </div>
          <ScoreBar value={card.techScore} color={tc} />
        </div>
        <div>
          <div style={{ display: 'flex', justifyContent: 'space-between', marginBottom: 3 }}>
            <span style={{ fontSize: 10, color: '#555B6E' }}>뉴스 감성 (40%)</span>
            <span style={{ fontSize: 11, color: nc }}>{card.newsScore > 0 ? '+' : ''}{card.newsScore.toFixed(1)}</span>
          </div>
          <ScoreBar value={card.newsScore} color={nc} />
        </div>
      </div>
    </div>
  );
}

const MainDashboard = () => {
  const navigate           = useNavigate();
  const setSelectedTicker  = useAppStore(s => s.setSelectedTicker);
  const setSelectedCompany = useAppStore(s => s.setSelectedCompanyName);

  const [krTop, setKrTop]   = useState<StockCard | null>(null);
  const [usTop, setUsTop]   = useState<StockCard | null>(null);
  const [krProgress, setKrProgress] = useState(0);
  const [usProgress, setUsProgress] = useState(0);
  const [krDone, setKrDone] = useState(false);
  const [usDone, setUsDone] = useState(false);

  const [favCards, setFavCards] = useState<StockCard[]>([]);
  const [favLoaded, setFavLoaded] = useState(false);

  const mountedRef = useRef(true);
  useEffect(() => {
    mountedRef.current = true;
    return () => { mountedRef.current = false; };
  }, []);

  function goToChart(ticker: string, name: string) {
    setSelectedTicker(ticker);
    setSelectedCompany(name);
    navigate('/chart');
  }

  // 추천 종목 배치 스캔 (전체 100종목, 실시간 업데이트)
  async function scanForTop(
    list: typeof KR_TOP100,
    setBest: React.Dispatch<React.SetStateAction<StockCard | null>>,
    setProgress: React.Dispatch<React.SetStateAction<number>>,
    setDone: React.Dispatch<React.SetStateAction<boolean>>,
  ) {
    let best: StockCard | null = null;
    let scanned = 0;

    for (let i = 0; i < list.length; i += BATCH) {
      if (!mountedRef.current) return;
      const batch = list.slice(i, i + BATCH);

      await Promise.allSettled(batch.map(async c => {
        try {
          const candles = await window.ipcRenderer.invoke('fetch-yahoo-candles', c.ticker, '3M') ?? [];
          if (!candles || candles.length === 0) throw new Error('no data');
          const [indicators, newsScore] = await Promise.all([
            window.ipcRenderer.invoke('calculate-indicators', candles),
            window.ipcRenderer.invoke('fetch-news-score', c.ticker, c.name),
          ]);
          const prediction = await window.ipcRenderer.invoke('calculate-final-score', indicators, newsScore ?? 0);
          const card: StockCard = {
            ticker: c.ticker, name: c.name,
            grade: prediction.grade,
            compositeScore: prediction.compositeScore,
            techScore: prediction.technicalScore,
            newsScore: prediction.newsScore,
            loading: false, error: false,
          };
          if (!best || card.compositeScore > best.compositeScore) {
            best = card;
            if (mountedRef.current) setBest({ ...best });
          }
        } catch {
          // skip failed stocks
        } finally {
          scanned++;
          if (mountedRef.current) setProgress(Math.round((scanned / list.length) * 100));
        }
      }));
    }

    if (mountedRef.current) setDone(true);
  }

  useEffect(() => {
    scanForTop(KR_TOP100, setKrTop, setKrProgress, setKrDone);
    scanForTop(US_TOP100, setUsTop, setUsProgress, setUsDone);
  }, []);

  // 즐겨찾기 종목 분석
  useEffect(() => {
    (async () => {
      const favs = await window.ipcRenderer.invoke('get-setting', 'quickbar_favorites') as FavItem[] | null;
      if (!Array.isArray(favs) || favs.length === 0) { setFavLoaded(true); return; }

      setFavCards(favs.map(f => ({
        ticker: f.ticker, name: f.name,
        grade: '', compositeScore: 0, techScore: 0, newsScore: 0,
        loading: true, error: false,
      })));
      setFavLoaded(true);

      await Promise.allSettled(favs.map(async (f, idx) => {
        try {
          const candles = await window.ipcRenderer.invoke('fetch-yahoo-candles', f.ticker, '3M') ?? [];
          if (!candles || candles.length === 0) throw new Error('no data');
          const [indicators, newsScore] = await Promise.all([
            window.ipcRenderer.invoke('calculate-indicators', candles),
            window.ipcRenderer.invoke('fetch-news-score', f.ticker, f.name),
          ]);
          const prediction = await window.ipcRenderer.invoke('calculate-final-score', indicators, newsScore ?? 0);
          setFavCards(prev => prev.map((c, i) => i !== idx ? c : {
            ...c,
            grade: prediction.grade, compositeScore: prediction.compositeScore,
            techScore: prediction.technicalScore, newsScore: prediction.newsScore,
            loading: false,
          }));
        } catch {
          setFavCards(prev => prev.map((c, i) => i !== idx ? c : { ...c, loading: false, error: true }));
        }
      }));
    })();
  }, []);

  function RecLoadingCard({ label, progress, done, best, onCardClick }: {
    label: string; progress: number; done: boolean;
    best: StockCard | null; onCardClick: () => void;
  }) {
    return (
      <div style={{
        flex: 1, background: '#1E222D', border: '1px solid #363A45', borderRadius: 10,
        padding: 20, minHeight: 170, display: 'flex', flexDirection: 'column', gap: 10,
      }}>
        {/* 진행 바 */}
        {!done && (
          <div>
            <div style={{ display: 'flex', justifyContent: 'space-between', marginBottom: 4 }}>
              <span style={{ fontSize: 10, color: '#555B6E' }}>{label} 스캔 중…</span>
              <span style={{ fontSize: 10, color: '#555B6E' }}>{progress}%</span>
            </div>
            <div style={{ height: 3, background: '#2A2E39', borderRadius: 2 }}>
              <div style={{ height: '100%', borderRadius: 2, background: '#2962FF', width: `${progress}%`, transition: 'width 0.3s ease' }} />
            </div>
          </div>
        )}

        {/* 현재까지의 최고 종목 (실시간 업데이트) */}
        {best ? (
          <div onClick={onCardClick} style={{ cursor: 'pointer', flex: 1 }}>
            <StockCardUI card={best} onClick={onCardClick} />
            {!done && (
              <div style={{ fontSize: 10, color: '#555B6E', marginTop: 6, textAlign: 'center' }}>
                ※ 스캔 완료 전 잠정 결과
              </div>
            )}
          </div>
        ) : (
          <div style={{ flex: 1, display: 'flex', flexDirection: 'column', alignItems: 'center', justifyContent: 'center', gap: 8, color: '#555B6E' }}>
            <span style={{ fontSize: 20 }}>⏳</span>
            <span style={{ fontSize: 12 }}>{label} 분석 중…</span>
          </div>
        )}
      </div>
    );
  }

  return (
    <div style={{ padding: 20, overflowY: 'auto', height: '100%', display: 'flex', flexDirection: 'column', gap: 24 }}>

      {/* 추천 종목 섹션 */}
      <div>
        <div style={{ fontSize: 15, fontWeight: 700, marginBottom: 12, color: '#D1D4DC' }}>
          오늘의 추천 종목
          <span style={{ fontSize: 11, color: '#555B6E', fontWeight: 400, marginLeft: 8 }}>
            100개 종목 스캔 · 종합점수 최고
          </span>
        </div>
        <div style={{ display: 'flex', gap: 14 }}>
          {/* 국내 */}
          <div style={{ flex: 1 }}>
            <div style={{ fontSize: 11, color: '#F0B429', fontWeight: 600, marginBottom: 8 }}>
              🇰🇷 국내 추천
            </div>
            <RecLoadingCard
              label="국내 주식"
              progress={krProgress}
              done={krDone}
              best={krTop}
              onCardClick={() => krTop && goToChart(krTop.ticker, krTop.name)}
            />
          </div>
          {/* 해외 */}
          <div style={{ flex: 1 }}>
            <div style={{ fontSize: 11, color: '#2962FF', fontWeight: 600, marginBottom: 8 }}>
              🌎 해외 추천
            </div>
            <RecLoadingCard
              label="해외 주식"
              progress={usProgress}
              done={usDone}
              best={usTop}
              onCardClick={() => usTop && goToChart(usTop.ticker, usTop.name)}
            />
          </div>
        </div>
      </div>

      {/* 즐겨찾기 섹션 */}
      {favLoaded && (
        <div>
          <div style={{ fontSize: 15, fontWeight: 700, marginBottom: 12, color: '#D1D4DC' }}>
            ★ 즐겨찾기 종목 분석
          </div>
          {favCards.length === 0 ? (
            <div style={{
              display: 'flex', flexDirection: 'column', alignItems: 'center',
              padding: '32px 0', gap: 8, color: '#555B6E', textAlign: 'center',
            }}>
              <div style={{ fontSize: 32 }}>☆</div>
              <div style={{ fontSize: 13 }}>
                검색창에서 종목 검색 후 ☆ 버튼으로 즐겨찾기하면<br />여기에 분석 결과가 표시됩니다.
              </div>
            </div>
          ) : (
            <div style={{ display: 'grid', gridTemplateColumns: 'repeat(2, 1fr)', gap: 14 }}>
              {favCards.map(card => (
                <StockCardUI key={card.ticker} card={card} onClick={() => goToChart(card.ticker, card.name)} />
              ))}
            </div>
          )}
        </div>
      )}

    </div>
  );
};

export default MainDashboard;
