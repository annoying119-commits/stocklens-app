import Anthropic from '@anthropic-ai/sdk';
import type { NewsItem, IndicatorResult, FinalPrediction } from '../types/stock';
import type { RawNews } from './newsService';

const MODEL = 'claude-sonnet-4-20250514';
const DELAY_MS = 500;

async function getClient(): Promise<Anthropic | null> {
  const apiKey = await window.ipcRenderer.invoke('get-setting', 'claudeApiKey') as string | undefined;
  if (!apiKey) return null;
  return new Anthropic({ apiKey, dangerouslyAllowBrowser: true });
}

function delay(ms: number) {
  return new Promise(res => setTimeout(res, ms));
}

// ── 키워드 기반 폴백 감성 분석 (Claude API 없을 때) ──────────────────────
const POS_WORDS = ['급등','상승','호실적','신고가','매수','수주','흑자','증가','성장','돌파','기대','긍정','개선','확대','강세'];
const NEG_WORDS = ['급락','하락','악실적','매도','손실','적자','감소','하락','부진','우려','위기','감사의견','리스크','경고','약세'];

function keywordSentiment(n: RawNews, i: number): NewsItem {
  const text = `${n.title} ${n.description}`.toLowerCase();
  const posCount = POS_WORDS.filter(w => text.includes(w)).length;
  const negCount = NEG_WORDS.filter(w => text.includes(w)).length;
  const score = (posCount - negCount) / Math.max(posCount + negCount, 1);
  const sentiment = posCount > negCount ? 'POSITIVE' : negCount > posCount ? 'NEGATIVE' : 'NEUTRAL';
  return {
    id:          `news-${i}-${n.publishedAt.getTime()}`,
    headline:    n.title,
    url:         n.url,
    publishedAt: n.publishedAt,
    sentiment,
    score:       Math.max(-1, Math.min(1, score)),
    confidence:  0.4,
    category:    '거시경제',
    summary:     n.description.slice(0, 100),
  };
}

// ── 뉴스 감성 분석 ───────────────────────────────────────────────────────
export async function analyzeNewsSentiment(
  news: RawNews[],
  companyName: string
): Promise<{ items: NewsItem[]; newsScore: number }> {
  if (news.length === 0) return { items: [], newsScore: 0 };

  const client = await getClient();
  if (!client) {
    // Claude API 키 없음 → 키워드 기반 폴백
    const items = news.map((n, i) => keywordSentiment(n, i));
    const sumW = items.reduce((s, it) => s + it.confidence, 0);
    const newsScore = sumW > 0
      ? (items.reduce((s, it) => s + it.score * it.confidence, 0) / sumW) * 100
      : 0;
    return { items, newsScore };
  }

  const newsList = news
    .map((n, i) => `${i + 1}. 제목: ${n.title}\n   내용: ${n.description.slice(0, 200)}`)
    .join('\n\n');

  type ClaudeResponse = {
    sentiment: 'POSITIVE' | 'NEGATIVE' | 'NEUTRAL';
    score: number;
    confidence: number;
    category: string;
    summary: string;
  };

  let parsed: ClaudeResponse[] = [];

  for (let attempt = 0; attempt < 2; attempt++) {
    try {
      const msg = await client.messages.create({
        model:      MODEL,
        max_tokens: 2000,
        system: `당신은 주식 시장 뉴스 감성 분석 전문가입니다.
아래 뉴스들을 분석하여 ${companyName} 주가에 미치는 영향을
반드시 JSON 배열 형식으로만 응답하십시오.
JSON 외 다른 텍스트는 절대 포함하지 마십시오.`,
        messages: [{
          role: 'user',
          content: `다음 뉴스들을 분석해주세요:\n\n${newsList}\n\n응답 형식:\n[{"sentiment":"POSITIVE|NEGATIVE|NEUTRAL","score":-1.0~1.0,"confidence":0.0~1.0,"category":"실적|공시|업황|규제|경영진|거시경제","summary":"한국어 1문장 요약"}]`,
        }],
      });

      const text = msg.content[0].type === 'text' ? msg.content[0].text : '';
      const jsonMatch = text.match(/\[[\s\S]*\]/);
      if (jsonMatch) {
        parsed = JSON.parse(jsonMatch[0]) as ClaudeResponse[];
        break;
      }
    } catch (e) {
      console.error(`[claudeService] analyzeNewsSentiment 시도 ${attempt + 1} 실패:`, e);
      if (attempt === 0) await delay(DELAY_MS);
    }
  }

  const items: NewsItem[] = news.map((n, i) => {
    const r = parsed[i];
    if (!r) return toNeutralItem(n, i);
    return {
      id:          `news-${i}-${n.publishedAt.getTime()}`,
      headline:    n.title,
      url:         n.url,
      publishedAt: n.publishedAt,
      sentiment:   r.sentiment,
      score:       Math.max(-1, Math.min(1, r.score)),
      confidence:  Math.max(0, Math.min(1, r.confidence)),
      category:    r.category,
      summary:     r.summary,
    };
  });

  // 가중 평균 점수
  const sumW = items.reduce((s, it) => s + it.confidence, 0);
  const newsScore = sumW > 0
    ? (items.reduce((s, it) => s + it.score * it.confidence, 0) / sumW) * 100
    : 0;

  return { items, newsScore };
}

