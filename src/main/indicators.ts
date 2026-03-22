/**
 * StockLens — 10개 기술 지표 계산 엔진 (메인 프로세스)
 * technicalindicators 라이브러리 사용
 */
import * as ti from 'technicalindicators';
const tiAny = ti as unknown as Record<string, ((...args: unknown[]) => unknown) | undefined>;
const { ADX, SMA, EMA, MACD, RSI, ROC, Stochastic, BollingerBands, OBV, MFI } = ti;

import type {
  CandleData, IndicatorResult, FinalPrediction,
  Signal, Strength, Grade,
} from '../renderer/types/stock';

// ── 공통 헬퍼 ─────────────────────────────────────────────────────────────

function score(signal: Signal, strength: Strength): number {
  if (signal === 'NEUTRAL') return 0;
  const dir = signal === 'POSITIVE' ? 1 : -1;
  const mag = strength === 'STRONG' ? 0.9 : strength === 'MODERATE' ? 0.6 : 0.3;
  return dir * mag;
}

function result(
  id: string, name: string,
  signal: Signal, strength: Strength,
  values: Record<string, number>, reason: string
): IndicatorResult {
  return { id, name, signal, strength, score: score(signal, strength), values, reason };
}

function neutral(id: string, name: string, reason = '신호 없음'): IndicatorResult {
  return { id, name, signal: 'NEUTRAL', strength: 'WEAK', score: 0, values: {}, reason };
}

function midHL(highs: number[], lows: number[], period: number, endIdx: number): number {
  const slice = Math.max(0, endIdx - period + 1);
  const h = Math.max(...highs.slice(slice, endIdx + 1));
  const l = Math.min(...lows.slice(slice, endIdx + 1));
  return (h + l) / 2;
}

function linearSlope(values: number[]): number {
  const n = values.length;
  if (n < 2) return 0;
  let sumX = 0, sumY = 0, sumXY = 0, sumX2 = 0;
  for (let i = 0; i < n; i++) {
    sumX += i; sumY += values[i];
    sumXY += i * values[i]; sumX2 += i * i;
  }
  const denom = n * sumX2 - sumX * sumX;
  return denom === 0 ? 0 : (n * sumXY - sumX * sumY) / denom;
}

// ── TA-01: 봉차트 패턴 ─────────────────────────────────────────────────────
export function calcCandlePattern(candles: CandleData[]): IndicatorResult {
  const ID = 'TA-01', NAME = '봉차트 패턴';
  if (candles.length < 10) return neutral(ID, NAME, '데이터 부족');

  const sorted = [...candles].sort((a, b) => a.timestamp - b.timestamp);
  const recent = sorted.slice(-8);
  const inp = {
    open:  recent.map(c => c.open),
    high:  recent.map(c => c.high),
    low:   recent.map(c => c.low),
    close: recent.map(c => c.close),
  };

  const BULL_PATS = [
    'hammerpattern', 'bullishinvertedhammerstick', 'morningstar',
    'bullishengulfingpattern', 'threewhitesoldiers', 'bullishharami',
    'dragonflydoji', 'piercingline', 'tweezerbottom',
  ];
  const BEAR_PATS = [
    'shootingstar', 'eveningstar', 'bearishengulfingpattern',
    'threeblackcrows', 'bearishharami', 'gravestonedoji',
    'darkcloudcover', 'tweezertop', 'hangingman',
  ];

  let bullCount = 0, bearCount = 0;
  const bullNames: string[] = [], bearNames: string[] = [];

  for (const pat of BULL_PATS) {
    try { if (tiAny[pat]?.(inp)) { bullCount++; bullNames.push(pat); } } catch { /* ignore */ }
  }
  for (const pat of BEAR_PATS) {
    try { if (tiAny[pat]?.(inp)) { bearCount++; bearNames.push(pat); } } catch { /* ignore */ }
  }

  // 최근 봉 단순 색상 강화 (연속 양봉/음봉)
  const last3 = sorted.slice(-3);
  const bullBodies = last3.filter(c => c.close > c.open).length;
  const bearBodies = last3.filter(c => c.close < c.open).length;
  if (bullCount === 0 && bearCount === 0) {
    if (bullBodies === 3) { bullCount = 1; bullNames.push('연속양봉'); }
    else if (bearBodies === 3) { bearCount = 1; bearNames.push('연속음봉'); }
  }

  const values = { bullCount, bearCount };

  if (bullCount > bearCount) {
    const str: Strength = bullCount >= 2 ? 'STRONG' : 'MODERATE';
    return result(ID, NAME, 'POSITIVE', str, values,
      `${bullNames.slice(0, 2).join(', ')} 상승 패턴 감지 (${bullCount}개)`);
  }
  if (bearCount > bullCount) {
    const str: Strength = bearCount >= 2 ? 'STRONG' : 'MODERATE';
    return result(ID, NAME, 'NEGATIVE', str, values,
      `${bearNames.slice(0, 2).join(', ')} 하락 패턴 감지 (${bearCount}개)`);
  }
  return result(ID, NAME, 'NEUTRAL', 'WEAK', values, '명확한 캔들 패턴 미감지');
}

