# Phase 3A — Household Management Backend

27 Kasım 2026. Yalnız backend hane yönetimi geliştirildi. Mobil dosyaları, auth endpoint sözleşmeleri,
JWT/refresh protokolü ve mevcut kullanıcı verileri korundu. Yeni NuGet/npm paketi eklenmedi.

## Katmanlar ve veri modeli

- `Domain/Households`: Household, HouseholdMember, HouseholdInvitation ve Owner/Member rolleri.
- `Application/Households`: iş kuralları, tipli sonuçlar/DTO'lar, repository/transaction ve token portları.
- `Infrastructure/Persistence`: SQL repository, EF mapping ve migration; `Infrastructure/Households`: CSPRNG/hash.
- `API/Households`: JWT zorunluluğu, HTTP sonuçları, kullanıcı bazlı rate limit ve rotalar.
- Testler mevcut backend test projelerinde tutuldu; bunların eski `Auth` proje adları korunuyor.

Migration: **`20261127112751_HouseholdManagement`**. Öncesindeki `InitialAuth` değiştirilmedi.

| Tablo | Alanlar ve önemli kurallar |
| --- | --- |
| Households | Guid Id; Name nvarchar(100); Description nvarchar(500), nullable; CreatedByUserId; CreatedAtUtc; UpdatedAtUtc; SQL rowversion Version |
| HouseholdMembers | Guid Id, HouseholdId, UserId; Owner/Member Role; JoinedAtUtc; unique (HouseholdId, UserId); filtreli unique HouseholdId WHERE Role='Owner' |
| HouseholdInvitations | Guid Id, HouseholdId, CreatedByUserId; char(64) TokenHash, unique; CreatedAtUtc, ExpiresAtUtc, nullable RevokedAtUtc; MaxUses ve UsedCount |

Household → üyeler/davetler FK'leri cascade; User → creator/member/invitation-creator FK'leri **restrict**.
Kullanıcı silme veya hane silme endpoint'i eklenmedi. Gelecekte hesap silme tasarımı bu ilişkileri dikkate almalı.
Creator tarihsel bilgidir; sahiplik devrinde değiştirilmez. Sahiplik güncel üyeliğin Role alanındadır.
SQL check constraint'leri ad uzunluğunu, rol değerlerini, 1–20 MaxUses ve 0 ≤ UsedCount ≤ MaxUses aralığını,
expiry > creation koşulunu denetler. Tarihler sunucuda TimeProvider üzerinden UTC üretilir.

Her hanede uygulama işlemleri sonunda tam bir Owner bulunur. Unique index en fazla bir Owner'ı SQL'de de
zorlar; en az bir Owner kuralı transaction içindeki oluşturma/devir/ayrılma kurallarıyla korunur.
Doğrudan yetkili SQL yazımı uygulama kurallarını aşabilir; production DB yetkileri ayrıca sınırlandırılmalıdır.

## API sözleşmesi

Tüm rotalar `/api/households` altındadır ve mevcut, DB'de aktif oturuma bağlı JWT doğrulamasını kullanır.
Kullanıcı kimliği yalnız doğrulanmış `sub` claim'inden alınır; body/query userId alanı yetki kaynağı değildir.

| Yöntem / yol | Body | Başarılı sonuç |
| --- | --- | --- |
| POST `/api/households` | `{ name, description? }` | 201 HouseholdView + Location |
| GET `/api/households` | Yok | 200, yalnız mevcut kullanıcının haneleri |
| GET `/{id}` | Yok | 200 HouseholdView |
| PUT `/{id}` | `{ name, description?, concurrencyToken }` | 200 güncel HouseholdView |
| GET `/{id}/members` | Yok | 200 MemberView[] |
| DELETE `/{id}/members/{memberId}` | Yok | 204 |
| POST `/{id}/invitations` | `{ maxUses: 1 }` (1–20, varsayılan 1) | 201 InvitationView |
| DELETE `/{id}/invitations/{invitationId}` | Yok | 204; iptal tekrarı da 204 |
| POST `/invitations/accept` | `{ token }` | 200 HouseholdView |
| POST `/{id}/leave` | Yok | 204 |
| POST `/{id}/transfer-ownership` | `{ memberId, concurrencyToken }` | 200, çağıranın yeni rolüyle HouseholdView |

Tablodaki `/{id}` ile başlayan yollar da `/api/households` öneki taşır. MemberId üyelik kaydının Id'sidir;
UserId değildir. Davet tokenı query string'e konmaz.

**HouseholdView:** id, name, description, createdByUserId, createdAtUtc, updatedAtUtc, role, concurrencyToken.
**MemberView:** id, userId, displayName, role, joinedAtUtc; e-posta veya auth tokenı içermez.
**InvitationView:** id, token, expiresAtUtc, maxUses. Plaintext token yalnız bu oluşturma yanıtındadır;
entity/list/member/accept yanıtlarında token/hash yer almaz. Token taşıyan record ToString çıktıları maskelidir.

