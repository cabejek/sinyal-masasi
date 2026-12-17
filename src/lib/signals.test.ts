import { describe, it } from "node:test";
import assert from "node:assert/strict";
import {
  analyze,
  directionalForecast,
  atrSeries,
  closedDaily,
  dropOpenPeriod,
  gradeOf,
  indicators,
  positionSize,
  regimeOf,
  resample,
  runBacktest,
  smaSeries,
  summarizeReturns,
  weekKey,
  wilderRsi,
  FEE,
  SLIPPAGE,
  STOP_ATR,
  TARGET_ATR,
  type Bar,
  type Side,
} from "./signals.ts";

const DAY = 86_400_000;
const utc = (y: number, m: number, d: number, h = 7) => Date.UTC(y, m - 1, d, h);
const bar = (t: number, c: number, o = c, h = c + 1, l = c - 1, v = 1000): Bar => ({ t, o, h, l, c, v });

function mulberry32(seed: number) {
  let a = seed;
  return () => {
    a |= 0;
    a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

/** İş günü mumları üretir; drift ve gürültü deterministik. */
function synthetic(n: number, seed: number, drift = 0.0012, noise = 0.012): Bar[] {
  const rnd = mulberry32(seed);
  const out: Bar[] = [];
  let price = 100;
  let t = utc(2018, 1, 1);
  while (out.length < n) {
    const dow = new Date(t).getUTCDay();
    if (dow !== 0 && dow !== 6) {
      const o = price;
      const r = drift + (rnd() - 0.5) * 2 * noise;
      price = Math.max(1, price * (1 + r));
      const h = Math.max(o, price) * (1 + rnd() * 0.006);
      const l = Math.min(o, price) * (1 - rnd() * 0.006);
      out.push({ t, o, h, l, c: price, v: 1_000_000 * (0.7 + rnd() * 0.8) });
    }
    t += DAY;
  }
  return out;
}

describe("haftalık / aylık dönüşüm", () => {
  it("haftalar Pazartesi başlar, Cuma biter", () => {
    const bars: Bar[] = [];
    for (let i = 0; i < 14; i++) {
      const t = utc(2025, 1, 6) + i * DAY; // 6 Ocak 2025 Pazartesi
      const dow = new Date(t).getUTCDay();
      if (dow !== 0 && dow !== 6) bars.push(bar(t, 100 + i));
    }
    const w = resample(bars, "w");
    assert.equal(w.length, 2);
    assert.equal(w[0].v, 5000);
    assert.equal(w[1].v, 5000);
    assert.equal(new Date(w[0].t).getUTCDay(), 5); // dönemin son günü Cuma
  });

  it("yıl sonu haftası bölünmez", () => {
    const days = [utc(2025, 12, 29), utc(2025, 12, 30), utc(2025, 12, 31), utc(2026, 1, 1), utc(2026, 1, 2)];
    const w = resample(days.map((t, i) => bar(t, 100 + i)), "w");
    assert.equal(w.length, 1);
    assert.equal(w[0].c, 104);
  });

  it("birleşik mum: açılış ilk, kapanış son, en yüksek/en düşük uç değerler", () => {
    const bars = [
      { t: utc(2025, 3, 3), o: 10, h: 12, l: 9, c: 11, v: 1 },
      { t: utc(2025, 3, 4), o: 11, h: 15, l: 10, c: 14, v: 2 },
      { t: utc(2025, 3, 5), o: 14, h: 14, l: 8, c: 9, v: 3 },
    ];
    const [w] = resample(bars, "w");
    assert.deepEqual([w.o, w.h, w.l, w.c, w.v], [10, 15, 8, 9, 6]);
    const m = resample([...bars, bar(utc(2025, 4, 1), 20)], "m");
    assert.equal(m.length, 2);
  });

  it("weekKey Pazartesi gün numarasını verir", () => {
    const mon = weekKey(utc(2025, 1, 6));
    for (let d = 0; d < 7; d++) assert.equal(weekKey(utc(2025, 1, 6) + d * DAY), mon);
    assert.equal(weekKey(utc(2025, 1, 13)), mon + 7);
  });
});

describe("kapanmamış mum", () => {
  const session = { start: utc(2025, 1, 8) / 1000, end: utc(2025, 1, 8, 15) / 1000 };
  const bars = [bar(utc(2025, 1, 7), 100), bar(utc(2025, 1, 8), 101)];

  it("seans açıkken bugünün mumu çıkarılır", () => {
    const r = closedDaily(bars, session, utc(2025, 1, 8, 10));
    assert.equal(r.bars.length, 1);
    assert.equal(r.live, true);
  });
  it("seans kapandıysa mum kalır", () => {
    const r = closedDaily(bars, session, utc(2025, 1, 8, 16));
    assert.equal(r.bars.length, 2);
    assert.equal(r.live, false);
  });
  it("seans açılmadan önce dünün mumu kalır", () => {
    const r = closedDaily([bars[0]], session, utc(2025, 1, 8, 5));
    assert.equal(r.bars.length, 1);
  });
  it("oturum bilgisi yoksa dokunmaz", () => {
    assert.equal(closedDaily(bars, null, Date.now()).bars.length, 2);
  });

  it("hafta: Cuma kapanmadan çıkar, Cuma kapanınca kalır, yeni hafta başlayınca kalır", () => {
    const thu = [bar(utc(2025, 1, 6), 1), bar(utc(2025, 1, 9), 1)];
    const fri = [bar(utc(2025, 1, 6), 1), bar(utc(2025, 1, 10), 1)];
    assert.equal(dropOpenPeriod(thu, "w", utc(2025, 1, 10, 10), 10800).length, 1);
    assert.equal(dropOpenPeriod(fri, "w", utc(2025, 1, 10, 16), 10800).length, 2);
    assert.equal(dropOpenPeriod(thu, "w", utc(2025, 1, 13, 5), 10800).length, 2);
  });

  it("ay: ay ortasında çıkar, son iş gününde ve ay dönünce kalır", () => {
    const mid = [bar(utc(2025, 1, 15), 1)];
    const end = [bar(utc(2025, 1, 31), 1)]; // Cuma, ayın son iş günü
    assert.equal(dropOpenPeriod(mid, "m", utc(2025, 1, 16, 10), 10800).length, 0);
    assert.equal(dropOpenPeriod(end, "m", utc(2025, 1, 31, 16), 10800).length, 1);
    assert.equal(dropOpenPeriod(mid, "m", utc(2025, 2, 3, 10), 10800).length, 1);
  });
});

describe("göstergeler", () => {
  it("yükselen seride RSI 100, SMA doğru", () => {
    const c = Array.from({ length: 40 }, (_, i) => 100 + i);
    const rsi = wilderRsi(c, 14);
    assert.equal(rsi[13], null);
    assert.equal(rsi[39], 100);
    const s = smaSeries(c, 5);
    assert.equal(s[3], null);
    assert.equal(s[4], 102);
  });
  it("sabit aralıklı mumlarda ATR aralığa eşit", () => {
    const bars = Array.from({ length: 30 }, (_, i) => bar(i * DAY, 100, 100, 101, 99));
    const atr = atrSeries(bars, 14);
    assert.equal(atr[13], null);
    assert.ok(Math.abs(atr[29]! - 2) < 1e-9);
  });
  it("MACD histogramı 34. mumdan itibaren hazır", () => {
    const ind = indicators(synthetic(80, 1));
    assert.equal(ind.hist[32], null);
    assert.notEqual(ind.hist[33], null);
  });
});

describe("analiz", () => {
  it("60 mumdan azsa null döner, 120 aylık mumla sinyal verir", () => {
    assert.equal(analyze(synthetic(59, 2), "ay"), null);
    const a = analyze(synthetic(120, 2), "ay");
    assert.ok(a);
    assert.ok(["AL", "SAT", "BEKLE"].includes(a!.signal.side));
  });

  it("ileriye bakma yok: önek ile tam seri aynı sinyali verir", () => {
    const bars = synthetic(700, 7);
    const full = analyze(bars, "gün")!;
    let alSeen = 0;
    for (let m = 100; m <= 700; m += 3) {
      const part = analyze(bars.slice(0, m), "gün")!;
      assert.equal(part.fin[m - 1], full.fin[m - 1], `m=${m}`);
      if (full.fin[m - 1] === "AL") alSeen++;
    }
    assert.ok(alSeen > 0, "test en az bir AL noktasında çalışmalı");
  });

  it("ileriye bakma yok: sık değişen endeks ve üst vade filtresiyle", () => {
    const bars = synthetic(900, 5, 0.0015, 0.01);
    const wk = resample(bars, "w").map((b) => b.t);
    const mk = (cut: number) => {
      const t = wk.filter((x) => x <= cut);
      return {
        higher: { t, side: t.map((_, i) => (i % 2 ? "SAT" : "AL") as Side), label: "hafta" },
        regime: { t, state: t.map((_, i) => (i % 3 === 0 ? ("down" as const) : ("up" as const))) },
      };
    };
    const full = analyze(bars, "gün", mk(Infinity))!;
    let checked = 0;
    for (let m = 100; m <= 900; m += 2) {
      const part = analyze(bars.slice(0, m), "gün", mk(bars[m - 1].t))!;
      assert.equal(part.fin[m - 1], full.fin[m - 1], `m=${m}`);
      checked++;
    }
    assert.ok(checked > 100);
    assert.ok(full.fin.includes("AL"), "filtrelere rağmen bazı AL kalmalı");
  });

  it("ileriye bakma yok: filtreli (endeks + üst vade) analizde de geçerli", () => {
    const bars = synthetic(600, 11);
    const idx = synthetic(600, 12);
    const weekly = resample(bars, "w");
    const wa = analyze(weekly, "hafta")!;
    const ctxFor = (m: number) => {
      const cut = bars[m - 1].t;
      const w = weekly.filter((b) => b.t <= cut);
      const wsig = analyze(w, "hafta");
      return {
        regime: regimeOf(idx.filter((b) => b.t <= cut)),
        higher: wsig ? { t: wsig.t, side: wsig.fin, label: "hafta" } : null,
      };
    };
    const full = analyze(bars, "gün", { regime: regimeOf(idx), higher: { t: wa.t, side: wa.fin, label: "hafta" } })!;
    for (const m of [200, 350, 500]) {
      const part = analyze(bars.slice(0, m), "gün", ctxFor(m))!;
      assert.equal(part.fin[m - 1], full.fin[m - 1], `m=${m}`);
    }
  });

  it("endeks düşüşteyse ya da üst vade SAT ise AL engellenir", () => {
    const bars = synthetic(900, 5, 0.0015, 0.01);
    const free = analyze(bars, "gün")!;
    assert.ok(free.fin.includes("AL"), "örnek seride AL olmalı");
    const down = { t: bars.map((b) => b.t), state: bars.map(() => "down" as const) };
    const blocked = analyze(bars, "gün", { regime: down })!;
    assert.ok(!blocked.fin.includes("AL"));
    const higher = { t: bars.map((b) => b.t), side: bars.map(() => "SAT" as Side), label: "hafta" };
    assert.ok(!analyze(bars, "gün", { higher })!.fin.includes("AL"));
    // likidite
    assert.ok(!analyze(bars, "gün", { minTurnover: 1e15 })!.fin.includes("AL"));
  });

  it("engellenen sinyalin nedeni son sinyalde görünür", () => {
    const bars = synthetic(900, 5, 0.0015, 0.01);
    const free = analyze(bars, "gün")!;
    // son muma kadar AL veren bir nokta bul
    let m = -1;
    for (let k = 300; k < 900; k++) if (free.fin[k] === "AL") m = k + 1;
    assert.ok(m > 0);
    const down = { t: bars.map((b) => b.t), state: bars.map(() => "down" as const) };
    const a = analyze(bars.slice(0, m), "gün", { regime: down })!;
    assert.equal(a.signal.raw, "AL");
    assert.equal(a.signal.side, "BEKLE");
    assert.match(a.signal.blocked ?? "", /endeks/i);
  });
});

describe("backtest mekaniği", () => {
  // c yavaşça yükselir; ATR = 2 sabit; giriş açılışı = o[61]
  const base = (): Bar[] =>
    Array.from({ length: 80 }, (_, i) => {
      const c = 100 + i * 0.01;
      return { t: i * DAY, o: c, h: c + 1, l: c - 1, c, v: 1000 };
    });
  const mkFin = (ons: Record<number, Side>): Side[] => {
    const f: Side[] = Array(80).fill("BEKLE");
    f[60] = "AL";
    for (const [k, v] of Object.entries(ons)) f[Number(k)] = v;
    return f;
  };
  const cost = FEE + SLIPPAGE;
  const net = (entry: number, exit: number) => (exit * (1 - cost)) / (entry * (1 + cost)) - 1;

  it("stop: aynı bar içinde stop'a değerse stop fiyatından çıkar", () => {
    const bars = base();
    const entry = bars[61].o;
    const stop = entry - STOP_ATR * 2;
    bars[63] = { ...bars[63], l: stop - 0.5 };
    const r = runBacktest(bars, indicators(bars), mkFin({}));
    assert.equal(r.trades.length, 1);
    assert.equal(r.trades[0].reason, "stop");
    assert.ok(Math.abs(r.trades[0].exit - stop) < 1e-9);
    assert.ok(Math.abs(r.trades[0].ret - net(entry, stop)) < 1e-12);
    assert.ok(r.trades[0].ret < 0);
  });

  it("stop mesafesi giriş mumunun değil SİNYAL mumunun ATR'sine göredir", () => {
    const bars = base();
    const entry = bars[61].o;
    // giriş mumu çok geniş: ATR[61] sıçrar ama ATR[60] hâlâ 2
    bars[61] = { ...bars[61], h: entry + 10, l: entry - 10 };
    const ind = indicators(bars);
    assert.ok(ind.atr[61]! > ind.atr[60]! + 1);
    const r = runBacktest(bars, ind, mkFin({}));
    assert.equal(r.trades[0].reason, "stop");
    assert.ok(Math.abs(r.trades[0].exit - (entry - STOP_ATR * ind.atr[60]!)) < 1e-9);
  });

  it("hedef: yüksek hedefe değerse hedef fiyatından çıkar", () => {
    const bars = base();
    const entry = bars[61].o;
    const target = entry + TARGET_ATR * 2;
    bars[64] = { ...bars[64], h: target + 1 };
    const r = runBacktest(bars, indicators(bars), mkFin({}));
    assert.equal(r.trades[0].reason, "hedef");
    assert.ok(Math.abs(r.trades[0].exit - target) < 1e-9);
  });

  it("aynı mumda stop ve hedef varsa temkinli davranıp stop sayar", () => {
    const bars = base();
    const entry = bars[61].o;
    bars[62] = { ...bars[62], l: entry - 10, h: entry + 10 };
    const r = runBacktest(bars, indicators(bars), mkFin({}));
    assert.equal(r.trades[0].reason, "stop");
  });

  it("açılış boşluğu stop altındaysa açılış fiyatından (daha kötü) çıkar", () => {
    const bars = base();
    bars[63] = { t: bars[63].t, o: 90, h: 91, l: 89, c: 90, v: 1000 };
    const r = runBacktest(bars, indicators(bars), mkFin({}));
    assert.equal(r.trades[0].reason, "stop");
    assert.equal(r.trades[0].exit, 90);
  });

  it("SAT sinyalinde sonraki mumun açılışından çıkar", () => {
    const bars = base();
    const r = runBacktest(bars, indicators(bars), mkFin({ 65: "SAT" }));
    assert.equal(r.trades[0].reason, "sat");
    assert.equal(r.trades[0].exitIdx, 66);
    assert.equal(r.trades[0].exit, bars[66].o);
  });

  it("giriş, sinyal mumunun KAPANIŞINDA değil sonraki açılışta yapılır", () => {
    const bars = base();
    bars[61] = { ...bars[61], o: 105, h: 105.5, l: 104.5, c: 105 }; // açılış sinyal kapanışından farklı
    const r = runBacktest(bars, indicators(bars), mkFin({ 65: "SAT" }));
    assert.equal(r.trades[0].entry, 105);
    assert.equal(r.trades[0].entryIdx, 61);
  });

  it("veri bittiğinde açık kalan işlem istatistiğe girmez", () => {
    const bars = base();
    const r = runBacktest(bars, indicators(bars), mkFin({}));
    assert.equal(r.trades.length, 0);
    assert.equal(r.stats.grade, "Yetersiz");
  });

  it("not: fin[k-1] zaten AL ise yeni giriş sayılmaz", () => {
    const bars = base();
    const f = mkFin({ 59: "AL", 60: "AL" });
    const r = runBacktest(bars, indicators(bars), f);
    assert.equal(r.trades.length, 0);
  });
});

describe("istatistik, derece, pozisyon boyutu", () => {
  it("özet getiriler", () => {
    const s = summarizeReturns([0.1, -0.05, 0.02, -0.01]);
    assert.equal(s.trades, 4);
    assert.equal(s.winRate, 50);
    assert.ok(Math.abs(s.profitFactor! - 0.12 / 0.06) < 1e-12);
    assert.equal(summarizeReturns([]).winRate, null);
    assert.equal(summarizeReturns([0.1]).profitFactor, null); // zarar yok → sonsuz yerine null
  });
  it("derece kuralları", () => {
    assert.equal(gradeOf(5, 3, 2), "Yetersiz");
    assert.equal(gradeOf(12, 1.8, 1), "Güçlü");
    assert.equal(gradeOf(8, 1.3, 0.5), "Orta");
    assert.equal(gradeOf(20, 0.9, -0.2), "Zayıf");
    assert.equal(gradeOf(20, 5, -0.2), "Zayıf");
  });
  it("pozisyon boyutu riske ve ağırlık sınırına göre", () => {
    const p = positionSize({ capital: 100_000, riskPct: 1, entry: 100, stop: 95 });
    assert.equal(p.qty, 200); // 1000 TL risk / 5 TL
    assert.equal(p.cost, 20_000);
    const capped = positionSize({ capital: 100_000, riskPct: 5, entry: 100, stop: 99 });
    assert.equal(capped.qty, 250); // %25 ağırlık sınırı
    assert.equal(positionSize({ capital: 100_000, riskPct: 1, entry: 100, stop: 100 }).qty, 0);
    assert.equal(positionSize({ capital: 0, riskPct: 1, entry: 100, stop: 90 }).qty, 0);
  });
  it("gerçek benzeri seride istatistik alanları tutarlı", () => {
    const a = analyze(synthetic(1500, 21, 0.001, 0.014), "gün")!;
    const st = a.signal.backtest;
    assert.equal(st.trades, a.trades.length);
    if (st.trades > 0) {
      assert.ok(st.winRate! >= 0 && st.winRate! <= 100);
      assert.ok(st.maxDdPct >= 0 && st.maxDdPct <= 100);
      for (const t of a.trades) assert.ok(t.exitIdx > t.entryIdx - 1 && t.entryIdx >= 56);
    }
  });
});


describe("yön görünümü", () => {
  const base = {
    side: "BEKLE" as const, raw: "BEKLE" as const, votes: 0, reasons: [], blocked: null,
    rsi: 50, sma20: 100, sma50: 95, macdHist: 0.5, atr: 4, age: 1,
    invalidation: 90, target: null, lastClose: 105, lastBarT: Date.UTC(2026, 0, 1),
    stretched: false, backtest: { trades: 0, winRate: null, avgPct: null, profitFactor: null, maxDdPct: 0, avgBars: null, buyHoldPct: null, grade: "Yetersiz" as const },
  };

  it("yukarı yönde birleşen göstergeleri pozitif puanlar", () => {
    const result = directionalForecast(base);
    assert.equal(result.direction, "Yukarı eğilim");
    assert.ok(result.score > 50);
    assert.equal(result.rangeLow, 101);
    assert.equal(result.rangeHigh, 109);
  });

  it("aşağı yönlü göstergeler negatif görünüm üretir", () => {
    const result = directionalForecast({ ...base, lastClose: 97, sma20: 100, sma50: 99, rsi: 49, macdHist: -0.1, raw: "BEKLE" });
    assert.equal(result.direction, "Aşağı eğilim");
  });

  it("ATR yoksa aralık uydurmaz ve puanı 20-80 arasında tutar", () => {
    const result = directionalForecast({ ...base, atr: null, lastClose: 100, sma20: 100, sma50: 100, rsi: 50, macdHist: 0, raw: "BEKLE" });
    assert.equal(result.rangeLow, null);
    assert.equal(result.rangeHigh, null);
    assert.ok(result.score >= 20 && result.score <= 80);
  });
});
