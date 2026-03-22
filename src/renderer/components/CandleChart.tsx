import { useEffect, useRef } from 'react';
import {
  createChart,
  CandlestickSeries,
  LineSeries,
  HistogramSeries,
  LineStyle,
} from 'lightweight-charts';
import type { IChartApi, Time } from 'lightweight-charts';
import type { CandleData } from '../types/stock';

// ── 타입 ─────────────────────────────────────────────────────────────────
interface ShowMA {
  ma5: boolean;
  ma20: boolean;
  ma60: boolean;
}

interface Props {
  candles: CandleData[];
  period: string;
  showMA: ShowMA;
  showBollinger: boolean;
  showIchimoku: boolean;
  onChartReady?: (chart: IChartApi) => void;
}

// ── 헬퍼 ─────────────────────────────────────────────────────────────────
function toDate(ts: number): string {
  const d = new Date(ts);
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
}

function calcSMA(values: number[], period: number): number[] {
  const out: number[] = [];
  for (let i = period - 1; i < values.length; i++) {
    out.push(values.slice(i - period + 1, i + 1).reduce((a, b) => a + b, 0) / period);
  }
  return out;
}

function calcBB(closes: number[], period = 20, mult = 2) {
  const out: { upper: number; middle: number; lower: number }[] = [];
  for (let i = period - 1; i < closes.length; i++) {
    const sl = closes.slice(i - period + 1, i + 1);
    const mean = sl.reduce((a, b) => a + b, 0) / period;
    const std = Math.sqrt(sl.reduce((a, b) => a + (b - mean) ** 2, 0) / period);
    out.push({ upper: mean + mult * std, middle: mean, lower: mean - mult * std });
  }
  return out;
}

function calcIchimoku(candles: CandleData[]) {
  function mid(arr: CandleData[], i: number, period: number) {
    const sl = arr.slice(Math.max(0, i - period + 1), i + 1);
    return (Math.max(...sl.map(c => c.high)) + Math.min(...sl.map(c => c.low))) / 2;
  }
  const n = candles.length;
  const tenkan: { time: string; value: number }[] = [];
  const kijun:  { time: string; value: number }[] = [];
  const spanA:  { time: string; value: number }[] = [];
  const spanB:  { time: string; value: number }[] = [];

  for (let i = 8; i < n; i++) {
    tenkan.push({ time: toDate(candles[i].timestamp), value: mid(candles, i, 9) });
  }
  for (let i = 25; i < n; i++) {
    const k = mid(candles, i, 26);
    const t = mid(candles, i, 9);
    kijun.push({ time: toDate(candles[i].timestamp), value: k });
    spanA.push({ time: toDate(candles[i].timestamp), value: (t + k) / 2 });
  }
  for (let i = 51; i < n; i++) {
    spanB.push({ time: toDate(candles[i].timestamp), value: mid(candles, i, 52) });
  }
  return { tenkan, kijun, spanA, spanB };
}

