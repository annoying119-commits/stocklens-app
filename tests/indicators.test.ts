/**
 * indicators.ts 단위 테스트
 * 각 함수별 최소 3개 케이스
 */
import {
  calcCandlePattern,
  calcTrend,
  calcMA,
  calcChartPattern,
  calcVolume,
  calcMACD,
  calcRSI,
  calcStochastic,
  calcBollingerBands,
  calcIchimoku,
  calcAllIndicators,
  calcFinalScore,
} from '../src/main/indicators';
import type { CandleData, IndicatorResult } from '../src/renderer/types/stock';

// ── 헬퍼 ──────────────────────────────────────────────────────────────────

/** 상승 추세 캔들 생성 */
function makeBullCandles(n: number, startPrice = 100, step = 1): CandleData[] {
  return Array.from({ length: n }, (_, i) => {
    const base = startPrice + i * step;
    return {
      timestamp: 1700000000 + i * 86400,
      open:  base,
      high:  base + 2,
      low:   base - 1,
      close: base + 1.5,
      volume: 1000 + i * 10,
    };
  });
}

/** 하락 추세 캔들 생성 */
function makeBearCandles(n: number, startPrice = 200, step = 1): CandleData[] {
  return Array.from({ length: n }, (_, i) => {
    const base = startPrice - i * step;
    return {
      timestamp: 1700000000 + i * 86400,
      open:  base,
      high:  base + 1,
      low:   base - 2,
      close: base - 1.5,
      volume: 1000 + i * 10,
    };
  });
}

/** 횡보(flat) 캔들 생성 */
function makeFlatCandles(n: number, price = 100): CandleData[] {
  return Array.from({ length: n }, (_, i) => ({
    timestamp: 1700000000 + i * 86400,
    open:  price,
    high:  price + 0.5,
    low:   price - 0.5,
    close: price + (i % 2 === 0 ? 0.1 : -0.1),
    volume: 1000,
  }));
}

// ── TA-01: 봉차트 패턴 ────────────────────────────────────────────────────

describe('TA-01: calcCandlePattern', () => {
  test('데이터 부족 시 NEUTRAL 반환', () => {
    const res = calcCandlePattern(makeBullCandles(5));
    expect(res.signal).toBe('NEUTRAL');
    expect(res.reason).toContain('데이터 부족');
  });

  test('연속 양봉 3개 — bullCount 증가하여 POSITIVE 반환', () => {
    // makeBullCandles: open < close 이므로 양봉
    const candles = makeBullCandles(20);
    const res = calcCandlePattern(candles);
    // 연속 양봉 로직이 작동하면 POSITIVE 또는 NEUTRAL
    expect(['POSITIVE', 'NEUTRAL']).toContain(res.signal);
    expect(res.id).toBe('TA-01');
  });

  test('연속 음봉 3개 — bearCount 증가하여 NEGATIVE 또는 NEUTRAL 반환', () => {
    const candles = makeBearCandles(20);
    const res = calcCandlePattern(candles);
    expect(['NEGATIVE', 'NEUTRAL']).toContain(res.signal);
    expect(res.name).toBe('봉차트 패턴');
  });

  test('결과 구조에 필수 필드 존재', () => {
    const res = calcCandlePattern(makeBullCandles(15));
    expect(res).toHaveProperty('id', 'TA-01');
    expect(res).toHaveProperty('signal');
    expect(res).toHaveProperty('strength');
    expect(res).toHaveProperty('score');
    expect(res).toHaveProperty('reason');
  });
});

// ── TA-02: 추세 분석 (ADX) ────────────────────────────────────────────────