// ── TA-02: 추세 분석 (ADX) ────────────────────────────────────────────────
export function calcTrend(candles: CandleData[]): IndicatorResult {
  const ID = 'TA-02', NAME = '추세 분석';
  if (candles.length < 30) return neutral(ID, NAME, '데이터 부족');

  const sorted = [...candles].sort((a, b) => a.timestamp - b.timestamp);
  const highs  = sorted.map(c => c.high);
  const lows   = sorted.map(c => c.low);
  const closes = sorted.map(c => c.close);

  const adxArr = ADX.calculate({ high: highs, low: lows, close: closes, period: 14 });
  if (!adxArr.length) return neutral(ID, NAME, 'ADX 계산 실패');

  const { adx, pdi, mdi } = adxArr[adxArr.length - 1];
  const values = { adx, pdi, mdi };

  const str: Strength = adx > 40 ? 'STRONG' : adx > 25 ? 'MODERATE' : 'WEAK';

  if (adx > 25 && pdi > mdi) {
    return result(ID, NAME, 'POSITIVE', str, values,
      `ADX ${adx.toFixed(1)}로 강한 상승 추세 (PDI ${pdi.toFixed(1)} > MDI ${mdi.toFixed(1)})`);
  }
  if (adx > 25 && mdi > pdi) {
    return result(ID, NAME, 'NEGATIVE', str, values,
      `ADX ${adx.toFixed(1)}로 강한 하락 추세 (MDI ${mdi.toFixed(1)} > PDI ${pdi.toFixed(1)})`);
  }
  return result(ID, NAME, 'NEUTRAL', 'WEAK', values,
    `ADX ${adx.toFixed(1)} — 뚜렷한 방향성 없는 횡보 구간`);
}

// ── TA-03: 이동평균선 ──────────────────────────────────────────────────────
export function calcMA(candles: CandleData[]): IndicatorResult {
  const ID = 'TA-03', NAME = '이동평균선';
  if (candles.length < 25) return neutral(ID, NAME, '데이터 부족');

  const sorted = [...candles].sort((a, b) => a.timestamp - b.timestamp);
  const closes = sorted.map(c => c.close);

  const sma5Arr   = SMA.calculate({ period: 5,   values: closes });
  const sma20Arr  = SMA.calculate({ period: 20,  values: closes });
  const sma60Arr  = closes.length >= 60  ? SMA.calculate({ period: 60,  values: closes }) : [];
  const sma120Arr = closes.length >= 120 ? SMA.calculate({ period: 120, values: closes }) : [];
  const ema20Arr  = EMA.calculate({ period: 20, values: closes });

  const ma5   = sma5Arr.at(-1)   ?? 0;
  const ma20  = sma20Arr.at(-1)  ?? 0;
  const ma60  = sma60Arr.at(-1)  ?? 0;
  const ma120 = sma120Arr.at(-1) ?? 0;
  const ema20 = ema20Arr.at(-1)  ?? 0;

  // 골든/데드 크로스
  const prevMa5  = sma5Arr.at(-2)  ?? ma5;
  const prevMa20 = sma20Arr.at(-2) ?? ma20;
  const goldenCross = prevMa5 <= prevMa20 && ma5 > ma20;
  const deadCross   = prevMa5 >= prevMa20 && ma5 < ma20;

  // 배열 판단
  const bullAlign = ma5 > ma20 && (sma60Arr.length === 0 || ma20 > ma60) &&
                    (sma120Arr.length === 0 || ma60 > ma120);
  const bearAlign = ma5 < ma20 && (sma60Arr.length === 0 || ma20 < ma60) &&
                    (sma120Arr.length === 0 || ma60 < ma120);

  const values = { ma5, ma20, ma60, ma120, ema20 };

  if (bullAlign && goldenCross) {
    return result(ID, NAME, 'POSITIVE', 'STRONG', values,
      '정배열 상태에서 5일선이 20일선 상향 돌파 — 골든크로스 발생');
  }
  if (bullAlign) {
    return result(ID, NAME, 'POSITIVE', 'MODERATE', values,
      `단기·중기 이평선 정배열 유지 (MA5 ${ma5.toFixed(0)} > MA20 ${ma20.toFixed(0)})`);
  }
  if (bearAlign && deadCross) {
    return result(ID, NAME, 'NEGATIVE', 'STRONG', values,
      '역배열 상태에서 5일선이 20일선 하향 이탈 — 데드크로스 발생');
  }
  if (bearAlign) {
    return result(ID, NAME, 'NEGATIVE', 'MODERATE', values,
      `단기·중기 이평선 역배열 (MA5 ${ma5.toFixed(0)} < MA20 ${ma20.toFixed(0)})`);
  }
  return result(ID, NAME, 'NEUTRAL', 'WEAK', values,
    '이평선 배열 혼재 — 방향성 불분명');
}

