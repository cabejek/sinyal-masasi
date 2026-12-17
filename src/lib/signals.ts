// =====================================================================
//  Sinyal motoru (saf fonksiyonlar, ağ yok, test edilebilir)
//
//  Kurallar
//  - Sinyal yalnızca KAPANMIŞ mumlara bakar (gün içi yarım mum hesaba girmez).
//  - AL = SMA trend + RSI + MACD'den en az ikisi yukarı, hiçbiri aşağı değil.
//  - SAT = "elindeysen çık" anlamındadır (açığa satış önerilmez).
//  - AL şu durumlarda engellenir: düşük likidite, fiyat limiti civarı hareket,
//    BIST 100 endeksi düşüş trendinde, üst vade SAT diyor.
//  - Aynı kural geçmişte denenir (backtest): sonraki mumun açılışında al,
//    ATR stop / ATR hedef / SAT sinyali / SMA50 altı kapanışta çık,
//    komisyon + kayma düşülür. Sinyalde ileriye bakma (look-ahead) yoktur.
// =====================================================================

export type Bar = { t: number; o: number; h: number; l: number; c: number; v: number };
export type Side = "AL" | "SAT" | "BEKLE";
export type Regime = "up" | "down" | "mixed";
export type Grade = "Güçlü" | "Orta" | "Zayıf" | "Yetersiz";

export const FEE = 0.001; // komisyon, tek yön
export const SLIPPAGE = 0.0005; // kayma, tek yön
export const STOP_ATR = 2; // stop = giriş − 2×ATR
export const TARGET_ATR = 3; // hedef = giriş + 3×ATR
export const WARMUP = 55; // ilk değerlendirilen mum (SMA50 + MACD ısınması)
export const MIN_BARS = 60;
const LIMIT_MOVE = 0.095; // BIST günlük fiyat limiti ±%10'a yakın hareket

export type BacktestStats = {
  trades: number;
  winRate: number | null; // %
  avgPct: number | null; // işlem başına ortalama net getiri, %
  profitFactor: number | null; // null: zarar yok ya da işlem yok
  maxDdPct: number; // ardışık işlemlerin bileşik düşüşü, %
  avgBars: number | null;
  buyHoldPct: number | null; // aynı dönemde al-tut, %
  grade: Grade;
};

export type Trade = {
  entryIdx: number;
  exitIdx: number;
  entry: number;
  exit: number;
  ret: number; // net getiri (kesir)
  reason: "stop" | "hedef" | "sat" | "trend";
};

export type Signal = {
  side: Side;
  raw: Side; // filtrelerden önceki ham yön
  votes: number;
  reasons: string[];
  blocked: string | null; // ham AL ise ve engellendiyse nedeni
  rsi: number | null;
  sma20: number | null;
  sma50: number | null;
  macdHist: number | null;
  atr: number | null;
  age: number;
  invalidation: number | null; // AL: stop seviyesi, diğer: SMA50
  target: number | null;
  lastClose: number | null;
  lastBarT: number | null;
  stretched: boolean;
  backtest: BacktestStats;
};



export type DirectionalForecast = {
  direction: "Yukarı eğilim" | "Aşağı eğilim" | "Yatay / belirsiz";
  score: number; // Teknik uyum puanı; kalibre edilmiş olasılık değildir.
  strength: "Zayıf" | "Orta" | "Belirgin";
  rangeLow: number | null;
  rangeHigh: number | null;
  basis: string[];
};

/**
 * Şeffaf, kural tabanlı yön görünümü. Bu puan istatistiksel olasılık veya başarı
 * garantisi değildir; göstergelerin aynı yönde ne ölçüde birleştiğini özetler.
 */
