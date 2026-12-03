# EVORA Phase 1.5 — Android kabulü ve SQL Server doğrulaması

**18 Kasım 2026 · Europe/Istanbul · Phase 2 kararı: NO-GO.**
SQL/HTTP doğrulaması başarılı; fiziksel Android kabulü ve güvenlik risklerinin kapanışı bekliyor.
Bu belge otomatik kanıtları ve kullanıcı tarafından yapılacak manuel kontrolleri ayrı tutar.

## 1. Kapsam, dosyalar ve kaynakların korunması

Önce git durumu, proje dosyaları, `mobile/AGENTS.md`, Compose, API health ve mobil paket/config
dosyaları incelendi. Başlangıçtaki proje dosyaları untracked idi; reset, commit veya push yapılmadı.
Ürün kodu, paket sürümleri, migration ve Compose değiştirilmedi. Yeni ürün özelliği, authentication,
ödeme veya gerçek alışveriş/görev API entegrasyonu yoktur.

Başlangıçta `.env` yoktu. Önce gitignore doğrulandı; sonra kriptografik rastgele, yalnız development
için bir parola oluşturularak yerel `.env` dosyasına yazıldı. Parola araç çıktısına, kaynak dosyasına
veya bu belgeye konulmadı. `.env` paylaşılmamalı; gitignore, dosyayı diğer yedek/senkronizasyon
hizmetlerinden korumaz. Dosya gerektiğinde sadece yerel editörde açılmalıdır.

PayAhead'in **`payahead-phase1_sql-data`** volume'u önceden vardı; durdurulmadı, silinmedi veya
bağlanılmadı. Docker envanterinde başlangıçta container yoktu. Kontrollerde başka servisin durdurulması,
prune veya volume silme işlemi yapılmadı. Port çakışması görülmedi; EVORA portu değiştirilmedi.

## 2. Tamamlanan otomatik kontroller

| Kontrol | Gözlenen sonuç |
| --- | --- |
| `docker info` | Başarılı; client/server **29.9.1**, `desktop-linux`, Linux/x86_64, WSL 2 |
| `docker compose version` | **v5.6.0** |
| Docker Desktop | Kullanıcıya özel kurulum erişilebilir; kurulum yapılmadı |
| `docker compose config --quiet` | Başarılı; resolved secret içeren config çıktısı alınmadı |
| `docker compose up -d --wait --wait-timeout 180 sqlserver` | Başarılı; yalnız `evora-dev` projesi |
| Container | **`evora-dev-sqlserver-1`**, running / **healthy** |
| Image | `mcr.microsoft.com/mssql/server:2022-CU28-ubuntu-22.04` |
| SQL Server'ın sorgulanan ProductVersion değeri | **16.0.4325.4** |
| Host portu | **127.0.0.1:14333 → container 1433** |
| EVORA volume / network | **`evora-dev_sqlserver-data`** / **`evora-dev_default`** |
| Container içinde bağımsız `sqlcmd SELECT 1` | **1**, başarılı; healthcheck sonucundan ayrı çalıştırıldı |
| Windows → TCP → SQL Server, Microsoft.Data.SqlClient `SELECT 1` | **1**, başarılı |
| EF migration metadata | Tanımlı **0**, uygulanmış **0**, bekleyen **0** |
| Kontrol edilen database | **master**, yalnız bağlantı smoke testi; kullanıcı tablosu sayısı **0** |
| Backend Release build | Başarılı; **0 hata / 0 uyarı** |
| Mevcut backend testleri | **5/5 başarılı**, 0 başarısız / atlanan |
| Mobil TypeScript / lint | Başarılı; 0 hata / uyarı |
| Mevcut mobil testler | **50/50 başarılı**, 4 suite, 0 başarısız |
| Expo Doctor | **20/20 başarılı** |
| `expo install --check` | Dependencies are up to date |

Docker erişimi sandbox dışındaki izinli süreçte sağlandı; sınırlı süreçte CLI görünmemesi kurulu
olmadığı anlamına gelmedi. İlk envanter format şablonunda Windows quoting sorunu oldu; JSON formatıyla
yeniden kontrol edildi. Bu okuma hatası herhangi bir container'ı değiştirmedi.