// ── TA-04: 패턴 분석 (이중바닥/천장, 삼각형) ──────────────────────────────
export function calcChartPattern(candles: CandleData[]): IndicatorResult {
  const ID = 'TA-04', NAME = '패턴 분석';
  if (candles.length < 50) return neutral(ID, NAME, '데이터 부족');

  const sorted = [...candles].sort((a, b) => a.timestamp - b.timestamp);
  const recent100 = sorted.slice(-100);
  const closes  = recent100.map(c => c.close);
  const highs   = recent100.map(c => c.high);
  const lows    = recent100.map(c => c.low);
  const curPrice = closes.at(-1)!;
  const WIN = 5;

  // 로컬 최저/최고점 추출
  const localLows:  { idx: number; price: number }[] = [];
  const localHighs: { idx: number; price: number }[] = [];
  for (let i = WIN; i < recent100.length - WIN; i++) {
    if (lows[i] === Math.min(...lows.slice(i - WIN, i + WIN + 1)))
      localLows.push({ idx: i, price: lows[i] });
    if (highs[i] === Math.max(...highs.slice(i - WIN, i + WIN + 1)))
      localHighs.push({ idx: i, price: highs[i] });
  }

  // ① 이중 바닥
  if (localLows.length >= 2) {
    const [L1, L2] = localLows.slice(-2);
    const priceDiff = Math.abs(L1.price - L2.price) / Math.max(L1.price, L2.price);
    if (priceDiff <= 0.03 && L2.idx > L1.idx) {
      // 두 저점 사이 최고점 (넥라인)
      const midHighs = localHighs.filter(h => h.idx > L1.idx && h.idx < L2.idx);
      if (midHighs.length > 0) {
        const neckline = Math.max(...midHighs.map(h => h.price));
        if (curPrice > neckline) {
          return result(ID, NAME, 'POSITIVE', 'STRONG', { neckline, low1: L1.price, low2: L2.price },
            `이중 바닥 패턴 완성 — 넥라인(${neckline.toFixed(0)}) 상향 돌파 확인`);
        }
      }
    }
  }

  // ② 이중 천장
  if (localHighs.length >= 2) {
    const [H1, H2] = localHighs.slice(-2);
    const priceDiff = Math.abs(H1.price - H2.price) / Math.max(H1.price, H2.price);
    if (priceDiff <= 0.03 && H2.idx > H1.idx) {
      const midLows = localLows.filter(l => l.idx > H1.idx && l.idx < H2.idx);
      if (midLows.length > 0) {
        const neckline = Math.min(...midLows.map(l => l.price));
        if (curPrice < neckline) {
          return result(ID, NAME, 'NEGATIVE', 'STRONG', { neckline, high1: H1.price, high2: H2.price },
            `이중 천장 패턴 완성 — 넥라인(${neckline.toFixed(0)}) 하향 이탈 확인`);
        }
      }
    }
  }

  // ③ 삼각형 패턴 (최근 30봉)
  const win30 = sorted.slice(-30);
  const h30 = win30.map(c => c.high);
  const l30 = win30.map(c => c.low);
  const highSlope = linearSlope(h30);
  const lowSlope  = linearSlope(l30);
  const FLAT = 0.005 * (h30.at(-1)! - l30.at(-1)!) / 30;

  if (Math.abs(highSlope) <= FLAT && lowSlope > FLAT) {
    return result(ID, NAME, 'POSITIVE', 'MODERATE', { highSlope, lowSlope },
      '상승 삼각형 패턴 — 고점 수평 + 저점 상승 수렴, 상향 돌파 예상');
  }
  if (Math.abs(lowSlope) <= FLAT && highSlope < -FLAT) {
    return result(ID, NAME, 'NEGATIVE', 'MODERATE', { highSlope, lowSlope },
      '하락 삼각형 패턴 — 저점 수평 + 고점 하락 수렴, 하향 이탈 예상');
  }
  if (highSlope < -FLAT && lowSlope > FLAT) {
    return result(ID, NAME, 'NEUTRAL', 'WEAK', { highSlope, lowSlope },
      '대칭 삼각형 수렴 — 방향 돌파 대기 중');
  }

  return neutral(ID, NAME, '유의미한 차트 패턴 미감지');
}

