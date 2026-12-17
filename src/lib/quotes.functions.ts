import { createServerFn } from "@tanstack/react-start";
import { z } from "zod";
import {
  analyze,
  closedDaily,
  dropOpenPeriod,
  emptyStats,
  regimeLabel,
  regimeOf,
  resample,
  series,
  summarizeReturns,
  type Analysis,
  type Bar,
  type Ctx,
  type Regime,
  type RegimeSeries,
  type Signal,
  type SummaryStats,
} from "@/lib/signals";

export type Horizon = "1g" | "1h" | "1a";

export type ChartPoint = { t: number; c: number; sma20: number | null; sma50: number | null };

export type QuoteRow = {
  symbol: string;
  name: string;
  market: "BIST" | "Global";
  currency: string;
  price: number;
  changePct: number;
  sector: string;
  xu30: boolean;
  lastBarT: number | null;
  horizons: Record<Horizon, { signal: Signal; chart: ChartPoint[] }>;
};

export type MarketInfo = {
  state: Record<Horizon, Regime>;
  label: Record<Horizon, string>;
  asOf: number;
};

export type ScanResult = {
  rows: QuoteRow[];
  scannedAt: number;
  failed: string[];
  market: MarketInfo | null; // null: endeks verisi alınamadı, piyasa filtresi kapalı
  summary: Record<Horizon, SummaryStats>;
};

// BIST İstanbul 01.10.2026–31.12.2026 dönemsel değişikliğine göre TRMET eklendi.
export const BIST30 = new Set([
  "AEFES","AKBNK","ASELS","ASTOR","BIMAS","CIMSA","EKGYO","ENKAI","EREGL","FROTO",
  "GARAN","HEKTS","ISCTR","KCHOL","KRDMD","MGROS","PETKM","PGSUS","SAHOL","SASA",
  "SISE","TAVHL","TCELL","THYAO","TOASO","TTKOM","TUPRS","ULKER","YKBNK","TRMET",
]);

const SECTOR: Record<string, string> = {
  AEFES: "İçecek", AGHOL: "Holding", AHGAZ: "Enerji", AKBNK: "Banka", AKCNS: "Çimento",
  AKFYE: "Enerji", AKSA: "Kimya", AKSEN: "Enerji", ALARK: "Holding", ALBRK: "Banka",
  ALTNY: "Savunma", ANHYT: "Sigorta", ANSGR: "Sigorta", ARCLK: "Dayanıklı", ASELS: "Savunma",
  ASTOR: "Enerji", AYGAZ: "Enerji", BERA: "Holding", BIMAS: "Perakende", BINHO: "Holding",
  BRSAN: "Sanayi", BRYAT: "GYO", BTCIM: "Çimento", CANTE: "Tekstil", CCOLA: "İçecek",
  CIMSA: "Çimento", CVKMD: "Turizm", CWENE: "Enerji", DOAS: "Otomotiv", DOHOL: "Holding",
  ECILC: "İlaç", ECZYT: "İlaç", EGEEN: "Sağlık", EGGUB: "GYO", EKGYO: "GYO",
  ENERY: "Enerji", ENJSA: "Enerji", ENKAI: "İnşaat", ENTRA: "Enerji", EREGL: "Demir-çelik",
  EUREN: "Enerji", FENER: "Spor", FROTO: "Otomotiv", GARAN: "Banka", GLRMK: "Cam",
  GLYHO: "Holding", GRSEL: "Turizm", GUBRF: "Gübre", GWIND: "Enerji", HALKB: "Banka",
  HEKTS: "Kimya", ISCTR: "Banka", ISDMR: "Demir-çelik", ISMEN: "Aracı kurum", KARSN: "Otomotiv",
  KATMR: "Otomotiv", KCAER: "Metal", KCHOL: "Holding", KORDS: "Tekstil", KRDMD: "Demir-çelik",
  LMKDC: "Turizm", MAVI: "Perakende", MGROS: "Perakende", MPARK: "Sağlık", OBAMS: "Gıda",
  ODAS: "Enerji", OTKAR: "Savunma", OYAKC: "Çimento", PAHOL: "Holding", PETKM: "Kimya",
  PGSUS: "Havacılık", RGYAS: "GYO", RYSAS: "Lojistik", SAHOL: "Holding", SASA: "Kimya",
  SISE: "Cam", SNGYO: "GYO", SOKM: "Perakende", TABGD: "Gıda", TAVHL: "Havalimanı",
  TCELL: "Telekom", TCKRC: "Demir-çelik", THYAO: "Havacılık", TKFEN: "Holding", TOASO: "Otomotiv",
  TRALT: "Metal", TRENJ: "Enerji", TRGYO: "GYO", TRMET: "Metal", TSKB: "Banka",
  TTKOM: "Telekom", TTRAK: "Otomotiv", TUKAS: "Gıda", TUPRS: "Enerji", TURSG: "Sigorta",
  ULKER: "Gıda", VAKBN: "Banka", VESTL: "Dayanıklı", YKBNK: "Banka", ZOREN: "Enerji",
};