### Gerçek backend HTTP + SQL testi

Kabul için backend, yerel **127.0.0.1:5080** üzerinde kendi süreciyle başlatıldı.
Connection string yalnız süreç environment'ına geçirildi; argüman veya log olarak yazılmadı.

| Durum | `/health` | `/health/live` | `/health/ready` |
| --- | --- | --- | --- |
| SQL Server açık ve erişilebilir | **200** | **200** | **200** |
| Yalnız EVORA SQL durduruldu | — | **200** | **503** |
| EVORA SQL yeniden başlatılıp healthy oldu | — | — | **200** |

Development `/openapi/v1.json` ve `/swagger/index.html` de **200** döndü.
SQL kesintisinde readiness yaklaşık 5 saniyelik bağlantı timeout'u sonrasında 503 verdi.
Canlılık, SQL kesintisinde bağımsız çalıştı. Sonrasında SQL yeniden healthy yapıldı.

**Test sonunda:** kabul için açılan API süreci kapatıldı; 5080 boş. EVORA SQL Server healthy olarak
çalışır bırakıldı. Metro bu oturumda başlatılmadı; fiziksel cihaz QR testi yapılmadı.
SQL/HTTP kanıtının tamamlanma zamanı **18 Kasım 2026 15:42 (Europe/Istanbul)**.

Kabul aracı mevcut Infrastructure/SqlClient bağımlılıklarını kullandı; geçici kaynak/derleme ve
parolasız sonuç dosyaları `.artifacts/phase-1.5/` altındadır. `sql-and-http-results.json`, bağımsız
query sonucu ve maskelenmiş API log'u yerel kanıtlardır; gitignore kapsamındadır.
Build/test loglarında gerçek parola bulunmadı. Çalışma logundaki boş EF model configuration uyarısı
mevcut Phase 0 modelinin boş olmasındandır; SQL durdurulduğundaki Unhealthy kaydı negatif testin
beklenen sonucudur.

### Migration ve doğrulama sınırı

Kaynakta migration veya model snapshot yok. EF Core metadata kontrolü de bunu doğruladı.
`Migrate`, `EnsureCreated`, `CREATE DATABASE` veya yeni domain tablosu oluşturulmadı.
Bu aşamada **gerçek SQL bağlantısı ve backend readiness entegrasyonu test edildi**;
hane/alışveriş/görev repository'leri, uygulama veritabanı şeması ve mobil→API entegrasyonu test edilmiş
sayılmaz. Bunlar henüz uygulanmamıştır. `master`, yalnız development smoke testi içindir.

## 3. Expo Go uygunluğu ve Android test komutu

Paket/config incelemesi ve Expo Doctor düzeyinde mevcut demo **Expo Go ile uyumludur**:
SDK **58.0.26**, React Native **0.88.1**, React **19.3.0**. Kullanılan Router, screens, safe-area,
status bar ve diğer Expo temelleri dışında özel native modül yok; yeni native paket eklenmedi.
Telefondaki Expo Go'nun gerçek sürümü ve açılışı henüz doğrulanmadı.

