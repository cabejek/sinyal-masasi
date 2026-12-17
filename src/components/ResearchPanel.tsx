import { useState } from 'react';
import { useMutation, useQuery } from '@tanstack/react-query';
import { askGeminiAboutMarket, getMarketNews, type Horizon, type QuoteRow } from '@/lib/quotes.functions';
export function ResearchPanel({ row, horizon }: { row: QuoteRow | null; horizon: Horizon }) {
  const [newsQuery, setNewsQuery] = useState('Borsa İstanbul BIST şirket');
  const news = useQuery({ queryKey: ['market-news', newsQuery], queryFn: () => getMarketNews({ data: { query: newsQuery } }), staleTime: 300_000, retry: 1 });
  const ai = useMutation({ mutationFn: () => {
    if (!row) throw new Error('Önce bir hisse seçin.');
    const s = row.horizons[horizon].signal;
    return askGeminiAboutMarket({ data: { symbol: row.symbol, price: row.price, changePct: row.changePct, signal: s.side, horizon, indicators: JSON.stringify({ rsi: s.rsi, sma20: s.sma20, sma50: s.sma50, macdHist: s.macdHist, atr: s.atr, reasons: s.reasons }) } });
  }});
  return <section className="mt-5 grid gap-4 lg:grid-cols-2">
    <div className="rounded-lg border border-line bg-surface p-4"><h2 className="font-semibold">Gemini AI veri açıklaması</h2><p className="mt-2 text-sm text-muted">Seçili hissenin göstergelerini tarafsız biçimde açıklar. API anahtarı tarayıcıya gönderilmez.</p><button type="button" disabled={!row || ai.isPending} onClick={() => ai.mutate()} className="mt-3 rounded-lg bg-buy px-3 py-2 text-sm font-medium text-bg disabled:opacity-50">{ai.isPending ? 'Analiz ediliyor…' : 'Seçili hisseyi açıkla'}</button>{ai.isError && <p role="alert" className="mt-3 text-sm text-sell">{ai.error.message}</p>}{ai.data && <p className="mt-3 whitespace-pre-wrap text-sm leading-relaxed">{ai.data}</p>}</div>
    <div className="rounded-lg border border-line bg-surface p-4"><div className="flex items-center justify-between gap-2"><h2 className="font-semibold">Piyasa haberleri</h2><button type="button" onClick={() => void news.refetch()} className="text-xs text-muted">Yenile</button></div><form className="mt-3 flex gap-2" onSubmit={(e) => { e.preventDefault(); void news.refetch(); }}><input aria-label="Haber araması" value={newsQuery} onChange={(e) => setNewsQuery(e.target.value)} maxLength={80} className="h-10 min-w-0 flex-1 rounded-md border border-line bg-bg px-3 text-sm"/><button className="rounded-md border border-line px-3 text-sm">Ara</button></form>{news.isLoading && <p className="mt-3 text-sm text-muted">Haberler yükleniyor…</p>}{news.isError && <p role="alert" className="mt-3 text-sm text-sell">Haber servisine şu an ulaşılamıyor.</p>}<ul className="mt-3 space-y-3">{news.data?.map((item) => <li key={item.url} className="border-t border-line pt-2"><a href={item.url} target="_blank" rel="noreferrer" className="text-sm font-medium underline decoration-line underline-offset-2">{item.title}</a><p className="mt-1 text-xs text-muted">{item.source} · {item.publishedAt}</p></li>)}</ul><p className="mt-3 text-xs text-muted">Haber başlıkları GDELT üzerinden gelir; içerik ve etkisi kaynağından doğrulanmalıdır.</p></div>
  </section>;
}