function toNeutralItem(n: RawNews, i: number): NewsItem {
  return {
    id:          `news-${i}-${n.publishedAt.getTime()}`,
    headline:    n.title,
    url:         n.url,
    publishedAt: n.publishedAt,
    sentiment:   'NEUTRAL',
    score:       0,
    confidence:  0.5,
    category:    '거시경제',
    summary:     n.description.slice(0, 100),
  };
}

// ── 종합 예측 요약 생성 ───────────────────────────────────────────────────
export async function generatePredictionSummary(
  _indicators: IndicatorResult[],
  newsItems: NewsItem[],
  prediction: FinalPrediction,
  companyName: string
): Promise<string> {
  const client = await getClient();
  if (!client) return prediction.summary;

  await delay(DELAY_MS);

  const bullish = prediction.bullishFactors.join(', ') || '없음';
  const bearish = prediction.bearishFactors.join(', ') || '없음';
  const posNews = newsItems.filter(n => n.sentiment === 'POSITIVE').length;
  const negNews = newsItems.filter(n => n.sentiment === 'NEGATIVE').length;

  for (let attempt = 0; attempt < 2; attempt++) {
    try {
      const msg = await client.messages.create({
        model:      MODEL,
        max_tokens: 500,
        system: `당신은 주식 투자 분석 전문가입니다.
제공된 기술적 분석과 뉴스 데이터를 바탕으로
300자 이내의 한국어 투자 분석 요약문을 작성하십시오.`,
        messages: [{
          role: 'user',
          content: `${companyName} 주가 분석 결과:
- 종합 예측 등급: ${prediction.grade}
- 기술 분석 점수: ${prediction.technicalScore.toFixed(1)}
- 뉴스 감성 점수: ${prediction.newsScore.toFixed(1)}
- 긍정 뉴스: ${posNews}건, 부정 뉴스: ${negNews}건
- 상승 요인: ${bullish}
- 하락 요인: ${bearish}

위 내용을 바탕으로 투자자에게 도움이 되는 종합 분석 요약을 300자 이내로 작성하세요.`,
        }],
      });

      const text = msg.content[0].type === 'text' ? msg.content[0].text.trim() : '';
      if (text) return text.slice(0, 300);
    } catch (e) {
      console.error(`[claudeService] generatePredictionSummary 시도 ${attempt + 1} 실패:`, e);
      if (attempt === 0) await delay(DELAY_MS);
    }
  }

  return prediction.summary;
}