export function directionalForecast(signal: Signal): DirectionalForecast {
  let score = 50;
  const basis: string[] = [];
  const price = signal.lastClose;

  if (price != null && signal.sma20 != null) {
    const up = price > signal.sma20;
    score += up ? 6 : -6;
    basis.push(up ? "Fiyat 20 dönemlik ortalamanın üzerinde" : "Fiyat 20 dönemlik ortalamanın altında");
  }
  if (price != null && signal.sma50 != null) {
    const up = price > signal.sma50;
    score += up ? 8 : -8;
    basis.push(up ? "Fiyat 50 dönemlik ortalamanın üzerinde" : "Fiyat 50 dönemlik ortalamanın altında");
  }
  if (signal.rsi != null) {
    if (signal.rsi >= 52 && signal.rsi < 70) { score += 5; basis.push("RSI pozitif bölgede"); }
    else if (signal.rsi <= 48 && signal.rsi > 30) { score -= 5; basis.push("RSI negatif bölgede"); }
    else if (signal.rsi >= 70) { score -= 2; basis.push("RSI aşırı alım bölgesinde"); }
    else if (signal.rsi <= 30) { score += 2; basis.push("RSI aşırı satım bölgesinde"); }
  }
  if (signal.macdHist != null) {
    score += signal.macdHist > 0 ? 7 : signal.macdHist < 0 ? -7 : 0;
    basis.push(signal.macdHist > 0 ? "MACD histogramı pozitif" : signal.macdHist < 0 ? "MACD histogramı negatif" : "MACD histogramı nötr");
  }
  if (signal.raw === "AL") { score += 4; basis.push("Ham teknik kurallar yukarı yönü destekliyor"); }
  if (signal.raw === "SAT") { score -= 4; basis.push("Ham teknik kurallar aşağı yönü destekliyor"); }
  score = Math.max(20, Math.min(80, Math.round(score)));

  const direction = score >= 57 ? "Yukarı eğilim" : score <= 43 ? "Aşağı eğilim" : "Yatay / belirsiz";
  const distance = Math.abs(score - 50);
  const strength = distance >= 22 ? "Belirgin" : distance >= 10 ? "Orta" : "Zayıf";
  const rangeLow = price != null && signal.atr != null && signal.atr > 0 ? Math.max(0, price - signal.atr) : null;
  const rangeHigh = price != null && signal.atr != null && signal.atr > 0 ? price + signal.atr : null;
  return { direction, score, strength, rangeLow, rangeHigh, basis };
}

export type RegimeSeries = { t: number[]; state: Regime[] };

export type Ctx = {
  regime?: RegimeSeries | null; // aynı vadedeki endeks rejimi
  higher?: { t: number[]; side: Side[]; label: string } | null; // üst vade yönü
  minTurnover?: number; // ortalama 20 mumluk işlem tutarı alt sınırı (para biriminde)
  priceLimit?: boolean; // BIST ±%10 limit kontrolü (yalnız günlük)
};

export type Analysis = { signal: Signal; fin: Side[]; t: number[]; trades: Trade[] };

// ------------------------------ göstergeler ------------------------------

export function smaSeries(values: number[], period: number): (number | null)[] {
  const out: (number | null)[] = Array(values.length).fill(null);
  let sum = 0;
  for (let i = 0; i < values.length; i++) {
    sum += values[i];
    if (i >= period) sum -= values[i - period];
    if (i >= period - 1) out[i] = sum / period;
  }
  return out;
}

export function wilderRsi(closes: number[], period = 14): (number | null)[] {
  const out: (number | null)[] = Array(closes.length).fill(null);
  if (closes.length <= period) return out;
  let gain = 0;
  let loss = 0;
  for (let i = 1; i <= period; i++) {
    const d = closes[i] - closes[i - 1];
    if (d >= 0) gain += d;
    else loss -= d;
  }
  let avgG = gain / period;
  let avgL = loss / period;
  const calc = () => (avgL === 0 ? 100 : 100 - 100 / (1 + avgG / avgL));
  out[period] = calc();
  for (let i = period + 1; i < closes.length; i++) {
    const d = closes[i] - closes[i - 1];
    avgG = (avgG * (period - 1) + (d > 0 ? d : 0)) / period;
    avgL = (avgL * (period - 1) + (d < 0 ? -d : 0)) / period;
    out[i] = calc();
  }
  return out;
}