Mevcut ekran kabulü için development build zorunlu değildir. SDK 58'i destekleyen Android Expo Go
kullanılmalı: [resmi SDK 58 Android sayfası](https://expo.dev/go?sdkVersion=58&platform=android&device=true).
Go'da bulunmayan native modül eklendiğinde veya uygulamaya özel native yapılandırma/izin/launcher
davranışı inceleneceğinde `expo-dev-client` içeren development build gerekir. Bunun için yerel Android
toolchain gerekir; bu aşamada dev-client kurulmadı, APK üretilmedi ve cloud hesabı/build açılmadı.
Expo Go, uygulamaya özel native binary kabulünün yerine geçmez.

### QR ile adım adım başlatma

1. Telefonu ve bilgisayarı aynı güvenilir Wi-Fi ağına bağlayın. Misafir ağ/client isolation varsa
   normal ev ağına veya güvenilir hotspot'a geçin.
2. Yeni PowerShell terminalinde proje içinden:

```powershell
cd mobile
npm.cmd ci
npm.cmd start -- --go --lan --port 8081
```

3. Terminalde Expo Go hedefinin seçili olduğunu ve `exp://<bilgisayar-LAN-IP>:8081` URL'sini görün.
   QR kodu Expo Go'nun Android tarayıcısıyla okutun. QR bu komut çalıştırıldığında üretilir;
   bu kabul oturumunda telefondan okutulmadı.
4. Windows güvenlik duvarında Node/Metro'ya yalnız özel ağınız için erişim verin; güvenlik duvarını
   tamamen kapatmayın. Gerekli geliştirme portu 8081'dir.
5. EVORA açılınca DEMO işaretini doğrulayın ve aşağıdaki kabul listesini uygulayın.
   Mobil DEMO için Docker veya backend'in açık olması gerekmez.
6. Metro'yu bitirdiğinizde aynı terminalde **Ctrl+C** kullanın.

### Bağlantı sorunlarını giderme sırası

- “Project incompatible”: telefonun Expo Go SDK desteğini kontrol edin; SDK 58 uyumlu sürümü seçin.
  Sorunu çözmek için projeyi farklı SDK'ya yükseltmeyin/düşürmeyin.
- Bağlantı timeout'u: telefon/bilgisayar aynı ağda mı, VPN açık mı, AP/client isolation var mı ve
  güvenlik duvarı özel ağ izni var mı kontrol edin. `ipconfig` ile doğru Wi-Fi IPv4 adresini bulun;
  telefon için `localhost` bilgisayarı ifade etmez.
- Eski bundle/cache: Metro'yu Ctrl+C ile kapatıp
  `npm.cmd start -- --go --lan --port 8081 --clear` çalıştırın ve yeni QR'ı okutun.
- 8081 doluysa sahibini inceleyin; başka projeyi durdurmayın. Boş olduğu doğrulanan farklı portla,
  örneğin `--port 8082`, EVORA'yı başlatıp yeni QR'ı kullanın.
- Wi-Fi engeli sürerse güvenilir hotspot kullanın. Android platform-tools mevcutsa, USB debugging
  yetkisini cihazda onayladıktan sonra `adb devices`, `adb reverse tcp:8081 tcp:8081` ve
  `npm.cmd start -- --go --localhost --port 8081` alternatifini deneyebilirsiniz. Bu USB testi yapılmadı.
- Bilinen Node araç zinciri riskleri nedeniyle burada public tunnel açılmadı veya önerilmedi.

## 4. Kullanıcının yapacağı fiziksel cihaz kabulü

**Tamamlanan manuel cihaz kontrolü: 0. Aşağıdaki 22 kontrolün tamamı BEKLİYOR.**
RNTL/Expo Doctor/Hermes sonucu, gerçek cihaz görsel veya TalkBack kabulü değildir.

Test kaydı:

| Bilgi | Kullanıcı dolduracak |
| --- | --- |
| Telefon modeli / Android sürümü | — |
| Expo Go sürümü / SDK 58 desteği | — |
| Ekran boyutu / yazı ve görüntü ölçeği | — |
| Test tarihi / test eden | — |
| Sonuç / varsa DEMO ekran görüntüsü | — |

| ID | Manuel kontrol ve beklenen davranış | Durum |
| --- | --- | --- |
| M01 | **Onboarding:** başlık, üç değer önerisi ve DEMO sınırı anlaşılır; Demoyu keşfet hane kurulumuna gider. | BEKLİYOR |
| M02 | **Giriş:** hatalı e-posta/kısa şifre hata verir; örnek `.test` e-posta ile doğrulama hane önizlemesine gider; gerçek oturum iddiası yok. | BEKLİYOR |
| M03 | **Kayıt:** ad/e-posta/şifre tekrarı doğrulanır; uyuşmazlık anlaşılır; meşgul butona tekrar basılamaz. Gerçek kişisel bilgi kullanmayın. | BEKLİYOR |
| M04 | **Hane oluşturma:** en az iki karakterli adla tek kişilik hane açılır; davet zorunlu değildir. | BEKLİYOR |
| M05 | **Davetle katılma:** yanlış kod hata verir; yalnız EVORA-DEMO örnek kodu üç üyeli demo görünümünü açar. | BEKLİYOR |
| M06 | **Bugün:** örnek gün, sayaçlar, görev adı/sorumlu/tarih/durum anlaşılır; dört alt sekme çalışır. | BEKLİYOR |
| M07 | **Alışveriş listeleri:** yeni liste modalı doğrulama yapar; eklenen liste yalnız demo olarak görünür. | BEKLİYOR |
| M08 | **Liste detayı:** ürün adı girip Ekle'ye basmak yeterlidir; miktar isteğe bağlı, işaretleme durumu görünür. | BEKLİYOR |
| M09 | **Görevler:** tümü/yapılacak/tamamlandı filtreleri tutarlı; durum yalnız renkle anlatılmaz. | BEKLİYOR |
| M10 | **Görev düzenleme:** sorumlu/tarih/durum değiştirilebilir; 2026-02-30 gibi geçersiz tarih reddedilir; yalnız oturum mesajı gösterilir. | BEKLİYOR |
| M11 | **Hane ve üyeler:** kurucu/üye etiketleri okunur; örnek davet gerçek link/mesaj göndermez. | BEKLİYOR |
| M12 | **Bildirim ayarları:** anahtarlar demo olarak açıklanır; sistem izni veya gerçek bildirim oluşturulmaz. | BEKLİYOR |
| M13 | **Ayarlar / temalar:** açık, koyu ve sistem seçimi; sistem modunda Android tema değişimi, status bar, kart ve alan kontrastı kontrol edilir. | BEKLİYOR |
| M14 | **Küçük ekran / büyük yazı:** Android yazı ve görüntü ölçeğini büyütün; başlık, chip, alt sekme ve modallarda taşma veya erişilemeyen eylem olmasın. Uygulama portrait tasarlanmıştır. | BEKLİYOR |
| M15 | **Klavye:** giriş/kayıt, ürün ekleme ve modalda klavyeyi açın; hata ve eylemler kaydırılarak erişilebilir, metin kaybolmadan klavye kapanabilir. | BEKLİYOR |
| M16 | **Android geri:** detaydan önceki ekrana döner; modal açıkken önce modal kapanır; geri hareketi silme/onay çalıştırmaz veya beklenmedik yönlendirme yapmaz. | BEKLİYOR |
| M17 | **Dokunma alanları:** küçük checkbox, bildirim anahtarı, kart düzenleme ve alt sekmeler rahatça seçilir; yanlış komşu eylem tetiklenmez. | BEKLİYOR |
| M18 | **Boş durumlar:** yeni boş liste ve tüm görevlerin tamamlandığı filtre açıklama + anlamlı ekleme eylemi gösterir. | BEKLİYOR |
| M19 | **TalkBack:** alan etiketi/hatası, ürün miktar ipucu, checked/selected ve tab etiketleri okunur; modalın odak sırası ve kapanınca dönüşü anlaşılır. | BEKLİYOR |
| M20 | **DEMO yaşam döngüsü:** ekleme sonrası demo mesajı doğru; Ayarlar → Demoyu sıfırla onayla başlangıç verisine döner; gerçek sunucu kaydı ima edilmez. | BEKLİYOR |
| M21 | **Yüklenme / hata:** Ayarlar → Bileşen durumları galerisinde örnek yüklenme ve hata görünümü ile çıkış/yeniden dene eylemleri çalışır. | BEKLİYOR |
| M22 | **Tehlikeli eylemler:** liste/görev silme ve demo sıfırlamada önce Vazgeç ile verinin kaldığını, sonra açık onayla yalnız demo kaydının silindiğini doğrulayın. | BEKLİYOR |

Sonuçlar geçince “GEÇTİ”, hata varsa “KALDI” ve tekrarlama adımları yazılmalı. Gözlenmeyen satır
işaretlenmemeli. Herhangi bir manuel sonuç kullanıcıdan alınmadığı için bu belgede cihaz kabulü verilmez.

## 5. SQL ve backend'i daha sonra çalıştırma

SQL şu anda çalışıyor. Kontrol/kapatma yalnız servis kapsamında:

```powershell
docker compose ps sqlserver
docker compose up -d --wait sqlserver
# Gerektiğinde yalnız EVORA SQL'i durdurmak için:
docker compose stop sqlserver
```

`.env` içindeki parola, volume ilk başlatılırken kullanıldı. Parolayı dosyada değiştirmek mevcut
SQL SA parolasını otomatik döndürmez. Sorun halinde PayAhead veya diğer volume'ları silmeyin;
gerçek veri kaybı yaratabilecek `down -v` / prune kullanılmadı.

Backend kabul süreci kapatıldı. Yeniden başlatmak için kökte aşağıdaki örnek, yerel `.env` değerini
ekrana basmadan yalnız mevcut PowerShell environment'ına alır:

```powershell
$values = @{}
Get-Content .env | ForEach-Object {
  if ($_ -and -not $_.StartsWith('#') -and $_.Contains('=')) {
    $parts = $_.Split('=', 2)
    $values[$parts[0].Trim()] = $parts[1].Trim()
  }
}
$connection = New-Object System.Data.SqlClient.SqlConnectionStringBuilder
$connection.DataSource = '127.0.0.1,' + $values['MSSQL_PORT']
$connection.InitialCatalog = 'master'
$connection.UserID = 'sa'
$connection.Password = $values['MSSQL_SA_PASSWORD']
$connection.Encrypt = $true
$connection.TrustServerCertificate = $true
$connection.ConnectTimeout = 5
$env:ConnectionStrings__Evora = $connection.ConnectionString
& .\.tools\dotnet\dotnet.exe run --project backend/src/Evora.API
```

Bu örnek oluşturulan unquoted yerel `.env` biçimine yöneliktir. `.env` içeriğini veya connection
string değişkenini loglamayın. Backend Development adresi `http://localhost:5080`; canlılık ve
readiness URL'leri `/health/live` ve `/health/ready`. Terminali Ctrl+C ile kapatınca environment
değişkenini de `Remove-Item Env:ConnectionStrings__Evora` ile kaldırabilirsiniz. SA ve
TrustServerCertificate yalnız development içindir; üretim yapılandırması değildir.

## 6. Güvenlik ve Phase 2 kararı

[Phase 0.5 değerlendirmesi](phase-0.5-security-review.md) ve [Phase 1 raporu](UI_UX_PHASE1.md)
değiştirilmedi. picomatch / minimatch / glob riskleri çözülmedi; audit kapatılmadı, force/override
uygulanmadı. Bu aşamada audit yeniden çalıştırılmadı. Son Phase 1 taraması all **72 high + 6 moderate**,
prod **61 high + 6 moderate** idi; bunlar bağımsız açık sayısı değildir. Üç temel advisory'nin
ayrıntıları Phase 0.5 belgesindedir.

**Phase 2: NO-GO.** Gerçek SQL bağlantısı ve backend availability kapısı bu aşamada doğrulandı.
Fiziksel Android kabulünün 22 satırı, görsel/TalkBack değerlendirmesi ve bağımlılık riskleri için
uyumlu düzeltme veya sorumlu kişinin kayıtlı risk kararı hâlâ bekliyor. Uygulama domain şeması ve
gerçek mobil/API entegrasyonu bu aşamada yapılmadı.

Resmi kaynaklar: [Expo SDK 58](https://docs.expo.dev/versions/v58.0.0/),
[cihazda geliştirmeyi başlatma](https://docs.expo.dev/get-started/start-developing/),
[development build sınırları](https://docs.expo.dev/develop/development-builds/introduction/),
[screens / Expo Go](https://docs.expo.dev/versions/v58.0.0/sdk/screens/),
[safe-area / Expo Go](https://docs.expo.dev/versions/v58.0.0/sdk/safe-area-context/).