Ad trim edilir, 2–100 karakter ve kontrol karakteri içermemelidir. Açıklama en fazla 500 karakterdir;
boş açıklama null olur. Türkçe karakterler korunur. İstek gövdesi mevcut 16 KB Kestrel limiti içindedir.

Hata sonuçları ProblemDetails kullanır: 400 geçersiz alan/token biçimi; 401 geçersiz/eksik oturum;
403 mevcut üyede gerekli Owner rolünün olmaması; 404 olmayan veya kullanıcıya kapalı kaynak;
409 eski concurrencyToken, devredilmemiş Owner ayrılması/çıkarılması veya işlem çakışması;
429 limit aşımı ve Retry-After. Hane dışından aynı ID'ye gelen okuma/değişiklik istekleri 404 alır.
Member ve invitation ID'leri her zaman URL'deki householdId ile birlikte sorgulanır.

## Rol matrisi

| İşlem | Owner | Member | Üye değil |
| --- | --- | --- | --- |
| Yeni hane oluşturma / kendi hanelerini listeleme | Evet | Evet | Giriş yapmış kullanıcı için evet |
| Hane ve üyelerini görme | Evet | Evet | 404 |
| Hane düzenleme | Evet | 403 | 404 |
| Davet oluşturma / iptal | Evet | 403 | 404 |
| Üye çıkarma | Evet; kendisini çıkaramaz (409) | 403 | 404 |
| Ayrılma | Sahipliği önce devretmeli (409) | Evet | 404 |
| Sahiplik devri | Yalnız aynı hanenin başka üyesine | 403 | 404 |
| Davet kabulü | Geçerli token ve aktif oturum gerekir | Aynı | Aynı |

Tek kişi davetsiz hane kurar ve Owner olur; kullanıcı birden çok haneye üye olabilir. Aktif hane seçimi
sunucuda global/session değişkeni değildir: her sorgu açık householdId ve kullanıcının üyeliğine bağlıdır.

## Atomiklik ve eşzamanlılık

Tüm hane mutation işlemleri aynı SQL veritabanında `Evora.Household.{id}` kaynağı için transaction-owned,
Exclusive `sp_getapplock` alır. Bu kilit tek API sürecinin belleğine bağlı değildir. Yetki, davet durumu ve
kullanım sayacı **kilit alındıktan sonra yeniden okunur**. Kilit bekleme süresi 4 saniyeyle sınırlıdır;
tanınan kilit/unique/rowversion çakışmaları 409'a çevrilir; sınırsız otomatik retry yoktur.

PUT ve transfer için son GET/yanıttaki Base64 concurrencyToken zorunludur; 8 bayt SQL rowversion taşır.
Üyelik ve davet değişiklikleri de hane rowversion'ını yeniler. Eski tokenla değişiklik 409 verir; istemci
yeniden okuyup kullanıcı kararını almalı, eski veriyi sessizce ezmemelidir.

Devir aynı transaction içinde önce eski Owner'ı Member yapar, ardından hedef üyeyi Owner yapar.
İki SaveChanges filtreli unique index'i korur; commit tek noktadadır. İkinci adım başarısız olursa ilk adım
da rollback edilir. Gerçek SQL testinde ikinci adıma enjekte edilen hata ile bu davranış doğrulandı.

## Davet güvenliği ve gelecekteki mobil akış

- Token 64 CSPRNG baytından Base64URL üretilir (512 bit, padding olmadan 86 karakter).
- DB'de yalnız SHA-256 hash saklanır. Token/log/body logging eklenmedi; response Cache-Control no-store
  ve Pragma no-cache taşır. Production'da bu rotalar da HTTPS zorunluluğuna dahildir.
- Ömür sabit **48 saat**, kullanım hakkı 1–20 arasındadır. İptal ve expiry kontrolü sayaçtan önce yapılır.
- Yeni üye kabulünde üyelik ekleme ve UsedCount artırma aynı kilit/transaction içindedir.
  Son slot için farklı kullanıcılardan gelen eşzamanlı isteklerden yalnız biri başarılı olur.
- Geçerli davette zaten üye olan kişinin tekrarı 200 ile mevcut üyeliği döndürür, yeni slot tüketmez;
  ilk kabulün son slotu kullanmış olması bu retry'ı bozmaz. Bu, limitin yeni üyelikler için geçerli olduğu
  idempotent istisnadır. Süresi dolmuş/iptal edilmiş davet mevcut üyede de reddedilir.
- Tanınmayan, süresi geçmiş, iptal edilmiş veya yeni üyeye slotu kalmamış token 404 verir;
  geçersizlik sebebi/davet sahibi anonim keşfe açılmaz. Biçimi bozuk token 400 alır.