// ── TA-05: 거래량 분석 ────────────────────────────────────────────────────
export function calcVolume(candles: CandleData[]): IndicatorResult {
  const ID = 'TA-05', NAME = '거래량 분석';
  if (candles.length < 20) return neutral(ID, NAME, '데이터 부족');

  const sorted  = [...candles].sort((a, b) => a.timestamp - b.timestamp);
  const closes  = sorted.map(c => c.close);
  const highs   = sorted.map(c => c.high);
  const lows    = sorted.map(c => c.low);
  const volumes = sorted.map(c => c.volume);

  const obvArr = OBV.calculate({ close: closes, volume: volumes });
  const mfiArr = MFI.calculate({ high: highs, low: lows, close: closes, volume: volumes, period: 14 });

  const curObv   = obvArr.at(-1)  ?? 0;
  const prevObv  = obvArr.at(-3)  ?? curObv;
  const curMfi   = mfiArr.at(-1)  ?? 50;
  const curClose = closes.at(-1)!;
  const prevClose3 = closes.at(-4) ?? curClose;

  // VR (14일)
  const vr14 = sorted.slice(-14).reduce(
    (acc, c) => {
      if (c.close > c.open) acc.up += c.volume;
      else if (c.close < c.open) acc.down += c.volume;
      return acc;
    }, { up: 0, down: 0 }
  );
  const vr = vr14.down > 0 ? (vr14.up / vr14.down) * 100 : 200;

  // VWAP (전체 기간)
  const vwapNum = sorted.reduce((s, c) => s + ((c.high + c.low + c.close) / 3) * c.volume, 0);
  const vwapDen = volumes.reduce((s, v) => s + v, 0);
  const vwap = vwapDen > 0 ? vwapNum / vwapDen : curClose;

  // 20일 평균 거래량
  const avgVol20 = volumes.slice(-20).reduce((a, b) => a + b, 0) / 20;
  const curVol = volumes.at(-1)!;

  const priceUp = curClose > prevClose3;
  const obvUp   = curObv > prevObv;
  const volSurge = curVol > avgVol20 * 1.2;

  const values = { obv: curObv, mfi: curMfi, vr, vwap };

  if (curMfi < 20) {
    return result(ID, NAME, 'POSITIVE', 'STRONG', values,
      `MFI ${curMfi.toFixed(1)} — 자금 유출 과매도, 반등 신호`);
  }
  if (curMfi > 80) {
    return result(ID, NAME, 'NEGATIVE', 'STRONG', values,
      `MFI ${curMfi.toFixed(1)} — 자금 과집중, 과매수 경고`);
  }
  if (priceUp && obvUp && volSurge) {
    return result(ID, NAME, 'POSITIVE', 'STRONG', values,
      `가격·OBV 동반 상승 + 거래량 급증 (평균 대비 ${((curVol/avgVol20-1)*100).toFixed(0)}%↑)`);
  }
  if (!priceUp && !obvUp) {
    return result(ID, NAME, 'NEGATIVE', 'MODERATE', values,
      '가격·OBV 동반 하락 — 약세 다이버전스 신호');
  }
  if (curClose > vwap && vr >= 150 && vr <= 450) {
    return result(ID, NAME, 'POSITIVE', 'MODERATE', values,
      `현재가 VWAP 상회 + VR ${vr.toFixed(0)} (정상 매수 우위)`);
  }
  return neutral(ID, NAME, `거래량 중립 (VR: ${vr.toFixed(0)}, MFI: ${curMfi.toFixed(1)})`);
}

