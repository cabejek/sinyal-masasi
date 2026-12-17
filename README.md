# Sinyal Masası v5

Kişisel kullanım için BIST izleme ve teknik gösterge arayüzü. Bu uygulama aracı kurum değildir; emir iletmez ve yatırım tavsiyesi vermez.

## Kurulum

- Node.js 20.19+ veya 22.12+ kurun.
- Proje klasöründe `npm install` çalıştırın.
- Gemini açıklaması için `.env.example` dosyasını `.env.local` olarak kopyalayın ve `GEMINI_API_KEY` değerini yalnızca sunucu ortamına ekleyin. Anahtarı tarayıcı koduna, Git'e veya sohbet mesajına koymayın.
- `npm run dev` ile başlatın.
- Uygulama kökünde React Query sağlayıcısı tanımlıdır; piyasa taraması ve araştırma panelinin sorguları bu sağlayıcı üzerinden çalışır.
- Tailwind v4 için Vite eklentisi etkinleştirilmiştir.
- `npm run typecheck`, `npm test`, `npm run build` ile kontrolleri çalıştırın.

## v5 güncellemeleri

- Bildirim ve fiyat alarmı bileşenleri kaldırıldı; uygulama yalnızca analiz/tahmin ekranına odaklanır.
- Seçili hisse için gösterge uyumundan türetilen 20–80 arası teknik yön puanı ve ATR tabanlı yaklaşık hareket aralığı gösterilir. Puan kalibre edilmiş olasılık değildir.

## v4 altyapı notları

- Eski Claude bağlantısı kaldırıldı; Gemini Developer API sunucu tarafında `x-goog-api-key` başlığıyla kullanılır.
- Gemini anahtarı `GEMINI_API_KEY` ortam değişkeninden okunur; tarayıcı paketine eklenmez.
- Gemini isteklerinde zaman aşımı, sınırlı yeniden deneme ve açık hata mesajları bulunur. Yerel geliştirmede Vite, `.env.local` değerlerini sunucu ortamına yükler.

## Eklenenler

- BIST 100/BIST 30, favoriler ve özel sembol listesi.
- Üç vade, teknik göstergeler, kapanmış mum bazlı sinyal motoru ve geçmiş test karnesi.
- Fiyat grafiği, yüzde değişim ısı haritası ve teknik yön görünümü.
- Yerel tarayıcı depolamasında sanal portföy ve risk/pozisyon boyutu hesaplaması.
- GDELT üzerinden Türkçe haber başlıkları.
- Gemini ile teknik veri açıklaması; anahtar yalnızca sunucu tarafında kullanılır.
- Kaynak ve tarama zamanı uyarısı, hatalı yerel depolama kayıtlarına karşı doğrulama.

## Veri sağlayıcı ve canlılık sınırı

Hisse geçmişi ve fiyat alanları Yahoo Finance Chart uç noktasından alınır. Yahoo Finance, Borsa İstanbul'un resmî veri akışı değildir; sembol kapsamı, gecikme, veri düzeltmeleri ve kullanım koşulları sağlayıcıya bağlıdır. Bu nedenle arayüz veriyi **resmî veya garantili gerçek zamanlı BIST verisi** olarak tanımlamaz. Gecikmesiz/lisanslı canlı veri için Borsa İstanbul veya yetkili bir veri dağıtıcısından API erişimi ve kullanım lisansı gerekir.

## Güvenilirlik notları

- Harici API'ler ağ, kota, sağlayıcı değişikliği veya erişim engeli nedeniyle hata verebilir.
- Göstergeler ve backtest geçmiş fiyatlara dayanır; ileriye dönük başarı garantisi vermez.
- Haber başlıkları üçüncü taraf kaynaktan gelir ve doğrulanmalıdır.
- Gemini özelliği API anahtarı yoksa açık hata gösterir; anahtarsızken sahte yanıt üretmez. 429/5xx gibi geçici hatalarda bir kez yeniden dener.

## Test

`npm test` sinyal motorunun mevcut birim testlerini çalıştırır. `npm run typecheck` ve `npm run build` ayrıca çalıştırılmalıdır. Bu kontrollerin geçmesi sıfır hata garantisi değildir; canlı veri sağlayıcısı için entegrasyon ve tarayıcı testleri ayrıca yapılmalıdır.