const BIST100 = [
  "AEFES","AGHOL","AHGAZ","AKBNK","AKCNS","AKFYE","AKSA","AKSEN","ALARK","ALBRK",
  "ALTNY","ANHYT","ANSGR","ARCLK","ASELS","ASTOR","AYGAZ","BERA","BIMAS","BINHO",
  "BRSAN","BRYAT","BTCIM","CANTE","CCOLA","CIMSA","CVKMD","CWENE","DOAS","DOHOL",
  "ECILC","ECZYT","EGEEN","EGGUB","EKGYO","ENERY","ENJSA","ENKAI","ENTRA","EREGL",
  "EUREN","FENER","FROTO","GARAN","GLRMK","GLYHO","GRSEL","GUBRF","GWIND","HALKB",
  "HEKTS","ISCTR","ISDMR","ISMEN","KARSN","KATMR","KCAER","KCHOL","KORDS","KRDMD",
  "LMKDC","MAVI","MGROS","MPARK","OBAMS","ODAS","OTKAR","OYAKC","PAHOL","PETKM",
  "PGSUS","RGYAS","RYSAS","SAHOL","SASA","SISE","SNGYO","SOKM","TABGD","TAVHL",
  "TCELL","TCKRC","THYAO","TKFEN","TOASO","TRALT","TRENJ","TRGYO","TRMET","TSKB",
  "TTKOM","TTRAK","TUKAS","TUPRS","TURSG","ULKER","VAKBN","VESTL","YKBNK","ZOREN",
] as const;

const CORE: { symbol: string; name: string; market: "BIST" | "Global" }[] = BIST100.map(
  (symbol) => ({ symbol: `${symbol}.IS`, name: symbol, market: "BIST" }),
);

const emptySignal = (reason: string): Signal => ({
  side: "BEKLE",
  raw: "BEKLE",
  votes: 0,
  reasons: [reason],
  blocked: null,
  rsi: null,
  sma20: null,
  sma50: null,
  macdHist: null,
  atr: null,
  age: 0,
  invalidation: null,
  target: null,
  lastClose: null,
  lastBarT: null,
  stretched: false,
  backtest: emptyStats(),
});

const INDEX_SYMBOL = "XU100.IS";
const MIN_TURNOVER_TRY = 5_000_000; // günlük ortalama işlem tutarı alt sınırı
const MIN_TURNOVER_OTHER = 1_000_000;
const DAY = 86_400_000;
const TTL = 60_000; // bu süre içinde önbellek taze sayılır
const STALE_MAX = 15 * 60_000; // bu süreye kadar eski sonuç hemen gösterilir, arkada yenilenir
const cache = new Map<string, { at: number; result: ScanResult }>();
const inflight = new Map<string, Promise<ScanResult>>();

type YahooResult = {
  meta?: {
    shortName?: string;
    currency?: string;
    regularMarketPrice?: number;
    gmtoffset?: number;
    currentTradingPeriod?: { regular?: { start: number; end: number } };
  };
  timestamp?: number[];
  indicators?: {
    quote?: Array<{
      open?: Array<number | null>;
      close?: Array<number | null>;
      high?: Array<number | null>;
      low?: Array<number | null>;
      volume?: Array<number | null>;
    }>;
  };
};