// ── TA-06: MACD ───────────────────────────────────────────────────────────
export function calcMACD(candles: CandleData[]): IndicatorResult {
  const ID = 'TA-06', NAME = 'MACD';
  if (candles.length < 35) return neutral(ID, NAME, '데이터 부족');

  const sorted = [...candles].sort((a, b) => a.timestamp - b.timestamp);
  const closes = sorted.map(c => c.close);

  const macdArr = MACD.calculate({
    values: closes,
    fastPeriod: 12, slowPeriod: 26, signalPeriod: 9,
    SimpleMAOscillator: false, SimpleMASignal: false,
  });
  if (macdArr.length < 2) return neutral(ID, NAME, 'MACD 계산 실패');

  const cur  = macdArr.at(-1)!;
  const prev = macdArr.at(-2)!;
  const macd = cur.MACD ?? 0;
  const sig  = cur.signal ?? 0;
  const hist = cur.histogram ?? 0;
  const prevHist = prev.histogram ?? 0;

  const goldenCross = (prev.MACD ?? 0) <= (prev.signal ?? 0) && macd > sig;
  const deadCross   = (prev.MACD ?? 0) >= (prev.signal ?? 0) && macd < sig;

  // 다이버전스 감지 (최근 20봉)
  const recent20closes = closes.slice(-20);
  const recent20macd   = macdArr.slice(-20).map(m => m.MACD ?? 0);
  const priceHighest   = Math.max(...recent20closes);
  const macdhighest    = Math.max(...recent20macd);
  const priceLow       = Math.min(...recent20closes);
  const macdLow        = Math.min(...recent20macd);
  const bearDiv = closes.at(-1)! >= priceHighest * 0.99 && macd < macdhighest * 0.95;
  const bullDiv = closes.at(-1)! <= priceLow * 1.01    && macd > macdLow * 1.05;

  const values = { macd, signal: sig, histogram: hist, prevHistogram: prevHist };

  if (goldenCross && hist > 0) {
    return result(ID, NAME, 'POSITIVE', 'STRONG', values,
      `MACD 골든크로스 + 히스토그램 양전환 — 매수 강신호`);
  }
  if (deadCross && hist < 0) {
    return result(ID, NAME, 'NEGATIVE', 'STRONG', values,
      `MACD 데드크로스 + 히스토그램 음전환 — 매도 강신호`);
  }
  if (!goldenCross && !deadCross && hist > 0 && hist > prevHist) {
    const sig2: Signal = bullDiv ? 'POSITIVE' : 'POSITIVE';
    return result(ID, NAME, sig2, 'MODERATE', values,
      bullDiv ? '히스토그램 확대 + 상승 다이버전스 — 강세 신호' :
                '히스토그램 양수 확대 중 — 매수 우위');
  }
  if (!goldenCross && !deadCross && hist < 0 && hist < prevHist) {
    return result(ID, NAME, 'NEGATIVE', 'MODERATE', values,
      bearDiv ? '히스토그램 축소 + 하락 다이버전스 — 약세 신호' :
                '히스토그램 음수 확대 중 — 매도 우위');
  }
  return neutral(ID, NAME, `MACD ${macd.toFixed(2)}, 히스토그램 ${hist.toFixed(2)} — 뚜렷한 방향성 없음`);
}

