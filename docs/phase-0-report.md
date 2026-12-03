# EVORA Phase 0 teslim raporu

Tarih: **18 Kasım 2026**, Windows / PowerShell. Çalışma dizini başlangıçta boştu; mevcut kullanıcı
dosyası silinmedi veya üzerine yazılmadı. Başlangıçta AGENTS.md yoktu. Expo şablonuyla gelen
`mobile/AGENTS.md` okundu ve sonraki mobil işlemlerde uygulandı. Şablonun oluşturduğu iç git deposu
`.artifacts/expo-template-git` içine arşivlendi; kökte yerel git deposu başlatıldı. Commit/push yapılmadı.

## Kurulan sürümler

| Teknoloji | Kesin sürüm |
| --- | --- |
| Node.js / npm (önceden kurulu) | 24.22.0 / 11.19.1 |
| Expo / Expo Router | 58.0.26 / 58.0.32 |
| React / React DOM / React Native | 19.3.0 / 19.3.0 / 0.88.1 |
| TypeScript | 6.0.3 |
| Zustand / TanStack React Query | 5.1.0 / 5.108.0 |
| Axios | 1.21.1 |
| React Hook Form / Zod / resolvers | 7.92.0 / 4.6.7 / 7.0.7 |
| Jest / jest-expo / React Native Testing Library | 30.5.2 / 58.0.15 / 14.1.0 |
| ESLint / typescript-eslint / React Hooks plugin | 10.15.0 / 8.73.0 / 7.1.1 |
| .NET SDK / ASP.NET Core | 10.0.404 / 10.0.15 LTS |
| EF Core SQL Server / Design | 10.0.15 / 10.0.15 |
| Microsoft.AspNetCore.OpenApi / Mvc.Testing | 10.0.15 / 10.0.15 |
| Swagger UI | 11.0.1 |
| xunit.v3 / VS adapter / Microsoft.NET.Test.Sdk | 4.0.3 / 4.0.1 / 18.12.0 |
| Microsoft.Testing.Platform (transitif) | 2.5.2 |
| SQL Server image (yapılandırıldı, çalıştırılmadı) | 2022-CU28-ubuntu-22.04 Developer |
| CI checkout / setup-node / setup-dotnet | 7.0.1 / 7.1.0 / 6.1.0 |

Tüm mobil yardımcı paketler [mobile-versions.md](mobile-versions.md) içinde; backend transitif sürümler
her projede `packages.lock.json` içinde. Sürüm gerekçeleri ve resmi kaynaklar
[version-decisions.md](version-decisions.md) içinde.

## Teslim edilen yapı

- `backend/src`: Domain, Application, Infrastructure, API; `backend/tests/Evora.API.Tests`.
- Domain dış bağımlılık içermez. EF Core ve bağlantı ayrıntıları Infrastructure içindedir.
- `/health`, `/health/live`, `/health/ready`; Development ile sınırlı OpenAPI/Swagger.
- `mobile/src/app`: Router; providers, Zustand tercihleri, light/dark tema, Türkçe sözlük,
  Axios yardımcı istemcisi ve yalnızca başlangıç ekranı. Backend çağrısı ve işlevsel domain ekranı yoktur.
- RHF/Zod/resolver hazırdır; bu aşamada yapay bir domain formu eklenmedi.
- Development Compose, healthcheck, kalıcı volume, localhost portu; iki `.env.example`.
- EditorConfig, gitignore, Windows/fiziksel Android yönergeleri, mimari belgesi ve örnek GitHub Actions CI.

## Çalıştırılan komutlar ve sonuçlar

SDK standart PATH yerine proje içindeki `.tools/dotnet/dotnet.exe` ile çalıştırıldı.
Komutlarda aşağıda okunabilirlik için `dotnet` yazılmıştır.

| Komut / kontrol | Son sonuç |
| --- | --- |
| Dizin, AGENTS, git, Node/.NET/Docker envanteri | Dizin boş; Node 24.22.0, .NET 8/9 vardı; Docker yoktu |
| Resmi Expo şablonu `create-expo-app ... --template blank-typescript --no-install` | Başarılı |
| `expo install` ile Router, native ve uygulama/test paketleri | Başarılı; sürüm çatışmaları giderildi |
| Resmi dotnet-install, SDK 10.0.404 → `.tools/dotnet` | Başarılı; global SDK değiştirilmedi |
| `dotnet new sln` ve `dotnet sln ... add` | 5 projeli çözüm oluşturuldu |
| `dotnet restore backend/Evora.slnx --locked-mode` | Başarılı |
| `dotnet build backend/Evora.slnx --no-restore -c Release` | Başarılı, **0 uyarı / 0 hata** |
| `dotnet test --solution backend/Evora.slnx --no-build -c Release` | **5 başarılı / 0 başarısız / 0 atlanan** |
| `npm run typecheck` | Başarılı |
| `npm run lint` (`expo lint`, özel ESLint 10 flat config) | Başarılı, **0 uyarı / 0 hata** |
| `npm test -- --ci --coverage` | **1 suite, 2 başarılı / 0 başarısız** |
| `expo install --check` | Dependencies are up to date |
| `expo-doctor` | **20/20 kontrol başarılı** |
| `expo export --platform android` | Başarılı, 1178 modül, yaklaşık 2.6 MB Hermes bundle |
| `npm audit fix` | Yalnız semver uyumlu düzeltmeler denendi; açıkların tamamını çözmedi |
| Son `npm audit --json` | Exit 1: **79 etkilenen paket: 73 high, 6 moderate, 0 critical** |
| Git ignore denetimi | `.env`, SDK, node_modules, dist ve geçici raporlar hariç; `.env.example` dosyaları dahil |
| Docker Compose / gerçek SQL Server smoke testi | Çalıştırılamadı: Docker CLI kurulu değil |
| Fiziksel Android açılışı / APK-native build | Çalıştırılmadı; cihaz/emülatör doğrulaması yapılmadı |
| GitHub Actions uzak çalıştırması | Yapılmadı; dış repo/kaynak oluşturulmadı |