async function fetchChart(symbol: string): Promise<YahooResult | null> {
  for (const host of ["query1", "query2"]) {
    try {
      const url = `https://${host}.finance.yahoo.com/v8/finance/chart/${encodeURIComponent(symbol)}?range=10y&interval=1d`;
      const res = await fetch(url, {
        headers: { "user-agent": "Mozilla/5.0", accept: "application/json" },
        signal: AbortSignal.timeout(8_000),
      });
      if (res.status === 429 || res.status >= 500) await new Promise((r) => setTimeout(r, 400));
      if (!res.ok) continue;
      const json = (await res.json()) as { chart?: { result?: YahooResult[] } };
      const r = json.chart?.result?.[0];
      if (r?.timestamp && r.indicators?.quote?.[0]?.close) return r;
    } catch {
      // diğer sunucuyu dene
    }
  }
  return null;
}

type Loaded = {
  symbol: string;
  name: string;
  currency: string;
  price: number;
  changePct: number;
  daily: Bar[]; // yalnız KAPANMIŞ günlük mumlar
  tz: number; // borsanın UTC farkı (sn)
};

async function loadDaily(symbol: string, fallbackName: string, now: number): Promise<Loaded | null> {
  const r = await fetchChart(symbol);
  if (!r?.timestamp) return null;
  const q = r.indicators?.quote?.[0];
  if (!q?.close) return null;

  const bars: Bar[] = [];
  r.timestamp.forEach((ts, i) => {
    const c = q.close?.[i];
    if (c == null || !Number.isFinite(c) || c <= 0) return;
    const rawOpen = q.open?.[i] ?? c;
    const rawHigh = q.high?.[i] ?? c;
    const rawLow = q.low?.[i] ?? c;
    const rawVolume = q.volume?.[i] ?? 0;
    if (![rawOpen, rawHigh, rawLow, rawVolume].every(Number.isFinite) || rawOpen <= 0 || rawHigh <= 0 || rawLow <= 0 || rawVolume < 0) return;
    const o = rawOpen;
    const bar: Bar = {
      t: ts * 1000,
      o,
      h: Math.max(rawHigh, o, c),
      l: Math.min(rawLow, o, c),
      c,
      v: rawVolume,
    };
    const prev = bars[bars.length - 1];
    // Yahoo bazen aynı güne ikinci bir (anlık) mum ekler: sonuncusunu tut
    if (prev && Math.floor(prev.t / DAY) === Math.floor(bar.t / DAY)) bars[bars.length - 1] = bar;
    else bars.push(bar);
  });

  const meta = r.meta ?? {};
  const { bars: daily, live } = closedDaily(bars, meta.currentTradingPeriod?.regular, now);
  if (daily.length < 2) return null;
  const last = daily[daily.length - 1];
  const reportedPrice = meta.regularMarketPrice;
  const price = typeof reportedPrice === "number" && Number.isFinite(reportedPrice) && reportedPrice > 0 ? reportedPrice : last.c;
  // günlük değişim: canlıysa son kapanışa göre, kapalıysa son iki kapanışa göre
  const changePct = live ? (price / last.c - 1) * 100 : (last.c / daily[daily.length - 2].c - 1) * 100;
  return {
    symbol,
    name: meta.shortName || fallbackName,
    currency: meta.currency || (symbol.endsWith(".IS") ? "TRY" : "USD"),
    price,
    changePct: Number.isFinite(changePct) ? changePct : 0,
    daily,
    tz: meta.gmtoffset ?? 0,
  };
}

function periodBars(daily: Bar[], now: number, tz: number): Record<Horizon, Bar[]> {
  return {
    "1g": daily,
    "1h": dropOpenPeriod(resample(daily, "w"), "w", now, tz),
    "1a": dropOpenPeriod(resample(daily, "m"), "m", now, tz),
  };
}

