import { useState, useRef, useCallback } from 'react';
import { useAppStore } from '../store/useAppStore';
import { useStockData } from '../hooks/useStockData';
import { useIndicators } from '../hooks/useIndicators';
import CandleChart from '../components/CandleChart';
import SubIndicatorTabs from '../components/SubIndicatorTabs';
import type { IChartApi } from 'lightweight-charts';

type Period = '1D' | '1W' | '1M' | '3M' | '1Y';
const PERIODS: Period[] = ['1D', '1W', '1M', '3M', '1Y'];

const ChartDetail = () => {
  const ticker      = useAppStore(s => s.selectedTicker);
  const companyName = useAppStore(s => s.selectedCompanyName);

  const [period, setPeriod]           = useState<Period>('1D');
  const [showMA, setShowMA]           = useState({ ma5: false, ma20: true, ma60: false });
  const [showBollinger, setShowBoll]  = useState(false);
  const [showIchimoku, setShowIchi]   = useState(false);

  // ── 차트 동기화 ────────────────────────────────────────────────────────
  const mainChartRef = useRef<IChartApi | null>(null);
  const subChartRef  = useRef<IChartApi | null>(null);
  const isSyncing    = useRef(false);

  function connectSync(main: IChartApi, sub: IChartApi) {
    main.timeScale().subscribeVisibleLogicalRangeChange(range => {
      if (isSyncing.current || !range) return;
      isSyncing.current = true;
      sub.timeScale().setVisibleLogicalRange(range);
      isSyncing.current = false;
    });
    sub.timeScale().subscribeVisibleLogicalRangeChange(range => {
      if (isSyncing.current || !range) return;
      isSyncing.current = true;
      main.timeScale().setVisibleLogicalRange(range);
      isSyncing.current = false;
    });
  }

  const handleMainChartReady = useCallback((chart: IChartApi) => {
    mainChartRef.current = chart;
    if (subChartRef.current) connectSync(chart, subChartRef.current);
  }, []); // eslint-disable-line react-hooks/exhaustive-deps

  const handleSubChartReady = useCallback((chart: IChartApi) => {
    subChartRef.current = chart;
    if (mainChartRef.current) connectSync(mainChartRef.current, chart);
  }, []); // eslint-disable-line react-hooks/exhaustive-deps

  const { candles, currentPrice, change, changePct, isLoading, error } =
    useStockData(ticker, period);

  useIndicators();

  const priceColor =
    change > 0 ? '#26A69A' : change < 0 ? '#EF5350' : '#D1D4DC';

  if (!ticker) {
    return (
      <div style={{
        display: 'flex', alignItems: 'center', justifyContent: 'center',
        height: '100%', color: '#787B86', flexDirection: 'column', gap: 8,
      }}>
        <span style={{ fontSize: 32 }}>📈</span>
        <span>상단 검색창에서 종목코드를 입력하세요</span>
        <span style={{ fontSize: 12 }}>예: 005930 (삼성전자)</span>
      </div>
    );
  }

  return (
    <div style={{ display: 'flex', flexDirection: 'column', height: '100%' }}>

      {/* ── 헤더: 종목 정보 ──────────────────────────────────────────────── */}
      <div style={{
        display: 'flex', alignItems: 'center', gap: 16,
        padding: '8px 16px', background: '#1E222D',
        borderBottom: '1px solid #363A45', flexShrink: 0,
      }}>
        <span style={{ fontSize: 18, fontWeight: 700 }}>{companyName || ticker}</span>
        {companyName && <span style={{ fontSize: 13, color: '#787B86' }}>{ticker}</span>}

        {isLoading && (
          <span style={{ color: '#787B86', fontSize: 12 }}>로딩 중…</span>
        )}
        {error && (
          <span style={{ color: '#EF5350', fontSize: 12 }}>⚠ {error}</span>
        )}

        {currentPrice > 0 && !isLoading && (
          <>
            <span style={{ fontSize: 22, fontWeight: 700, color: priceColor }}>
              {currentPrice.toLocaleString()}
            </span>
            <span style={{ fontSize: 14, color: priceColor }}>
              {change >= 0 ? '+' : ''}{change.toLocaleString()}
            </span>
            <span style={{ fontSize: 14, color: priceColor }}>
              ({changePct >= 0 ? '+' : ''}{changePct.toFixed(2)}%)
            </span>
          </>
        )}
      </div>

      {/* ── 컨트롤: 기간 + 오버레이 ─────────────────────────────────────── */}
      <div style={{
        display: 'flex', alignItems: 'center', gap: 12,
        padding: '6px 16px', background: '#1E222D',
        borderBottom: '1px solid #363A45', flexShrink: 0, flexWrap: 'wrap',
      }}>
        {/* 기간 선택 */}
        <div style={{ display: 'flex', gap: 4 }}>
          {PERIODS.map(p => (
            <button
              key={p}
              onClick={() => setPeriod(p)}
              style={{
                padding: '3px 10px', fontSize: 12, borderRadius: 4, cursor: 'pointer',
                background: period === p ? '#2962FF' : '#2A2E39',
                color:      period === p ? '#fff'    : '#787B86',
                border: 'none',
              }}
            >
              {p}
            </button>
          ))}
        </div>

        <div style={{ width: 1, height: 20, background: '#363A45' }} />

        {/* 오버레이 토글 */}
        {(
          [
            {
              label: 'MA5',
              active: showMA.ma5,
              onClick: () => setShowMA(s => ({ ...s, ma5: !s.ma5 })),
            },
            {
              label: 'MA20',
              active: showMA.ma20,
              onClick: () => setShowMA(s => ({ ...s, ma20: !s.ma20 })),
            },
            {
              label: 'MA60',
              active: showMA.ma60,
              onClick: () => setShowMA(s => ({ ...s, ma60: !s.ma60 })),
            },
            {
              label: '볼린저밴드',
              active: showBollinger,
              onClick: () => setShowBoll(b => !b),
            },
            {
              label: '일목균형표',
              active: showIchimoku,
              onClick: () => setShowIchi(b => !b),
            },
          ] as const
        ).map(btn => (
          <button
            key={btn.label}
            onClick={btn.onClick}
            style={{
              padding: '3px 10px', fontSize: 12, borderRadius: 4, cursor: 'pointer',
              background: btn.active ? '#2A2E39'  : 'transparent',
              color:      btn.active ? '#D1D4DC'  : '#787B86',
              border:     btn.active ? '1px solid #2962FF' : '1px solid #363A45',
            }}
          >
            {btn.label}
          </button>
        ))}
      </div>

      {/* ── 메인 차트 ────────────────────────────────────────────────────── */}
      <div style={{ flex: 1, minHeight: 0 }}>
        {candles.length > 0 ? (
          <CandleChart
            candles={candles}
            period={period}
            showMA={showMA}
            showBollinger={showBollinger}
            showIchimoku={showIchimoku}
            onChartReady={handleMainChartReady}
          />
        ) : (
          <div style={{
            display: 'flex', alignItems: 'center', justifyContent: 'center',
            height: '100%', color: '#787B86',
          }}>
            {isLoading ? '데이터 로드 중…' : '데이터 없음'}
          </div>
        )}
      </div>

      {/* ── 보조 지표 탭 ─────────────────────────────────────────────────── */}
      <div style={{ height: 160, flexShrink: 0 }}>
        <SubIndicatorTabs candles={candles} onChartReady={handleSubChartReady} />
      </div>
    </div>
  );
};

export default ChartDetail;