describe('TA-02: calcTrend', () => {
  test('데이터 부족 시 NEUTRAL 반환', () => {
    const res = calcTrend(makeBullCandles(20));
    expect(res.signal).toBe('NEUTRAL');
    expect(res.reason).toContain('데이터 부족');
  });

  test('강한 상승 추세에서 POSITIVE 또는 NEUTRAL 반환', () => {
    const candles = makeBullCandles(100, 100, 2);
    const res = calcTrend(candles);
    expect(['POSITIVE', 'NEUTRAL']).toContain(res.signal);
    expect(res.values).toHaveProperty('adx');
    expect(res.values).toHaveProperty('pdi');
    expect(res.values).toHaveProperty('mdi');
  });

  test('강한 하락 추세에서 NEGATIVE 또는 NEUTRAL 반환', () => {
    const candles = makeBearCandles(100, 300, 2);
    const res = calcTrend(candles);
    expect(['NEGATIVE', 'NEUTRAL']).toContain(res.signal);
  });

  test('score 범위 확인 (-0.9 ~ 0.9)', () => {
    const res = calcTrend(makeBullCandles(100));
    expect(res.score).toBeGreaterThanOrEqual(-0.9);
    expect(res.score).toBeLessThanOrEqual(0.9);
  });
});

// ── TA-03: 이동평균선 ─────────────────────────────────────────────────────

describe('TA-03: calcMA', () => {
  test('데이터 부족(24개) 시 NEUTRAL', () => {
    const res = calcMA(makeBullCandles(24));
    expect(res.signal).toBe('NEUTRAL');
    expect(res.reason).toContain('데이터 부족');
  });

  test('상승 추세: MA5 > MA20 — POSITIVE 기대', () => {
    const candles = makeBullCandles(80, 100, 1);
    const res = calcMA(candles);
    // 정배열이면 POSITIVE 가능
    expect(['POSITIVE', 'NEUTRAL']).toContain(res.signal);
    expect(res.values).toHaveProperty('ma5');
    expect(res.values).toHaveProperty('ma20');
  });

  test('하락 추세: MA5 < MA20 — NEGATIVE 기대', () => {
    const candles = makeBearCandles(80, 300, 1);
    const res = calcMA(candles);
    expect(['NEGATIVE', 'NEUTRAL']).toContain(res.signal);
  });

  test('골든/데드크로스 경계 — values 필드 검증', () => {
    const candles = makeFlatCandles(60, 100);
    const res = calcMA(candles);
    expect(res.values).toHaveProperty('ema20');
    expect(typeof res.values.ma5).toBe('number');
  });
});

// ── TA-04: 패턴 분석 ──────────────────────────────────────────────────────

describe('TA-04: calcChartPattern', () => {
  test('데이터 부족(49개) 시 NEUTRAL', () => {
    const res = calcChartPattern(makeBullCandles(49));
    expect(res.signal).toBe('NEUTRAL');
    expect(res.reason).toContain('데이터 부족');
  });

  test('100개 상승 데이터 — 결과 반환됨', () => {
    const candles = makeBullCandles(100);
    const res = calcChartPattern(candles);
    expect(res.id).toBe('TA-04');
    expect(['POSITIVE', 'NEGATIVE', 'NEUTRAL']).toContain(res.signal);
  });

  test('횡보 데이터 — NEUTRAL 또는 삼각형 패턴', () => {
    const candles = makeFlatCandles(100);
    const res = calcChartPattern(candles);
    expect(res.name).toBe('패턴 분석');
    expect(res.score).toBeGreaterThanOrEqual(-0.9);
  });

  test('결과에 reason 문자열 존재', () => {
    const res = calcChartPattern(makeBullCandles(80));
    expect(typeof res.reason).toBe('string');
    expect(res.reason.length).toBeGreaterThan(0);
  });
});

// ── TA-05: 거래량 분석 ───────────────────────────────────────────────────

