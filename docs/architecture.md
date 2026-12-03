# EVORA — Phase 0 mimarisi

## Phase 2A eklemesi

Başlangıç notları aşağıda tarihsel Phase 0 kapsamını anlatır. Güncel authentication: Domain/Auth
entity'leri; Application/Auth use-case ve portları; Infrastructure/Auth Identity PasswordHasher,
JWT, reset inbox ve Persistence SQL uygulamaları; API/Auth HTTP/JWT/rate-limit composition root.
Domain ve Application dış framework'e bağlanmaz. Migration yalnız Evora hedefli araçla uygulanır;
API startup'ında şema değişikliği yoktur. Ayrıntılar: [AUTH_PHASE2A.md](AUTH_PHASE2A.md).

Bağımlılık yönü: API → Application ve Infrastructure; Infrastructure → Application → Domain.
Domain hiçbir altyapı paketine bağlı değildir. API composition root olarak Infrastructure DI kaydını çağırır.
Application içindeki `IDatabaseProbe` dış sistem sınırını temsil eder. EF Core ve SQL Server uygulaması Infrastructure içindedir.

Henüz kullanıcı, hane, alışveriş, görev veya hatırlatma modeli yoktur. Boş DbContext için sahte migration üretilmez;
şema tasarımı ve ilk migration Phase 1 kararıdır. Otomatik migration/EnsureCreated başlangıçta çalıştırılmaz.

`/health` ve `/health/live` uygulama canlılığını gösterir; SQL bağlantısının kanıtı değildir.
`/health/ready` gerçek SQL Server bağlantısını kontrol eder, yapılandırma yoksa veya bağlantı kurulamazsa 503 verir.
Yanıtta bağlantı dizesi veya sağlayıcı hata ayrıntısı yayımlanmaz. Testlerde yalnızca probe değiştirilir;
bu testler HTTP pipeline entegrasyon testidir, gerçek SQL Server entegrasyon testi değildir.

Mobil route dosyaları `src/app`, sağlayıcılar `src/providers`, altyapı yardımcıları `src/lib` altındadır.
React Query client her provider örneği için ayrı oluşturulur. Native AppState odak yönetimine bağlanır.
Zustand sadece yerel arayüz tercihlerini tutar; sunucu verisi React Query'ye aittir.
Sistem teması light/dark paletini seçer. Türkçe metinler tip güvenli sözlükte tutulur; yeni dil eklenirken
`Locale` ve aynı anahtarları içeren sözlük genişletilir. Tercihler henüz kalıcı değildir.

Axios istemcisi timeout ve public URL yapılandırmasını içerir; hiçbir ekran backend isteği yapmaz.
React Hook Form, Zod ve resolver kurulu; domain formu eklenmemiştir. Bildirim, ödeme, AI, kimlik doğrulama,
ticari hizmet, gerçek kullanıcı verisi veya dış kaynak oluşturulmaz.

Üretim öncesi kimlik doğrulama/yetkilendirme, secrets yönetimi, TLS, migration dağıtımı, telemetry,
rate limiting ve SQL kullanıcısının en az yetkiyle çalışması ayrıca tasarlanmalıdır. Development SA hesabı
ve `TrustServerCertificate=True` üretim yapılandırması değildir.
