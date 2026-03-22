import { useState, useEffect, useRef } from 'react';
import { PieChart, Pie, Cell, Tooltip, ResponsiveContainer } from 'recharts';
import { useAppStore } from '../store/useAppStore';
import { fetchNewsForTicker } from '../services/newsService';
import { analyzeNewsSentiment } from '../services/claudeService';
import type { NewsItem } from '../types/stock';

const REFRESH_INTERVAL = 30 * 60 * 1000; // 30분

const SIG_COLOR = { POSITIVE: '#26A69A', NEGATIVE: '#EF5350', NEUTRAL: '#787B86' } as const;
const SIG_ICON  = { POSITIVE: '😊', NEGATIVE: '😟', NEUTRAL: '😐' } as const;
const CAT_COLORS = ['#2962FF','#26A69A','#F0B429','#EF5350','#AB47BC','#FF7043'];
const CATEGORIES = ['실적','공시','업황','규제','경영진','거시경제'];

function scoreLabel(s: number) {
  if (s >= 50)  return '강한 긍정';
  if (s >= 15)  return '긍정';
  if (s >= -14) return '중립';
  if (s >= -49) return '부정';
  return '강한 부정';
}

function fmt(d: Date) {
  return d.toLocaleString('ko-KR', { month: '2-digit', day: '2-digit',
    hour: '2-digit', minute: '2-digit' });
}

function ScoreCard({ newsScore, count, updatedAt }: { newsScore: number; count: number; updatedAt: Date | null }) {
  const pct    = Math.max(-100, Math.min(100, newsScore));
  const color  = pct > 14 ? '#26A69A' : pct < -14 ? '#EF5350' : '#787B86';
  const center = 50;
  const width  = Math.abs(pct) / 2;
  const left   = pct >= 0 ? center : center - width;

  return (
    <div style={{ background: '#1E222D', border: '1px solid #363A45', borderRadius: 8, padding: 20, marginBottom: 16 }}>
      <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'flex-start', marginBottom: 12 }}>
        <div>
          <div style={{ fontSize: 12, color: '#787B86', marginBottom: 4 }}>뉴스 종합 감성 점수</div>
          <div style={{ fontSize: 36, fontWeight: 700, color }}>{pct > 0 ? '+' : ''}{pct.toFixed(1)}</div>
          <div style={{ fontSize: 13, color, marginTop: 2 }}>{scoreLabel(pct)}</div>
        </div>
        <div style={{ textAlign: 'right', fontSize: 12, color: '#787B86' }}>
          <div>분석 기사 {count}건</div>
          {updatedAt && <div style={{ marginTop: 4 }}>갱신: {fmt(updatedAt)}</div>}
        </div>
      </div>
      <div style={{ position: 'relative', height: 8, background: '#2A2E39', borderRadius: 4 }}>
        <div style={{ position: 'absolute', left: '50%', top: 0, bottom: 0, width: 1, background: '#363A45' }} />
        <div style={{
          position: 'absolute', top: 0, bottom: 0, borderRadius: 4,
          left: `${left}%`, width: `${Math.max(width, 1)}%`,
          background: color, transition: 'all 0.4s ease',
        }} />
      </div>
      <div style={{ display: 'flex', justifyContent: 'space-between', marginTop: 4, fontSize: 10, color: '#363A45' }}>
        <span>-100</span><span>0</span><span>+100</span>
      </div>
    </div>
  );
}

function CategoryChart({ items }: { items: NewsItem[] }) {
  const data = CATEGORIES.map((cat, i) => ({
    name: cat,
    value: items.filter(n => n.category === cat).length || 0,
    color: CAT_COLORS[i],
  })).filter(d => d.value > 0);

  if (data.length === 0) return null;

  return (
    <div style={{ background: '#1E222D', border: '1px solid #363A45', borderRadius: 8, padding: 20, marginBottom: 16 }}>
      <div style={{ fontSize: 13, fontWeight: 700, marginBottom: 12 }}>카테고리별 분포</div>
      <div style={{ display: 'flex', gap: 16, alignItems: 'center' }}>
        <ResponsiveContainer width={140} height={140}>
          <PieChart>
            <Pie data={data} dataKey="value" cx="50%" cy="50%" outerRadius={60} innerRadius={30}>
              {data.map((entry, i) => <Cell key={i} fill={entry.color} />)}
            </Pie>
            <Tooltip formatter={(v) => [`${v}건`]} contentStyle={{ background: '#1E222D', border: '1px solid #363A45' }} />
          </PieChart>
        </ResponsiveContainer>
        <div style={{ display: 'flex', flexDirection: 'column', gap: 6 }}>
          {data.map((d, i) => (
            <div key={i} style={{ display: 'flex', alignItems: 'center', gap: 6, fontSize: 12 }}>
              <div style={{ width: 10, height: 10, borderRadius: 2, background: d.color, flexShrink: 0 }} />
              <span style={{ color: '#787B86' }}>{d.name}</span>
              <span style={{ marginLeft: 'auto', paddingLeft: 8 }}>{d.value}건</span>
            </div>
          ))}
        </div>
      </div>
    </div>
  );
}

