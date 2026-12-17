import { createFileRoute } from "@tanstack/react-router";
import { useQuery } from "@tanstack/react-query";
import { useEffect, useMemo, useState, type FormEvent } from "react";
import { Area, ComposedChart, Line, ResponsiveContainer, Tooltip, XAxis, YAxis } from "recharts";
import { RefreshCw, Search, ShieldAlert, Star } from "lucide-react";
import { scanMarket, type Horizon, type QuoteRow } from "@/lib/quotes.functions";
import { directionalForecast, FEE, SLIPPAGE, STOP_ATR, TARGET_ATR, positionSize, type Grade } from "@/lib/signals";
import { ResearchPanel } from "@/components/ResearchPanel";

export const Route = createFileRoute("/")({ component: Home });

type Filter = "HEPSI" | "AL" | "SAT" | "BEKLE";
type Book = "100" | "30" | "fav";

const FAV_KEY = "sinyal-fav";
const EXTRA_KEY = "sinyal-extra";
const PAPER_KEY = "sinyal-paper-v2"; // v2: yalnız AL (long), adet + stop + hedef
const CAPITAL_KEY = "sinyal-capital";
const RISK_KEY = "sinyal-risk";
const PROVEN_KEY = "sinyal-proven";

type Pos = {
  id: string;
  symbol: string;
  horizon: Horizon;
  entry: number;
  qty: number;
  stop: number;
  target: number;
  at: number;
  exit?: number;
  why?: "stop" | "hedef" | "elle";
};

const HORIZONS: { id: Horizon; label: string; unit: string }[] = [
  { id: "1g", label: "1 gün", unit: "gün" },
  { id: "1h", label: "1 hafta", unit: "hafta" },
  { id: "1a", label: "1 ay", unit: "ay" },
];

const GRADE_RANK: Record<Grade, number> = { Güçlü: 0, Orta: 1, Yetersiz: 2, Zayıf: 3 };

function money(n: number, currency = "TRY") {
  return new Intl.NumberFormat("tr-TR", {
    style: "currency",
    currency: currency === "TRY" ? "TRY" : "USD",
    maximumFractionDigits: n >= 1000 ? 0 : 2,
  }).format(n);
}

function num(n: number | null | undefined, digits = 1, suffix = "") {
  if (n == null || !Number.isFinite(n)) return "—";
  return `${new Intl.NumberFormat("tr-TR", { maximumFractionDigits: digits }).format(n)}${suffix}`;
}

function day(t: number | null | undefined) {
  return t ? new Date(t).toLocaleDateString("tr-TR", { day: "numeric", month: "short" }) : "—";
}

function tone(side: string) {
  if (side === "AL") return "text-buy";
  if (side === "SAT") return "text-sell";
  return "text-wait";
}

function gradeTone(g: Grade) {
  if (g === "Güçlü") return "text-buy";
  if (g === "Orta") return "text-wait";
  return "text-muted";
}

function pnl(p: Pos, now: number, closed: boolean) {
  const c = FEE + SLIPPAGE;
  const gross = p.qty * (now - p.entry);
  return gross - c * p.qty * p.entry - (closed ? c * p.qty * now : 0);
}

function safeGet(key: string): string | null {
  try { return typeof localStorage === "undefined" ? null : localStorage.getItem(key); }
  catch { return null; }
}

function safeSet(key: string, value: string) {
  try { if (typeof localStorage !== "undefined") localStorage.setItem(key, value); }
  catch { /* Depolama kapalı veya doluysa uygulama çalışmaya devam etsin. */ }
}

function readJson<T>(key: string, fallback: T): T {
  try {
    const raw = safeGet(key);
    return raw ? (JSON.parse(raw) as T) : fallback;
  } catch {
    return fallback;
  }
}