// ── TA-07: RSI + 모멘텀 ───────────────────────────────────────────────────
export function calcRSI(candles: CandleData[]): IndicatorResult {
  const ID = 'TA-07', NAME = 'RSI + 모멘텀';
  if (candles.length < 20) return neutral(ID, NAME, '데이터 부족');

  const sorted = [...candles].sort((a, b) => a.timestamp - b.timestamp);
  const closes = sorted.map(c => c.close);

  const rsiArr = RSI.calculate({ values: closes, period: 14 });
  const rocArr = ROC.calculate({ values: closes, period: 10 });
  if (rsiArr.length < 2) return neutral(ID, NAME, 'RSI 계산 실패');

  const curRsi  = rsiArr.at(-1)!;
  const prevRsi = rsiArr.at(-2)!;
  const curRoc  = rocArr.at(-1) ?? 0;

  const values = { rsi: curRsi, momentum: curRoc };

  if (prevRsi < 30 && curRsi >= 30) {
    return result(ID, NAME, 'POSITIVE', 'STRONG', values,
      `RSI 과매도 탈출 (${prevRsi.toFixed(1)} → ${curRsi.toFixed(1)}) — 반등 강신호`);
  }
  if (prevRsi > 70 && curRsi <= 70) {
    return result(ID, NAME, 'NEGATIVE', 'STRONG', values,
      `RSI 과매수 이탈 (${prevRsi.toFixed(1)} → ${curRsi.toFixed(1)}) — 매도 강신호`);
  }
  if (curRsi > 40 && curRsi < 60 && curRoc > 0) {
    return result(ID, NAME, 'POSITIVE', 'MODERATE', values,
      `RSI 중립 구간 + 상승 모멘텀 (ROC ${curRoc.toFixed(2)}%)`);
  }
  if (curRsi > 40 && curRsi < 60 && curRoc < 0) {
    return result(ID, NAME, 'NEGATIVE', 'MODERATE', values,
      `RSI 중립 구간 + 하락 모멘텀 (ROC ${curRoc.toFixed(2)}%)`);
  }
  if (curRsi >= 45 && curRsi <= 55 && Math.abs(curRoc) < 0.5) {
    return result(ID, NAME, 'NEUTRAL', 'WEAK', values,
      `RSI ${curRsi.toFixed(1)} 중립, 모멘텀 미약 — 관망 구간`);
  }
  if (curRsi >= 60) {
    return result(ID, NAME, 'POSITIVE', 'MODERATE', values,
      `RSI ${curRsi.toFixed(1)} 강세 유지`);
  }
  return result(ID, NAME, 'NEGATIVE', 'MODERATE', values,
    `RSI ${curRsi.toFixed(1)} 약세 영역`);
}

// ── TA-08: 스토캐스틱 ────────────────────────────────────────────────────
export function calcStochastic(candles: CandleData[]): IndicatorResult {
  const ID = 'TA-08', NAME = '스토캐스틱';
  if (candles.length < 20) return neutral(ID, NAME, '데이터 부족');

  const sorted = [...candles].sort((a, b) => a.timestamp - b.timestamp);

  const stochArr = Stochastic.calculate({
    high: sorted.map(c => c.high),
    low:  sorted.map(c => c.low),
    close: sorted.map(c => c.close),
    period: 14, signalPeriod: 3,
  });
  if (stochArr.length < 2) return neutral(ID, NAME, '스토캐스틱 계산 실패');

  const cur  = stochArr.at(-1)!;
  const prev = stochArr.at(-2)!;
  const k = cur.k, d = cur.d;
  const prevK = prev.k;

  const values = { k, d, prevK };

  if (prevK < 20 && k >= d) {
    return result(ID, NAME, 'POSITIVE', 'STRONG', values,
      `과매도 구간(${prevK.toFixed(1)})에서 %K 상향 돌파 — 반등 매수 신호`);
  }
  if (prevK > 80 && k <= d) {
    return result(ID, NAME, 'NEGATIVE', 'STRONG', values,
      `과매수 구간(${prevK.toFixed(1)})에서 %K 하향 이탈 — 매도 신호`);
  }
  if (k > 20 && k < 50 && k > d) {
    return result(ID, NAME, 'POSITIVE', 'MODERATE', values,
      `%K ${k.toFixed(1)} 상승 구간에서 Signal선 상회 — 매수 우위`);
  }
  if (k > 50 && k < 80 && k < d) {
    return result(ID, NAME, 'NEGATIVE', 'MODERATE', values,
      `%K ${k.toFixed(1)} 하락 구간에서 Signal선 하회 — 매도 우위`);
  }
  if (k >= 40 && k <= 60) {
    return result(ID, NAME, 'NEUTRAL', 'WEAK', values,
      `%K ${k.toFixed(1)} 중립 구간 — 방향성 확인 필요`);
  }
  return neutral(ID, NAME, `%K ${k.toFixed(1)}, %D ${d.toFixed(1)}`);
}

