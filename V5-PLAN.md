# Sinyal Masası v5 — kişisel web uygulaması

## Bu pakette hazırlananlar
- Docker ile Node 22 üretim imajı.
- Docker Compose ile uygulama + Caddy ters vekil sunucusu.
- Caddy üzerinden HTTPS ve tek kullanıcı adı/parola kapısı.
- Gemini anahtarının yalnızca sunucu ortam değişkeninde tutulması için örnek yapılandırma.

## Henüz yapılmayan uygulama geliştirmeleri
- Tarayıcı localStorage verilerini cihazlar arası eşitleyen sunucu veritabanı (henüz yok).
- Bildirim ve fiyat alarmı sistemi kapsam dışıdır (kullanıcı talebi).
- Resmî/lisanslı BIST veri sağlayıcısı entegrasyonu.
- Uçtan uca tarayıcı testleri ve canlı API doğrulaması.

Bunlar tamamlanmadan sistemin tam v5 veya üretime hazır olduğu iddia edilmemelidir.

## v5 tahmin davranışı
- Seçili hisse için gösterge uyumuna dayalı yön skoru (20–80) ve ATR tabanlı yaklaşık aralık gösterilir.
- Bu skor kalibre edilmiş yükseliş olasılığı değildir; model doğrulaması yapılmadan olasılık yüzdesi olarak sunulmaz.
- Bildirim, push ve fiyat alarmı yoktur.