function Home() {
  const [filter, setFilter] = useState<Filter>("HEPSI");
  const [book, setBook] = useState<Book>("100");
  const [horizon, setHorizon] = useState<Horizon>("1g");
  const [extra, setExtra] = useState("");
  const [draft, setDraft] = useState("");
  const [selected, setSelected] = useState<string | null>(null);
  const [paper, setPaper] = useState<Pos[]>([]);
  const [favs, setFavs] = useState<string[]>([]);
  const [capital, setCapital] = useState(100_000);
  const [riskPct, setRiskPct] = useState(1);
  const [proven, setProven] = useState(false);
  const [ready, setReady] = useState(false);

  useEffect(() => {
    setExtra(safeGet(EXTRA_KEY) ?? "");
    const storedPaper = readJson<unknown>(PAPER_KEY, []);
    setPaper(Array.isArray(storedPaper) ? storedPaper.filter((p): p is Pos => !!p && typeof p === "object" && typeof (p as Pos).id === "string" && typeof (p as Pos).symbol === "string" && Number.isFinite((p as Pos).entry) && Number.isFinite((p as Pos).qty) && Number.isFinite((p as Pos).stop) && Number.isFinite((p as Pos).target)) : []);
    const storedFavs = readJson<unknown>(FAV_KEY, []);
    setFavs(Array.isArray(storedFavs) ? storedFavs.filter((v): v is string => typeof v === "string" && /^[A-Z0-9.^=-]{1,16}$/.test(v)).slice(0, 200) : []);
    const storedCapital = readJson<number>(CAPITAL_KEY, 100_000);
    setCapital(Number.isFinite(storedCapital) && storedCapital >= 1000 ? storedCapital : 100_000);
    const storedRisk = readJson<number>(RISK_KEY, 1);
    setRiskPct(Number.isFinite(storedRisk) ? Math.min(5, Math.max(0.1, storedRisk)) : 1);
    setProven(safeGet(PROVEN_KEY) === "1");
    setReady(true);
  }, []);

  const query = useQuery({
    queryKey: ["scan", extra],
    enabled: ready,
    queryFn: () => scanMarket({ data: { extra } }),
    refetchInterval: 180_000,
  });

  // Sanal pozisyonlar stop ya da hedefe değince otomatik kapanır
  useEffect(() => {
    const rows = query.data?.rows;
    if (!rows) return;
    let changed = false;
    const next = paper.map((p): Pos => {
      if (p.exit) return p;
      const row = rows.find((r) => r.symbol === p.symbol);
      if (!row) return p;
      if (row.price <= p.stop) {
        changed = true;
        return { ...p, exit: row.price, why: "stop" };
      }
      if (row.price >= p.target) {
        changed = true;
        return { ...p, exit: row.price, why: "hedef" };
      }
      return p;
    });
    if (changed) savePaper(next);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [query.data, paper]);

  const unit = HORIZONS.find((h) => h.id === horizon)?.unit ?? "gün";
  const rows = query.data?.rows ?? [];
  const market = query.data?.market ?? null;
  const summary = query.data?.summary?.[horizon];

  function inBook(r: QuoteRow) {
    if (book === "30") return r.xu30;
    if (book === "fav") return favs.includes(r.symbol);
    return true;
  }
  // "Sadece geçmişte işe yarayanlar": geçmiş karnesi Zayıf/Yetersiz olan AL'lar gizlenir
  function passes(r: QuoteRow) {
    if (!inBook(r)) return false;
    if (!proven) return true;
    const s = r.horizons[horizon].signal;
    return s.side !== "AL" || s.backtest.grade === "Güçlü" || s.backtest.grade === "Orta";
  }

  const visible = useMemo(() => {
    const list = rows.filter((r) => {
      if (!passes(r)) return false;
      return filter === "HEPSI" || r.horizons[horizon].signal.side === filter;
    });
    list.sort((a, b) => {
      const sa = a.horizons[horizon].signal;
      const sb = b.horizons[horizon].signal;
      const rank = (s: string) => (s === "AL" ? 0 : s === "SAT" ? 1 : 2);
      const d = rank(sa.side) - rank(sb.side);
      if (d !== 0) return d;
      if (sa.side === "AL") {
        const g = GRADE_RANK[sa.backtest.grade] - GRADE_RANK[sb.backtest.grade];
        if (g !== 0) return g;
      }
      if (sa.side !== "BEKLE" && sa.age !== sb.age) return sa.age - sb.age;
      return b.changePct - a.changePct;
    });
    return list;
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [rows, filter, book, horizon, favs, proven]);

  const active = rows.find((r) => r.symbol === selected) ?? visible[0] ?? null;
  const sig = active?.horizons[horizon].signal;
  const forecast = sig ? directionalForecast(sig) : null;
  const counts = {
    AL: rows.filter((r) => passes(r) && r.horizons[horizon].signal.side === "AL").length,
    SAT: rows.filter((r) => passes(r) && r.horizons[horizon].signal.side === "SAT").length,
    BEKLE: rows.filter((r) => passes(r) && r.horizons[horizon].signal.side === "BEKLE").length,
  };

  const sizing =
    active && sig && sig.side === "AL" && sig.invalidation != null
      ? positionSize({ capital, riskPct, entry: active.price, stop: sig.invalidation })
      : null;

  function toggleFav(symbol: string) {
    const next = favs.includes(symbol) ? favs.filter((s) => s !== symbol) : [symbol, ...favs];
    setFavs(next);
    safeSet(FAV_KEY, JSON.stringify(next));
  }

  function savePaper(next: Pos[]) {
    setPaper(next);
    safeSet(PAPER_KEY, JSON.stringify(next));
  }

  function openPaper(row: QuoteRow) {
    const s = row.horizons[horizon].signal;
    if (s.side !== "AL" || s.invalidation == null || s.target == null) return;
    if (paper.some((p) => !p.exit && p.symbol === row.symbol && p.horizon === horizon)) return;
    const size = positionSize({ capital, riskPct, entry: row.price, stop: s.invalidation });
    if (size.qty < 1) return;
    savePaper(
      [
        {
          id: `${row.symbol}-${horizon}-${Date.now()}`,
          symbol: row.symbol,
          horizon,
          entry: row.price,
          qty: size.qty,
          stop: s.invalidation,
          target: s.target,
          at: Date.now(),
        },
        ...paper,
      ].slice(0, 60),
    );
  }

  function closePaper(id: string, price: number) {
    savePaper(paper.map((p) => (p.id === id ? { ...p, exit: price, why: "elle" } : p)));
  }

  function toggleProven() {
    const next = !proven;
    setProven(next);
    safeSet(PROVEN_KEY, next ? "1" : "0");
  }

  function addSymbol(e: FormEvent) {
    e.preventDefault();
    const sym = draft.trim().toUpperCase().replace(/\.IS$/, "");
    if (!/^[A-Z0-9]{2,8}$/.test(sym)) return;
    const yahoo = `${sym}.IS`;
    const list = extra.split(",").map((s) => s.trim()).filter(Boolean);
    if (!list.includes(yahoo)) list.push(yahoo);
    const joined = list.slice(-8).join(",");
    safeSet(EXTRA_KEY, joined);
    setExtra(joined);
    setDraft("");
  }

  const openPositions = paper.filter((p) => !p.exit);
  const closed = paper.filter((p) => p.exit);
  const realized = closed.reduce((s, p) => s + pnl(p, p.exit!, true), 0);
  const wins = closed.filter((p) => pnl(p, p.exit!, true) > 0).length;

  return (
    <main className="mx-auto min-h-screen max-w-6xl px-4 py-6 sm:px-6">
      <header className="flex flex-wrap items-end justify-between gap-4">
        <div>
          <p className="font-mono text-xs tracking-widest text-muted uppercase">Üç vade</p>
          <h1 className="mt-1 text-3xl font-semibold tracking-tight">BIST 100</h1>
          <p className="mt-2 max-w-xl text-sm leading-relaxed text-muted">
            Aynı kural üç ayrı vadede, yalnızca kapanmış mumlara göre. Her hisse için teknik yön görünümü, gösterge uyumu ve ATR tabanlı yaklaşık hareket aralığı sunulur. Bu puan kesin olasılık değildir.
          </p>
        </div>
        <div className="flex gap-2">
          <button type="button" onClick={() => void query.refetch()} className="inline-flex h-11 items-center gap-2 rounded-lg bg-buy px-3 text-sm font-medium text-bg">
            <RefreshCw className={`size-4 ${query.isFetching ? "animate-spin" : ""}`} />
            Yenile
          </button>
        </div>
      </header>

      <div className="mt-5 flex gap-3 rounded-lg border border-line bg-surface px-3 py-3 text-sm text-muted">
        <ShieldAlert className="mt-0.5 size-4 shrink-0 text-wait" />
        <p>
          Yatırım tavsiyesi değildir. Hata oranı sıfır olan bir sistem yoktur; geçmiş sonuçlar geleceği garanti etmez ve az işlemli sonuçlar tesadüf olabilir. Haber, bilanço ve temettü dışarıda. Stop ve hedefi emir olarak girmeden zarar sınırlanmış olmaz.
        </p>
      </div>

      {query.data && (
        <div className="mt-3 rounded-lg border border-line bg-surface px-3 py-3 text-sm">
          {market ? (
            <p className="text-muted">
              BIST 100 endeksi ({unit}):{" "}
              <span className={market.state[horizon] === "up" ? "text-buy" : market.state[horizon] === "down" ? "text-sell" : "text-wait"}>
                {market.label[horizon]}
              </span>
              {market.state[horizon] === "down" ? ". Endeks düşüş trendinde olduğu için yeni AL sinyalleri engellendi." : "."} Son kapanış: {day(market.asOf)}.
            </p>
          ) : (
            <p className="text-wait">Endeks verisi alınamadı: piyasa filtresi geçici olarak kapalı. AL sinyallerine daha temkinli bak.</p>
          )}
          {summary && (
            <p className="mt-2 text-muted">
              Kuralın genel karnesi ({unit}, son 10 yıl, tüm liste):{" "}
              <span className="font-mono text-fg">
                {summary.trades} işlem · kazanma {num(summary.winRate, 0, "%")} · ort. {num(summary.avgPct, 2, "%")} · PF {num(summary.profitFactor, 2)}
              </span>
              . Komisyon ve kayma dahil, şu anki listeyle hesaplandı.
            </p>
          )}
        </div>
      )}

      <div className="mt-4 flex flex-wrap gap-2">
        {HORIZONS.map((h) => (
          <button key={h.id} type="button" onClick={() => setHorizon(h.id)} className={`h-11 rounded-lg px-4 text-sm ${horizon === h.id ? "bg-surface-2 text-fg" : "text-muted"}`}>
            {h.label}
          </button>
        ))}
        <span className="mx-1 hidden w-px bg-line sm:block" />
        {(["100", "30", "fav"] as const).map((b) => (
          <button key={b} type="button" onClick={() => setBook(b)} className={`h-11 rounded-lg px-4 text-sm ${book === b ? "bg-surface-2 text-fg" : "text-muted"}`}>
            {b === "100" ? "BIST 100" : b === "30" ? "BIST 30" : `Favoriler${favs.length ? ` ${favs.length}` : ""}`}
          </button>
        ))}
        <span className="mx-1 hidden w-px bg-line sm:block" />
        <button type="button" onClick={toggleProven} aria-pressed={proven} className={`h-11 rounded-lg px-4 text-sm ${proven ? "bg-surface-2 text-buy" : "text-muted"}`}>
          Sadece geçmişte işe yarayanlar
        </button>
      </div>

      <section className="mt-4 grid grid-cols-3 gap-3">
        {(
          [
            ["AL", counts.AL, "text-buy"],
            ["SAT", counts.SAT, "text-sell"],
            ["BEKLE", counts.BEKLE, "text-wait"],
          ] as const
        ).map(([label, n, cls]) => (
          <button key={label} type="button" onClick={() => setFilter(filter === label ? "HEPSI" : label)} className={`rounded-lg border px-3 py-3 text-left ${filter === label ? "border-fg/40 bg-surface-2" : "border-line bg-surface"}`}>
            <div className="text-xs tracking-wide text-muted">{label}</div>
            <div className={`mt-1 font-mono text-2xl ${cls}`}>{n}</div>
          </button>
        ))}
      </section>

      <div className="mt-4 flex flex-wrap items-end gap-3">
        <form onSubmit={addSymbol} className="flex max-w-xs min-w-[12rem] flex-1 gap-2">
          <label className="relative min-w-0 flex-1">
            <Search className="pointer-events-none absolute top-3 left-3 size-4 text-muted" />
            <input value={draft} onChange={(e) => setDraft(e.target.value)} placeholder="Sembol ekle: FROTO" className="h-11 w-full rounded-lg border border-line bg-surface pr-3 pl-9 text-sm outline-none placeholder:text-muted" />
          </label>
          <button type="submit" disabled={!draft.trim()} className="h-11 rounded-lg border border-line bg-surface px-3 text-sm disabled:opacity-40">Ekle</button>
        </form>
        <label className="text-xs text-muted">
          Portföy (₺)
          <input
            type="number"
            min={1000}
            step={1000}
            value={capital}
            onChange={(e) => {
              const v = Math.max(1000, Number(e.target.value) || 1000);
              setCapital(v);
              safeSet(CAPITAL_KEY, JSON.stringify(v));
            }}
            className="mt-1 block h-11 w-32 rounded-lg border border-line bg-surface px-3 font-mono text-sm text-fg outline-none"
          />
        </label>
        <label className="text-xs text-muted">
          İşlem başı risk (%)
          <input
            type="number"
            min={0.1}
            max={5}
            step={0.1}
            value={riskPct}
            onChange={(e) => {
              const v = Math.min(5, Math.max(0.1, Number(e.target.value) || 0.1));
              setRiskPct(v);
              safeSet(RISK_KEY, JSON.stringify(v));
            }}
            className="mt-1 block h-11 w-28 rounded-lg border border-line bg-surface px-3 font-mono text-sm text-fg outline-none"
          />
        </label>
      </div>

      {query.isError && <p className="mt-4 text-sm text-sell">Veri alınamadı. Biraz sonra yenile.</p>}

      {query.data && <div className="mt-3 rounded-lg border border-line bg-surface px-3 py-3 text-xs text-muted"><strong className="text-fg">Veri kaynağı:</strong> Yahoo Finance · Son tarama: {new Date(query.data.scannedAt).toLocaleString("tr-TR")} · Bu kaynak resmî BIST akışı değildir; gecikme ve güncellik garanti edilmez. {Date.now() - query.data.scannedAt > 5 * 60_000 ? "Veri eski olabilir; yenileyin." : ""}</div>}
      <div className="mt-4 grid gap-4 lg:grid-cols-[minmax(0,1fr)_340px]">
        <div className="overflow-hidden rounded-lg border border-line">
          <div className="grid grid-cols-[1.5fr_0.7fr_0.55fr_0.7fr] gap-2 border-b border-line bg-surface px-3 py-2 text-xs text-muted">
            <span>Hisse</span>
            <span className="text-right">Fiyat</span>
            <span className="text-right">Yaş</span>
            <span className="text-right">Sinyal</span>
          </div>
          {query.isLoading && <p className="px-3 py-8 text-sm text-muted">BIST 100, üç vade ve geçmiş karne hesaplanıyor…</p>}
          {!query.isLoading && visible.length === 0 && <p className="px-3 py-8 text-sm text-muted">Bu filtrede hisse yok.</p>}
          <ul>
            {visible.map((row) => {
              const s = row.horizons[horizon].signal;
              const fresh = s.side !== "BEKLE" && s.age <= 2;
              return (
                <li key={row.symbol} className={`flex items-stretch hover:bg-surface ${active?.symbol === row.symbol ? "bg-surface" : ""}`}>
                  <button type="button" aria-label="Favori" onClick={() => toggleFav(row.symbol)} className="inline-flex w-11 shrink-0 items-center justify-center">
                    <Star className={`size-4 ${favs.includes(row.symbol) ? "fill-wait text-wait" : "text-muted"}`} />
                  </button>
                  <button type="button" onClick={() => setSelected(row.symbol)} className="grid min-w-0 flex-1 grid-cols-[1.4fr_0.7fr_0.55fr_0.7fr] gap-2 py-3 pr-3 text-left text-sm">
                    <span className="min-w-0">
                      <span className="block truncate font-medium">
                        {row.symbol.replace(".IS", "")}
                        {row.xu30 ? <span className="ml-2 font-mono text-[10px] text-wait">30</span> : null}
                        {fresh ? <span className="ml-2 font-mono text-[10px] text-buy">yeni</span> : null}
                        {s.side === "AL" ? <span className={`ml-2 font-mono text-[10px] ${gradeTone(s.backtest.grade)}`}>{s.backtest.grade}</span> : null}
                      </span>
                      <span className="block truncate text-xs text-muted">
                        {row.sector} · {row.name}
                        {s.raw === "AL" && s.blocked ? " · engellendi" : ""}
                      </span>
                    </span>
                    <span className="self-center text-right font-mono text-xs sm:text-sm">{money(row.price, row.currency)}</span>
                    <span className="self-center text-right font-mono text-xs text-muted">{s.age > 0 ? `${s.age} ${unit}` : "—"}</span>
                    <span className={`self-center text-right font-mono text-sm font-medium ${tone(s.side)}`}>
                      {s.side}
                      {s.side !== "BEKLE" ? ` ${s.votes}/3` : ""}
                    </span>
                  </button>
                </li>
              );
            })}
          </ul>
        </div>

        <aside className="rise space-y-4">
          <div className="rounded-lg border border-line bg-surface p-4">
            {active && sig ? (
              <>
                <div className="flex items-start justify-between gap-2">
                  <div>
                    <h2 className="text-lg font-semibold">{active.symbol.replace(".IS", "")}</h2>
                    <p className="text-sm text-muted">
                      {active.sector} · {active.xu30 ? "BIST 30" : "BIST 100"}
                    </p>
                  </div>
                  <span className={`font-mono text-lg font-medium ${tone(sig.side)}`}>{sig.side}</span>
                </div>
                <p className="mt-2 font-mono text-2xl">{money(active.price, active.currency)}</p>
                <p className="text-xs text-muted">Sinyal {day(sig.lastBarT)} kapanışına göre</p>
                {forecast && (
                  <div className="mt-3 rounded-lg border border-line bg-bg p-3">
                    <div className="flex items-center justify-between gap-2">
                      <span className="text-xs text-muted">Tahmini yön görünümü</span>
                      <span className={`text-sm font-semibold ${forecast.direction === "Yukarı eğilim" ? "text-buy" : forecast.direction === "Aşağı eğilim" ? "text-sell" : "text-wait"}`}>{forecast.direction}</span>
                    </div>
                    <div className="mt-2 flex items-center justify-between text-xs">
                      <span className="text-muted">Teknik uyum puanı</span>
                      <strong className="font-mono">{forecast.score}/100 · {forecast.strength}</strong>
                    </div>
                    <div className="mt-2 h-2 overflow-hidden rounded-full bg-surface-2"><div className={`h-full rounded-full ${forecast.direction === "Yukarı eğilim" ? "bg-buy" : forecast.direction === "Aşağı eğilim" ? "bg-sell" : "bg-wait"}`} style={{ width: `${forecast.score}%` }} /></div>
                    <p className="mt-2 text-xs text-muted">Kapanış çevresinde yaklaşık ±1 ATR aralığı: {forecast.rangeLow != null && forecast.rangeHigh != null ? `${money(forecast.rangeLow, active.currency)} – ${money(forecast.rangeHigh, active.currency)}` : "hesaplanamadı"}</p>
                    <p className="mt-2 text-[11px] leading-relaxed text-muted">Bu puan istatistiksel yükseliş olasılığı değildir. Göstergelerin yön uyumunu özetler; fiyat aralığı garanti veya hedef değildir.</p>
                    {forecast.basis.length > 0 && <ul className="mt-2 list-disc space-y-1 pl-4 text-[11px] text-muted">{forecast.basis.slice(0, 4).map((item) => <li key={item}>{item}</li>)}</ul>}
                  </div>
                )}
                <div className="mt-3 h-36">
                  <ResponsiveContainer width="100%" height="100%">
                    <ComposedChart data={active.horizons[horizon].chart}>
                      <XAxis dataKey="t" hide />
                      <YAxis hide domain={["auto", "auto"]} />
                      <Tooltip contentStyle={{ background: "#17211d", border: "1px solid #2a3b34", borderRadius: 8, fontSize: 12 }} labelFormatter={() => ""} formatter={(v, name) => [typeof v === "number" ? v.toFixed(2) : "—", name === "c" ? "Kapanış" : "Ort."]} />
                      <Area dataKey="c" stroke="#3dbe7a" fill="#3dbe7a" fillOpacity={0.12} strokeWidth={1.6} />
                      <Line dataKey="sma20" name="SMA 20" stroke="#d6b25e" dot={false} strokeWidth={1.4} />
                      <Line dataKey="sma50" name="SMA 50" stroke="#8ba5ff" dot={false} strokeWidth={1.2} />
                    </ComposedChart>
                  </ResponsiveContainer>
                </div>
                <dl className="mt-3 grid grid-cols-2 gap-2 font-mono text-xs">
                  <Stat label="RSI" value={sig.rsi != null ? num(sig.rsi, 0) : "—"} />
                  <Stat label="Yaş" value={sig.age ? `${sig.age} ${unit}` : "—"} />
                  <Stat label="Ort. 20" value={sig.sma20 != null ? num(sig.sma20, 2) : "—"} />
                  <Stat label="ATR" value={sig.atr != null ? num(sig.atr, 2) : "—"} />
                  {sig.side === "AL" ? (
                    <>
                      <Stat label={`Stop (${STOP_ATR}×ATR)`} value={sig.invalidation != null ? money(sig.invalidation, active.currency) : "—"} />
                      <Stat label={`Hedef (${TARGET_ATR}×ATR)`} value={sig.target != null ? money(sig.target, active.currency) : "—"} />
                    </>
                  ) : (
                    <Stat label={sig.side === "SAT" ? "Çıkış kalkar (Ort. 50)" : "Ort. 50"} value={sig.invalidation != null ? money(sig.invalidation, active.currency) : "—"} />
                  )}
                </dl>

                <p className="mt-3 text-xs leading-relaxed text-muted">
                  {sig.side === "BEKLE"
                    ? sig.blocked
                      ? `Ham sinyal AL idi ama engellendi: ${sig.blocked.replace(" — AL engellendi", "")}.`
                      : "Bekle. Göstergeler ayrışıyor, hacim zayıf ya da hareket uzamış."
                    : sig.side === "AL"
                      ? `Al, ${sig.age} ${unit}dür. Fiyat stop seviyesinin altına inerse çık. Risk/ödül 1:${num(TARGET_ATR / STOP_ATR, 1)}.`
                      : `Sat / çık, ${sig.age} ${unit}dür. Elinde varsa çıkış sinyali; yeni alım için değil. Açığa satış önerilmez.`}
                  {sig.age <= 2 && sig.side !== "BEKLE" ? " Yeni dönüş, listenin üstünde." : ""}
                </p>

                {sig.side === "AL" && sizing && (
                  <div className="mt-3 rounded-md bg-bg px-3 py-3 text-xs">
                    <div className="text-muted">Risk hesabı (portföy {money(capital)}, risk %{num(riskPct, 1)})</div>
                    {sizing.qty > 0 ? (
                      <p className="mt-1 font-mono text-fg">
                        {sizing.qty} adet · {money(sizing.cost, active.currency)} · portföyün %{num(sizing.weightPct, 0)}’i · stop’ta en çok {money(sizing.riskAmount, active.currency)} kayıp
                      </p>
                    ) : (
                      <p className="mt-1 text-muted">Bu risk ve portföyle en az 1 adet alınamıyor.</p>
                    )}
                  </div>
                )}

                <div className="mt-3 rounded-md bg-bg px-3 py-3 text-xs">
                  <div className="flex items-center justify-between text-muted">
                    <span>Geçmiş karne ({unit}, 10 yıl)</span>
                    <span className={`font-mono ${gradeTone(sig.backtest.grade)}`}>{sig.backtest.grade}</span>
                  </div>
                  {sig.backtest.trades > 0 ? (
                    <dl className="mt-2 grid grid-cols-2 gap-x-3 gap-y-1 font-mono text-fg">
                      <dt className="text-muted">İşlem</dt>
                      <dd className="text-right">{sig.backtest.trades}</dd>
                      <dt className="text-muted">Kazanma</dt>
                      <dd className="text-right">{num(sig.backtest.winRate, 0, "%")}</dd>
                      <dt className="text-muted">Ort. getiri</dt>
                      <dd className="text-right">{num(sig.backtest.avgPct, 2, "%")}</dd>
                      <dt className="text-muted">Profit factor</dt>
                      <dd className="text-right">{sig.backtest.profitFactor != null ? num(sig.backtest.profitFactor, 2) : "zarar yok"}</dd>
                      <dt className="text-muted">Maks. düşüş</dt>
                      <dd className="text-right">{num(sig.backtest.maxDdPct, 0, "%")}</dd>
                      <dt className="text-muted">Al-tut</dt>
                      <dd className="text-right">{num(sig.backtest.buyHoldPct, 0, "%")}</dd>
                    </dl>
                  ) : (
                    <p className="mt-2 text-muted">Bu vadede geçmişte tamamlanmış işlem yok.</p>
                  )}
                  <p className="mt-2 leading-snug text-muted">Sonraki mum açılışında al, stop/hedef/SAT/Ort.50 altında çık; komisyon ve kayma dahil. En az 6 işlem altı “Yetersiz”.</p>
                </div>

                <ul className="mt-3 space-y-1 text-sm leading-snug text-muted">
                  {sig.reasons.map((r) => (
                    <li key={r}>{r}</li>
                  ))}
                </ul>
                <button
                  type="button"
                  disabled={sig.side !== "AL" || !sizing || sizing.qty < 1}
                  onClick={() => openPaper(active)}
                  className="mt-4 h-11 w-full rounded-lg bg-surface-2 text-sm disabled:opacity-40"
                >
                  {sig.side === "AL" && sizing && sizing.qty >= 1 ? `Sanal al · ${sizing.qty} adet` : "Sanal işlem yok"}
                </button>
              </>
            ) : (
              <p className="text-sm text-muted">Seçilecek hisse yok.</p>
            )}

          </div>

          <div className="rounded-lg border border-line bg-surface p-4">
            <h3 className="text-sm font-medium">Sanal portföy</h3>
            <p className="mt-1 text-xs text-muted">
              Gerçekleşen {money(realized)} · {closed.length} işlem{closed.length ? ` · kazanma ${num((wins / closed.length) * 100, 0, "%")}` : ""} · komisyon ve kayma dahil
            </p>
            <ul className="mt-3 space-y-2 text-sm">
              {openPositions.length === 0 && <li className="text-muted">Açık pozisyon yok.</li>}
              {openPositions.map((p) => {
                const row = rows.find((r) => r.symbol === p.symbol);
                const now = row?.price ?? p.entry;
                const exitSignal = row?.horizons[p.horizon].signal.side === "SAT";
                return (
                  <li key={p.id} className="flex items-center justify-between gap-2">
                    <span>
                      <span className="text-buy">AL</span> {p.symbol.replace(".IS", "")} · {p.horizon} · {p.qty} adet
                      <span className="mt-0.5 block font-mono text-xs text-muted">
                        {money(pnl(p, now, false))} · stop {money(p.stop)} · hedef {money(p.target)}
                      </span>
                      {exitSignal ? <span className="block text-xs text-sell">SAT sinyali geldi, kapatmayı düşün</span> : null}
                    </span>
                    <button type="button" onClick={() => closePaper(p.id, now)} className="h-9 rounded-md border border-line px-2 text-xs">
                      Kapat
                    </button>
                  </li>
                );
              })}
            </ul>
            {closed.length > 0 && (
              <ul className="mt-3 space-y-1 border-t border-line pt-3 font-mono text-xs text-muted">
                {closed.slice(0, 6).map((p) => (
                  <li key={p.id} className="flex justify-between gap-2">
                    <span>
                      {p.symbol.replace(".IS", "")} · {p.horizon} · {p.why === "stop" ? "stop" : p.why === "hedef" ? "hedef" : "elle"}
                    </span>
                    <span className={pnl(p, p.exit!, true) >= 0 ? "text-buy" : "text-sell"}>{money(pnl(p, p.exit!, true))}</span>
                  </li>
                ))}
              </ul>
            )}
          </div>
        </aside>
      </div>
      {query.data?.failed?.length ? <p className="mt-3 text-xs text-muted">Verisi alınamayan semboller: {query.data.failed.slice(0, 12).join(", ")}</p> : null}
      <section className="mt-5 rounded-lg border border-line bg-surface p-4"><h2 className="font-semibold">BIST görünüm haritası</h2><p className="mt-1 text-xs text-muted">Renkler seçili vadedeki günlük yüzde değişimi gösterir; tahmin değildir.</p><div className="mt-3 grid grid-cols-3 gap-2 sm:grid-cols-5 md:grid-cols-7">{visible.map((r) => <button key={r.symbol} onClick={() => setSelected(r.symbol)} className={`rounded-md border px-2 py-3 text-left ${r.changePct > 0 ? "border-emerald-900 bg-emerald-950/60" : r.changePct < 0 ? "border-rose-900 bg-rose-950/50" : "border-line bg-bg"}`}><span className="block truncate text-xs font-semibold">{r.symbol.replace(".IS", "")}</span><span className={`mt-1 block font-mono text-xs ${r.changePct > 0 ? "text-buy" : r.changePct < 0 ? "text-sell" : "text-muted"}`}>{num(r.changePct, 2, "%")}</span></button>)}</div></section>
      <ResearchPanel row={active} horizon={horizon} />
    </main>
  );
}

function Stat({ label, value }: { label: string; value: string }) {
  return (
    <div className="rounded-md bg-bg px-2 py-2">
      <div className="text-muted">{label}</div>
      <div className="mt-1 text-fg">{value}</div>
    </div>
  );
}