/** EMA; ilk değer `from` indeksinden başlayan `period` mumun ortalamasıyla tohumlanır. */
export function emaSeries(values: number[], period: number, from = 0): (number | null)[] {
  const out: (number | null)[] = Array(values.length).fill(null);
  if (values.length - from < period) return out;
  const k = 2 / (period + 1);
  let sum = 0;
  for (let i = from; i < from + period; i++) sum += values[i];
  let prev = sum / period;
  out[from + period - 1] = prev;
  for (let i = from + period; i < values.length; i++) {
    prev = values[i] * k + prev * (1 - k);
    out[i] = prev;
  }
  return out;
}

export function atrSeries(bars: Bar[], period = 14): (number | null)[] {
  const out: (number | null)[] = Array(bars.length).fill(null);
  if (bars.length <= period) return out;
  const tr = (i: number) => {
    const b = bars[i];
    const pc = bars[i - 1].c;
    return Math.max(b.h - b.l, Math.abs(b.h - pc), Math.abs(b.l - pc));
  };
  let sum = 0;
  for (let i = 1; i <= period; i++) sum += tr(i);
  let a = sum / period;
  out[period] = a;
  for (let i = period + 1; i < bars.length; i++) {
    a = (a * (period - 1) + tr(i)) / period;
    out[i] = a;
  }
  return out;
}

export type Ind = {
  sma20: (number | null)[];
  sma50: (number | null)[];
  rsi: (number | null)[];
  hist: (number | null)[];
  atr: (number | null)[];
  volAvg: (number | null)[];
  turnAvg: (number | null)[];
};

export function indicators(bars: Bar[]): Ind {
  const closes = bars.map((b) => b.c);
  const e12 = emaSeries(closes, 12);
  const e26 = emaSeries(closes, 26);
  const macd: number[] = closes.map((_, i) => (e12[i] != null && e26[i] != null ? e12[i]! - e26[i]! : 0));
  const firstMacd = 25; // EMA26 ilk değeri
  const sig = emaSeries(macd, 9, firstMacd);
  const hist = closes.map((_, i) => (sig[i] != null ? macd[i] - sig[i]! : null));
  return {
    sma20: smaSeries(closes, 20),
    sma50: smaSeries(closes, 50),
    rsi: wilderRsi(closes, 14),
    hist,
    atr: atrSeries(bars, 14),
    volAvg: smaSeries(bars.map((b) => b.v), 20),
    turnAvg: smaSeries(bars.map((b) => b.c * b.v), 20),
  };
}

// ------------------------------ sınıflandırma ------------------------------

type Raw = { side: Side; votes: number; reasons: string[]; stretched: boolean };