function buildRow(
  l: Loaded,
  market: "BIST" | "Global",
  idx: Record<Horizon, RegimeSeries> | null,
  now: number,
): { row: QuoteRow; rets: Record<Horizon, number[]> } {
  const code = l.symbol.replace(".IS", "");
  const bist = market === "BIST";
  const per = periodBars(l.daily, now, l.tz);
  const base = l.currency === "TRY" ? MIN_TURNOVER_TRY : MIN_TURNOVER_OTHER;

  const run = (h: Horizon, unit: string, mult: number, higher: Ctx["higher"]): Analysis | null =>
    analyze(per[h], unit, {
      regime: bist && idx ? idx[h] : null,
      higher,
      minTurnover: base * mult,
      priceLimit: bist,
    });

  // aydan güne doğru: üst vadenin sinyali alt vadeyi süzer
  const mo = run("1a", "ay", 21, null);
  const wk = run("1h", "hafta", 5, mo ? { t: mo.t, side: mo.fin, label: "ay" } : null);
  const dy = run("1g", "gün", 1, wk ? { t: wk.t, side: wk.fin, label: "hafta" } : null);
  const an: Record<Horizon, Analysis | null> = { "1g": dy, "1h": wk, "1a": mo };

  const pack = (h: Horizon) => ({
    signal: an[h]?.signal ?? emptySignal("Bu vadede yeterince bar yok"),
    chart: series(per[h], 80),
  });
  const rets = (h: Horizon) => (an[h]?.trades ?? []).map((t) => t.ret);

  return {
    row: {
      symbol: l.symbol,
      name: l.name,
      market,
      currency: l.currency,
      price: l.price,
      changePct: l.changePct,
      sector: SECTOR[code] ?? "Diğer",
      xu30: BIST30.has(code),
      lastBarT: l.daily[l.daily.length - 1].t,
      horizons: { "1g": pack("1g"), "1h": pack("1h"), "1a": pack("1a") },
    },
    rets: { "1g": rets("1g"), "1h": rets("1h"), "1a": rets("1a") },
  };
}

export const scanMarket = createServerFn({ method: "GET" })
  .validator(
    z.object({
      extra: z.string().max(240).optional(),
    }),
  )
  .handler(async ({ data }): Promise<ScanResult> => {
    const extras = [...new Set((data.extra ?? "")
      .split(",")
      .map((s) => s.trim().toUpperCase())
      .filter((s) => /^[A-Z0-9.^=-]{1,16}$/.test(s)))]
      .filter((s) => !CORE.some((c) => c.symbol === s))
      .slice(0, 8);

    const wanted = [
      ...CORE,
      ...extras.map((symbol) => ({
          symbol,
          name: symbol,
          market: symbol.endsWith(".IS") ? ("BIST" as const) : ("Global" as const),
        })),
    ];

    const key = wanted.map((w) => w.symbol).join(",");
    const hit = cache.get(key);
    const age = hit ? Date.now() - hit.at : Infinity;
    if (hit && age < TTL) return hit.result;
    // Aynı taramayı isteyenler tek Yahoo turunu paylaşır.
    let job = inflight.get(key);
    if (!job) {
      job = runScan(wanted, key).finally(() => inflight.delete(key));
      inflight.set(key, job);
    }
    // Eski ama kullanılabilir sonuç varsa bekletmeden ver; yenileme arkada sürer.
    if (hit && age < STALE_MAX) {
      job.catch(() => undefined);
      return hit.result;
    }
    return job;
  });

