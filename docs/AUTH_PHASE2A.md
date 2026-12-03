# EVORA Phase 2A — Authentication Backend

**18 Kasım 2026 · kapsam: yalnız backend authentication.** Mobil DEMO, hane, alışveriş, görev ve
ödeme koduna dokunulmadı. Production deployment veya gerçek e-posta gönderimi yapılmadı.

## Endpoint sözleşmesi

Tüm JSON alanları camelCase. Access token `Authorization: Bearer ...` başlığında gönderilir.
Auth yanıtları `Cache-Control: no-store` taşır; token/parola URL query parametresi olarak gönderilmemeli.

| Endpoint | İstek alanları | Başarılı sonuç | Önemli hata sonuçları |
| --- | --- | --- | --- |
| `POST /api/auth/register` | `email`, `password`, `displayName` | **201**: `{id,email,displayName}` | 400 doğrulama, 409 duplicate e-posta, 429 limit |
| `POST /api/auth/login` | `email`, `password` | **200**: TokenPair | 401 yanlış kullanıcı/parola veya geçici kilit, 429 |
| `POST /api/auth/refresh` | `refreshToken` | **200**: yeni TokenPair | 401 geçersiz/süresi dolmuş/kullanılmış token, 429 |
| `POST /api/auth/logout` | `refreshToken` | **204**, idempotent | 429; bilinmeyen token da 204 |
| `GET /api/auth/me` | Bearer access token | **200**: yalnız token sahibinin profili | 401 token/oturum geçersiz |
| `POST /api/auth/forgot-password` | `email` | **202**: kullanıcı varlığından bağımsız aynı mesaj | 400 biçim, 429; teslim yoksa herkese 503 |
| `POST /api/auth/reset-password` | `token`, `newPassword` | **204** | 400 biçim/parola politikası; 401 bilinmeyen, kullanılmış veya süreli token; 429 |

TokenPair alanları: `accessToken`, `refreshToken`, `accessTokenExpiresAt`, `user`.
Profilde password hash, security stamp veya refresh/reset kayıtları yoktur.
Logout/refresh/reset için ayrıca access token gerekmez; yüksek entropili opaque token sahipliği
işlemin kanıtıdır. Logout yalnız ilgili oturum ailesini kapatır. `/me` kullanıcı ID'sini istekten almaz;
başkasının ID'sini query'ye eklemek başka profil döndürmez.

Parola politikası: **12–128 karakter, en az 4 farklı karakter**; sessiz truncate/trim yoktur.
E-posta trim + invariant uppercase ile normalize edilir, unique index ile korunur. DisplayName 2–100
karakterdir. Duplicate register için 409 kasıtlıdır; kullanıcı varlığını gizleyen sözleşme özellikle
forgot-password içindir. Mobil Phase 1 DEMO'nun 8 karakterlik doğrulaması değiştirilmedi;
Phase 2B'de gerçek endpoint'e geçerken alan/politika eşlemesi yapılmalıdır.

## Mimari ve veri modeli

- **Domain/Auth:** User, RefreshTokenSession, PasswordResetToken, AuthAuditEvent; EF/HTTP bağımlılığı yok.
- **Application/Auth:** use-case servisi, doğrulama, persistence/crypto/delivery portları ve DTO'lar.
- **Infrastructure/Auth:** resmi Identity PasswordHasher, JWT üretimi, development inbox ve audit logger.
- **Infrastructure/Persistence:** EF mapping, SQL repository, kullanıcı bazlı transaction lock ve migration.
- **API/Auth:** HTTP sözleşmesi, JwtBearer doğrulaması, authorization ve rate limiter.

Migration: **`20261118131107_InitialAuth`**.

