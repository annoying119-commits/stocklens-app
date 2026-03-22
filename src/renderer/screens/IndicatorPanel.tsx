import { useAppStore } from '../store/useAppStore';
import { useIndicators } from '../hooks/useIndicators';
import type { IndicatorResult, Signal, Strength } from '../types/stock';

// ── 색상 매핑 ─────────────────────────────────────────────────────────────
const SIG_COLOR: Record<Signal, string> = {
  POSITIVE: '#26A69A',
  NEGATIVE: '#EF5350',
  NEUTRAL:  '#787B86',
};
const SIG_LABEL: Record<Signal, string> = {
  POSITIVE: '긍정적',
  NEGATIVE: '부정적',
  NEUTRAL:  '중립',
};
const STR_WIDTH: Record<Strength, string> = {
  STRONG:   '100%',
  MODERATE: '60%',
  WEAK:     '30%',
};

// ── 게이지 컴포넌트 ────────────────────────────────────────────────────────
function ScoreGauge({ score }: { score: number }) {
  const pct    = Math.max(-100, Math.min(100, score));
  const center = 50; // %
  const width  = Math.abs(pct) / 2; // 0~50%
  const left   = pct >= 0 ? center : center - width;
  const barColor = pct > 10 ? '#26A69A' : pct < -10 ? '#EF5350' : '#787B86';
  const label  = pct > 0 ? `+${pct.toFixed(1)}` : pct.toFixed(1);

  return (
    <div style={{ padding: '12px 16px', background: '#1E222D', borderBottom: '1px solid #363A45' }}>
      <div style={{ display: 'flex', justifyContent: 'space-between', marginBottom: 6 }}>
        <span style={{ fontSize: 12, color: '#787B86' }}>기술 분석 종합 점수</span>
        <span style={{ fontSize: 16, fontWeight: 700, color: barColor }}>{label}</span>
      </div>
      <div style={{ position: 'relative', height: 8, background: '#2A2E39', borderRadius: 4 }}>
        {/* 중심 기준선 */}
        <div style={{
          position: 'absolute', left: '50%', top: 0, bottom: 0,
          width: 1, background: '#363A45',
        }} />
        {/* 점수 바 */}
        <div style={{
          position: 'absolute', top: 0, bottom: 0, borderRadius: 4,
          left: `${left}%`, width: `${width}%`,
          background: barColor, transition: 'all 0.4s ease',
          minWidth: 2,
        }} />
      </div>
      <div style={{ display: 'flex', justifyContent: 'space-between', marginTop: 4, fontSize: 10, color: '#363A45' }}>
        <span>-100</span><span>0</span><span>+100</span>
      </div>
    </div>
  );
}

// ── 지표 카드 ─────────────────────────────────────────────────────────────
function IndicatorCard({ ind }: { ind: IndicatorResult }) {
  const color = SIG_COLOR[ind.signal];
  return (
    <div style={{
      display: 'flex', alignItems: 'flex-start', gap: 12,
      padding: '10px 16px', borderBottom: '1px solid #2A2E39',
    }}>
      {/* 신호등 */}
      <div style={{ fontSize: 18, marginTop: 2, color, flexShrink: 0 }}>●</div>

      <div style={{ flex: 1, minWidth: 0 }}>
        {/* 헤더 */}
        <div style={{ display: 'flex', alignItems: 'center', gap: 8, marginBottom: 4 }}>
          <span style={{ fontSize: 13, fontWeight: 600 }}>{ind.name}</span>
          <span style={{ fontSize: 10, color: '#787B86' }}>{ind.id}</span>
          {/* 신호 배지 */}
          <span style={{
            fontSize: 11, padding: '1px 8px', borderRadius: 10,
            background: `${color}22`, color, border: `1px solid ${color}55`,
            marginLeft: 'auto', flexShrink: 0,
          }}>
            {SIG_LABEL[ind.signal]}
          </span>
        </div>

        {/* 강도 바 */}
        <div style={{ height: 4, background: '#2A2E39', borderRadius: 2, marginBottom: 5 }}>
          <div style={{
            height: '100%', borderRadius: 2,
            width: STR_WIDTH[ind.strength],
            background: color,
            transition: 'width 0.4s ease',
          }} />
        </div>

        {/* 판정 근거 */}
        <div style={{ fontSize: 11, color: '#787B86', lineHeight: 1.4 }}>{ind.reason}</div>
      </div>
    </div>
  );
}

// ── 메인 화면 ─────────────────────────────────────────────────────────────
const IndicatorPanel = () => {
  useIndicators(); // candleData 변경 시 자동 계산

  const indicators  = useAppStore(s => s.indicators);
  const prediction  = useAppStore(s => s.prediction);
  const ticker      = useAppStore(s => s.selectedTicker);
  const isLoading   = useAppStore(s => s.isLoading);

  if (!ticker) {
    return (
      <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'center', height: '100%', color: '#787B86', flexDirection: 'column', gap: 8 }}>
        <span style={{ fontSize: 28 }}>📊</span>
        <span>종목을 선택하면 지표 분석이 시작됩니다</span>
      </div>
    );
  }

  if (isLoading || indicators.length === 0) {
    return (
      <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'center', height: '100%', color: '#787B86' }}>
        {isLoading ? '지표 계산 중…' : '차트 화면에서 종목 데이터를 먼저 로드하세요'}
      </div>
    );
  }

  // 집계
  const pos = indicators.filter(i => i.signal === 'POSITIVE').length;
  const neg = indicators.filter(i => i.signal === 'NEGATIVE').length;
  const neu = indicators.filter(i => i.signal === 'NEUTRAL').length;
  const techScore = prediction?.technicalScore ?? 0;

  const CONF_COLOR = { HIGH: '#26A69A', MEDIUM: '#F0B429', LOW: '#EF5350' };
  const confColor = prediction ? CONF_COLOR[prediction.confidence] : '#787B86';

  return (
    <div style={{ display: 'flex', flexDirection: 'column', height: '100%' }}>
      {/* 게이지 */}
      <ScoreGauge score={techScore} />

      {/* 지표 목록 */}
      <div style={{ flex: 1, overflowY: 'auto' }}>
        {indicators.map(ind => (
          <IndicatorCard key={ind.id} ind={ind} />
        ))}
      </div>

      {/* 하단 요약 */}
      <div style={{
        display: 'flex', alignItems: 'center', gap: 16,
        padding: '8px 16px', background: '#1E222D',
        borderTop: '1px solid #363A45', flexShrink: 0, flexWrap: 'wrap',
      }}>
        <span style={{ color: '#26A69A', fontSize: 13 }}>▲ 긍정 {pos}개</span>
        <span style={{ color: '#787B86', fontSize: 13 }}>— 중립 {neu}개</span>
        <span style={{ color: '#EF5350', fontSize: 13 }}>▼ 부정 {neg}개</span>

        {prediction && (
          <span style={{ marginLeft: 'auto', fontSize: 12, color: confColor, border: `1px solid ${confColor}`, borderRadius: 10, padding: '1px 10px' }}>
            신뢰도 {prediction.confidence}
          </span>
        )}
      </div>
    </div>
  );
};

export default IndicatorPanel;
