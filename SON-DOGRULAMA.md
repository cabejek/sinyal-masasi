# Son doğrulama ve düzeltme raporu — 16.12.2026

## Bu turda düzeltilen gerçek uygulama hataları

1. **React Query sağlayıcısı eksikti.** `Home` ve `ResearchPanel` bileşenleri `useQuery` / `useMutation` kullanıyordu; ancak uygulama kökünde `QueryClientProvider` yoktu. Bu durum çalışma anında `No QueryClient set` hatasına yol açabilirdi. Kök bileşene istekler arasında sunucu önbelleği paylaşmayacak şekilde bileşen örneği başına oluşturulan `QueryClientProvider` eklendi.
2. **Tailwind CSS Vite eklentisi etkin değildi.** Stil dosyası Tailwind v4 `@import 'tailwindcss'` kullanıyordu ve `@tailwindcss/vite` paketi tanımlı olmasına rağmen Vite yapılandırmasına eklenmemişti. `tailwindcss()` eklentisi Vite yapılandırmasına eklendi.

## Bu ortamda gerçekten çalıştırılan kontroller

- `node --experimental-strip-types --test src/lib/signals.test.ts`: **32 test geçti, 0 başarısız**.
- TypeScript transpile/sözdizimi kontrolü: **12 TS/TSX dosyası, 0 sözdizimi tanısı**.
- `tsc --noEmit`: **çalıştırıldı fakat başarısız**; `@types/node` ve `vite/client` tip tanımları kurulu değil.
- `npm install --ignore-scripts --no-audit --no-fund --fetch-retries=0 --fetch-timeout=20000`: **zaman aşımı**; bu çalışma ortamında npm kayıt sunucusuna erişim sağlanamadı.

## Henüz doğrulanamayanlar

- Vite production build ve gerçek tarayıcı/mobil testi: paketler kurulamadığından çalıştırılamadı.
- Gemini API, Yahoo Finance ve GDELT canlı entegrasyonları: bu ortamın dış ağ erişimi kısıtlı olduğundan uçtan uca test edilemedi.
- Gemini anahtarı: sohbet içinde açığa çıkan eski anahtar kullanılmadı. Yeni anahtar yalnızca sunucu ortam değişkeni `GEMINI_API_KEY` olarak tanımlanmalıdır.

## Veri ve güvenilirlik sınırları

- Yahoo Finance, resmî Borsa İstanbul veri akışı değildir; gecikmesiz veya kesintisiz veri garantisi vermez.
- Lisanslı canlı BIST verisi için yetkili veri sağlayıcısından erişim gerekir.
- Sinyaller ve geçmiş test sonuçları yatırım tavsiyesi değildir; geçmiş performans geleceği garanti etmez.
- Bu rapor sıfır hata veya production-ready garantisi değildir.

## Yerel doğrulama adımları

1. Node.js 22.12+ kurun.
2. Proje dizininde `npm install` çalıştırın.
3. `.env.example` dosyasını `.env.local` olarak kopyalayın ve yeni Gemini anahtarını yalnızca `GEMINI_API_KEY` alanına ekleyin.
4. `npm test`, `npm run typecheck` ve `npm run build` komutlarını çalıştırın.
5. `npm run dev` ile açıp piyasa taraması, haber araması, Gemini açıklaması ve mobil görünümü kontrol edin.


## v5 güncellemesi (16.12.2026)
- Bildirim düğmesi, sinyal bildirim geçmişi ve fiyat alarmı paneli kaldırıldı.
- Seçili hisse için şeffaf teknik yön skoru ve ATR tabanlı yaklaşık fiyat aralığı eklendi.
- Yön görünümü için 3 yeni birim testi eklendi.
- Bu değişiklikler gerçek zamanlı BIST veri lisansı, Gemini API bağlantısı veya internet yayını sağlamaz.


## 17.12.2026 doğrulama ve düzeltme
- Bağımlılıklar kuruldu; `npm test` (35/35), `npm run typecheck` (0 hata) ve `npm run build` başarılı.
- Düzeltilen hata: kurulu TanStack Start sürümünde `createServerFn().inputValidator` yok; uygulama SSR sırasında çöküyordu. `.validator(...)` olarak değiştirildi (quotes.functions.ts, 3 yer).
- Eski API'ye göre yazılmış `entry-client.tsx` ve `entry-server.tsx` kaldırıldı; Start varsayılan giriş noktalarını kullanıyor.
- Tarayıcıda (Playwright) ana sayfa açıldı: konsol/sayfa hatası yok, sunucu fonksiyonu istekleri 200 döndü.
- Hâlâ doğrulanmadı: bu ortamda dış ağ kısıtlı olduğundan Yahoo Finance/GDELT/Gemini canlı verisi test edilemedi.

## 17.12.2026 (2) yayın hazırlığı
- Dockerfile'ın beklediği `.output` klasörü üretilmiyordu; Nitro eklentisi vite.config.ts'e eklendi, `node .output/server/index.mjs` çalışıyor.
- APP_PASSWORD ile şifre kapısı eklendi (server/middleware/auth.ts); şifresiz 401, doğru şifreyle 200 test edildi.
- Tarama: eş zamanlı istekler tek Yahoo turunu paylaşır; 60 sn taze, 15 dk'ya kadar eski sonuç anında gösterilip arkada yenilenir; 429/5xx'te kısa bekleyip diğer Yahoo sunucusunu dener.
- render.yaml ve TELEFONDAN-YAYINLA.md eklendi.
- Doğrulanmadı: Yahoo'ya bu ortamdan erişilemedi, canlı veri ve gerçek gecikme ölçülemedi.