| Tablo | İçerik / kısıt |
| --- | --- |
| Users | GUID ID, e-posta/normalized e-posta, ad, parola hash'i, security stamp, oluşturulma, başarısız giriş/kilit ve rowversion; normalized e-posta unique |
| RefreshTokenSessions | Kullanıcı/family ID, yalnız 64 hex karakterlik SHA-256 hash, yaratılma/expiry, consumed/revoked/reason, replacement ID, rowversion; token hash unique |
| PasswordResetTokens | Kullanıcı, yalnız hash, yaratılma/expiry/consumed, rowversion; hash unique |
| AuthAuditEvents | Sabit olay adı, kullanıcı/family/request ID ve zaman; token, parola veya payload alanı yok |

EF migration geçmişi ayrıca `__EFMigrationsHistory` içindedir. Refresh/reset satırları kullanıcıya FK
ile bağlıdır. Replacement ID mantıksal zincir bilgisidir; self-cascade FK değildir. Audit olayları,
kullanıcı silinse bile ayrı saklanabilmek için kullanıcıya cascade FK taşımaz.

### Gerçek SQL'e uygulama

Hedef önceden doğrulandı: **127.0.0.1:14333 / Database=Evora**. Başlangıçta Evora yoktu; yalnız bu
veritabanı oluşturuldu ve InitialAuth uygulandı. `master` üzerinde yalnız DB varlığı metadata'sı ve
hedef Evora oluşturma komutu kullanıldı; auth tabloları master'a kurulmadı. PayAhead veritabanı veya
`payahead-phase1_sql-data` volume'u değiştirilmedi; EVORA container/Compose dosyası korundu.

`backend/tools/Evora.Database` yalnız local 14333 / tam adı **Evora** hedefini kabul eder. `apply`,
yalnız incelenmiş InitialAuth migration'ını ve boş başlangıç şemasını kabul eder; mevcut başka tablolar
varsa durur. `inspect` salt okunur durum raporudur. API startup otomatik migrate/EnsureCreated yapmaz.

## Güvenlik davranışı

**Parola:** ASP.NET Core IdentityV3 PasswordHasher<User>; rastgele salt, PBKDF2, **210.000** iterasyon.
Eski maliyetli hash başarılı girişte rehash edilir. Bilinmeyen hesapta dummy hash doğrulaması vardır.
Hesap başına 5 yanlış parola sonrası 5 dakikalık geçici kilit; dışarıya yine aynı 401 mesajı verilir.

**Access JWT:** 5 dakika; issuer, audience, signature, expiry/not-before, imzalı token şartı, yalnız
HS256 ve `at+jwt` türü doğrulanır; clock skew **0**. `sub`, `sid`, `ver`, `jti`, `iat`, `client_id`
ve standart issuer/audience/expiry claim'leri vardır. Sunucu saati doğru tutulmalıdır. Her yetkili
istekte SQL'deki security stamp ve aktif family kontrol edilir. Bu yüzden logout/reset/replay sonrasındaki
yeni isteklerde eski JWT de 401 olur; yalnız JWT süresinin geçmesi beklenmez. Önceden doğrulanmış
uçuş halindeki bir isteği geriye dönük iptal etme garantisi verilmez.

**Refresh:** 64 rastgele byte, base64url opaque token; DB'de yalnız SHA-256 hash. Rotation eski satırı
consumed yapıp aynı family'de yenisini üretir. Mutlak family ömrü **7 gün**, rotation bunu uzatmaz.
Eski refresh tekrar kullanılırsa family'nin tamamı revoke edilir; diğer cihaz family'si korunur.
İki eşzamanlı refresh'in ikisi birden başarılı olamaz. Tekrar kullanım kazananın yeni family tokenını
da iptal eder. Phase 2B istemcisi aynı refresh için single-flight uygulamalı; rotation yanıtı kaybolursa
yeniden giriş gerekebilir. Rotation tek başına önceki access JWT'yi iptal etmez; TTL geçerlidir.