async function runScan(wanted: { symbol: string; name: string; market: "BIST" | "Global" }[], key: string): Promise<ScanResult> {
    const now = Date.now();
    const indexLoad = loadDaily(INDEX_SYMBOL, "BIST 100", now).catch(() => null);

    const loaded: { l: Loaded; market: "BIST" | "Global" }[] = [];
    const failed: string[] = [];
    // Bütün sembolleri 12'li gruplarla art arda beklemek toplam tarama süresini
    // gereksiz uzatıyordu. Sınırlı sayıda işçiyle grupları paralel yürüt.
    let nextIndex = 0;
    const worker = async () => {
      while (true) {
        const index = nextIndex++;
        if (index >= wanted.length) return;
        const w = wanted[index];
        try {
          const l = await loadDaily(w.symbol, w.name, now);
          if (l) loaded.push({ l, market: w.market });
          else failed.push(w.symbol);
        } catch {
          failed.push(w.symbol);
        }
      }
    };
    const workerCount = Math.min(20, wanted.length);
    await Promise.all(Array.from({ length: workerCount }, () => worker()));
    if (loaded.length === 0) throw new Error("Veri alınamadı");

    // endeks rejimi (BIST 100): üç vadede ayrı hesaplanır
    const indexLoaded = await indexLoad;
    let idx: Record<Horizon, RegimeSeries> | null = null;
    let market: MarketInfo | null = null;
    if (indexLoaded) {
      const per = periodBars(indexLoaded.daily, now, indexLoaded.tz);
      idx = { "1g": regimeOf(per["1g"]), "1h": regimeOf(per["1h"]), "1a": regimeOf(per["1a"]) };
      const cur = (h: Horizon): Regime => idx![h].state[idx![h].state.length - 1] ?? "mixed";
      const state = { "1g": cur("1g"), "1h": cur("1h"), "1a": cur("1a") };
      market = {
        state,
        label: { "1g": regimeLabel(state["1g"]), "1h": regimeLabel(state["1h"]), "1a": regimeLabel(state["1a"]) },
        asOf: indexLoaded.daily[indexLoaded.daily.length - 1].t,
      };
    }

    const rows: QuoteRow[] = [];
    const all: Record<Horizon, number[]> = { "1g": [], "1h": [], "1a": [] };
    for (const { l, market: m } of loaded) {
      try {
        const { row, rets } = buildRow(l, m, idx, now);
        rows.push(row);
        for (const h of ["1g", "1h", "1a"] as const) all[h].push(...rets[h]);
      } catch {
        failed.push(l.symbol);
      }
    }

    const result: ScanResult = {
      rows,
      scannedAt: now,
      failed: [...new Set(failed)],
      market,
      summary: { "1g": summarizeReturns(all["1g"]), "1h": summarizeReturns(all["1h"]), "1a": summarizeReturns(all["1a"]) },
    };
    // Özel sembol listeleriyle cache sınırsız büyümesin. En eski girdileri temizle.
    if (cache.size >= 40 && !cache.has(key)) {
      const oldestKey = cache.keys().next().value;
      if (oldestKey) cache.delete(oldestKey);
    }
    cache.set(key, { at: now, result });
    return result;
}

export type MarketNewsItem = { title: string; url: string; source: string; publishedAt: string; summary: string };

/** Public GDELT news search. No API key is required; results are untrusted headlines, not investment advice. */
export const getMarketNews = createServerFn({ method: 'GET' })
  .validator(z.object({ query: z.string().trim().min(2).max(80).optional() }))
  .handler(async ({ data }): Promise<MarketNewsItem[]> => {
    const q = data.query ?? 'Borsa İstanbul OR BIST OR şirket';
    const url = new URL('https://api.gdeltproject.org/api/v2/doc/doc');
    url.search = new URLSearchParams({ query: q, mode: 'ArtList', format: 'json', maxrecords: '12', sort: 'DateDesc', sourcelang: 'turkish' }).toString();
    const response = await fetch(url, { signal: AbortSignal.timeout(9000), headers: { accept: 'application/json' } });
    if (!response.ok) throw new Error(`Haber servisi HTTP ${response.status}`);
    const body = await response.json() as { articles?: Array<{ title?: string; url?: string; domain?: string; seendate?: string; socialimage?: string }> };
    return (body.articles ?? []).filter((a) => a.title && a.url && /^https:\/\//.test(a.url)).slice(0, 12).map((a) => ({
      title: String(a.title).slice(0, 240), url: a.url!, source: String(a.domain ?? 'Kaynak').slice(0, 100),
      publishedAt: String(a.seendate ?? ''), summary: 'Başlık özeti; haberin tamamını kaynağından kontrol edin.',
    }));
  });

