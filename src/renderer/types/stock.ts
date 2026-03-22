// 기본 캔들 데이터
export interface CandleData {
  timestamp: number;
  open: number;
  high: number;
  low: number;
  close: number;
  volume: number;
}

// 지표 판정 신호
export type Signal = 'POSITIVE' | 'NEGATIVE' | 'NEUTRAL';
export type Strength = 'STRONG' | 'MODERATE' | 'WEAK';

// 개별 지표 결과
export interface IndicatorResult {
  id: string;        // 'TA-01' ~ 'TA-10'
  name: string;      // 'MACD', '볼린저밴드' 등
  signal: Signal;
  strength: Strength;
  score: number;     // -1.0 ~ +1.0
  values: Record<string, number>;
  reason: string;    // 한국어 판정 근거
}

// 뉴스 감성 분석 결과
export interface NewsItem {
  id: string;
  headline: string;
  url: string;
  publishedAt: Date;
  sentiment: Signal;
  score: number;      // -1.0 ~ +1.0
  confidence: number;
  category: string;
  summary: string;
}

// 종합 예측 결과
export type Grade = 'A' | 'B' | 'C' | 'D' | 'E';

export interface FinalPrediction {
  grade: Grade;
  compositeScore: number;   // -100 ~ +100
  technicalScore: number;
  newsScore: number;
  confidence: 'HIGH' | 'MEDIUM' | 'LOW';
  bullishFactors: string[];
  bearishFactors: string[];
  summary: string;
  generatedAt: Date;
}