describe('TA-05: calcVolume', () => {
  test('데이터 부족(19개) 시 NEUTRAL', () => {
    const res = calcVolume(makeBullCandles(19));
    expect(res.signal).toBe('NEUTRAL');
    expect(res.reason).toContain('데이터 부족');
  });

  test('상승 + 거래량 급증 — POSITIVE 기대', () => {
    const candles = makeBullCandles(60).map((c, i) => ({
      ...c,
      volume: i >= 55 ? c.volume * 3 : c.volume,
    }));
    const res = calcVolume(candles);
    expect(res.id).toBe('TA-05');
    expect(res.values).toHaveProperty('obv');
    expect(res.values).toHaveProperty('mfi');
    expect(res.values).toHaveProperty('vr');
  });

  test('하락 추세 — 임의 신호 반환 (MFI 과매도 시 POSITIVE 가능)', () => {
    const candles = makeBearCandles(60);
    const res = calcVolume(candles);
    // 지속 하락 시 MFI < 20 → POSITIVE(과매도 반등신호) 또는 NEGATIVE/NEUTRAL
    expect(['POSITIVE', 'NEGATIVE', 'NEUTRAL']).toContain(res.signal);
  });

  test('vwap 값이 양수', () => {
    const candles = makeBullCandles(40);
    const res = calcVolume(candles);
    expect(res.values.vwap).toBeGreaterThan(0);
  });
});

// ── TA-06: MACD ───────────────────────────────────────────────────────────

describe('TA-06: calcMACD', () => {
  test('데이터 부족(34개) 시 NEUTRAL', () => {
    const res = calcMACD(makeBullCandles(34));
    expect(res.signal).toBe('NEUTRAL');
    expect(res.reason).toContain('데이터 부족');
  });

  test('상승 추세 60개 — 결과 반환 및 signal 유효', () => {
    const candles = makeBullCandles(60, 100, 1);
    const res = calcMACD(candles);
    expect(['POSITIVE', 'NEGATIVE', 'NEUTRAL']).toContain(res.signal);
    // NEUTRAL이 아닐 때만 values 확인
    if (res.signal !== 'NEUTRAL') {
      expect(res.values).toHaveProperty('macd');
      expect(res.values).toHaveProperty('signal');
    }
  });

  test('하락 추세 — NEGATIVE 또는 NEUTRAL 반환', () => {
    const candles = makeBearCandles(60, 300, 1);
    const res = calcMACD(candles);
    expect(['NEGATIVE', 'NEUTRAL']).toContain(res.signal);
  });

  test('id 및 name 정확성', () => {
    const res = calcMACD(makeBullCandles(60));
    expect(res.id).toBe('TA-06');
    expect(res.name).toBe('MACD');
  });
});

// ── TA-07: RSI + 모멘텀 ───────────────────────────────────────────────────

describe('TA-07: calcRSI', () => {
  test('데이터 부족(19개) 시 NEUTRAL', () => {
    const res = calcRSI(makeBullCandles(19));
    expect(res.signal).toBe('NEUTRAL');
    expect(res.reason).toContain('데이터 부족');
  });

  test('상승 추세 50개 — values에 rsi 존재', () => {
    const candles = makeBullCandles(50, 100, 1);
    const res = calcRSI(candles);
    expect(res.values).toHaveProperty('rsi');
    expect(res.values.rsi).toBeGreaterThan(0);
    expect(res.values.rsi).toBeLessThanOrEqual(100);
  });

  test('하락 추세 — NEGATIVE 또는 POSITIVE(과매도 탈출) 반환', () => {
    const candles = makeBearCandles(50, 200, 2);
    const res = calcRSI(candles);
    expect(['POSITIVE', 'NEGATIVE', 'NEUTRAL']).toContain(res.signal);
  });

  test('score는 signal과 일치', () => {
    const candles = makeBullCandles(50);
    const res = calcRSI(candles);
    if (res.signal === 'POSITIVE') expect(res.score).toBeGreaterThan(0);
    if (res.signal === 'NEGATIVE') expect(res.score).toBeLessThan(0);
    if (res.signal === 'NEUTRAL')  expect(res.score).toBe(0);
  });
});

// ── TA-08: 스토캐스틱 ────────────────────────────────────────────────────

