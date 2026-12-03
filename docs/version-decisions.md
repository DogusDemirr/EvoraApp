# Sürüm kararları — 18 Kasım 2026

Kurulumdan önce resmi kaynaklar ve paket kayıtları kontrol edildi. `latest` etiketi proje dosyalarına
yazılmadı; doğrudan sürümler ve transitif bağımlılıklar lock dosyalarıyla sabitlendi.

- [Expo SDK 58 resmi uyumluluk tablosu](https://docs.expo.dev/versions/v58.0.0/):
  React Native 0.88, React 19.3.0, minimum Node 22.13.x. Resmi blank-typescript şablonu
  Expo 58.0.26 / React Native 0.88.1 / React 19.3.0 verdi; Node 24.22.0 bu koşulu karşılar.
- [Expo Router manuel kurulum](https://docs.expo.dev/router/installation/):
  Router ve native bağımlılıklar `expo install` ile çözüldü. Router'ın dolaylı `react-dom` çözümü
  19.3.1 seçerek React 19.3.0 ile çatıştı; doğrudan React DOM 19.3.0 sabitlendi.
- [Expo Jest rehberi](https://docs.expo.dev/develop/unit-testing/): jest-expo preset'i kullanıldı.
  React Native Testing Library 14 async `render` API'si ve safe-area-context'in kendi mock'u kullanılıyor.
- [.NET resmi destek politikası](https://dotnet.microsoft.com/en-us/platform/support/policy/dotnet-core)
  ve [10.0 release metadata](https://raw.githubusercontent.com/dotnet/core/main/release-notes/10.0/releases.json):
  .NET 10 LTS, SDK 10.0.404, runtime/ASP.NET 10.0.15. Yereldeki 8/9 sürümleri yerine LTS hedeflendi.
  Download sayfasının bazı özetleri farklı patch gösterdiği için makine tarafından okunabilen release metadata esas alındı.
- [EF Core platform tablosu](https://learn.microsoft.com/en-us/ef/core/miscellaneous/platforms):
  EF Core 10 → .NET 10. SQL Server ve Design paketleri NuGet üzerinden 10.0.15 olarak doğrulandı.
  EF Core 11 yerine LTS hedefiyle eşleşen 10 kullanıldı.
- [xUnit MTP rehberi](https://xunit.net/docs/getting-started/v3/microsoft-testing-platform) ve
  [.NET test runner belgesi](https://learn.microsoft.com/en-us/dotnet/core/testing/unit-testing-with-dotnet-test):
  xunit.v3 4.0.3, MTP v2 kullanır. `global.json` içinde Microsoft.Testing.Platform seçildi;
  eski VSTest komutu yerine `dotnet test --solution ...` kullanılıyor.
- [SQL Server container belgeleri](https://learn.microsoft.com/en-us/sql/linux/install-upgrade/quickstart-install-docker?view=sql-server-ver17):
  Development için desteklenen SQL Server 2022 Developer seçildi. CU28 Ubuntu 22.04 etiketi
  [Microsoft Container Registry](https://mcr.microsoft.com/v2/mssql/server/tags/list) üzerinde doğrulandı.
  Linux x64 image, kalıcı volume ve tools18/sqlcmd healthcheck kullanılıyor; image çalıştırılarak doğrulanamadı.
- Expo'nun hazır `eslint-config-expo` 58.0.4 paketi, React plugin peer aralığı nedeniyle ESLint 9 ile
  sınırlıydı; 9.39.5 kurulumda destek dışı uyarısı verdi. Hazır config yerine ESLint **10.15.0**,
  `@eslint/js` **10.0.1**, `typescript-eslint` **8.73.0**, `eslint-plugin-react-hooks` **7.1.1** ile
  açık flat config kullanıldı. Resmi npm manifestleri ESLint 10 ve TypeScript 6.0 uyumunu doğruladı.
  TypeScript recommended kuralları ve Hooks kuralları çalışır; domain'e özgü lint politikası henüz yoktur.
- GitHub Actions sürümleri resmi `actions` repository release API'larından doğrulandı:
  checkout 7.0.1, setup-node 7.1.0, setup-dotnet 6.1.0. Workflow örnektir; dış repo oluşturulmadı.

Tüm mobil sürümler: [mobile-versions.md](mobile-versions.md). Backend sürümleri proje dosyalarında
ve her projenin `packages.lock.json` dosyasında yer alır. SDK `.tools` altında yerel kuruldu;
bu dizin source control dışında tutulur.
