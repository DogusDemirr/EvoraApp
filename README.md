# EVORA · UNBUILT TEAM

Android öncelikli ortak yaşam uygulaması. Mobil authentication ve Phase 3B hane yönetimi gerçek API'ye bağlıdır. Görev ve alışveriş ekranları DEMO olarak kalır. Mevcut auth sözleşmesi ve migration'lar korunur.

## Yapı

```text
backend/
  Evora.slnx
  src/Evora.Domain/          # Bağımsız domain sınırı
  src/Evora.Application/     # Portlar / uygulama sınırı
  src/Evora.Infrastructure/  # EF Core + SQL Server
  src/Evora.API/             # HTTP, DI, health, development OpenAPI/Swagger
  tests/Evora.API.Tests/     # xUnit HTTP entegrasyon testleri
  tests/Evora.Auth.UnitTests/ # Auth ve hane/token birim testleri
  tests/Evora.Auth.IntegrationTests/ # Gerçek Evora SQL üzerinde auth ve hane akışları
  tools/Evora.Database/      # Hedefi sınırlı migration/inspection aracı
  scripts/                  # Güvenli yerel başlatma ve test ortamı
mobile/
  src/app/                  # Expo Router
  src/components/           # Türkçe başlangıç ekranı
  src/providers/            # React Query
  src/state/                # Zustand tercihleri
  src/theme/                # Light/dark palet
  src/i18n/                 # Tip güvenli Türkçe sözlük
  src/lib/                  # Axios altyapısı
  __tests__/
docs/
.github/workflows/ci.yml
```

Mimari: [docs/architecture.md](docs/architecture.md). Sürümler ve doğrulama sonuçları:
[docs/phase-0-report.md](docs/phase-0-report.md).

Güncel güvenlik değerlendirmesi: [Phase 0.5 raporu](docs/phase-0.5-security-review.md).
Gerçek SQL ve availability sonuçları: [Phase 1.5 kabulü](docs/PHASE_1_5_ACCEPTANCE.md).
Backend auth sözleşmesi: [Phase 2A](docs/AUTH_PHASE2A.md).
Mobil auth, gerçek API sonuçları, LAN ayarı ve bekleyen cihaz kabulü: [Phase 2B](docs/PHASE_2B_AUTH_MOBILE.md).
Auth navigasyon döngüsü düzeltmesi ve güncel Android kabul adımları: [Phase 2C](docs/PHASE_2C_AUTH_STABILIZATION.md).
Kayıt başarı deneyimi ve login hata/remount düzeltmeleri: [Phase 2C.1](docs/PHASE_2C_1_AUTH_BUGFIX.md).
Güncel Development LAN adresi, Expo ortam dosyası ve telefon erişim durumu: [Phase 2C.2](docs/PHASE_2C_2_API_CONNECTION.md).
Gerçek profil adı ve yerel saate göre karşılama: [Phase 2C.3](docs/PHASE_2C_3_DYNAMIC_GREETING.md).
Hane API sözleşmesi, rol matrisi, migration ve 99 backend testi: [Phase 3A](docs/PHASE_3A_HOUSEHOLD_BACKEND.md).
Mobil hane oluşturma, üye yönetimi, davet ve aktif hane seçimi: [Phase 3B](docs/PHASE_3B_HOUSEHOLD_MOBILE.md).
Eski çalışan API/DLL kilidi, hane loading ve çalışan retry düzeltmesi: [Phase 3B.1](docs/PHASE_3B_1_HOUSEHOLD_BUGFIX.md).
Login sonrası sabit navigator, restore koruması, güvenli development tanısı ve cihaz kabulü: [Phase 3B.2](docs/PHASE_3B_2_LOGIN_RELOAD_FIX.md).
Çok kullanıcılı kabul, sıcak davet düzeltmesi ve numaralı Android test planı: [Phase 3C](docs/PHASE_3C_MULTIUSER_ACCEPTANCE.md).

## Windows + VS Code gereksinimleri