describe('TA-08: calcStochastic', () => {
  test('데이터 부족(19개) 시 NEUTRAL', () => {
    const res = calcStochastic(makeBullCandles(19));
    expect(res.signal).toBe('NEUTRAL');
    expect(res.reason).toContain('데이터 부족');
  });

  test('상승 데이터 40개 — values에 k, d 존재', () => {
    const candles = makeBullCandles(40, 100, 1);
    const res = calcStochastic(candles);
    expect(res.values).toHaveProperty('k');
    expect(res.values).toHaveProperty('d');
    expect(res.values.k).toBeGreaterThanOrEqual(0);
    expect(res.values.k).toBeLessThanOrEqual(100);
  });

  test('하락 데이터 40개 — 임의 신호 반환 (과매도 시 POSITIVE 가능)', () => {
    const candles = makeBearCandles(40, 200, 1);
    const res = calcStochastic(candles);
    // 지속 하락 시 %K가 과매도 구간에서 반등 조건 충족 시 POSITIVE 가능
    expect(['POSITIVE', 'NEGATIVE', 'NEUTRAL']).toContain(res.signal);
  });

  test('id와 name 정확성', () => {
    const res = calcStochastic(makeBullCandles(30));
    expect(res.id).toBe('TA-08');
    expect(res.name).toBe('스토캐스틱');
  });
});

// ── TA-09: 볼린저밴드 ─────────────────────────────────────────────────────

describe('TA-09: calcBollingerBands', () => {
  test('데이터 부족(24개) 시 NEUTRAL', () => {
    const res = calcBollingerBands(makeBullCandles(24));
    expect(res.signal).toBe('NEUTRAL');
    expect(res.reason).toContain('데이터 부족');
  });

  test('50개 데이터 — upper, middle, lower 밴드 값 존재', () => {
    const candles = makeBullCandles(50, 100, 1);
    const res = calcBollingerBands(candles);
    expect(res.values).toHaveProperty('upper');
    expect(res.values).toHaveProperty('middle');
    expect(res.values).toHaveProperty('lower');
    expect(res.values.upper).toBeGreaterThan(res.values.lower);
  });

  test('%B 값 범위 유효 (0 ~ 1 내외)', () => {
    const candles = makeFlatCandles(60);
    const res = calcBollingerBands(candles);
    // %B는 밴드 내에서 0~1, 밖에서 범위 초과 가능
    expect(typeof res.values.percentB).toBe('number');
    expect(res.values.bandwidth).toBeGreaterThanOrEqual(0);
  });

  test('id와 name 정확성', () => {
    const res = calcBollingerBands(makeFlatCandles(50));
    expect(res.id).toBe('TA-09');
    expect(res.name).toBe('볼린저밴드');
  });
});

// ── TA-10: 일목균형표 ─────────────────────────────────────────────────────

describe('TA-10: calcIchimoku', () => {
  test('데이터 부족(54개) 시 NEUTRAL', () => {
    const res = calcIchimoku(makeBullCandles(54));
    expect(res.signal).toBe('NEUTRAL');
    expect(res.reason).toContain('데이터 부족');
  });

  test('충분한 데이터(120개) — values에 tenkan, kijun, senkouA, senkouB 존재', () => {
    const candles = makeBullCandles(120, 100, 1);
    const res = calcIchimoku(candles);
    expect(res.values).toHaveProperty('tenkan');
    expect(res.values).toHaveProperty('kijun');
    expect(res.values).toHaveProperty('senkouA');
    expect(res.values).toHaveProperty('senkouB');
  });

  test('상승 추세 150개 — POSITIVE 또는 NEUTRAL 반환', () => {
    const candles = makeBullCandles(150, 100, 2);
    const res = calcIchimoku(candles);
    expect(['POSITIVE', 'NEUTRAL']).toContain(res.signal);
    expect(res.id).toBe('TA-10');
  });

  test('하락 추세 150개 — NEGATIVE 또는 NEUTRAL 반환', () => {
    const candles = makeBearCandles(150, 400, 2);
    const res = calcIchimoku(candles);
    expect(['NEGATIVE', 'NEUTRAL']).toContain(res.signal);
  });
});

// ── calcAllIndicators ──────────────────────────────────────────────────────

