import { useState, useEffect, useRef } from 'react';
import {
  createChart,
  LineSeries,
  HistogramSeries,
  LineStyle,
} from 'lightweight-charts';
import type { IChartApi, Time } from 'lightweight-charts';
import { MACD, RSI, Stochastic } from 'technicalindicators';
import type { CandleData } from '../types/stock';

// ── 타입 ─────────────────────────────────────────────────────────────────
type Tab = 'MACD' | 'RSI' | '스토캐스틱';
const TABS: Tab[] = ['MACD', 'RSI', '스토캐스틱'];

interface Props {
  candles: CandleData[];
  onChartReady?: (chart: IChartApi) => void;
}

// ── 헬퍼 ─────────────────────────────────────────────────────────────────
function toDate(ts: number): string {
  const d = new Date(ts);
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
}

// 수평 기준선 (상수 LineSeries)
function makeHline(
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  chart: any,
  times: string[],
  price: number,
  color: string,
  style: number = LineStyle.Dashed
) {
  const s = chart.addSeries(LineSeries, { color, lineWidth: 1, lineStyle: style, priceLineVisible: false, lastValueVisible: false });
  s.setData(times.map(t => ({ time: t as Time, value: price })));
  return s;
}

// ── 컴포넌트 ─────────────────────────────────────────────────────────────
const SubIndicatorTabs = ({ candles, onChartReady }: Props) => {
  const [activeTab, setActiveTab] = useState<Tab>('MACD');
  const containerRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (!containerRef.current || candles.length < 35) return;

    const sorted = [...candles].sort((a, b) => a.timestamp - b.timestamp);
    const closes = sorted.map(c => c.close);
    const highs  = sorted.map(c => c.high);
    const lows   = sorted.map(c => c.low);

    const chart = createChart(containerRef.current, {
      layout: {
        background: { color: '#131722' },
        textColor: '#D1D4DC',
      },
      grid: {
        vertLines: { color: '#2A2E39' },
        horzLines: { color: '#2A2E39' },
      },
      rightPriceScale: { borderColor: '#363A45' },
      timeScale: { borderColor: '#363A45', visible: false },
      width:  containerRef.current.clientWidth,
      height: containerRef.current.clientHeight,
      crosshair: { horzLine: { labelVisible: false } },
    });

    // ── MACD ─────────────────────────────────────────────────────────────
    if (activeTab === 'MACD') {
      const macdResult = MACD.calculate({
        values: closes,
        fastPeriod: 12,
        slowPeriod: 26,
        signalPeriod: 9,
        SimpleMAOscillator: false,
        SimpleMASignal: false,
      });

      const offset = sorted.length - macdResult.length;
      const times  = sorted.slice(offset).map(c => toDate(c.timestamp));

      // MACD 라인
      const macdLine = chart.addSeries(LineSeries, { color: '#2962FF', lineWidth: 1, priceLineVisible: false });
      macdLine.setData(times.map((t, i) => ({
        time: t as Time,
        value: macdResult[i].MACD ?? 0,
      })));

      // 시그널 라인
      const sigLine = chart.addSeries(LineSeries, { color: '#FF6D00', lineWidth: 1, priceLineVisible: false });
      sigLine.setData(times.map((t, i) => ({
        time: t as Time,
        value: macdResult[i].signal ?? 0,
      })));

      // 히스토그램
      const histSeries = chart.addSeries(HistogramSeries, { priceLineVisible: false });
      histSeries.setData(times.map((t, i) => {
        const h = macdResult[i].histogram ?? 0;
        return {
          time: t as Time,
          value: h,
          color: h >= 0 ? '#26A69A' : '#EF5350',
        };
      }));

      // 0 기준선
      makeHline(chart, times, 0, '#FFFFFF', LineStyle.Dashed);
    }

    // ── RSI ──────────────────────────────────────────────────────────────
    if (activeTab === 'RSI') {
      const rsiResult = RSI.calculate({ values: closes, period: 14 });
      const offset    = sorted.length - rsiResult.length;
      const times     = sorted.slice(offset).map(c => toDate(c.timestamp));

      const rsiLine = chart.addSeries(LineSeries, { color: '#FFFFFF', lineWidth: 1, priceLineVisible: false });
      rsiLine.setData(times.map((t, i) => ({
        time: t as Time, value: rsiResult[i],
      })));

      makeHline(chart, times, 70, '#EF5350', LineStyle.Dashed); // 과매수
      makeHline(chart, times, 50, '#787B86', LineStyle.Dashed); // 중립
      makeHline(chart, times, 30, '#26A69A', LineStyle.Dashed); // 과매도

      chart.priceScale('right').applyOptions({ autoScale: false });
    }

    // ── 스토캐스틱 ────────────────────────────────────────────────────────
    if (activeTab === '스토캐스틱') {
      const stochResult = Stochastic.calculate({
        high: highs, low: lows, close: closes,
        period: 14, signalPeriod: 3,
      });

      const offset = sorted.length - stochResult.length;
      const times  = sorted.slice(offset).map(c => toDate(c.timestamp));

      const kLine = chart.addSeries(LineSeries, { color: '#FFFFFF', lineWidth: 1, priceLineVisible: false });
      kLine.setData(times.map((t, i) => ({
        time: t as Time, value: stochResult[i].k,
      })));

      const dLine = chart.addSeries(LineSeries, { color: '#FF6D00', lineWidth: 1, priceLineVisible: false });
      dLine.setData(times.map((t, i) => ({
        time: t as Time, value: stochResult[i].d,
      })));

      makeHline(chart, times, 80, '#EF5350', LineStyle.Dashed);
      makeHline(chart, times, 20, '#26A69A', LineStyle.Dashed);

      chart.priceScale('right').applyOptions({ autoScale: false });
    }

    chart.timeScale().fitContent();
    onChartReady?.(chart);

    const ro = new ResizeObserver(entries => {
      for (const e of entries) {
        chart.applyOptions({ width: e.contentRect.width, height: e.contentRect.height });
      }
    });
    ro.observe(containerRef.current!);

    return () => {
      ro.disconnect();
      chart.remove();
    };
  }, [activeTab, candles]);

  return (
    <div style={{ display: 'flex', flexDirection: 'column', height: '100%', borderTop: '1px solid #363A45' }}>
      {/* 탭 바 */}
      <div style={{ display: 'flex', gap: 2, padding: '4px 8px', background: '#1E222D', flexShrink: 0 }}>
        {TABS.map(tab => (
          <button
            key={tab}
            onClick={() => setActiveTab(tab)}
            style={{
              padding: '3px 12px',
              fontSize: 12,
              borderRadius: 4,
              background: activeTab === tab ? '#2A2E39' : 'transparent',
              color: activeTab === tab ? '#D1D4DC' : '#787B86',
              border: activeTab === tab ? '1px solid #363A45' : '1px solid transparent',
              cursor: 'pointer',
            }}
          >
            {tab}
          </button>
        ))}
      </div>

      {/* 차트 컨테이너 */}
      <div ref={containerRef} style={{ flex: 1, minHeight: 0 }} />
    </div>
  );
};

export default SubIndicatorTabs;