- Node.js **24.22.0** ve npm (kurulumda 11.19.1 kullanıldı).
- .NET SDK **10.0.404**; kökte `global.json` bulunur. Kurulu 8/9 SDK yeterli değildir.
- Docker Desktop, WSL 2 backend ve Linux containers; SQL Server için x64 makine ve yeterli RAM.
- VS Code için C# Dev Kit, ESLint ve EditorConfig eklentileri önerilir.
- PowerShell `npm.ps1` engelleniyorsa `npm.cmd` / `npx.cmd` kullanın; sistem execution policy değişikliği gerekmez.

Bu çalışma sırasında .NET SDK yalnızca `.tools/dotnet/` altına kuruldu (gitignore).
Global SDK kurulu değilse aşağıdaki `dotnet` komutları yerine kökten
`& .\.tools\dotnet\dotnet.exe ...` kullanılabilir. SDK standart olarak kurulunca bu klasöre ihtiyaç yoktur.

## SQL Server (development)

Kök dizinde:

```powershell
if (-not (Test-Path .env)) { Copy-Item .env.example .env }
code .env
# MSSQL_SA_PASSWORD alanına benzersiz, güçlü yerel parola yazın.
docker compose config --quiet
docker compose up -d --wait sqlserver
docker compose ps
```

Compose adı `evora-dev`; port yalnızca `127.0.0.1:14333` üzerinde açılır. Başka proje containerlarına
dokunmaz. Developer edition ve kalıcı named volume kullanır. Healthcheck `sqlcmd SELECT 1` çalıştırır.
`docker compose stop sqlserver` veriyi korur. Volume silmek veriyi siler; bu işlem otomatik yapılmaz.
`.env` Compose tarafından okunur; ASP.NET bunu kendiliğinden yüklemez.

Auth bağlantısı **Database=Evora** kullanır. `master` yalnız önceki bağlantı smoke testi içindi;
auth migration'ını master'a uygulamayın. InitialAuth ve HouseholdManagement migration'ları yerel Evora'ya uygulandı.

## Backend

Windows'ta aynı Debug API açıkken yeniden derlemek DLL kilidi hatası verir. Önce API terminalinde
Ctrl+C kullanın veya kökten `powershell -NoProfile -ExecutionPolicy Bypass -File backend/scripts/Stop-Development.ps1`
çalıştırın. Bu yardımcı yalnız bu dizinin EVORA Debug API'sini hedefler. Başlatma script'leri ikinci
API'yi otomatik durdurmaz; açık PID'yi bildirerek yeniden başlatmayı engeller.

Kök dizinde ignore edilen `.env` içinde yerel SQL parolası bulunmalıdır. **Normal `dotnet run`
için bir kez Development User Secrets hazırlayın**; ASP.NET `.env` dosyasını kendiliğinden okumaz:

```powershell
powershell -NoProfile -ExecutionPolicy Bypass -File backend/scripts/Initialize-DevelopmentSecrets.ps1
# Bu bilgisayarda .NET 10 SDK proje içindedir; yalnız mevcut terminalde:
$env:DOTNET_ROOT = (Resolve-Path .tools/dotnet).Path
$env:PATH = "$env:DOTNET_ROOT;$env:PATH"
dotnet run --project backend/src/Evora.API
```

Global .NET 10 SDK zaten PATH'teyse iki SDK ortam satırı gerekmez. Bu makinede global SDK'lar 8/9'dur;
bu, auth hatasından ayrı bir SDK seçim konusudur. Global kurulum/sistem PATH'i değiştirilmedi.
Backend dizininden `dotnet run --project src/Evora.API`, API dizininden `dotnet run --project .`
aynı User Secrets deposunu kullanır. Varsayılan launch profile Development seçer.

Initializer mevcut gitignore kontrollü `.env` yaklaşımını kullanır. Eksik signing/reset anahtarları
CSPRNG ile ayrı 64 bayt olarak üretilir; mevcut dolu anahtarlar değiştirilmez. JWT/SQL ayarları
**JSON stdin** üzerinden resmi Secret Manager CLI'ya aktarılır; secret argümanlara, terminale veya
repoya yazılmaz. UserSecretsId gizli değildir; değerler kaynak ağaç dışında, çalıştıran Windows
kullanıcısının deposundadır. User Secrets Development içindir; şifreli production kasası değildir.
SQL bağlantısı SqlConnectionStringBuilder ile yalnız yerel 127.0.0.1:14333 / Evora için oluşturulur.