function classifyAt(bars: Bar[], ind: Ind, k: number, unit: string, verbose: boolean): Raw | null {
  const price = bars[k].c;
  const sma20 = ind.sma20[k];
  const sma20Prev = ind.sma20[k - 1];
  const sma50 = ind.sma50[k];
  const rsi = ind.rsi[k];
  const rsiPrev = ind.rsi[k - 1];
  const hist = ind.hist[k];
  const histPrev = ind.hist[k - 1];
  if (sma20 == null || sma20Prev == null || sma50 == null || rsi == null || rsiPrev == null || hist == null || histPrev == null) {
    return null;
  }
  const volAvg = ind.volAvg[k];
  const volOk = volAvg == null || volAvg === 0 || bars[k].v >= volAvg * 0.85;

  const reasons: string[] = [];
  const say = (s: string) => {
    if (verbose) reasons.push(s);
  };
  let bull = 0;
  let bear = 0;

  if (price > sma50 && sma20 > sma50 && sma20 >= sma20Prev) {
    bull++;
    say(`Trend yukarı (${unit})`);
  } else if (price < sma50 && sma20 < sma50 && sma20 <= sma20Prev) {
    bear++;
    say(`Trend aşağı (${unit})`);
  } else say(`Trend karışık (${unit})`);

  if (rsi >= 70) say(`RSI ${rsi.toFixed(0)} aşırı alım`);
  else if (rsi <= 30) say(`RSI ${rsi.toFixed(0)} aşırı satım`);
  else if (rsi > 50 && rsi >= rsiPrev) {
    bull++;
    say(`RSI ${rsi.toFixed(0)} yükseliyor`);
  } else if (rsi < 50 && rsi <= rsiPrev) {
    bear++;
    say(`RSI ${rsi.toFixed(0)} düşüyor`);
  } else say(`RSI ${rsi.toFixed(0)} nötr`);

  if (hist > 0 && hist >= histPrev) {
    bull++;
    say("MACD pozitif");
  } else if (hist < 0 && hist <= histPrev) {
    bear++;
    say("MACD negatif");
  } else say("MACD teyit yok");

  const stretchUp = price > sma20 * 1.08;
  const stretchDn = price < sma20 * 0.92;
  if (stretchUp) say("Ortalamadan %8’den fazla yukarı — geç alım yok");
  if (stretchDn) say("Ortalamadan %8’den fazla aşağı — geç satış yok");
  if (!volOk) say("Hacim zayıf — sinyal kesildi");

  let side: Side = "BEKLE";
  let votes = 0;
  const blocked = !volOk || (bull >= bear && stretchUp) || (bear > bull && stretchDn);
  if (!blocked && bull >= 2 && bear === 0 && rsi < 70) {
    side = "AL";
    votes = bull;
  } else if (!blocked && bear >= 2 && bull === 0 && rsi > 30) {
    side = "SAT";
    votes = bear;
  } else say("Uyum yok veya kural sinyali kesti — bekle");

  return { side, votes, reasons, stretched: stretchUp || stretchDn };
}

function lastIdxLE(arr: number[], t: number): number {
  let lo = 0;
  let hi = arr.length - 1;
  let ans = -1;
  while (lo <= hi) {
    const mid = (lo + hi) >> 1;
    if (arr[mid] <= t) {
      ans = mid;
      lo = mid + 1;
    } else hi = mid - 1;
  }
  return ans;
}

/** Ham AL sinyalini engelleyen ilk filtrenin nedeni; yoksa null. Yalnız o muma kadar olan veriye bakar. */
function gateAt(bars: Bar[], ind: Ind, k: number, unit: string, ctx: Ctx): string | null {
  const b = bars[k];
  if (ctx.minTurnover) {
    const tv = ind.turnAvg[k];
    if (tv != null && tv < ctx.minTurnover) return "Likidite düşük — ortalama işlem tutarı çok az";
  }
  if (ctx.priceLimit && unit === "gün" && k > 0) {
    const mv = b.c / bars[k - 1].c - 1;
    if (Math.abs(mv) >= LIMIT_MOVE) return "Fiyat limitine yakın hareket — emir gerçekleşmeyebilir";
  }
  if (ctx.regime) {
    const j = lastIdxLE(ctx.regime.t, b.t);
    if (j >= 0 && ctx.regime.state[j] === "down") return "BIST 100 endeksi düşüş trendinde — AL engellendi";
  }
  if (ctx.higher) {
    const j = lastIdxLE(ctx.higher.t, b.t);
    if (j >= 0 && ctx.higher.side[j] === "SAT") return `Üst vade (${ctx.higher.label}) SAT diyor — AL engellendi`;
  }
  return null;
}

// -------------------------------- backtest --------------------------------

export function gradeOf(n: number, pf: number, avgPct: number): Grade {
  if (n < 6) return "Yetersiz";
  if (n >= 10 && pf >= 1.5 && avgPct > 0) return "Güçlü";
  if (pf >= 1.1 && avgPct > 0) return "Orta";
  return "Zayıf";
}