// ── TA-09: 볼린저밴드 ─────────────────────────────────────────────────────
export function calcBollingerBands(candles: CandleData[]): IndicatorResult {
  const ID = 'TA-09', NAME = '볼린저밴드';
  if (candles.length < 25) return neutral(ID, NAME, '데이터 부족');

  const sorted = [...candles].sort((a, b) => a.timestamp - b.timestamp);
  const closes = sorted.map(c => c.close);

  const bbArr = BollingerBands.calculate({ period: 20, stdDev: 2, values: closes });
  if (bbArr.length < 2) return neutral(ID, NAME, '볼린저밴드 계산 실패');

  const cur  = bbArr.at(-1)!;
  const prev = bbArr.at(-2)!;
  const { upper, middle, lower } = cur;
  const curClose = closes.at(-1)!;

  const pctB = (upper - lower) > 0 ? (curClose - lower) / (upper - lower) : 0.5;
  const bandwidth = middle > 0 ? (upper - lower) / middle : 0;
  const prevPctB  = (prev.upper - prev.lower) > 0 ?
    (closes.at(-2)! - prev.lower) / (prev.upper - prev.lower) : 0.5;

  // 스퀴즈 감지 (현재 Bandwidth가 최근 120봉 최솟값 × 1.1 미만)
  const allBW = bbArr.slice(-120).map(b => b.middle > 0 ? (b.upper - b.lower) / b.middle : 0);
  const minBW = Math.min(...allBW);
  const isSqueeze = bandwidth < minBW * 1.1;

  const values = { upper, middle, lower, percentB: pctB, bandwidth, isSqueeze: isSqueeze ? 1 : 0 };

  if (pctB < 0.1 && pctB > prevPctB) {
    return result(ID, NAME, 'POSITIVE', 'STRONG', values,
      `%B ${(pctB*100).toFixed(1)}% — 하단밴드 터치 후 반등 시작`);
  }
  if (isSqueeze && pctB > 0.5) {
    return result(ID, NAME, 'POSITIVE', 'STRONG', values,
      '볼린저 스퀴즈 해소 — 상방 돌파 신호');
  }
  if (pctB < 0.3 && middle > prev.middle) {
    return result(ID, NAME, 'POSITIVE', 'MODERATE', values,
      `%B ${(pctB*100).toFixed(1)}% — 하단밴드 근처에서 중심선 방향 반등`);
  }
  if (pctB > 0.9 && pctB < prevPctB) {
    return result(ID, NAME, 'NEGATIVE', 'STRONG', values,
      `%B ${(pctB*100).toFixed(1)}% — 상단밴드 터치 후 반락 시작`);
  }
  if (pctB > 0.7 && middle < prev.middle) {
    return result(ID, NAME, 'NEGATIVE', 'MODERATE', values,
      `%B ${(pctB*100).toFixed(1)}% — 상단밴드 근처에서 중심선 하향`);
  }
  if (isSqueeze) {
    return result(ID, NAME, 'NEUTRAL', 'WEAK', values,
      `볼린저 스퀴즈 진행 중 (BW: ${(bandwidth*100).toFixed(2)}%) — 돌파 방향 대기`);
  }
  return neutral(ID, NAME, `%B ${(pctB*100).toFixed(1)}% — 밴드 중간 구간`);
}

// ── TA-10: 일목균형표 ─────────────────────────────────────────────────────
export function calcIchimoku(candles: CandleData[]): IndicatorResult {
  const ID = 'TA-10', NAME = '일목균형표';
  if (candles.length < 55) return neutral(ID, NAME, '데이터 부족 (최소 55개 필요)');

  const sorted = [...candles].sort((a, b) => a.timestamp - b.timestamp);
  const n      = sorted.length;
  const highs  = sorted.map(c => c.high);
  const lows   = sorted.map(c => c.low);
  const closes = sorted.map(c => c.close);

  // 현재 전환선, 기준선
  const tenkan = midHL(highs, lows, 9,  n - 1);
  const kijun  = midHL(highs, lows, 26, n - 1);

  // 현재 구름 = 26봉 전 senkouA/B (displaced)
  const cloudIdx = n - 27;
  if (cloudIdx < 52) return neutral(ID, NAME, '데이터 부족');

  const pastTenkan = midHL(highs, lows, 9,  cloudIdx);
  const pastKijun  = midHL(highs, lows, 26, cloudIdx);
  const senkouA    = (pastTenkan + pastKijun) / 2;
  const senkouB    = midHL(highs, lows, 52, cloudIdx);

  // 치코우: 현재 종가 vs 26봉 전 종가
  const chikou    = closes[n - 1];
  const chikouRef = closes[n - 27] ?? closes[0];

  const curPrice = closes[n - 1];
  const cloudTop = Math.max(senkouA, senkouB);
  const cloudBot = Math.min(senkouA, senkouB);

  const cond1 = curPrice > cloudTop;   // 구름 위
  const cond2 = tenkan > kijun;        // 전환선 > 기준선
  const cond3 = chikou > chikouRef;    // 치코우 상위

  const neg1 = curPrice < cloudBot;
  const neg2 = tenkan < kijun;
  const neg3 = chikou < chikouRef;

  const bullScore = [cond1, cond2, cond3].filter(Boolean).length;
  const bearScore = [neg1, neg2, neg3].filter(Boolean).length;

  const values = { tenkan, kijun, senkouA, senkouB, chikou };

  if (bullScore === 3) {
    return result(ID, NAME, 'POSITIVE', 'STRONG', values,
      '삼역호전 — 구름 위 + 전환선 > 기준선 + 치코우 상위 (최강 매수 신호)');
  }
  if (bearScore === 3) {
    return result(ID, NAME, 'NEGATIVE', 'STRONG', values,
      '삼역역전 — 구름 아래 + 전환선 < 기준선 + 치코우 하위 (최강 매도 신호)');
  }
  if (bullScore === 2) {
    return result(ID, NAME, 'POSITIVE', 'MODERATE', values,
      `일목균형 매수 조건 ${bullScore}/3 충족`);
  }
  if (bearScore === 2) {
    return result(ID, NAME, 'NEGATIVE', 'MODERATE', values,
      `일목균형 매도 조건 ${bearScore}/3 충족`);
  }
  return result(ID, NAME, 'NEUTRAL', 'WEAK', values,
    `현재가 구름 ${curPrice > cloudTop ? '위' : curPrice < cloudBot ? '아래' : '내부'} — 명확한 신호 없음`);
}

