# Windows Docker Desktop — manuel kurulum ve doğrulama

Phase 0.5'te Docker CLI bulunamadı. Kurulum yapılmadı, container başlatılmadı ve başka proje
containerlarına dokunulmadı. **Gerçek SQL Server/veritabanı entegrasyonu test edilmedi.**

## Statik Compose incelemesi

`docker-compose.yml` YAML ayrıştırması başarılı. Proje adı `evora-dev`; servis `sqlserver`.
Developer edition, sabit CU28 etiketi, kalıcı named volume, zorunlu yerel parola ve yalnız
`127.0.0.1:14333` bind'i geliştirme için uygundur. `$$MSSQL_SA_PASSWORD`, Compose interpolasyonunu
erteleyip container shell'inde çözülür. Healthcheck `SELECT 1`, `-b`, `-C` ve tools18 yolunu kullanır;
10 sn interval, 5 sn timeout, 40 sn başlangıç ve 12 tekrar tanımlıdır.

SA parolası container environment/inspect üzerinden Docker yetkililerince görülebilir; `.env` yerel
erişimi sınırlandırılmalı. `-C` sertifika doğrulamasını atlar; yalnız development içindir. CU etiketi
digest ile sabitlenmiş değildir. Image çekilmediği için binary/runtime, volume izinleri ve sağlık
durumu doğrulanmadı. Başlangıç ayarı üretim için en az yetkili DB kullanıcısı yerine geçmez.

## Manuel kurulum

1. [Resmi Windows kurulum sayfasındaki](https://docs.docker.com/desktop/setup/install/windows-install/)
   x64 Docker Desktop yükleyicisini kullanın. Desteklenen Windows sürümü, donanım sanallaştırması,
   WSL 2.1.5+ ve yeterli bellek koşullarını kontrol edin.
2. WSL yoksa yönetici oturumunda Microsoft yönergeleriyle kurun; gerekirse yeniden başlatın.
   Docker Desktop'ta WSL 2 backend ve **Linux containers** seçin. SQL Server Linux image'i x64 içindir.
3. Docker Desktop'ı açıp engine hazır olana kadar bekleyin. Yeni PowerShell oturumunda:

```powershell
wsl --version
docker version
docker compose version
docker info --format '{{.OSType}}'
# Beklenen son değer: linux
```

## EVORA'yı doğrulama

Kök dizinde `.env` zaten varsa üzerine yazmayın:

```powershell
if (-not (Test-Path .env)) { Copy-Item .env.example .env }
code .env
# MSSQL_SA_PASSWORD: güçlü, benzersiz yerel parola; repoya eklemeyin.
docker compose config --quiet
docker compose up -d --wait sqlserver
docker compose ps sqlserver
docker compose logs --tail 80 sqlserver
```

`config --quiet` çıktıda parolayı açmaz; düz `docker compose config` çıktısını paylaşmayın.
Sağlık `healthy` olmalı. [README](../README.md) içindeki Read-Host/SqlConnectionStringBuilder
adımlarıyla aynı parolayı `ConnectionStrings__Evora` değişkenine ayarlayıp backend'i başlatın.
`.env` ASP.NET tarafından otomatik okunmaz. Phase 0 bağlantı smoke testi `Database=master` kullanır;
uygulama şeması/migration henüz yoktur.

Ayrı terminalde:

```powershell
curl.exe -i http://localhost:5080/health/live
curl.exe -i http://localhost:5080/health/ready
# Her ikisi 200 beklenir.
docker compose stop sqlserver
curl.exe -i http://localhost:5080/health/live
curl.exe -i http://localhost:5080/health/ready
# Sırasıyla 200 ve 503 beklenir; readiness bağlantı timeout'unu bekleyebilir.
docker compose up -d --wait sqlserver
curl.exe -i http://localhost:5080/health/ready
# Yeniden 200 beklenir.
```

Yalnız EVORA servisi hedeflenir; genel `docker stop`, prune veya volume silme komutu kullanmayın.
Port doluysa `.env` içindeki MSSQL_PORT ile backend connection string portunu birlikte değiştirin.
SQL hazır görünmüyorsa parolayı/logları, Docker kaynaklarını ve x64/Linux seçimini kontrol edin;
healthcheck'i devre dışı bırakmayın. Sonuçlar çalıştıran kişi tarafından kaydedilmelidir.

Kaynak: [Microsoft SQL Server container rehberi](https://learn.microsoft.com/en-us/sql/linux/install-upgrade/quickstart-install-docker?view=sql-server-ver17).