Gerçek key adları `Auth:Issuer`, `Auth:Audience`, `Auth:SigningKey`;
environment karşılıkları `Auth__Issuer`, `Auth__Audience`, `Auth__SigningKey`'dir.
`Auth:DevelopmentResetKey` ayrı development anahtarıdır. SQL key'i `ConnectionStrings:Evora`
(`ConnectionStrings__Evora`); policy anahtarları/limitleri `AuthOptions` içinde aynen korunur.

`.env` değişince initializer'ı yeniden çalıştırın; normal run dosyayı canlı okumaz. Environment ve CLI
değerleri User Secrets'tan önceliklidir; hatalı process override'ını kaynak dosyayı değiştirmek düzeltmez.
Başka Windows kullanıcısı kendi deposunu ayrıca hazırlamalıdır. SQL Compose `.env` okumaya devam eder.
Standart kaynak önceliği ve Development User Secrets davranışı:
[Microsoft .NET 10 configuration](https://learn.microsoft.com/en-us/aspnet/core/fundamentals/configuration/?view=aspnetcore-10.0),
[Secret Manager](https://learn.microsoft.com/en-us/aspnet/core/security/app-secrets?view=aspnetcore-10.0).
Eski `backend/scripts/Start-Development.ps1 -InitializeAuthKeys` alternatifi de çalışır; o yol `.env`
değerlerini yalnız kendi process ağacına yüklüyordu. Önceki hata bu ağacın dışındaki normal run yolundaydı.

**25 Kasım 2026 kontrolü:** Yerel issuer/audience mevcuttu ve signing/reset key geçerli Base64,
64'er bayttı; process Auth değişkenleri yoktu. Sorun key/policy değil, yükleme yoluydu. Auth process
değişkenleri kaldırılarak kök/backend/API dizinlerinden normal run doğrulandı; üçünde de health/live/ready
200. Production eksik auth, Development bozuk Base64 ve geçersiz policy başlangıçta reddedildi.
AuthOptions, ServiceRegistration, Program ve doğrulama kuralları değiştirilmedi.

Release build: **0 hata / 0 uyarı**; backend: **52/52**. User Secrets ile başlatılmış API'de gerçek
SQL üzerinde **16/16** auth kontrolü (register201, yanlış parola401, login200, me200, logout204 ve
iptal dahil) geçti; yalnız bu çalışmanın UUID kapsamlı test hesabı temizlendi. Mevcut geçerli signing
key gereksiz yere rotate edilmedi; gerçek kullanıcı verisi silinmedi. Production User Secrets okumaz;
zorunlu değerler güvenli deployment ortamından sağlanmalıdır. Fail-fast/HTTPS/SMTP blokajları korunur.

- `http://localhost:5080/health` — servis canlılığı (JSON).
- `http://localhost:5080/health/live` — SQL'den bağımsız canlılık.
- `http://localhost:5080/health/ready` — SQL bağlantısı: 200 / 503.
- `http://localhost:5080/swagger` — yalnızca Development.
- `http://localhost:5080/openapi/v1.json` — yalnızca Development.

API başlangıcında otomatik migration/EnsureCreated çalışmaz. Dev reset inbox kullanımı ve migration
komutları [auth belgesinde](docs/AUTH_PHASE2A.md) bulunur. Production reset/e-posta teslimi yapılandırılmadığı
için password recovery bu ortamda 503 döndürür; production deployment yapılmadı.

## Mobil ve fiziksel Android cihaz

```powershell
cd mobile
npm.cmd ci
npm.cmd start -- --lan
```

1. Android cihaza SDK 58 ile uyumlu Expo Go kurun/güncelleyin.
2. Telefon ve Windows bilgisayarı aynı Wi-Fi ağına bağlayın; VPN veya istemci izolasyonu bağlantıyı engelleyebilir.
3. Windows Güvenlik Duvarı'nda Node/Metro erişimini yalnızca özel ağınız için açın (genellikle TCP 8081).
4. Terminaldeki QR kodunu Expo Go ile tarayın; EVORA Türkçe başlangıç ekranını doğrulayın.
5. Telefonun açık/koyu temasını değiştirin; ekran ve status bar görünümünü kontrol edin.
6. Expo Go sürümü SDK ile uyuşmuyorsa Android için uyumlu sürümü [expo.dev/go](https://expo.dev/go) üzerinden seçin.
   Yeni native modül eklenirse development build ihtiyacı ayrıca değerlendirilmelidir.

`npm.cmd run android` emülatör/ADB kullanımına yöneliktir; fiziksel Expo Go testi için QR yeterlidir.
Auth işlemleri gerçek API'ye gider. Fiziksel Android için `mobile/.env` içindeki public `EXPO_PUBLIC_API_URL` değerini bilgisayarın özel LAN IP'siyle ayarlayın. Backend bind, AllowedHosts, özel ağ firewall ve HTTPS gereksinimleri için [Phase 2B bağlantı adımlarını](docs/PHASE_2B_AUTH_MOBILE.md#windows-pc-ve-android-lan-bağlantısı) izleyin. Telefonda localhost bilgisayarı ifade etmez. `EXPO_PUBLIC_*` içine secret yazmayın; release HTTP adresini reddeder.

## Kontroller

Kök dizinde:

```powershell
dotnet restore backend/Evora.slnx --locked-mode
dotnet build backend/Evora.slnx --no-restore -c Release
powershell -NoProfile -ExecutionPolicy Bypass -File backend/scripts/Test-Authentication.ps1
```

`dotnet test` Microsoft.Testing.Platform modunu kullanır; `--solution` gereklidir. Auth entegrasyon
testleri gerçek SQL ve uygulanmış InitialAuth + HouseholdManagement + ShoppingLists ister; bağlantı yokken sessizce skip veya fake geçiş yapılmaz.

```powershell
cd mobile
npm.cmd ci
npm.cmd run typecheck
npm.cmd run lint
npm.cmd test -- --ci --coverage
npx.cmd expo install --check
npx.cmd expo-doctor
npx.cmd expo export --platform android
npm.cmd audit
```

CI backend için geçici maskeli credential üretir, yalnız EVORA Compose SQL'ini başlatır, migration
uygular ve gerçek SQL testlerini çalıştırır. Mobil CI korunur. Workflow çalıştırılmadıkça
GitHub sonucu doğrulanmış sayılmaz. Repo, hesap veya dış kaynak oluşturulmadı.

Paket sürümleri lock dosyalarında sabitlenir. Güncellemelerde Expo uyumluluğu korunmalı;
`npm audit fix --force` ile SDK veya React Native sürümü körlemesine değiştirilmemelidir.

Phase 4A alışveriş backend sözleşmesi, concurrency ve SQL doğrulamaları: [Shopping Backend](docs/PHASE_4A_SHOPPING_BACKEND.md). Mobil alışveriş ekranları bu aşamada DEMO olarak korunur.

Phase 4B gerçek mobil alışveriş entegrasyonu, cache/concurrency sözleşmesi ve Android kabul planı: [Shopping Mobile](docs/PHASE_4B_SHOPPING_MOBILE.md).

Phase 4B.1 auth liveness, tanı ve P0 kabul sınırları: [Authentication Stability](docs/PHASE_4B_1_AUTH_STABILITY.md). Kritik yerel kontrol: `cd mobile` ardından `npm.cmd run test:auth-regression`.

Phase 4C odak/AppState duyarlı alışveriş senkronizasyonu, ölçümler ve iki cihaz kabul planı: [Shopping Sync](docs/PHASE_4C_SHOPPING_SYNC.md).

Phase 4D iki cihaz kabul formu, 15 dakikalık LAN ölçümü ve release sınırları: [Android Acceptance](docs/PHASE_4D_ANDROID_ACCEPTANCE.md).
