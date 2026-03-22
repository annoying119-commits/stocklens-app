import { useState, useEffect } from 'react';
import { useNavigate } from 'react-router-dom';
import { useAppStore } from '../store/useAppStore';
import { generatePredictionSummary } from '../services/claudeService';
import type { Grade } from '../types/stock';

interface CompanyProfile {
  industry:  string;  // 산업분류
  mainBiz:   string;  // 주요산업
  marketCap: string;  // 시가총액
  updatedAt: number;
}

type FetchResult = CompanyProfile | { error: string } | null;

const GRADE_STYLE: Record<Grade, { bg: string; color: string; label: string }> = {
  A: { bg: '#1B5E20', color: '#69F0AE', label: '강한 매수' },
  B: { bg: '#2E7D32', color: '#A5D6A7', label: '매수 우위' },
  C: { bg: '#3E2723', color: '#FFF176', label: '중립 관망' },
  D: { bg: '#7f1010', color: '#FFCDD2', label: '매도 우위' },
  E: { bg: '#4A148C', color: '#E1BEE7', label: '강한 매도' },
};

const CONF_COLOR = { HIGH: '#26A69A', MEDIUM: '#F0B429', LOW: '#EF5350' } as const;

function ScoreBar({ value }: { value: number }) {
  const pct   = Math.max(-100, Math.min(100, value));
  const color = pct > 14 ? '#26A69A' : pct < -14 ? '#EF5350' : '#787B86';
  const left  = pct >= 0 ? 50 : 50 - Math.abs(pct) / 2;
  const width = Math.max(Math.abs(pct) / 2, 1);

  return (
    <div style={{ position: 'relative', height: 8, background: '#2A2E39', borderRadius: 4, margin: '8px 0' }}>
      <div style={{ position: 'absolute', left: '50%', top: 0, bottom: 0, width: 1, background: '#363A45' }} />
      <div style={{ position: 'absolute', top: 0, bottom: 0, borderRadius: 4,
        left: `${left}%`, width: `${width}%`, background: color, transition: 'all 0.4s ease' }} />
    </div>
  );
}