export function runBacktest(bars: Bar[], ind: Ind, fin: Side[]): { trades: Trade[]; stats: BacktestStats } {
  const n = bars.length;
  const cost = FEE + SLIPPAGE;
  const trades: Trade[] = [];
  let k = WARMUP;
  while (k < n - 1) {
    const atr = ind.atr[k];
    if (!(fin[k] === "AL" && fin[k - 1] !== "AL") || atr == null) {
      k++;
      continue;
    }
    const entryIdx = k + 1;
    const entry = bars[entryIdx].o;
    const stop = entry - STOP_ATR * atr;
    const target = entry + TARGET_ATR * atr;
    let exit: number | null = null;
    let exitIdx = -1;
    let reason: Trade["reason"] = "sat";
    for (let j = entryIdx; j < n; j++) {
      const b = bars[j];
      if (j > entryIdx) {
        if (b.o <= stop) {
          exit = b.o;
          exitIdx = j;
          reason = "stop";
          break;
        }
        if (b.o >= target) {
          exit = b.o;
          exitIdx = j;
          reason = "hedef";
          break;
        }
      }
      if (b.l <= stop) {
        exit = stop; // aynı mumda stop ve hedef varsa temkinli: stop
        exitIdx = j;
        reason = "stop";
        break;
      }
      if (b.h >= target) {
        exit = target;
        exitIdx = j;
        reason = "hedef";
        break;
      }
      const s50 = ind.sma50[j];
      const exitSignal = fin[j] === "SAT" || (s50 != null && b.c < s50);
      if (exitSignal && j + 1 < n) {
        exit = bars[j + 1].o;
        exitIdx = j + 1;
        reason = fin[j] === "SAT" ? "sat" : "trend";
        break;
      }
    }
    if (exit == null) break; // veri bittiğinde hâlâ açık: istatistiğe girmez
    trades.push({
      entryIdx,
      exitIdx,
      entry,
      exit,
      ret: (exit * (1 - cost)) / (entry * (1 + cost)) - 1,
      reason,
    });
    k = Math.max(exitIdx, k + 1);
  }
  return { trades, stats: statsOf(trades, bars) };
}

function statsOf(trades: Trade[], bars: Bar[]): BacktestStats {
  const n = trades.length;
  const buyHoldPct =
    bars.length > WARMUP && bars[WARMUP].c > 0 ? (bars[bars.length - 1].c / bars[WARMUP].c - 1) * 100 : null;
  if (n === 0) {
    return { trades: 0, winRate: null, avgPct: null, profitFactor: null, maxDdPct: 0, avgBars: null, buyHoldPct, grade: "Yetersiz" };
  }
  let sumWin = 0;
  let sumLoss = 0;
  let wins = 0;
  let eq = 1;
  let peak = 1;
  let maxDd = 0;
  let sumRet = 0;
  let sumBars = 0;
  for (const t of trades) {
    if (t.ret > 0) {
      wins++;
      sumWin += t.ret;
    } else sumLoss += -t.ret;
    sumRet += t.ret;
    sumBars += t.exitIdx - t.entryIdx;
    eq *= 1 + t.ret;
    peak = Math.max(peak, eq);
    maxDd = Math.max(maxDd, 1 - eq / peak);
  }
  const pfRaw = sumLoss > 0 ? sumWin / sumLoss : sumWin > 0 ? Infinity : 0;
  const avgPct = (sumRet / n) * 100;
  return {
    trades: n,
    winRate: (wins / n) * 100,
    avgPct,
    profitFactor: Number.isFinite(pfRaw) ? pfRaw : null,
    maxDdPct: maxDd * 100,
    avgBars: sumBars / n,
    buyHoldPct,
    grade: gradeOf(n, pfRaw, avgPct),
  };
}