**Atomiklik:** SQL Server `sp_getapplock` ile transaction sahibine bağlı kullanıcı bazlı exclusive kilit
alınır; parent token güncellemesi, child üretimi ve audit aynı transaction'dadır. Reset ve logout da
aynı kilit sırasını kullanır. Unique index ve rowversion ek DB savunmalarıdır.

**Password reset:** 64 byte opaque token, yalnız SHA-256 hash, **15 dakika**, tek kullanım. Yeni reset
isteği öncekileri geçersizleştirir. Başarılı reset tüm reset tokenlarını tüketir, tüm refresh family'lerini
iptal eder, security stamp'i değiştirir ve hesap kilidini temizler. Başarılı reset oturum açmaz.
Forgot yanıtı bilinen/bilinmeyen adres için aynı JSON ve 202'dir; normal zaman farkını azaltmak için
350–449 ms minimum süre uygulanır. Bu, değişken SQL/ağ yükünde matematiksel sabit zaman garantisi değildir.

**Rate limiting:** gerçek remote IP'ye göre register **5/dakika**, login **5/dakika**, forgot **3/dakika**;
refresh/logout ortak **30/dakika**, reset **5/dakika**, dev inbox **10/dakika**. Queue yok, aşım 429 ve
Retry-After. İstemcinin X-Forwarded-For değeri güvenilir sayılmaz. Limiter süreç içidir; production
çoklu instance/proxy için ayrı tasarım gerekir. Production auth düz HTTP isteği işlemden önce 400 alır;
TLS termination/trusted proxy yapılandırması bu teslimde yapılmadı.

**Audit:** başarılı/başarısız giriş, duplicate register, rotation, replay/family revoke, logout, reset
isteği/sonucu ve teslim blokajı DB'de metadata olarak tutulur. Kalıcı commit sonrasında yapılandırılmış
log üretilir; rate-limit reddi de loglanır. Hassas logging etkin değildir, token DTO ToString değerleri
maskelidir. Log testleri ham access/refresh/reset tokenı ve parolanın bulunmadığını kontrol eder.

## E-posta göndermeden güvenli development reset

**Production SMTP/e-posta adaptörü uygulanmış/yapılandırılmış değildir: açık production blokajıdır.**
Production'da forgot-password, kullanıcıyı sorgulayarak varlığını açığa çıkarmadan **503** döndürür.
Bir SMTP host adı eklemek tek başına yetmez; doğrulanmış teslim adaptörü ve güvenilir teslim davranışı
uygulanmalıdır. Başarı mesajı verilip gönderilmiş gibi yapılmaz.

Development'ta ayrı bir en az 32 byte secret ile etkinleştirilen, **yalnız RAM'de**, en fazla 128
güncel kayıt tutan inbox vardır. Ham token diske, DB'ye veya log'a yazılmaz. Restart inbox'ı siler;
gerekirse yeniden forgot isteği yapılır. Tokenı bir kere okumak onu inbox'tan kaldırır; SQL tokenı
reset kullanımı veya expiry'ye kadar devam eder.

Yalnız Development'ta **POST `/api/dev/auth/reset-token`**:

- Gövde `{email}`; header **X-Evora-Dev-Key**, environment'taki ayrı DevelopmentResetKey ile aynı olmalı.
- Gerçek socket remote adresi loopback olmalı. Header ile IP spoof edilmesi kabul edilmez.
- Yanıt `{token,expiresAt}` yalnız bu korumalı kanalda; `no-store`, rate limit ve tek okuma uygulanır.
- Yanlış anahtar/uzak adres 404; Production'da route hiç map edilmez. Swagger'da da gösterilmez.

Tokenı ve anahtarı terminal geçmişine, paylaşılan loga veya repoya kopyalamayın. Entegrasyon testleri
bu yolu tamamen bellekte kullanır. `Auth__DevelopmentResetKey`, JWT signing key ile aynı olamaz.

## Yerel çalıştırma, migration ve test