function NewsCard({ item, highlight }: { item: NewsItem; highlight: 'pos' | 'neg' | null }) {
  const color = SIG_COLOR[item.sentiment];
  const bg = highlight === 'pos' ? '#26A69A18' : highlight === 'neg' ? '#EF535018' : 'transparent';

  function openLink() {
    window.ipcRenderer.invoke('open-external', item.url);
  }

  return (
    <div style={{
      padding: '12px 16px', borderBottom: '1px solid #2A2E39',
      background: bg, cursor: 'pointer',
    }} onClick={openLink}>
      <div style={{ display: 'flex', alignItems: 'center', gap: 8, marginBottom: 4 }}>
        <span style={{ fontSize: 16 }}>{SIG_ICON[item.sentiment]}</span>
        <span style={{ fontSize: 13, fontWeight: 600, flex: 1 }}>{item.headline}</span>
        <span style={{ fontSize: 11, padding: '1px 8px', borderRadius: 10,
          background: `${color}22`, color, border: `1px solid ${color}44`, flexShrink: 0 }}>
          {item.category}
        </span>
      </div>
      <div style={{ fontSize: 11, color: '#787B86', marginBottom: 4, paddingLeft: 24 }}>{item.summary}</div>
      <div style={{ display: 'flex', justifyContent: 'space-between', paddingLeft: 24 }}>
        <span style={{ fontSize: 10, color: '#363A45' }}>{fmt(item.publishedAt)}</span>
        <span style={{ fontSize: 11, color }}>{item.score > 0 ? '+' : ''}{(item.score * 100).toFixed(0)}</span>
      </div>
    </div>
  );
}