export type SummaryStats = { trades: number; winRate: number | null; avgPct: number | null; profitFactor: number | null };

/** Birden çok hissenin işlem getirilerini (kesir) tek karnede toplar. */
export function summarizeReturns(rets: number[]): SummaryStats {
  if (rets.length === 0) return { trades: 0, winRate: null, avgPct: null, profitFactor: null };
  let w = 0;
  let sw = 0;
  let sl = 0;
  let sum = 0;
  for (const r of rets) {
    sum += r;
    if (r > 0) {
      w++;
      sw += r;
    } else sl += -r;
  }
  return {
    trades: rets.length,
    winRate: (w / rets.length) * 100,
    avgPct: (sum / rets.length) * 100,
    profitFactor: sl > 0 ? sw / sl : null,
  };
}

// --------------------------------- analiz ---------------------------------

export function analyze(bars: Bar[], unit = "gün", ctx: Ctx = {}): Analysis | null {
  const n = bars.length;
  if (n < MIN_BARS) return null;
  const ind = indicators(bars);
  const fin: Side[] = Array(n).fill("BEKLE");
  for (let k = WARMUP; k < n; k++) {
    const r = classifyAt(bars, ind, k, unit, false);
    if (!r) continue;
    fin[k] = r.side === "AL" && gateAt(bars, ind, k, unit, ctx) ? "BEKLE" : r.side;
  }

  const i = n - 1;
  const last = classifyAt(bars, ind, i, unit, true);
  if (!last) return null;
  const gate = last.side === "AL" ? gateAt(bars, ind, i, unit, ctx) : null;
  const reasons = [...last.reasons];
  if (gate) reasons.push(gate);

  const side = fin[i];
  let age = 1;
  for (let k = i - 1; k >= WARMUP; k--) {
    if (fin[k] !== side) break;
    age++;
  }

  const atr = ind.atr[i];
  const close = bars[i].c;
  const sma50 = ind.sma50[i];
  const invalidation = side === "AL" && atr != null ? close - STOP_ATR * atr : sma50;
  const target = side === "AL" && atr != null ? close + TARGET_ATR * atr : null;

  const { trades, stats } = runBacktest(bars, ind, fin);

  return {
    fin,
    t: bars.map((b) => b.t),
    trades,
    signal: {
      side,
      raw: last.side,
      votes: side === "BEKLE" ? 0 : last.votes,
      reasons,
      blocked: gate,
      rsi: ind.rsi[i],
      sma20: ind.sma20[i],
      sma50,
      macdHist: ind.hist[i],
      atr,
      age,
      invalidation,
      target,
      lastClose: close,
      lastBarT: bars[i].t,
      stretched: last.stretched,
      backtest: stats,
    },
  };
}

export function emptyStats(): BacktestStats {
  return { trades: 0, winRate: null, avgPct: null, profitFactor: null, maxDdPct: 0, avgBars: null, buyHoldPct: null, grade: "Yetersiz" };
}

// ------------------------------ endeks rejimi ------------------------------

export function regimeOf(bars: Bar[]): RegimeSeries {
  const c = bars.map((b) => b.c);
  const s20 = smaSeries(c, 20);
  const s50 = smaSeries(c, 50);
  const state: Regime[] = c.map((p, i) => {
    const a = s20[i];
    const b = s50[i];
    if (a == null || b == null) return "mixed";
    if (p > b && a > b) return "up";
    if (p < b && a < b) return "down";
    return "mixed";
  });
  return { t: bars.map((b) => b.t), state };
}

export function regimeLabel(s: Regime): string {
  return s === "up" ? "Yükseliş" : s === "down" ? "Düşüş" : "Yatay / karışık";
}

// --------------------------- risk / pozisyon boyutu ---------------------------

