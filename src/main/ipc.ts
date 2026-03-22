import { ipcMain, shell } from 'electron';
import axios from 'axios';
import { calcAllIndicators, calcFinalScore } from './indicators';
import Store from 'electron-store';
import notifier from 'node-notifier';
import Parser from 'rss-parser';
import { getDb, DEFAULT_ACCOUNT_ID } from './db';
import { executor } from './paperTrading';
import { riskManager } from './riskManager';
import { searchLocalStocks } from './stockList';

const store = new Store() as InstanceType<typeof Store> & {
  get(key: string): unknown;
  set(key: string, value: unknown): void;
};
const rssParser = new Parser({ timeout: 10000 });


export function setupIpcHandlers(): void {
  // ── 기술 지표 ────────────────────────────────────────────────────────────
  ipcMain.handle('calculate-indicators', (_event, candles) => {
    return calcAllIndicators(candles);
  });

  ipcMain.handle('calculate-final-score', (_event, indicators, newsScore) => {
    return calcFinalScore(indicators, newsScore);
  });

  // ── 설정 저장소 ───────────────────────────────────────────────────────────
  ipcMain.handle('get-setting', (_event, key: string) => {
    return store.get(key);
  });

  ipcMain.handle('set-setting', (_event, key: string, value: unknown) => {
    store.set(key, value);
  });

  // ── RSS 피드 ──────────────────────────────────────────────────────────────
  ipcMain.handle('fetch-rss', async (_event, url: string) => {
    try {
      const feed = await rssParser.parseURL(url);
      return feed.items.map(item => ({
        title:          item.title          ?? '',
        contentSnippet: item.contentSnippet ?? item.content ?? '',
        link:           item.link           ?? '',
        pubDate:        item.pubDate        ?? item.isoDate ?? new Date().toISOString(),
      }));
    } catch (e) {
      console.error('[fetch-rss] 오류:', url, e);
      return [];
    }
  });

  // ── Windows 알림 ──────────────────────────────────────────────────────────
  ipcMain.handle('send-notification', (_event, title: string, body: string) => {
    notifier.notify({ title, message: body, appID: 'StockLens', wait: false });
  });

  // ── 외부 브라우저 ─────────────────────────────────────────────────────────
  ipcMain.handle('open-external', (_event, url: string) => {
    shell.openExternal(url);
  });

  // ── 모의 투자: 매수 ───────────────────────────────────────────────────────
  ipcMain.handle('paper-buy', async (_event, ticker: string, amount: number, companyName?: string) => {
    return executor.buyMarket(ticker, amount, companyName);
  });

  // ── 모의 투자: 매도 ───────────────────────────────────────────────────────
  ipcMain.handle('paper-sell', async (_event, ticker: string, quantity: number, companyName?: string) => {
    return executor.sellMarket(ticker, quantity, companyName);
  });

  // ── 모의 투자: 잔고 ───────────────────────────────────────────────────────
  ipcMain.handle('paper-get-balance', async () => {
    return executor.getBalance();
  });

  // ── 모의 투자: 포지션 목록 ────────────────────────────────────────────────
  ipcMain.handle('paper-get-positions', async () => {
    return executor.getPositions();
  });

  // ── 모의 투자: 계좌 정보 ──────────────────────────────────────────────────
  ipcMain.handle('paper-get-account', () => {
    return executor.getAccount();
  });

  // ── 모의 투자: 주문 목록 ──────────────────────────────────────────────────
  ipcMain.handle('paper-get-orders', (_event, filter?: { period?: string; ticker?: string; type?: string }) => {
    return executor.getOrders(filter);
  });

  // ── 리스크 설정 저장 ──────────────────────────────────────────────────────
  ipcMain.handle('risk-save-config', (_event, config: {
    accountId?: string; ticker: string;
    maxPositionRatio: number; stopLossPct: number; takeProfitPct: number;
    autoTradeOnSignal: boolean; autoTradeGrade: string;
  }) => {
    const db        = getDb();
    const accountId = config.accountId ?? DEFAULT_ACCOUNT_ID;
    db.prepare(`
      INSERT INTO risk_configs (account_id, ticker, max_position_ratio, stop_loss_pct, take_profit_pct, auto_trade_on_signal, auto_trade_grade)
      VALUES (?, ?, ?, ?, ?, ?, ?)
      ON CONFLICT(account_id, ticker) DO UPDATE SET
        max_position_ratio   = excluded.max_position_ratio,
        stop_loss_pct        = excluded.stop_loss_pct,
        take_profit_pct      = excluded.take_profit_pct,
        auto_trade_on_signal = excluded.auto_trade_on_signal,
        auto_trade_grade     = excluded.auto_trade_grade
    `).run(accountId, config.ticker, config.maxPositionRatio, config.stopLossPct,
          config.takeProfitPct, config.autoTradeOnSignal ? 1 : 0, config.autoTradeGrade);
  });

  // ── 리스크 설정 조회 ──────────────────────────────────────────────────────
  ipcMain.handle('risk-get-config', (_event, accountId: string, ticker: string) => {
    const db  = getDb();
    const row = db.prepare('SELECT * FROM risk_configs WHERE account_id = ? AND ticker = ?')
      .get(accountId ?? DEFAULT_ACCOUNT_ID, ticker) as {
        max_position_ratio: number; stop_loss_pct: number; take_profit_pct: number;
        auto_trade_on_signal: number; auto_trade_grade: string;
      } | undefined;
    if (!row) return null;
    return {
      accountId:          accountId ?? DEFAULT_ACCOUNT_ID,
      ticker,
      maxPositionRatio:   row.max_position_ratio,
      stopLossPct:        row.stop_loss_pct,
      takeProfitPct:      row.take_profit_pct,
      autoTradeOnSignal:  row.auto_trade_on_signal === 1,
      autoTradeGrade:     row.auto_trade_grade,
    };
  });

  // ── 계좌 초기화 ───────────────────────────────────────────────────────────
  ipcMain.handle('account-reset', () => {
    executor.resetAccount();
  });

  // ── 신호 자동 매수 트리거 ──────────────────────────────────────────────────
  ipcMain.handle('check-signal-auto-trade', (_event, ticker: string, grade: string, companyName: string) => {
    return riskManager.checkSignalAutoTrade(ticker, grade as import('../renderer/types/stock').Grade, companyName);
  });

  // ── Yahoo Finance 캔들 데이터 ─────────────────────────────────────────────
  ipcMain.handle('fetch-yahoo-candles', async (_event, ticker: string, period: string) => {
    // 기간별 캔들 간격: 상장일부터 전체 데이터를 해당 단위로 조회
    const intervalMap: Record<string, string> = {
      '1D': '1d', '1W': '1wk', '1M': '1mo', '3M': '3mo', '6M': '1mo', '1Y': '1mo',
    };
    const interval = intervalMap[period] ?? '1d';
    const end   = Math.floor(Date.now() / 1000);
    const start = 0; // 상장일부터 전체 이력

    // 한국 종목(6자리 숫자)은 .KS → .KQ 순, US 종목은 접미사 없이 직접 조회
    const isKorean = /^\d{6}$/.test(ticker);
    const symbols  = isKorean ? [`${ticker}.KS`, `${ticker}.KQ`] : [ticker];

    for (const sym of symbols) {
      try {
        const res = await axios.get(
          `https://query2.finance.yahoo.com/v8/finance/chart/${sym}`,
          {
            params: { period1: start, period2: end, interval, includePrePost: false },
            headers: { 'User-Agent': 'Mozilla/5.0' },
            timeout: 8000,
          }
        );
        const result = res.data?.chart?.result?.[0];
        if (!result) continue;
        const timestamps: number[] = result.timestamp ?? [];
        const q = result.indicators?.quote?.[0] ?? {};
        const candles = timestamps
          .map((ts: number, i: number) => ({
            timestamp: ts * 1000,
            open:   q.open?.[i]   ?? 0,
            high:   q.high?.[i]   ?? 0,
            low:    q.low?.[i]    ?? 0,
            close:  q.close?.[i]  ?? 0,
            volume: Math.round(q.volume?.[i] ?? 0),
          }))
          .filter((c: { open: number; close: number }) => c.open > 0 && c.close > 0);
        if (candles.length > 0) return candles;
      } catch { continue; }
    }
    return [];
  });

  // ── Yahoo Finance 현재가 ───────────────────────────────────────────────────
  ipcMain.handle('fetch-yahoo-price', async (_event, ticker: string) => {
    const now = Math.floor(Date.now() / 1000);
    const isKorean = /^\d{6}$/.test(ticker);
    const symbols  = isKorean ? [`${ticker}.KS`, `${ticker}.KQ`] : [ticker];

    for (const sym of symbols) {
      try {
        const res = await axios.get(
          `https://query2.finance.yahoo.com/v8/finance/chart/${sym}`,
          {
            params: { period1: now - 86400, period2: now, interval: '1d' },
            headers: { 'User-Agent': 'Mozilla/5.0' },
            timeout: 5000,
          }
        );
        const price = res.data?.chart?.result?.[0]?.meta?.regularMarketPrice;
        if (price && price > 0) return price;
      } catch { continue; }
    }
    return 0;
  });

  // ── 네이버 뉴스 검색 API ──────────────────────────────────────────────────
  ipcMain.handle('fetch-naver-news', async (_event, companyName: string) => {
    const clientId     = store.get('naverClientId')     as string | undefined;
    const clientSecret = store.get('naverClientSecret') as string | undefined;
    if (!clientId || !clientSecret) return [];
    try {
      const res = await axios.get('https://openapi.naver.com/v1/search/news.json', {
        headers: {
          'X-Naver-Client-Id':     clientId,
          'X-Naver-Client-Secret': clientSecret,
        },
        params: { query: companyName, display: 20, sort: 'date' },
        timeout: 8000,
      });
      return (res.data?.items ?? []).map((item: Record<string, string>) => ({
        title:       (item.title       ?? '').replace(/<[^>]*>/g, ''),
        description: (item.description ?? '').replace(/<[^>]*>/g, ''),
        url:         item.link    ?? '',
        publishedAt: item.pubDate ?? '',
      }));
    } catch (e) {
      console.error('[fetch-naver-news] 오류:', e);
      return [];
    }
  });

  // ── 기업 프로필: 캐시 조회 ──────────────────────────────────────────────
  ipcMain.handle('get-company-profile', (_event, ticker: string) => {
    const profiles = (store.get('company_profiles') ?? {}) as Record<string, unknown>;
    return profiles[ticker] ?? null;
  });

  // ── 기업 프로필: Naver Finance API로 산업분류/주요산업/시가총액 조회 ────────
  ipcMain.handle('fetch-company-profile', async (_event, ticker: string) => {
    const isKR = /^\d{6}$/.test(ticker);

    let industry    = '';  // 산업분류
    let mainBiz     = '';  // 주요산업
    let marketCap   = '';  // 시가총액

    if (isKR) {
      // ① 시가총액 + 산업코드 (integration)
      try {
        const res = await axios.get(
          `https://m.stock.naver.com/api/stock/${ticker}/integration`,
          { timeout: 6000, headers: { 'User-Agent': 'Mozilla/5.0' } }
        );
        const totalInfos: { code: string; value: string }[] = res.data?.totalInfos ?? [];
        const mktItem = totalInfos.find(x => x.code === 'marketValue');
        if (mktItem) marketCap = mktItem.value;

        // 산업분류: industryCode → 이름 매핑
        const industryCode = String(res.data?.industryCode ?? '');
        const CODE_MAP: Record<string, string> = {
          '1': '음식료', '2': '섬유의복', '3': '종이목재', '4': '화학', '5': '의약품',
          '6': '비금속광물', '7': '철강금속', '8': '기계', '9': '전기전자', '10': '의료정밀',
          '11': '운수장비', '12': '유통업', '13': '전기가스업', '14': '건설업',
          '15': '운수창고', '16': '통신업', '17': '금융업', '18': '은행', '19': '증권',
          '20': '보험', '21': '서비스업', '22': '제조업',
          '101': '종합', '151': 'IT서비스', '152': '소프트웨어',
          '200': '반도체', '201': '반도체', '202': '반도체장비', '203': '디스플레이',
          '204': '전자부품', '205': '전자', '206': '가전',
          '250': '자동차', '251': '자동차부품',
          '260': '바이오', '261': '제약', '262': '의료기기',
          '270': '건설', '271': '부동산',
          '278': '반도체', '280': '2차전지', '281': '에너지',
          '300': '게임', '301': '미디어', '302': '엔터테인먼트',
          '310': '유통', '311': '음식료', '312': '화장품',
          '320': '금융', '321': '은행', '322': '보험', '323': '증권',
          '330': '철강', '331': '화학', '332': '비철금속',
          '340': '조선', '341': '기계', '342': '항공',
          '350': '통신',
        };
        if (CODE_MAP[industryCode]) industry = CODE_MAP[industryCode];
      } catch { /* continue */ }

      // ② 주요산업 (finance/annual → corporationSummary)
      try {
        const res = await axios.get(
          `https://m.stock.naver.com/api/stock/${ticker}/finance/annual`,
          { timeout: 6000, headers: { 'User-Agent': 'Mozilla/5.0' } }
        );
        const corp = res.data?.corporationSummary;
        if (corp?.comment2) mainBiz = corp.comment2;
        else if (corp?.comment1) mainBiz = corp.comment1;
      } catch { /* continue */ }
    }

    if (!marketCap && !mainBiz && !industry) return { error: 'NOT_FOUND' };

    const profile = { industry, mainBiz, marketCap, updatedAt: Date.now() };
    const profiles = (store.get('company_profiles') ?? {}) as Record<string, unknown>;
    profiles[ticker] = profile;
    store.set('company_profiles', profiles);
    return profile;
  });

  // ── 뉴스 점수 계산 (키워드 기반 감성 분석) ───────────────────────────────
  const KR_POS = ['급등','상승','호실적','신고가','매수','수주','흑자','증가','성장','돌파','기대','긍정','개선','확대','강세','호조','최고','선방','수익','회복'];
  const KR_NEG = ['급락','하락','악실적','매도','손실','적자','감소','부진','우려','위기','감사의견','리스크','경고','약세','충격','이탈','급감','하향','부정','비상'];
  const EN_POS = ['surge','rise','jump','beat','record','buy','win','profit','growth','positive','improve','expand','bullish','upgrade','gain','strong','rally','outperform','high','boost'];
  const EN_NEG = ['drop','fall','plunge','miss','sell','loss','deficit','decline','concern','crisis','risk','warning','bearish','downgrade','weak','slump','cut','underperform','low','struggle'];

  function calcKeywordScore(texts: string[], posWords: string[], negWords: string[]): number {
    if (texts.length === 0) return 0;
    let total = 0;
    for (const text of texts) {
      const t = text.toLowerCase();
      const pos = posWords.filter(w => t.includes(w)).length;
      const neg = negWords.filter(w => t.includes(w)).length;
      if (pos + neg > 0) total += (pos - neg) / (pos + neg);
    }
    return Math.max(-100, Math.min(100, (total / texts.length) * 100));
  }

  ipcMain.handle('fetch-news-score', async (_event, ticker: string, companyName: string) => {
    const isKorean = /^\d{6}$/.test(ticker);
    try {
      if (isKorean) {
        const clientId     = store.get('naverClientId')     as string | undefined;
        const clientSecret = store.get('naverClientSecret') as string | undefined;
        if (!clientId || !clientSecret) return 0;
        const res = await axios.get('https://openapi.naver.com/v1/search/news.json', {
          headers: { 'X-Naver-Client-Id': clientId, 'X-Naver-Client-Secret': clientSecret },
          params: { query: companyName, display: 15, sort: 'date' },
          timeout: 5000,
        });
        const texts = (res.data?.items ?? []).map((item: Record<string, string>) =>
          `${item.title ?? ''} ${item.description ?? ''}`.replace(/<[^>]*>/g, '')
        );
        return calcKeywordScore(texts, KR_POS, KR_NEG);
      } else {
        const feed = await rssParser.parseURL(
          `https://feeds.finance.yahoo.com/rss/2.0/headline?s=${encodeURIComponent(ticker)}&region=US&lang=en-US`
        );
        const texts = (feed.items ?? []).slice(0, 15).map(item =>
          `${item.title ?? ''} ${item.contentSnippet ?? ''}`
        );
        return calcKeywordScore(texts, EN_POS, EN_NEG);
      }
    } catch {
      return 0;
    }
  });

  // ── 종목 검색 (기업명 / 종목코드 — 코스피 + S&P500) ──────────────────────
  ipcMain.handle('search-stock', async (_event, query: string) => {
    if (!query || query.trim().length < 1) return [];

    // 1. 로컬 목록 우선 검색 (빠르고 확실)
    const localResults = searchLocalStocks(query, 5);

    // 2. Yahoo Finance 검색 병렬 실행
    let yahooResults: { ticker: string; name: string }[] = [];
    try {
      const res = await axios.get('https://query2.finance.yahoo.com/v1/finance/search', {
        params: { q: query, quotesCount: 10, newsCount: 0, enableFuzzyQuery: false },
        headers: { 'User-Agent': 'Mozilla/5.0' },
        timeout: 5000,
      });
      const quotes: { symbol?: string; shortname?: string; longname?: string; quoteType?: string }[] =
        res.data?.quotes ?? [];

      yahooResults = quotes
        .filter(q => {
          const sym = q.symbol ?? '';
          const type = q.quoteType ?? '';
          // 한국 주식: 6자리.KS 또는 6자리.KQ
          if (/^\d{6}\.(KS|KQ)$/.test(sym)) return true;
          // 미국 주식: 1~5자리 알파벳 (EQUITY 타입)
          if (/^[A-Z]{1,5}$/.test(sym) && type === 'EQUITY') return true;
          return false;
        })
        .map(q => {
          const sym = q.symbol ?? '';
          return {
            ticker: sym.replace(/\.(KS|KQ)$/, ''),
            name:   q.shortname || q.longname || sym,
          };
        });
    } catch { /* 로컬만 사용 */ }

    // 3. 로컬 + Yahoo 결과 병합 (중복 제거, 로컬 우선)
    const seen = new Set(localResults.map(s => s.ticker));
    const merged = [...localResults];
    for (const s of yahooResults) {
      if (!seen.has(s.ticker)) {
        seen.add(s.ticker);
        merged.push(s);
      }
    }
    return merged.slice(0, 10);
  });
}