const NewsAnalysis = () => {
  const ticker           = useAppStore(s => s.selectedTicker);
  const selectedCompany  = useAppStore(s => s.selectedCompanyName);
  const newsItems    = useAppStore(s => s.newsItems);
  const setNewsItems = useAppStore(s => s.setNewsItems);
  const setPrediction = useAppStore(s => s.setPrediction);
  const prediction   = useAppStore(s => s.prediction);
  const indicators   = useAppStore(s => s.indicators);

  const [newsScore, setNewsScore] = useState(0);
  const [loading, setLoading]     = useState(false);
  const [updatedAt, setUpdatedAt] = useState<Date | null>(null);
  const [countdown, setCountdown] = useState(REFRESH_INTERVAL / 1000);
  const timerRef = useRef<ReturnType<typeof setInterval> | null>(null);

  async function loadNews() {
    if (!ticker) return;
    setLoading(true);
    try {
      const companyName = selectedCompany || ticker || '';
      const rawNews = await fetchNewsForTicker(ticker ?? '', companyName);
      const { items, newsScore: ns } = await analyzeNewsSentiment(rawNews, companyName);
      setNewsItems(items);
      setNewsScore(ns);
      setUpdatedAt(new Date());
      setCountdown(REFRESH_INTERVAL / 1000);

      // 예측 점수 뉴스 반영 업데이트
      if (prediction && indicators.length > 0) {
        const updated = await window.ipcRenderer.invoke(
          'calculate-final-score', indicators, ns
        );
        const merged = { ...updated, generatedAt: new Date(updated.generatedAt) };
        setPrediction(merged);
        if (ticker && merged.grade) {
          window.ipcRenderer.invoke(
            'check-signal-auto-trade', ticker, merged.grade, ticker
          ).catch(() => {/* ignore */});
        }
      }
    } catch (e) {
      console.error('[NewsAnalysis] 로드 오류:', e);
    } finally {
      setLoading(false);
    }
  }

  useEffect(() => {
    if (!ticker) return;
    loadNews();

    timerRef.current = setInterval(() => {
      setCountdown(prev => {
        if (prev <= 1) { loadNews(); return REFRESH_INTERVAL / 1000; }
        return prev - 1;
      });
    }, 1000);

    return () => { if (timerRef.current) clearInterval(timerRef.current); };
  }, [ticker]);

  if (!ticker) {
    return (
      <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'center',
        height: '100%', color: '#787B86', flexDirection: 'column', gap: 8 }}>
        <span style={{ fontSize: 28 }}>📰</span>
        <span>종목을 선택하면 뉴스 분석이 시작됩니다</span>
      </div>
    );
  }

  if (loading && newsItems.length === 0) {
    return (
      <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'center',
        height: '100%', color: '#787B86' }}>
        뉴스 수집 및 감성 분석 중…
      </div>
    );
  }

  const posNews = [...newsItems].filter(n => n.sentiment === 'POSITIVE')
    .sort((a, b) => b.score - a.score).slice(0, 3);
  const negNews = [...newsItems].filter(n => n.sentiment === 'NEGATIVE')
    .sort((a, b) => a.score - b.score).slice(0, 3);

  const mins = Math.floor(countdown / 60);
  const secs = countdown % 60;

  return (
    <div style={{ display: 'flex', flexDirection: 'column', height: '100%' }}>
      {/* 헤더 */}
      <div style={{ padding: '10px 16px', background: '#1E222D', borderBottom: '1px solid #363A45',
        display: 'flex', justifyContent: 'space-between', alignItems: 'center', flexShrink: 0 }}>
        <span style={{ fontWeight: 700 }}>{ticker} 뉴스 감성 분석</span>
        <div style={{ display: 'flex', gap: 12, alignItems: 'center', fontSize: 12, color: '#787B86' }}>
          <span>다음 갱신: {mins}:{String(secs).padStart(2, '0')}</span>
          <button onClick={loadNews} disabled={loading} style={{
            background: '#2962FF', color: '#fff', border: 'none', borderRadius: 4,
            padding: '4px 12px', fontSize: 11, cursor: 'pointer', opacity: loading ? 0.6 : 1,
          }}>새로고침</button>
        </div>
      </div>

      {/* 스크롤 영역 */}
      <div style={{ flex: 1, overflowY: 'auto', padding: 16 }}>
        <ScoreCard newsScore={newsScore} count={newsItems.length} updatedAt={updatedAt} />
        <CategoryChart items={newsItems} />

        {/* 긍정 뉴스 TOP 3 */}
        {posNews.length > 0 && (
          <div style={{ background: '#1E222D', border: '1px solid #26A69A44', borderRadius: 8, marginBottom: 16, overflow: 'hidden' }}>
            <div style={{ padding: '10px 16px', borderBottom: '1px solid #2A2E39', fontSize: 13, fontWeight: 700, color: '#26A69A' }}>
              긍정 뉴스 TOP {posNews.length}
            </div>
            {posNews.map(n => <NewsCard key={n.id} item={n} highlight="pos" />)}
          </div>
        )}

        {/* 부정 뉴스 TOP 3 */}
        {negNews.length > 0 && (
          <div style={{ background: '#1E222D', border: '1px solid #EF535044', borderRadius: 8, marginBottom: 16, overflow: 'hidden' }}>
            <div style={{ padding: '10px 16px', borderBottom: '1px solid #2A2E39', fontSize: 13, fontWeight: 700, color: '#EF5350' }}>
              부정 뉴스 TOP {negNews.length}
            </div>
            {negNews.map(n => <NewsCard key={n.id} item={n} highlight="neg" />)}
          </div>
        )}

        {/* 전체 뉴스 목록 */}
        {newsItems.length > 0 ? (
          <div style={{ background: '#1E222D', border: '1px solid #363A45', borderRadius: 8, overflow: 'hidden' }}>
            <div style={{ padding: '10px 16px', borderBottom: '1px solid #2A2E39', fontSize: 13, fontWeight: 700 }}>
              전체 뉴스 ({newsItems.length}건)
            </div>
            {newsItems.map(n => <NewsCard key={n.id} item={n} highlight={null} />)}
          </div>
        ) : (
          <div style={{ textAlign: 'center', color: '#787B86', padding: 32 }}>
            {ticker} 관련 24시간 뉴스가 없습니다
          </div>
        )}
      </div>
    </div>
  );
};

export default NewsAnalysis;