Mobil kapsam ölçümü: statement %83.87, line %86.95, branch %44.44. Bu bir başlangıç ölçümüdür;
route/native cihaz davranışını ve gerçek ağ bağlantısını kapsamaz. Domain kodu henüz yoktur.

Backend testleri veritabanından bağımsız canlılığı, probe başarılı/başarısız olduğunda readiness HTTP
kodlarını ve Development/Production OpenAPI + Swagger erişimini doğrular. SQL probe test doubles
kullanır; gerçek SQL Server entegrasyonu test edilmiş sayılmaz.

İlk denemelerde çözülen sorunlar:

- PowerShell `npm.ps1` kısıtı → `npm.cmd` / `npx.cmd`.
- npm/NuGet ağ ve kullanıcı yapılandırması sandbox engelleri → izinli tekrar çalıştırmalar başarılı.
- Eski VSTest komutu → .NET 10 Microsoft.Testing.Platform modu ve `--solution`.
- Windows Event Log erişim engeli → izinli test tekrarında geçti; API console logging'e açıkça
  yapılandırıldı, sonraki sandbox build/test de geçti.
- React DOM peer çatışması → React ile 19.3.0 eşlendi.
- Jest globals tipleri, async render, safe-area mock export'u ve test temizliği act uyarısı düzeltildi.
- ESLint major geçişindeki eski npm çözümü → yalnız yeni üretilmiş node_modules/lock `.artifacts`
  altında arşivlendi, peer kontrolleri zorlanmadan temiz kurulum başarılı oldu.
- Hermes çalıştırması sandbox tarafından engellendi → izinli Android export başarılı oldu.
- Export sırasında NO_COLOR/FORCE_COLOR ortam uyarısı vardı; bundle üretimini engellemedi.

## Güvenlik bulguları ve sınırlar

Son audit sayısı **79 farklı güvenlik açığı** anlamına gelmez; üç kök advisory'nin bağımlılık zinciri
boyunca etkilediği paket kayıtlarının sayısıdır:

- [glob cancellation traversal](https://github.com/advisories/GHSA-3g3m-2fjr-6pw4)
- [minimatch globparts amplification](https://github.com/advisories/GHSA-g3hv-75wg-m249)
- [picomatch ReDoS](https://github.com/advisories/GHSA-fc5q-39xc-vjpf)

Bulgular Expo/Metro/Jest ve araç bağımlılıklarına yayılır; uygulama runtime'ında erişilebilirlik
ayrıca değerlendirilmelidir. Tarama çıktısı gizlenmedi; `--force`, major override veya uyumsuz SDK
downgrade uygulanmadı. Resmi npm sorgusunda picomatch latest 4.0.7, advisory aralığı ise <=4.0.7 idi;
bu nedenle tüm bulguları desteklenen uyumlu sürümlerle kapattığımız iddia edilemez.
Yerel ham rapor `.artifacts/npm-audit-final.json` altındadır; kaynak kontrolüne dahil değildir.
Upstream transitif `glob`/`inflight` gibi paketlerde deprecated uyarıları da sürmektedir.

Gerçek parola/token repoya yazılmadı. Docker image çalıştırılmadığı için healthcheck binary yolu,
SQL hazır olma durumu ve image runtime'ı bu makinede doğrulanmadı. SA + trust-server-certificate
yalnız development içindir. `.env` otomatik ASP.NET configuration sağlayıcısı değildir.

## Başlatma

Kökten backend: `dotnet run --project backend/src/Evora.API`.
Global SDK yoksa: `& .\.tools\dotnet\dotnet.exe run --project backend/src/Evora.API`.

Mobil: `cd mobile`, `npm.cmd ci`, `npm.cmd start -- --lan`.
SQL: yerel `.env` doldurulduktan sonra kökten `docker compose up -d --wait sqlserver`.
Parolayı geçmişe yazmadan backend environment değişkeni ayarlama ve QR cihaz testi adımları [README](../README.md) içindedir.

## Phase 1 kararı: NO-GO

Phase 0 kaynak altyapısı ve otomatik kontroller hazırdır. Phase 1'e geçiş için şu kapanışlar gerekir:

1. Docker Desktop kurulu x64 ortamda `docker compose config --quiet`, `up --wait`, healthcheck ve
   backend `/health/ready` 200 kontrolü; SQL durdurulduğunda 503 kontrolü.
2. Fiziksel Android'de QR ile soğuk açılış ve sistem light/dark geçişinin gözlemlenmesi.
3. 73 high / 6 moderate bağımlılık bulgusunun uyumlu upstream güncellemelerle çözülmesi veya
   erişilebilirlik analiziyle gerekçeli, kayıtlı risk kararı alınması.
4. Repo daha sonra yetkili kişi tarafından GitHub'a taşındığında örnek CI'ın gerçek runner'da doğrulanması.

Bu rapor üretime hazır olunduğu anlamına gelmez. Phase 1 işlevleri uygulanmadı.