Gerekenler: .NET SDK **10.0.404**, EF tool **10.0.15**, çalışan EVORA SQL ve yerel gitignored `.env`.
Yeni NuGet bağımlılıkları: JwtBearer **10.0.15**, JsonWebTokens **8.23.0**; API startup için Design
**10.0.15** private dependency. Identity hash resmi ASP.NET shared framework'ten gelir.

```powershell
# Kökten; script policy yalnız bu alt süreç içindir.
powershell -NoProfile -ExecutionPolicy Bypass -File backend/scripts/Start-Development.ps1 -InitializeAuthKeys

# Ayrı terminal; mevcut testleri ve gerçek SQL testlerini beraber çalıştırır.
powershell -NoProfile -ExecutionPolicy Bypass -File backend/scripts/Test-Authentication.ps1
```

Set-DevelopmentEnvironment mevcut SQL parolasını korur; yalnız eksik/boş auth key'leri istenirse
rastgele üretir. Config değerleri yalnız süreç environment'ına yüklenir. Issuer/audience/signing key
zorunlu; yanlış/eksik anahtar veya güvenli sınır dışındaki ömür ayarı startup'ı durdurur. `.env`
kendiliğinden ASP.NET tarafından okunmaz. Windows SqlConnectionStringBuilder özel karakterleri escape eder.
Sandbox/host git sahibi farklıysa yalnız bu read-only ignore kontrolünde workspace'e command-scoped
güven verilir; global safe.directory veya execution policy değiştirilmez.

Migration aracı için aynı sürece environment yüklenmelidir. Kısıtlı PowerShell'de bu komutlar için
geçici bir `powershell -NoProfile -ExecutionPolicy Bypass` oturumu açılabilir:

```powershell
. ./backend/scripts/Set-DevelopmentEnvironment.ps1
dotnet run --project backend/tools/Evora.Database -c Release -- inspect
# Yeni/boş, doğrulanmış yerel Evora için bilinçli uygulama:
dotnet run --project backend/tools/Evora.Database -c Release -- apply
```

Yerel SDK `.tools/dotnet/dotnet.exe` ile de çağrılabilir. EF aracı proje içine `.tools/ef` yoluna
kuruldu; tekrar kurulum: `dotnet tool install dotnet-ef --version 10.0.15 --tool-path .tools/ef`.
Yalnız yerel SDK varsa EF aracının çağırdığı `dotnet` için DOTNET_ROOT/PATH de bu SDK'yı göstermeli.
Hiçbir script production migration veya kullanıcı/veritabanı silme işlemi yapmaz.

## Test ve migration sonuçları

| Kontrol | Sonuç |
| --- | --- |
| `dotnet restore ... --locked-mode` | Başarılı |
| Release build | **0 hata, 0 uyarı** |
| Mevcut API health testleri | **5/5** |
| Yeni auth birim testleri | **16/16** |
| Yeni gerçek SQL entegrasyon testleri | **31/31** |
| Toplam | **52 başarılı, 0 başarısız, 0 atlanan** |
| `ef migrations has-pending-model-changes` | Model/snapshot farkı yok |
| SQL migration inspect | InitialAuth uygulanmış, pending **0** |
| Gerçek Windows TCP SQL `SELECT 1` / SQL provider kontrolü | Başarılı |
| Gerçek Kestrel smoke | live/ready **200**, yetkisiz me ve geçersiz login **401** |
| NuGet `package --vulnerable --include-transitive` | 8 backend projesinde mevcut kaynakların bildirdiği bilinen açık yok |

SQL testleri `EVORA_AUTH_TEST_CONNECTION` gerektirir ve yalnız Evora hedefini kabul eder. Bağlantı
yoksa fail olur; skip, InMemory veya SQLite fallback yoktur. Testler rastgele benzersiz test kimlikleri
kullanır, yalnız kendi exact email/user/request ID'leriyle oluşturdukları satırları temizler; database
drop veya genel tablo temizliği yapmaz. Son kontrol Users/Refresh/Reset/Audit test satırlarının **0**
kaldığını ve migration'ın yerinde durduğunu doğruladı.