- Oluşturma varsayılan **10/dakika**, kabul **20/dakika**; her biri doğrulanmış kullanıcıya göre ayrı
  partition kullanır. `Households:CreatePermitLimit` / `AcceptPermitLimit` 1–100 arasında yapılandırılabilir.
  Auth middleware rate limiter'dan önce çalışır; mevcut auth limitleri ve sözleşmeleri korundu.

Gelecekte mobil Owner, oluşturma yanıtındaki tokenı güvenli paylaşım için kullanabilir; bu fazda deep link,
e-posta veya mobil kod eklenmedi. Kabul ekranı login/restore bittikten sonra kullanıcı onayıyla tokenı
POST body içinde gönderir; dönen householdId ile listeyi yeniler. Tokenı analytics, hata raporu, URL query
logları veya kalıcı düz metin depoya göndermemelidir. Link/OS taşıma yüzeyi ayrıca güvenlik incelemesi ister.
Owner iptal için oluşturma yanıtındaki invitation id'yi kullanır; token tekrar okunamaz.

## Migration, çalıştırma ve doğrulama

Yerel hedef **127.0.0.1:14333 / Evora** olarak hem bağlantı builder'ı hem gerçek DB_NAME() sorgusuyla
doğrulandı. `Evora.Database` yalnız iki tam migration ID'sinden oluşan incelenmiş zinciri kabul eder;
bilinmeyen migration/model-snapshot farkında durur. InitialAuth boş başlangıç şeması gerektirir;
HouseholdManagement mevcut auth şemasına yalnız yeni hane tablolarını ekler. Up SQL'de auth tablosuna
ALTER/DROP/DELETE/UPDATE bulunmaz. Uygulama öncesi/sonrası Users/Refresh/Reset/Audit satır sayıları eşitti.
API startup otomatik migrate/EnsureCreated yapmaz. Down veri kaybettirebilir; **çalıştırılmadı**.

Kökten, .NET 10 PATH'teyken; kısıtlı PowerShell'de gerekiyorsa geçici
`powershell -NoProfile -ExecutionPolicy Bypass` oturumunda:

```powershell
. ./backend/scripts/Set-DevelopmentEnvironment.ps1
dotnet restore backend/Evora.slnx --locked-mode
dotnet build backend/Evora.slnx -c Release --no-restore
dotnet run --project backend/tools/Evora.Database -c Release --no-build -- inspect
# Yalnız incelenmiş pending migration varsa, doğrulanmış yerel Evora hedefi için:
dotnet run --project backend/tools/Evora.Database -c Release --no-build -- apply
dotnet test --solution backend/Evora.slnx -c Release --no-build --no-restore
dotnet package list --project backend/Evora.slnx --vulnerable --include-transitive --format json --no-restore
```

Bu makinedeki yerel SDK için `dotnet` yerine `& ./.tools/dotnet/dotnet.exe` kullanılabilir. EF tool için
DOTNET_ROOT/PATH de yerel SDK'ya bakmalıdır. Migration oluşturma/script/snapshot komutları açık Release build
sonrası `--no-build` ile çalıştırıldı. İlk EF otomatik build denemesi başarısızdı; açık build ile giderildi.

API başlatma (önceden hazırlanmış Development User Secrets ile):

```powershell
dotnet run --project backend/src/Evora.API
# Ya da mevcut .env yükleme script'i:
powershell -NoProfile -ExecutionPolicy Bypass -File backend/scripts/Start-Development.ps1
```

| Kontrol | Sonuç |
| --- | --- |
| Locked restore | Başarılı; yeni bağımlılık eklenmedi |
| Release build | Başarılı, 0 uyarı / 0 hata |
| Backend toplam | **99 başarılı / 0 başarısız / 0 atlanan** |
| API testleri | 5 mevcut test |
| Birim testleri | 23 (16 mevcut auth + 7 yeni hane/token testi) |
| Gerçek SQL entegrasyonu | 71 (31 mevcut auth + 40 yeni hane testi) |
| Migration/model snapshot | Tutarlı; iki migration uygulanmış, pending 0 |
| Gerçek SQL SELECT 1 | Başarılı; SQL Server provider'ı assert edildi |
| Gerçek Kestrel health/live, health/ready, health | 200 / 200 / 200 |
| Kestrel anonim hane isteği / OpenAPI | 401 / 11 hane işlemi |
| NuGet doğrudan + transitif security scan | 8 projede bildirilen bilinen açık yok |
| Test verisi temizliği | Rezerve integration test e-posta alanında kalan kullanıcı: 0 |
| Mobil/Android testleri | Bu backend fazında yeniden çalıştırılmadı; önceki 209/209 sonucu yeni cihaz kabulü değildir |

