export interface RawNews {
  title:       string;
  description: string;
  url:         string;
  publishedAt: Date;
}

type RssItem = {
  title:          string;
  contentSnippet: string;
  link:           string;
  pubDate:        string;
};

type ApiNewsItem = {
  title:       string;
  description: string;
  url:         string;
  publishedAt: string;
};

const DAY_MS = 24 * 60 * 60 * 1000;

// 종목코드 → 한국어 기업명 매핑 (직접 코드 입력 시 폴백)
const TICKER_NAME_MAP: Record<string, string> = {
  '005930': '삼성전자', '000660': 'SK하이닉스', '035420': 'NAVER',
  '035720': '카카오',   '005380': '현대차',       '000270': '기아',
  '068270': '셀트리온', '207940': '삼성바이오로직스', '006400': '삼성SDI',
  '051910': 'LG화학',   '003550': 'LG',            '066570': 'LG전자',
  '012330': '현대모비스','105560': 'KB금융',        '055550': '신한지주',
  '086790': '하나금융', '032830': '삼성생명',       '017670': 'SK텔레콤',
  '030200': 'KT',       '036570': '엔씨소프트',     '352820': 'HYBE',
  '041510': 'SM엔터테인먼트', '035900': 'JYP엔터',  '096770': 'SK이노베이션',
  '034730': 'SK',       '011070': 'LG이노텍',       '009150': '삼성전기',
};

function withinDay(d: Date): boolean {
  return !isNaN(d.getTime()) && Date.now() - d.getTime() <= DAY_MS;
}

// 검색에 쓸 효과적인 이름 결정 (한국어 이름 우선)
function resolveSearchName(ticker: string, companyName: string): string {
  // companyName이 6자리 숫자(종목코드)면 매핑에서 이름 찾기
  if (/^\d{6}$/.test(companyName.trim())) {
    return TICKER_NAME_MAP[companyName.trim()] ?? companyName;
  }
  // companyName이 비어있으면 티커로 매핑 시도
  if (!companyName.trim()) {
    return TICKER_NAME_MAP[ticker] ?? ticker;
  }
  return companyName;
}

// ── RSS 공통 파서 ─────────────────────────────────────────────────────────────
function parseRssItems(items: RssItem[], keyword: string): RawNews[] {
  const kw = keyword.toLowerCase();
  const all = (items ?? []).map(item => ({
    title:       item.title,
    description: item.contentSnippet,
    url:         item.link,
    publishedAt: new Date(item.pubDate),
  })).filter(n => withinDay(n.publishedAt));

  // keyword가 있으면 필터, 없거나 매칭 없으면 전체 반환
  if (!kw) return all;
  const matched = all.filter(n =>
    `${n.title} ${n.description}`.toLowerCase().includes(kw)
  );
  return matched.length > 0 ? matched : all;
}

// ── 소스 1: 네이버 뉴스 검색 API ────────────────────────────────────────────
async function fetchNaverNews(searchName: string): Promise<RawNews[]> {
  const items = await window.ipcRenderer.invoke('fetch-naver-news', searchName) as ApiNewsItem[];
  return (items ?? [])
    .map(item => ({ ...item, publishedAt: new Date(item.publishedAt) }))
    .filter(n => withinDay(n.publishedAt));
}

// ── 소스 2: 한국경제 RSS ──────────────────────────────────────────────────────
async function fetchHankyungRss(keyword: string): Promise<RawNews[]> {
  const items = await window.ipcRenderer.invoke(
    'fetch-rss', 'https://www.hankyung.com/feed/economy'
  ) as RssItem[];
  return parseRssItems(items, keyword);
}

// ── 소스 3: 연합뉴스 RSS ──────────────────────────────────────────────────────
async function fetchYonhapRss(keyword: string): Promise<RawNews[]> {
  const items = await window.ipcRenderer.invoke(
    'fetch-rss', 'https://www.yonhapnewstv.co.kr/category/news/economy/feed/'
  ) as RssItem[];
  return parseRssItems(items, keyword);
}

// ── 소스 4: Investing.com Korea RSS ──────────────────────────────────────────
async function fetchInvestingRss(keyword: string): Promise<RawNews[]> {
  const items = await window.ipcRenderer.invoke(
    'fetch-rss', 'https://kr.investing.com/rss/news.rss'
  ) as RssItem[];
  return parseRssItems(items, keyword);
}

// ── 메인 함수 ────────────────────────────────────────────────────────────────
export async function fetchNewsForTicker(
  ticker: string,
  companyName: string
): Promise<RawNews[]> {
  // 한국어 기업명 우선 결정 (종목코드만 있을 때 매핑으로 보완)
  const searchName = resolveSearchName(ticker, companyName);

  // 4개 소스 병렬 수집 — 실패한 소스는 무시
  const results = await Promise.allSettled([
    fetchNaverNews(searchName),
    fetchHankyungRss(searchName),
    fetchYonhapRss(searchName),
    fetchInvestingRss(searchName),
  ]);

  const all: RawNews[] = [];
  for (const r of results) {
    if (r.status === 'fulfilled') all.push(...r.value);
  }

  // 중복 제거: headline 앞 30자 기준
  const seen = new Set<string>();
  const deduped = all.filter(n => {
    const key = n.title.trim().slice(0, 30);
    if (seen.has(key)) return false;
    seen.add(key);
    return true;
  });

  // 최신순 정렬, 최대 30건
  return deduped
    .sort((a, b) => b.publishedAt.getTime() - a.publishedAt.getTime())
    .slice(0, 30);
}