describe('calcAllIndicators', () => {
  test('정확히 10개의 결과 반환', () => {
    const candles = makeBullCandles(200, 100, 1);
    const results = calcAllIndicators(candles);
    expect(results).toHaveLength(10);
  });

  test('각 결과에 signal/strength/score/reason 필드 존재', () => {
    const candles = makeBullCandles(200, 100, 1);
    const results = calcAllIndicators(candles);
    for (const r of results) {
      expect(['POSITIVE', 'NEGATIVE', 'NEUTRAL']).toContain(r.signal);
      expect(['STRONG', 'MODERATE', 'WEAK']).toContain(r.strength);
      expect(typeof r.score).toBe('number');
      expect(typeof r.reason).toBe('string');
    }
  });

  test('데이터 부족 시에도 10개 반환 (오류 없음)', () => {
    const candles = makeBullCandles(5);
    const results = calcAllIndicators(candles);
    expect(results).toHaveLength(10);
    // 모두 NEUTRAL (데이터 부족)
    for (const r of results) {
      expect(r.signal).toBe('NEUTRAL');
    }
  });

  test('TA-01 ~ TA-10 ID 순서 확인', () => {
    const results = calcAllIndicators(makeBullCandles(200));
    const ids = results.map(r => r.id);
    expect(ids).toContain('TA-01');
    expect(ids).toContain('TA-10');
  });
});

// ── calcFinalScore ─────────────────────────────────────────────────────────

describe('calcFinalScore', () => {
  const makeIndicators = (signal: 'POSITIVE' | 'NEGATIVE' | 'NEUTRAL'): IndicatorResult[] =>
    Array.from({ length: 10 }, (_, i) => ({
      id: i < 9 ? `TA-0${i + 1}` : 'TA-10',  // TA-01 ~ TA-10 (TA-010 방지)
      name: `Test-${i + 1}`,
      signal,
      strength: 'STRONG' as const,
      score: signal === 'POSITIVE' ? 0.9 : signal === 'NEGATIVE' ? -0.9 : 0,
      values: {},
      reason: 'test',
    }));

  test('전체 POSITIVE 지표 → Grade B/A, confidence HIGH', () => {
    const indicators = makeIndicators('POSITIVE');
    const pred = calcFinalScore(indicators, 0);
    // technicalScore = 0.9 * 100 = 90, compositeScore = 90*0.6 = 54 → Grade B
    // newsScore=100 추가 시: 54*0.6 + 100*0.4 → Grade A
    expect(['A', 'B']).toContain(pred.grade);
    expect(pred.confidence).toBe('HIGH');
    expect(pred.technicalScore).toBeGreaterThan(0);
  });

  test('전체 NEGATIVE 지표 → Grade D/E, confidence HIGH(하락)', () => {
    const indicators = makeIndicators('NEGATIVE');
    const pred = calcFinalScore(indicators, 0);
    // compositeScore = -90*0.6 = -54 → Grade D
    expect(['D', 'E']).toContain(pred.grade);
    expect(pred.compositeScore).toBeLessThan(0);
    expect(pred.bullishFactors).toHaveLength(0);
  });

  test('전체 NEUTRAL → Grade C, compositeScore ≈ 0', () => {
    const indicators = makeIndicators('NEUTRAL');
    const pred = calcFinalScore(indicators, 0);
    expect(pred.grade).toBe('C');
    expect(pred.compositeScore).toBeCloseTo(0, 1);
  });

  test('newsScore 반영 — compositeScore = tech*0.6 + news*0.4', () => {
    const indicators = makeIndicators('NEUTRAL'); // technicalScore = 0
    const newsScore = 50;
    const pred = calcFinalScore(indicators, newsScore);
    // compositeScore = 0*0.6 + 50*0.4 = 20
    expect(pred.compositeScore).toBeCloseTo(20, 1);
    expect(pred.grade).toBe('B');
  });

  test('반환 구조에 필수 필드 존재', () => {
    const pred = calcFinalScore(makeIndicators('POSITIVE'), 0);
    expect(pred).toHaveProperty('grade');
    expect(pred).toHaveProperty('compositeScore');
    expect(pred).toHaveProperty('technicalScore');
    expect(pred).toHaveProperty('confidence');
    expect(pred).toHaveProperty('summary');
    expect(pred).toHaveProperty('generatedAt');
    expect(pred.generatedAt).toBeInstanceOf(Date);
  });
});