export function positionSize(o: { capital: number; riskPct: number; entry: number; stop: number; maxWeight?: number }) {
  const perShare = o.entry - o.stop;
  if (!(o.capital > 0) || !(o.riskPct > 0) || !(o.entry > 0) || !(perShare > 0)) {
    return { qty: 0, cost: 0, weightPct: 0, riskAmount: 0 };
  }
  const byRisk = Math.floor((o.capital * (o.riskPct / 100)) / perShare);
  const byWeight = Math.floor((o.capital * (o.maxWeight ?? 0.25)) / o.entry);
  const qty = Math.max(0, Math.min(byRisk, byWeight));
  return { qty, cost: qty * o.entry, weightPct: ((qty * o.entry) / o.capital) * 100, riskAmount: qty * perShare };
}

// ----------------------- vade dönüşümü ve kapanmış mum -----------------------

const DAY = 86_400_000;

/** Haftanın Pazartesi gününün gün numarası (UTC). */
export function weekKey(ms: number): number {
  const days = Math.floor(ms / DAY);
  const dow = (days + 4) % 7; // 0=Pazar … 6=Cumartesi (1 Ocak 1970 Perşembe)
  return days - ((dow + 6) % 7);
}

export function monthKey(ms: number): string {
  const d = new Date(ms);
  return `${d.getUTCFullYear()}-${d.getUTCMonth()}`;
}

export function resample(bars: Bar[], mode: "w" | "m"): Bar[] {
  const out: Bar[] = [];
  let curKey: string | number | null = null;
  for (const b of bars) {
    const key = mode === "m" ? monthKey(b.t) : weekKey(b.t);
    if (key !== curKey) {
      out.push({ ...b });
      curKey = key;
    } else {
      const cur = out[out.length - 1];
      cur.c = b.c;
      cur.h = Math.max(cur.h, b.h);
      cur.l = Math.min(cur.l, b.l);
      cur.v += b.v;
      cur.t = b.t; // dönemin son işlem günü
    }
  }
  return out;
}

function isLastWeekdayOfMonth(ms: number): boolean {
  const d = new Date(ms);
  const next = new Date(ms + DAY);
  while (next.getUTCDay() === 0 || next.getUTCDay() === 6) next.setTime(next.getTime() + DAY);
  return next.getUTCMonth() !== d.getUTCMonth();
}

/** Hâlâ süren haftayı/ayı çıkarır. Girdi zaten yalnız kapanmış günlük mumlardan üretilmiş olmalıdır. */
export function dropOpenPeriod(bars: Bar[], mode: "w" | "m", nowMs: number, tzOffsetSec = 0): Bar[] {
  const last = bars[bars.length - 1];
  if (!last) return bars;
  const nowLocal = nowMs + tzOffsetSec * 1000;
  if (mode === "w") {
    if (weekKey(last.t) !== weekKey(nowLocal)) return bars;
    return new Date(last.t).getUTCDay() === 5 ? bars : bars.slice(0, -1);
  }
  if (monthKey(last.t) !== monthKey(nowLocal)) return bars;
  return isLastWeekdayOfMonth(last.t) ? bars : bars.slice(0, -1);
}

/** Seans açıkken oluşan bugünün yarım mumunu çıkarır. */
export function closedDaily(
  bars: Bar[],
  session: { start: number; end: number } | null | undefined,
  nowMs: number,
): { bars: Bar[]; live: boolean } {
  if (!session) return { bars, live: false };
  const nowS = nowMs / 1000;
  const last = bars[bars.length - 1];
  if (last && nowS >= session.start && nowS < session.end && last.t / 1000 >= session.start) {
    return { bars: bars.slice(0, -1), live: true };
  }
  return { bars, live: false };
}

export function series(bars: Bar[], take = 80) {
  const closes = bars.map((b) => b.c);
  const s20 = smaSeries(closes, 20);
  const s50 = smaSeries(closes, 50);
  const start = Math.max(0, bars.length - take);
  return bars.slice(start).map((b, idx) => ({ t: b.t, c: b.c, sma20: s20[start + idx], sma50: s50[start + idx] }));
}