// ── 컴포넌트 ─────────────────────────────────────────────────────────────
const CandleChart = ({ candles, showMA, showBollinger, showIchimoku, onChartReady }: Props) => {
  const containerRef = useRef<HTMLDivElement>(null);

  // Series refs (chart 재생성 시 갱신됨)
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  const seriesRefs = useRef<Record<string, any>>({});

  // ── 차트 생성 / 데이터 설정 (candles 변경 시) ─────────────────────────
  useEffect(() => {
    if (!containerRef.current) return;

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
      timeScale: { borderColor: '#363A45', timeVisible: true },
      width: containerRef.current.clientWidth,
      height: containerRef.current.clientHeight,
    });

    // ── 캔들스틱 ─────────────────────────────────────────────────────────
    const candleSeries = chart.addSeries(CandlestickSeries, {
      upColor: '#26A69A',
      downColor: '#EF5350',
      borderVisible: false,
      wickUpColor: '#26A69A',
      wickDownColor: '#EF5350',
    });

    // ── 거래량 히스토그램 ─────────────────────────────────────────────────
    const volumeSeries = chart.addSeries(HistogramSeries, {
      priceScaleId: 'volume',
      priceFormat: { type: 'volume' },
    });
    chart.priceScale('volume').applyOptions({
      scaleMargins: { top: 0.8, bottom: 0 },
    });

    // ── 이동평균선 ────────────────────────────────────────────────────────
    const ma5Series  = chart.addSeries(LineSeries, { color: '#2962FF', lineWidth: 1, visible: showMA.ma5 });
    const ma20Series = chart.addSeries(LineSeries, { color: '#FF6D00', lineWidth: 2, visible: showMA.ma20 });
    const ma60Series = chart.addSeries(LineSeries, { color: '#AA00FF', lineWidth: 2, visible: showMA.ma60 });

    // ── 볼린저밴드 ────────────────────────────────────────────────────────
    const bbUpper  = chart.addSeries(LineSeries, { color: '#FFFFFF', lineWidth: 1, lineStyle: LineStyle.Dashed, visible: showBollinger });
    const bbMiddle = chart.addSeries(LineSeries, { color: '#787B86', lineWidth: 1, lineStyle: LineStyle.Dashed, visible: showBollinger });
    const bbLower  = chart.addSeries(LineSeries, { color: '#FFFFFF', lineWidth: 1, lineStyle: LineStyle.Dashed, visible: showBollinger });

    // ── 일목균형표 ────────────────────────────────────────────────────────
    const ichTenkan = chart.addSeries(LineSeries, { color: '#2962FF', lineWidth: 1, visible: showIchimoku });
    const ichKijun  = chart.addSeries(LineSeries, { color: '#EF5350', lineWidth: 1, visible: showIchimoku });
    const ichSpanA  = chart.addSeries(LineSeries, { color: '#26A69A', lineWidth: 1, lineStyle: LineStyle.Dashed, visible: showIchimoku });
    const ichSpanB  = chart.addSeries(LineSeries, { color: '#FF6D00', lineWidth: 1, lineStyle: LineStyle.Dashed, visible: showIchimoku });

    // refs 저장 (오버레이 토글용)
    seriesRefs.current = {
      ma5Series, ma20Series, ma60Series,
      bbUpper, bbMiddle, bbLower,
      ichTenkan, ichKijun, ichSpanA, ichSpanB,
    };

    // ── 데이터 설정 ───────────────────────────────────────────────────────
    if (candles.length > 0) {
      const sorted = [...candles].sort((a, b) => a.timestamp - b.timestamp);
      const closes = sorted.map(c => c.close);

      candleSeries.setData(
        sorted.map(c => ({
          time: toDate(c.timestamp) as Time,
          open: c.open, high: c.high, low: c.low, close: c.close,
        }))
      );

      volumeSeries.setData(
        sorted.map(c => ({
          time: toDate(c.timestamp) as Time,
          value: c.volume,
          color: c.close >= c.open ? '#26A69A44' : '#EF535044',
        }))
      );

      // MA5
      if (closes.length >= 5) {
        const ma5 = calcSMA(closes, 5);
        ma5Series.setData(sorted.slice(4).map((c, i) => ({
          time: toDate(c.timestamp) as Time, value: ma5[i],
        })));
      }
      // MA20
      if (closes.length >= 20) {
        const ma20 = calcSMA(closes, 20);
        ma20Series.setData(sorted.slice(19).map((c, i) => ({
          time: toDate(c.timestamp) as Time, value: ma20[i],
        })));
      }
      // MA60
      if (closes.length >= 60) {
        const ma60 = calcSMA(closes, 60);
        ma60Series.setData(sorted.slice(59).map((c, i) => ({
          time: toDate(c.timestamp) as Time, value: ma60[i],
        })));
      }

      // 볼린저밴드
      if (closes.length >= 20) {
        const bb = calcBB(closes);
        const bbBase = sorted.slice(19);
        bbUpper .setData(bbBase.map((c, i) => ({ time: toDate(c.timestamp) as Time, value: bb[i].upper  })));
        bbMiddle.setData(bbBase.map((c, i) => ({ time: toDate(c.timestamp) as Time, value: bb[i].middle })));
        bbLower .setData(bbBase.map((c, i) => ({ time: toDate(c.timestamp) as Time, value: bb[i].lower  })));
      }

      // 일목균형표
      if (sorted.length >= 52) {
        const ichi = calcIchimoku(sorted);
        ichTenkan.setData(ichi.tenkan as { time: Time; value: number }[]);
        ichKijun .setData(ichi.kijun  as { time: Time; value: number }[]);
        ichSpanA .setData(ichi.spanA  as { time: Time; value: number }[]);
        ichSpanB .setData(ichi.spanB  as { time: Time; value: number }[]);
      }

      // 전체 데이터를 로드하되, 초기 화면은 최근 3개월만 표시
      const now = new Date();
      const threeMonthsAgo = new Date();
      threeMonthsAgo.setMonth(now.getMonth() - 3);
      chart.timeScale().setVisibleRange({
        from: toDate(threeMonthsAgo.getTime()) as Time,
        to:   toDate(now.getTime()) as Time,
      });
    }

    onChartReady?.(chart);

    // ── ResizeObserver ────────────────────────────────────────────────────
    const ro = new ResizeObserver(entries => {
      for (const entry of entries) {
        chart.applyOptions({
          width:  entry.contentRect.width,
          height: entry.contentRect.height,
        });
      }
    });
    ro.observe(containerRef.current);

    return () => {
      ro.disconnect();
      chart.remove();
    };
  }, [candles]); // eslint-disable-line react-hooks/exhaustive-deps

  // ── 오버레이 표시/숨김 (토글 시) ─────────────────────────────────────
  useEffect(() => {
    seriesRefs.current.ma5Series ?.applyOptions({ visible: showMA.ma5  });
    seriesRefs.current.ma20Series?.applyOptions({ visible: showMA.ma20 });
    seriesRefs.current.ma60Series?.applyOptions({ visible: showMA.ma60 });
  }, [showMA]);

  useEffect(() => {
    seriesRefs.current.bbUpper ?.applyOptions({ visible: showBollinger });
    seriesRefs.current.bbMiddle?.applyOptions({ visible: showBollinger });
    seriesRefs.current.bbLower ?.applyOptions({ visible: showBollinger });
  }, [showBollinger]);

  useEffect(() => {
    seriesRefs.current.ichTenkan?.applyOptions({ visible: showIchimoku });
    seriesRefs.current.ichKijun ?.applyOptions({ visible: showIchimoku });
    seriesRefs.current.ichSpanA ?.applyOptions({ visible: showIchimoku });
    seriesRefs.current.ichSpanB ?.applyOptions({ visible: showIchimoku });
  }, [showIchimoku]);

  return <div ref={containerRef} style={{ width: '100%', height: '100%' }} />;
};

export default CandleChart;