const PredictionResult = () => {
  const navigate   = useNavigate();
  const ticker     = useAppStore(s => s.selectedTicker);
  const prediction = useAppStore(s => s.prediction);
  const indicators = useAppStore(s => s.indicators);
  const newsItems  = useAppStore(s => s.newsItems);

  const [aiSummary, setAiSummary]           = useState('');
  const [summaryLoading, setSummaryLoading] = useState(false);
  const [profile, setProfile]       = useState<CompanyProfile | null>(null);
  const [profileLoading, setProfileLoading] = useState(true);
  const [profileMsg, setProfileMsg] = useState('');

  useEffect(() => {
    if (!prediction || !ticker) return;
    setSummaryLoading(true);
    generatePredictionSummary(indicators, newsItems, prediction, ticker)
      .then(s => setAiSummary(s))
      .catch(() => setAiSummary(prediction.summary))
      .finally(() => setSummaryLoading(false));
  }, [prediction?.generatedAt?.getTime()]);

  useEffect(() => {
    if (!ticker) return;
    setProfile(null);
    setProfileMsg('');
    setProfileLoading(true);
    window.ipcRenderer.invoke('get-company-profile', ticker)
      .then((cached: CompanyProfile | null) => {
        if (cached) setProfile(cached);
        else setProfileMsg('기업 정보가 없습니다. 아래 버튼으로 불러오세요.');
      })
      .catch(() => setProfileMsg('캐시 로딩 실패'))
      .finally(() => setProfileLoading(false));
  }, [ticker]);

  async function handleFetchProfile() {
    if (!ticker) return;
    setProfileLoading(true);
    setProfileMsg('');
    const res: FetchResult = await window.ipcRenderer.invoke('fetch-company-profile', ticker)
      .catch(() => ({ error: 'FETCH_ERROR' }));
    if (!res) {
      setProfileMsg('정보를 찾을 수 없습니다.');
    } else if ('error' in res) {
      setProfileMsg('국내 종목만 지원됩니다. (6자리 종목코드)');
    } else {
      setProfile(res as CompanyProfile);
    }
    setProfileLoading(false);
  }

  if (!ticker) {
    return (
      <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'center',
        height: '100%', color: '#787B86', flexDirection: 'column', gap: 8 }}>
        <span style={{ fontSize: 28 }}>🎯</span>
        <span>종목을 선택하면 종합 예측이 표시됩니다</span>
      </div>
    );
  }

  if (!prediction) {
    return (
      <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'center',
        height: '100%', color: '#787B86' }}>
        차트 화면에서 종목 데이터를 먼저 로드하세요
      </div>
    );
  }

  const gs      = GRADE_STYLE[prediction.grade];
  const confCol = CONF_COLOR[prediction.confidence];
  const techPct = prediction.technicalScore;
  const newsPct = prediction.newsScore;
  const techCol = techPct > 14 ? '#26A69A' : techPct < -14 ? '#EF5350' : '#787B86';
  const newsCol = newsPct > 14 ? '#26A69A' : newsPct < -14 ? '#EF5350' : '#787B86';

  return (
    <div style={{ display: 'flex', flexDirection: 'column', height: '100%',
      overflowY: 'auto', padding: 16, gap: 14 }}>

      {/* ① 메인 등급 카드 */}
      <div style={{ background: gs.bg, borderRadius: 10, padding: 24,
        display: 'flex', alignItems: 'center', gap: 24 }}>
        <div style={{ textAlign: 'center', flexShrink: 0 }}>
          <div style={{ fontSize: 64, fontWeight: 900, color: gs.color, lineHeight: 1 }}>
            {prediction.grade}
          </div>
          <div style={{ fontSize: 13, color: gs.color, marginTop: 4 }}>{gs.label}</div>
        </div>
        <div style={{ flex: 1 }}>
          <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
            <span style={{ fontSize: 12, color: gs.color, opacity: 0.8 }}>종합 점수</span>
            <span style={{ fontSize: 22, fontWeight: 700, color: gs.color }}>
              {prediction.compositeScore > 0 ? '+' : ''}{prediction.compositeScore.toFixed(1)}
            </span>
          </div>
          <ScoreBar value={prediction.compositeScore} />
          <div style={{ display: 'flex', justifyContent: 'flex-end', marginTop: 8 }}>
            <span style={{ fontSize: 12, padding: '2px 12px', borderRadius: 10,
              border: `1px solid ${confCol}`, color: confCol }}>
              신뢰도 {prediction.confidence}
            </span>
          </div>
        </div>
      </div>

      {/* ② 기업 정보 */}
      <div style={{ background: '#1E222D', border: '1px solid #363A45', borderRadius: 8, padding: 16 }}>
        <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: 12 }}>
          <div style={{ fontSize: 13, fontWeight: 700, color: '#D1D4DC' }}>기업 정보</div>
          <button
            onClick={handleFetchProfile}
            disabled={profileLoading}
            style={{
              fontSize: 11, padding: '3px 10px', borderRadius: 4, cursor: profileLoading ? 'not-allowed' : 'pointer',
              border: '1px solid #363A45', background: '#2A2E39',
              color: profileLoading ? '#555B6E' : '#787B86',
            }}
          >
            {profileLoading ? '로딩 중…' : profile ? '업데이트' : '불러오기'}
          </button>
        </div>

        {profileLoading ? (
          <div style={{ fontSize: 12, color: '#555B6E' }}>불러오는 중…</div>
        ) : profile ? (
          <div style={{ display: 'flex', flexDirection: 'column', gap: 10 }}>
            <div style={{ display: 'flex', gap: 10, flexWrap: 'wrap' }}>
              {[
                { label: '산업분류', value: profile.industry },
                { label: '시가총액', value: profile.marketCap },
              ].map(({ label, value }) => value ? (
                <div key={label} style={{ background: '#2A2E39', borderRadius: 6, padding: '8px 12px', flex: 1, minWidth: 100 }}>
                  <div style={{ fontSize: 10, color: '#555B6E', marginBottom: 4 }}>{label}</div>
                  <div style={{ fontSize: 13, fontWeight: 600, color: '#D1D4DC' }}>{value}</div>
                </div>
              ) : null)}
            </div>
            {profile.mainBiz && (
              <div style={{ background: '#2A2E39', borderRadius: 6, padding: '10px 12px' }}>
                <div style={{ fontSize: 10, color: '#555B6E', marginBottom: 6 }}>주요산업</div>
                <div style={{ fontSize: 12, color: '#A0A4AE', lineHeight: 1.7 }}>{profile.mainBiz}</div>
              </div>
            )}
            <div style={{ textAlign: 'right' }}>
              <span style={{ fontSize: 10, color: '#363A45' }}>
                업데이트: {new Date(profile.updatedAt).toLocaleDateString('ko-KR')}
              </span>
            </div>
          </div>
        ) : (
          <div style={{ fontSize: 12, color: '#555B6E' }}>
            {profileMsg || '기업 정보가 없습니다. 위 버튼으로 불러오세요.'}
          </div>
        )}
      </div>

      {/* ④ 기여도 분석 */}
      <div style={{ background: '#1E222D', border: '1px solid #363A45', borderRadius: 8, padding: 16 }}>
        <div style={{ fontSize: 13, fontWeight: 700, marginBottom: 12 }}>기여도 분석</div>
        <div style={{ display: 'flex', gap: 12 }}>
          <div style={{ flex: 3, background: '#2A2E39', borderRadius: 6, padding: '10px 14px' }}>
            <div style={{ fontSize: 11, color: '#787B86', marginBottom: 2 }}>기술 분석 (60%)</div>
            <div style={{ fontSize: 18, fontWeight: 700, color: techCol }}>
              {techPct > 0 ? '+' : ''}{techPct.toFixed(1)}
            </div>
            <div style={{ height: 4, background: '#363A45', borderRadius: 2, marginTop: 6 }}>
              <div style={{ height: '100%', borderRadius: 2, background: techCol,
                width: `${Math.abs(techPct)}%`, transition: 'width 0.4s ease' }} />
            </div>
          </div>
          <div style={{ flex: 2, background: '#2A2E39', borderRadius: 6, padding: '10px 14px' }}>
            <div style={{ fontSize: 11, color: '#787B86', marginBottom: 2 }}>뉴스 분석 (40%)</div>
            <div style={{ fontSize: 18, fontWeight: 700, color: newsCol }}>
              {newsPct > 0 ? '+' : ''}{newsPct.toFixed(1)}
            </div>
            <div style={{ height: 4, background: '#363A45', borderRadius: 2, marginTop: 6 }}>
              <div style={{ height: '100%', borderRadius: 2, background: newsCol,
                width: `${Math.abs(newsPct)}%`, transition: 'width 0.4s ease' }} />
            </div>
          </div>
        </div>
      </div>

      {/* ⑤ 상승 / 하락 요인 */}
      <div style={{ display: 'flex', gap: 12 }}>
        <div style={{ flex: 1, background: '#1E222D', border: '1px solid #26A69A44',
          borderRadius: 8, padding: 14 }}>
          <div style={{ fontSize: 12, fontWeight: 700, color: '#26A69A', marginBottom: 10 }}>상승 요인</div>
          {prediction.bullishFactors.length > 0
            ? prediction.bullishFactors.map((f, i) => (
                <div key={i} style={{ display: 'flex', gap: 6, marginBottom: 8, fontSize: 11 }}>
                  <span style={{ color: '#26A69A', flexShrink: 0 }}>▲</span>
                  <span style={{ color: '#D1D4DC', lineHeight: 1.4 }}>{f}</span>
                </div>
              ))
            : <div style={{ fontSize: 11, color: '#787B86' }}>없음</div>}
        </div>
        <div style={{ flex: 1, background: '#1E222D', border: '1px solid #EF535044',
          borderRadius: 8, padding: 14 }}>
          <div style={{ fontSize: 12, fontWeight: 700, color: '#EF5350', marginBottom: 10 }}>하락 요인</div>
          {prediction.bearishFactors.length > 0
            ? prediction.bearishFactors.map((f, i) => (
                <div key={i} style={{ display: 'flex', gap: 6, marginBottom: 8, fontSize: 11 }}>
                  <span style={{ color: '#EF5350', flexShrink: 0 }}>▼</span>
                  <span style={{ color: '#D1D4DC', lineHeight: 1.4 }}>{f}</span>
                </div>
              ))
            : <div style={{ fontSize: 11, color: '#787B86' }}>없음</div>}
        </div>
      </div>

      {/* ⑥ AI 종합 분석 요약 */}
      <div style={{ background: '#1E222D', border: '1px solid #2962FF44', borderRadius: 8, padding: 16 }}>
        <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: 10 }}>
          <div style={{ fontSize: 13, fontWeight: 700, color: '#2962FF' }}>AI 종합 분석</div>
          <div style={{ fontSize: 10, color: '#787B86' }}>
            생성: {new Date(prediction.generatedAt).toLocaleTimeString('ko-KR')}
          </div>
        </div>
        {summaryLoading
          ? <div style={{ color: '#787B86', fontSize: 12 }}>분석 요약 생성 중…</div>
          : <div style={{ fontSize: 12, color: '#D1D4DC', lineHeight: 1.7 }}>
              {aiSummary || prediction.summary}
            </div>}
      </div>

      {/* ⑦ 모의 투자로 이동 */}
      <button onClick={() => navigate('/order')} style={{
        background: '#2962FF', color: '#fff', border: 'none',
        borderRadius: 8, padding: '12px 0', fontSize: 14, fontWeight: 700,
        cursor: 'pointer', width: '100%',
      }}>
        모의 투자로 이동 →
      </button>
    </div>
  );
};

export default PredictionResult;
