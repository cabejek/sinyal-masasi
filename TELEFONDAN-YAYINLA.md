# Telefondan yayınlama (Render, ücretsiz)

Bu uygulama bir sunucuda çalışır; Yahoo verisini sunucu çeker, bu yüzden tarayıcı engeli (CORS) sorunu yoktur.

1. GitHub'da (github.com) ücretsiz hesap aç ve boş bir depo (repository) oluştur.
2. Bu klasörün içindeki dosyaları klasör yapısıyla birlikte o depoya yükle.
3. render.com'da GitHub ile giriş yap -> New -> Blueprint -> bu depoyu seç. `render.yaml` her şeyi kurar.
4. İstenen iki değeri gir:
   - APP_PASSWORD: kendi belirlediğin şifre (linki bilen herkes girmesin diye)
   - GEMINI_API_KEY: Google AI Studio anahtarın (boş bırakırsan sadece Gemini açıklaması çalışmaz)
5. Deploy bitince Render sana bir https linki verir; telefonda aç, şifreyi gir (kullanıcı adı herhangi bir şey olabilir).

Bilinmesi gerekenler:
- Ücretsiz Render planı 15 dk kullanılmazsa uyur; ilk açılış ~1 dk sürer.
- Veri Yahoo Finance'ten gelir; resmî/gecikmesiz BIST verisi değildir, gecikme olabilir.
- Gemini anahtarını asla sohbete, GitHub'a veya koda yazma; yalnızca Render ortam değişkenine.