// ── 종합 계산 ─────────────────────────────────────────────────────────────
const CALC_FUNCS = [
  calcCandlePattern, calcTrend, calcMA, calcChartPattern, calcVolume,
  calcMACD, calcRSI, calcStochastic, calcBollingerBands, calcIchimoku,
];

export function calcAllIndicators(candles: CandleData[]): IndicatorResult[] {
  console.time('[indicators] calcAllIndicators');
  const results = CALC_FUNCS.map((fn, i) => {
    const id = `TA-0${i + 1}`;
    try {
      return fn(candles);
    } catch (e) {
      console.error(`[indicators] ${id} 오류:`, e);
      return {
        id, name: id, signal: 'NEUTRAL' as Signal, strength: 'WEAK' as Strength,
        score: 0, values: {}, reason: '계산 오류',
      };
    }
  });
  console.timeEnd('[indicators] calcAllIndicators');
  return results;
}

// ── 종합 예측 점수 ─────────────────────────────────────────────────────────
const WEIGHTS: Record<string, number> = {
  'TA-01': 0.08, 'TA-02': 0.12, 'TA-03': 0.12, 'TA-04': 0.10,
  'TA-05': 0.08, 'TA-06': 0.12, 'TA-07': 0.08, 'TA-08': 0.08,
  'TA-09': 0.10, 'TA-10': 0.12,
};

export function calcFinalScore(
  indicators: IndicatorResult[],
  newsScore = 0
): FinalPrediction {
  const technicalScore =
    indicators.reduce((sum, ind) => sum + ind.score * (WEIGHTS[ind.id] ?? 0.1), 0) * 100;

  const compositeScore = technicalScore * 0.6 + newsScore * 0.4;

  const grade: Grade =
    compositeScore >= 60  ? 'A' :
    compositeScore >= 20  ? 'B' :
    compositeScore >= -19 ? 'C' :
    compositeScore >= -60 ? 'D' : 'E';

  // 신뢰도: 같은 방향 지표 수 / 10
  const dir = compositeScore >= 0 ? 'POSITIVE' : 'NEGATIVE';
  const same = indicators.filter(i => i.signal === dir).length;
  const confidence: 'HIGH' | 'MEDIUM' | 'LOW' =
    same >= 8 ? 'HIGH' : same >= 6 ? 'MEDIUM' : 'LOW';

  const bullish = indicators
    .filter(i => i.signal === 'POSITIVE')
    .sort((a, b) => b.score - a.score)
    .slice(0, 3)
    .map(i => i.reason);

  const bearish = indicators
    .filter(i => i.signal === 'NEGATIVE')
    .sort((a, b) => a.score - b.score)
    .slice(0, 3)
    .map(i => i.reason);

  const summary =
    grade === 'A' ? '강한 매수 신호 — 다수 지표 긍정적' :
    grade === 'B' ? '매수 우위 — 단기 진입 검토 가능' :
    grade === 'C' ? '중립 — 추가 확인 후 판단 필요' :
    grade === 'D' ? '매도 우위 — 리스크 관리 권고' :
                    '강한 매도 신호 — 포지션 축소 검토';

  return {
    grade, compositeScore, technicalScore, newsScore,
    confidence, bullishFactors: bullish, bearishFactors: bearish,
    summary, generatedAt: new Date(),
  };
}