İlk test koşusu 93/94 geçti; yeni rate-limit testi nihai configuration'ın erken okunduğunu yakaladı.
DI options oluşturulurken effective IConfiguration okumasına taşındı; son tam koşu 99/99 geçti.
Hatalar bastırılmadı. MTP üzerinden ek `--help` sorgusu SDK CLI hatası verdi; tam test koşusu etkilenmedi.

Yeni testler: tek kişilik/çoklu hane; veri kapsamı ve IDOR; tüm 11 rotada 401; Owner/Member izinleri;
input doğrulama; invitation hash/no-store/log sızıntısı; expiry/revoke/replay/maxuses; eşzamanlı aynı ve farklı
kullanıcı kabulü; çıkarma/ayrılma/son Owner; atomik transfer/rollback/race; stale version; SQL unique
kısıtları; kullanıcı bazlı rate limit; production HTTP reddi. Fixture yalnız kendi rastgele test kimlikleriyle
oluşturduğu haneleri ve kullanıcıları temizler; DB/drop/genel delete yoktur.

Docker 29.9.1, yalnız `evora-dev-sqlserver-1` mevcut ve healthy gözlendi. PayAhead kaynağına dokunulmadı.
Mevcut API süreci durdurulmadı; Kestrel smoke boş loopback **5087** portunda bize ait geçici süreçte yapıldı
ve süreç sonunda kapatıldı. Normal development portu değişmedi (5080).
Önceden açık API yeni derlemeyi otomatik yüklemez; yeni rotaları 5080'de kullanmak için kendi API
terminalinizde Ctrl+C ile durdurup yukarıdaki başlatma komutunu yeniden çalıştırın.
Kanıtlar gitignored `.artifacts/phase-3a/` altında. GitHub Actions uzakta çalıştırılmadı.

## Mobil audit 22/20 ifadesinin anlamı ve kalan riskler

Mevcut Phase 2C.3 `audit-all.json` / `audit-prod.json` raporları yeniden okundu: all **22 moderate**,
`--omit=dev` **20 moderate**, high/critical 0. Bunlar 22 veya 20 bağımsız CVE sayısı değildir; npm'nin
transitif etki zincirini de içeren vulnerable paket düğümü sayılarıdır. Dev hariç grafikteki 20 sayısı da
Android runtime'da 20 erişilebilir açık olduğu anlamına gelmez: Expo/build araçları bu grafikte bulunabilir.
İki sayıyı toplayarak 42 açık hesaplamak veya aradaki 2'yi kesin build-only risk sayısı saymak yanlıştır.

Raporlardaki doğrudan advisory kökleri:

| Paket / kilitli riskli sürümler | Advisory |
| --- | --- |
| glob 10.5.0, 13.0.7 | GHSA-3g3m-2fjr-6pw4 — cancellation sonrasında filesystem traversal |
| minimatch 9.0.9, 10.2.6 | GHSA-g3hv-75wg-m249 — globparts amplification kaynaklı DoS |

Mobil lock SHA-256 değeri Phase 2C.3 öncesi kopyasıyla aynı doğrulandı. Bu fazda **yeni npm audit çalışması
yapılmadı**; 22/20, 25 Kasım raporlarının doğrulanmış tarihsel sonucudur, 27 Kasım için güncel advisory
veritabanı garantisi değildir. Expo uyumlu upstream güncelleme ve Android runtime/build erişilebilirlik
incelemesi açık kalır. Force/override/audit kapatma veya bağımlılık değişikliği yapılmadı.

**Production SMTP/reset teslimi hâlâ yoktur**; mevcut production forgot-password blokajı korunur.
Rate limit process bazlıdır; çok instance production için ortak limit/edge koruması ve yük testleri gerekir.
TLS/proxy güveni, secret rotation, least-privilege DB hesabı, backup/restore ve kalıcı hane audit/izleme
politikası production öncesinde ele alınmalıdır. Bu faz production deployment onayı değildir.

**Phase 3B: kapalı development mobil hane entegrasyonuna GO. Production: NO-GO.** Fiziksel Android hane
akışı henüz yoktur/test edilmedi. Alışveriş, görev, push, ödeme veya production özelliği uygulanmadı.

## Resmi teknik kaynaklar

- [EF Core optimistic concurrency / rowversion](https://learn.microsoft.com/en-us/ef/core/saving/concurrency)
- [SQL transaction-owned sp_getapplock](https://learn.microsoft.com/en-us/sql/relational-databases/system-stored-procedures/sp-getapplock-transact-sql?view=sql-server-ver16)
- [ASP.NET Core 10 rate limiting ve middleware sırası](https://learn.microsoft.com/en-us/aspnet/core/performance/rate-limit?view=aspnetcore-10.0)