/** Gemini açıklaması sunucuda çalışır; anahtar hiçbir zaman istemciye gönderilmez. */
export const askGeminiAboutMarket = createServerFn({ method: "POST" })
  .validator(z.object({
    symbol: z.string().regex(/^[A-Z0-9.^=-]{1,16}$/),
    price: z.number().positive().finite(),
    changePct: z.number().finite(),
    signal: z.enum(["AL", "SAT", "BEKLE"]),
    horizon: z.enum(["1g", "1h", "1a"]),
    indicators: z.string().max(3000),
  }))
  .handler(async ({ data }): Promise<string> => {
    const key = process.env.GEMINI_API_KEY || process.env.GOOGLE_API_KEY;
    if (!key) throw new Error("Gemini bağlantısı için sunucu ortamında GEMINI_API_KEY tanımlanmalı.");

    const model = process.env.GEMINI_MODEL || "gemini-3.8-flash";
    const prompt = [
      `Sembol: ${data.symbol}`,
      `Fiyat (kaynak verisi): ${data.price}`,
      `Değişim: %${data.changePct}`,
      `Uygulamanın teknik sinyali: ${data.signal}`,
      `Vade: ${data.horizon}`,
      `Göstergeler (JSON): ${data.indicators}`,
      "Bu verileri Türkçe, tarafsız ve kısa biçimde açıkla. Verinin kaynağının ve zamanının kesin gerçek zamanlı olmayabileceğini belirt.",
      "Kişiye özel yatırım tavsiyesi, kesin al/sat emri veya getiri vaadi verme. Eksik veri varsa açıkça söyle. Geçmiş performansın geleceği garanti etmediğini belirt.",
    ].join("\n");

    const endpoint = `https://generativelanguage.googleapis.com/v1beta/models/${encodeURIComponent(model)}:generateContent`;
    let lastStatus = 0;
    for (let attempt = 0; attempt < 2; attempt++) {
      let response: Response;
      try {
        response = await fetch(endpoint, {
          method: "POST",
          signal: AbortSignal.timeout(20_000),
          headers: { "content-type": "application/json", "x-goog-api-key": key },
          body: JSON.stringify({
            systemInstruction: { parts: [{ text: "Sen finansal verileri açıklayan tarafsız bir yardımcı asistansın. Yalnızca sağlanan veriye dayan; veri uydurma ve al/sat tavsiyesi verme." }] },
            contents: [{ role: "user", parts: [{ text: prompt }] }],
            // Gemini 3.8 Flash yeni API davranışında örnekleme parametreleri gönderilmez.
            generationConfig: { maxOutputTokens: 700 },
          }),
        });
      } catch (error) {
        if (attempt === 0) continue;
        throw new Error(error instanceof Error && error.name === "TimeoutError" ? "Gemini isteği zaman aşımına uğradı." : "Gemini servisine bağlanılamadı.");
      }

      if (response.ok) {
        const json = await response.json() as {
          candidates?: Array<{ content?: { parts?: Array<{ text?: string }> }; finishReason?: string }>;
          promptFeedback?: { blockReason?: string };
        };
        const answer = (json.candidates?.[0]?.content?.parts ?? [])
          .map((part) => part.text ?? "")
          .join("\n")
          .trim();
        if (answer) return answer.slice(0, 5000);
        if (json.promptFeedback?.blockReason) throw new Error("Gemini isteği güvenlik filtresi nedeniyle yanıtlanmadı.");
        throw new Error("Gemini boş yanıt verdi. Biraz sonra tekrar deneyin.");
      }

      lastStatus = response.status;
      if (attempt === 0 && [429, 500, 502, 503, 504].includes(response.status)) {
        await new Promise((resolve) => setTimeout(resolve, 650));
        continue;
      }
      let detail = "";
      try {
        const body = await response.json() as { error?: { message?: string } };
        detail = body.error?.message ? `: ${body.error.message.slice(0, 240)}` : "";
      } catch { /* hata gövdesi JSON olmayabilir */ }
      throw new Error(`Gemini API hatası (HTTP ${response.status})${detail}`);
    }
    throw new Error(`Gemini API geçici olarak yanıt vermiyor (HTTP ${lastStatus || "bilinmiyor"}).`);
  });