Kapsananlar: kayıt/giriş başarı ve hata, normalization/duplicate ve eşzamanlı duplicate, IdentityV3
hash doğrulama/rehash, yetkisiz ve başka ID ile `/me`, JWT expiry/issuer/audience/signature/algorithm,
rotation/absolute expiry, eşzamanlı refresh ve replay iptali, logout sonrası refresh + access reddi,
reset expiry/tek kullanım/eşzamanlılık/yeni resetin eskiyi iptali, parola değişimi sonrası oturum iptali,
dev inbox sınırları, production teslim blokajı/HTTPS, rate-limit ve spoofed forwarding, secret logging.

İlk ara turda 5 health testi erken config yükleme nedeniyle başarısızdı; config DI üzerinden doğru
aşamada yüklenecek şekilde düzeltildi. İlk yeni test build'inde 2 xUnit analyzer hatası düzeltildi;
hassas assert değerleri loga taşınmayacak biçimde korundu. PowerShell dictionary setter, yerel SDK
PATH'i, EF startup Design bağımlılığı ve CLI configuration bayrağı sorunları da giderildi.
Yukarıdaki **52/52** son sonuçtur; başarısızlıklar gizlenmedi veya skip edilmedi.

CI örneği gerçek SQL'i Compose ile başlatacak şekilde güncellendi: her run için rastgele maskeli
credential, Evora migration, tüm testler ve yalnız ilgili servisin stop işlemi. Uzak GitHub Actions
çalıştırılmadı; workflow gerçek runner'da doğrulanmış sayılmaz.

## Eksikler, riskler ve Phase 2B kararı

**Phase 2B genel kabulü: NO-GO.** Backend kapalı development/test entegrasyonuna teknik olarak hazır;
üretim veya gerçek kullanıcı güvenlik onayı verilmedi. Kapanışlar:

1. **Production reset teslimi/SMTP adaptörü yok:** forgot 503; gerçek kurtarma akışı ve teslim güvenilirliği eksik.
2. JWT burada istenen kapalı first-party model içindir. Microsoft production için OIDC/OAuth issuer
   yaklaşımını önerir; bu uygulama genel OAuth/OIDC authorization server değildir. Production kimlik
   mimarisi, key rotation, TLS/trusted proxy ve en az yetkili SQL principal ayrıca gözden geçirilmeli.
3. Süreç içi rate limit çok instance için dağıtık koruma değildir. Audit/expired token retention ve
   operasyonel izleme/temizlik politikası henüz uygulanmadı; tüketilmiş tokenlar replay ömrü bitmeden silinmemeli.
4. E-posta sahipliği doğrulama/MFA kapsamda yoktur; register, e-posta sahipliği kanıtı olarak sunulmaz.
5. Önceki mobil npm güvenlik bulguları ve fiziksel Android/TalkBack kabulü açık. Mobil kodu ve bu
   fazlara ait tarihsel raporlar değiştirilmedi. NuGet sonucunun temiz olması bunları çözmez.

Resmi kaynaklar: [JWT bearer / .NET 10](https://learn.microsoft.com/en-us/aspnet/core/security/authentication/configure-jwt-bearer-authentication?view=aspnetcore-10.0),
[Identity hash ayarları](https://learn.microsoft.com/en-us/aspnet/core/security/authentication/identity-configuration?view=aspnetcore-10.0),
[ASP.NET Core rate limiting](https://learn.microsoft.com/en-us/aspnet/core/performance/rate-limit?view=aspnetcore-10.0),
[SQL application lock](https://learn.microsoft.com/en-us/sql/relational-databases/system-stored-procedures/sp-getapplock-transact-sql?view=sql-server-ver17).
