# Sinyal Masası v4 — doğrulama sonucu
Tarih: 16.12.2026

## Gerçekten çalıştırılan kontroller

| Kontrol | Sonuç | Kanıt / not |
|---|---|---|
| `npm test` | BAŞARILI | 32 test, 0 başarısız; Node 22.16.0 |
| Node sözdizim kontrolü | KISMİ BAŞARILI | `.ts` dosyaları ve `vite.config.ts` geçti. Node'un yerleşik `--check` seçeneği `.tsx` uzantısını kabul etmedi; bu TSX dosyalarının hatalı olduğu anlamına gelmez. |
| `tsc --noEmit --pretty false` | ENGELLENDİ | `@types/node` ve `vite/client` tip tanımları kurulu değil. |
| `npm view react version` | ENGELLENDİ | `EAI_AGAIN registry.npmjs.org`; npm kayıt sunucusu DNS çözümlemesi başarısız. |
| `npm run build` | ÇALIŞTIRILAMADI | Proje bağımlılıkları kurulu değil. |
| Tarayıcı uçtan uca testi | ÇALIŞTIRILAMADI | Uygulamayı başlatmak için Vite ve uygulama bağımlılıkları yok. |
| Yahoo Finance / GDELT / Gemini canlı istekleri | DOĞRULANAMADI | Dış alan adları bu ortamda çözümlenemedi; gerçek uçtan uca istek gönderilemedi. |

## Kaynak kod incelemesi
- `GEMINI_API_KEY` kaynak dosyalarda veya `.env.example` içinde gerçek bir değer olarak bulunmuyor; anahtar sunucu ortam değişkeninden okunuyor.
- Gemini model varsayılanı `gemini-3.8-flash`. Google'ın resmi model belgelerinde bu model kimliği kararlı/stable olarak listeleniyor: https://aistudio.google.com/docs/models/gemini-3.8-flash
- Gemini API çağrısı sunucu fonksiyonunda `x-goog-api-key` başlığıyla yapılıyor; ancak gerçek anahtarla HTTP yanıtı alınmadı.
- Piyasa verisi Yahoo Finance Chart uç noktasından geliyor; bu Borsa İstanbul'un resmî/lisanslı veri akışı değildir.

## Sonuç
Birim testleri geçti; fakat bu, uygulamanın tam derlendiğini veya canlı API'lerle çalıştığını kanıtlamaz. Tam doğrulama için npm kayıt sunucusuna erişim, bağımlılık kurulumu, geçerli ve güvenli sunucu API anahtarı ve erişilebilir dış API'ler gereklidir.


## v5 kapsam değişikliği
- Bildirim/fiyat alarmı kapsam dışına alındı.
- Hisse detayına teknik yön puanı ve ±1 ATR yaklaşık aralık eklendi.
- Yön görünümü birim testleri eklendi; toplam test sayısı 35.
