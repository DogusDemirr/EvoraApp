# Phase 2C — Authentication Stabilizasyonu ve Android Kabul Hazırlığı

**Tarih:** 21 Kasım 2026 (Europe/Istanbul). Yalnız gözlenen auth navigasyon döngüsü,
regresyon testleri ve cihaz kabul hazırlığı ele alındı. Backend sözleşmesi, token protokolü,
migration/şema ve DEMO domain özellikleri değiştirilmedi.

## Kök neden ve yeniden üretim

Phase 2B'de açık kalan senaryo aynı gerçek Expo Router fixture'ında tekrar çalıştırıldı:

1. Test hesabıyla giriş → `/settings`.
2. Gerçek logout handler'ı → anonim karşılama `/`; korumalı geçmiş temiz.
3. `router.push('/tasks')` ile kapatılmış rotaya zorla erişim.
4. Redirect hedefi izinde `/ → / → / …` tekrarlandı; sınırlandırılmış regresyon testi kırmızı oldu.

Kök neden tokenın yeniden açılması değil, **guard'ın örtük fallback hedefinin belirsizliğiydi**.
Kök `index` (karşılama) ile `(tabs)/index` aynı görünür `/` adresini paylaşır. Router 58.0.32'nin
`GuardContext` kodu varsayılan hedefi navigator anchor/ilk erişilir rotadan hesaplar; `useScreens`
engellenen ekranı `Redirect` ile sarar. Sekme bağlamından çıplak `/` çözümü yeniden kapalı `(tabs)`
grubuna dönebildiğinden guard tekrar aynı hedefi üretir. `Redirect` focus etkisi `replace` isteğini
tekrar kuyruğa ekler. `RoutingQueueDrainer` stack izi döngünün sonucu, oturumun sebebi değildir.

Yerel paket kodu okundu; **node_modules değiştirilmedi**. Varsayılan hedef yerine tekil `/sign-in`
verilmesi aynı testi döngüsüz sonlandırdı. Bu karşılaştırma, paylaşılan `/` fallback'ini sorun
kaynağı olarak destekler; fiziksel Android üzerinde gözlenmiş bir framework hatası iddia edilmez.
Önceki heap hatasına tekrar düşmemek için test gerçek Redirect'i çalıştırırken 16 render girişimi
sonrasında açık hata verir. Başarı ölçümü ayrıca sekizden az redirect ve doğru son rotayı ister;
mock başarılı yönlendirme taklit etmez, gerçek Router ve gerçek Redirect kullanılır.

## Sınırlı düzeltme

Ürün kodunda yalnız `mobile/src/auth/AuthNavigator.tsx` değişti:

- Üç `Stack.Protected` grubuna Expo SDK 58'in resmi `redirectTo` özelliği eklendi.
- Navigasyon sadece Zustand `status` alanına abone olur; profil metadata güncellemesi guard'ı
  gereksiz yere yeniden render etmez.
- Ek `router.replace` effect'i, timer, pathname watcher, yeni auth flag veya global router monkey patch yoktur.
- Navigator restore/çıkış sırasında mount kalır; içerik `session` rotasıyla bekletilir.
- Anonim korumalı deep link artık belirsiz `/` yerine açık `/sign-in` hedefine gider.
  Normal logout ve boş depodan açılışta karşılama davranışı korunur.

| Durum | Erişilebilir grup | Reddedilen rotanın hedefi |
| --- | --- | --- |
| `restoring`, `signing-out`, `storage-error` | `session` | Public/private → `/session` |
| `anonymous`, `authenticating` | Karşılama ve auth formları | Private → `/sign-in` |
| `authenticated` | Ana uygulama / DEMO domain ekranları | Public/session → `/(tabs)/today` |

Auth formunun `authenticating` durumu public grupta kalır; mevcut form pending/disabled durumları
korunur. Restore tamamlanmadan giriş veya korumalı içerik gösterilmez. Restore boyunca engellenmiş
deep link daha sonra otomatik tekrar oynatılmaz; başarılı doğrulamadan sonra Bugün açılır.
Hata/boş depo sonrası anonim karşılama açılır. Korumalı veri güvenliği yine backend yetkilendirmesidir.

Resmi dayanaklar: [SDK 58 Router](https://docs.expo.dev/versions/v58.0.0/sdk/router/),
[Protected routes ve SDK 58 `redirectTo`](https://docs.expo.dev/router/advanced/protected/).

## Token / SecureStore incelemesi

Mevcut token kodunda düzeltme gerektiren yeni bir hata saptanmadı; protokol değiştirilmedi.
Access token bellekte, refresh token yalnız SecureStore'da kalır. Restore ve refresh başarısı
`/me` ile doğrulanır. Rotation öncesi eski kalıcı token silinir; belirsiz ağ sonucunda aynı token
yeniden denenmez. Eşzamanlı 401'ler single-flight promise'i paylaşır; request retry sınırı birdir.

Logout sırası kontrol edildi: epoch artır → access/refresh belleğini ve kullanıcıyı kaldır →
`signing-out` yayınla → sunucu logout'unu best effort gönder → sıralı güvenli depolama temizliği →
`anonymous`. Temizleme bitmeden yeni giriş kabul edilmez. Temizleme iki yöntemle de başarısızsa
`storage-error` blokajı korunur. Offline logout sunucunun anında iptal edildiği anlamına gelmez.

Eski üç yarış testi, yalnız bir microtask beklemek yerine login/refresh API isteğinin **gerçekten
başladığını** bildiren deferred işaretini bekleyecek şekilde güçlendirildi. Böylece çıkış gerçekten
devam eden isteğin ortasında gerçekleşir. Geciken response'un ne kapanmış ne yeni oturumu değiştiremediği
ve eski isteğin yeni hesaba ait refresh tokenını silemediği doğrulanır. Token, parola ve SQL secret loglanmadı.

## Regresyon kapsamı ve sonuçlar

Mevcut **107 mobil test korunur**; test silme/skip veya beklenen döngüyü testten çıkarma yapılmadı.
Anonim deep link için eski tek assertion yeni açık `/sign-in` sözleşmesine uyarlandı.

**12 yeni test:**

| Grup | Sayı | Doğruladığı davranış |
| --- | --- | --- |
| Eski döngü: logout ardından push / replace / navigate `/tasks` | 3 | Bounded redirect → giriş; geri tuşu yalnız public geçmişe dönebilir |
| Cold deep link: group-qualified today, liste, parametreli görev | 3 | Anonime tekil giriş hedefi; korumalı içerik yok |
| Geciktirilmiş gerçek AuthSession restore | 1 | SecureStore beklerken loading; refresh + me sonrası Bugün |
| Offline restore → bağlantı geri gelir → yeni giriş | 1 | Eski token replay edilmez; yeniden gerçek login gerekir |
| Aynı durumdaki profil metadata güncellemesi | 1 | Yeni redirect oluşmaz |
| Boş SecureStore ile gerçek restore | 1 | Önce bekleme; sonra onboarding; refresh isteği yok |
| Logout depolama sırası | 1 | Bellek hemen kapanır; depolama bitmeden giriş/anonim hazır durumu yok |
| Yeni runtime / logout sonrası yeniden başlatma | 1 | Yeni instance restore eder; logout sonrası instance anonim kalır |

**Son otomatik kontroller:**

| Komut / kontrol | Sonuç |
| --- | --- |
| `npm.cmd run typecheck` | Başarılı |
| `npm.cmd run lint` | Başarılı |
| `npm.cmd test -- --silent --json --outputFile=../.artifacts/phase-2c/mobile-tests.json` | **119/119**, 9 suite; 0 başarısız, 0 skip |
| `npx.cmd expo-doctor` | **20/20** |
| `npx.cmd expo export --platform android --output-dir dist/phase-2c --clear` | Android Hermes `.hbc` başarılı, yaklaşık 3.7 MB |
| `backend/scripts/Test-Authentication.ps1` (son tekrar) | **52/52**, 0 başarısız, 0 skip; mevcut 31 gerçek SQL + 16 unit + 5 health/API testi |

İlk regresyon denemesinde döngü beklenen şekilde yakalandı. Hedef düzeltildikten sonraki ara testte
`canGoBack() === false` beklentisi zorla `push` sonrası başarısızdı: anonim karşılama → anonim giriş
geçmişi geçerlidir. Nihai test logout anında korumalı geçmişin boş olduğunu, zorla yönlendirmeden sonra
geri gitmenin yalnız public ekranda kaldığını doğrular. `replace` için de public hedefte kalmak geçerlidir.

İlk backend çalıştırmasında SQL TCP zaman aşımı nedeniyle **21 geçti / 31 başarısız** oldu.
Ardından Docker gözleminde yalnız EVORA SQL servisi `healthy` ve `127.0.0.1:14333` dinler durumdaydı;
test tekrarında **52/52** geçti. Container restart/create/down, port/volume değişikliği veya başka proje
kaynağına müdahale yapılmadı. İlk hata sonuçları final başarıyla gizlenmez. Backend kaynakları ve API
sözleşmesi değişmedi; testlerin mevcut UUID kapsamlı temizlik yöntemi korundu.

Ham JSON/log kanıtları ignore edilen `.artifacts/phase-2c/` altında, derleme çıktısı `mobile/dist/phase-2c/` altında.
Fiziksel cihaz, gerçek Android URL intent'i, TalkBack veya donanım SecureStore sonucu olarak sunulmaz.

## Bağımlılıklar ve güncel güvenlik durumu

**Yeni/değişen paket yok.** Expo 58.0.26, Router 58.0.32, RN 0.88.1, React 19.3.0, SecureStore 58.0.3
korunur. `package-lock.json` SHA-256 başlangıç kopyasıyla aynıdır:
`2A55D37261F62BA4C637DB2E69667F4EB453ACAF05E3BC054A810B57910A8CBA`.

21 Kasım 2026 registry sonucu:

| Audit | Güncel sonuç |
| --- | --- |
| `npm.cmd audit --json` | **22 moderate**, 0 high/critical; exit 1 |
| `npm.cmd audit --omit=dev --json` | **20 moderate**, 0 high/critical; exit 1 |

Phase 2B'nin tarihsel 79/67 sayıları korunur. Düşüş bir paket düzeltmesi değildir:
picomatch [GHSA-fc5q-39xc-vjpf / CVE-2026-112366](https://github.com/advisories/GHSA-fc5q-39xc-vjpf)
upstream tarafından 18 Kasım'da **withdrawn** yapıldı, 19 Kasım'da güncellendi; güvenlik sorunu olmadığı
açıklanıyor. Registry yayılımının değişmesi high zincirlerini rapordan kaldırmıştır; advisory gizlenmedi.

Açık kökler hâlâ `glob` **10.5.0 / 13.0.7**
([GHSA-3g3m-2fjr-6pw4](https://github.com/advisories/GHSA-3g3m-2fjr-6pw4)) ve `minimatch`
**9.0.9 / 10.2.6** ([GHSA-g3hv-75wg-m249](https://github.com/advisories/GHSA-g3hv-75wg-m249)).
Expo/Jest araç zincirinde yayılırlar; npm production ağacı cihaz runtime'ıyla aynı şey değildir.
22 ayrı exploit kanıtı olarak yorumlanmaz. Ulaşılabilirlik/uyumlu upstream çözüm değerlendirmesi açık;
force, downgrade, override, audit kapatma veya bulgu bastırma yapılmadı.

**Production SMTP/reset teslim adaptörü hâlâ yok:** forgot503 doğru hizmet mesajı gösterir; e-posta
gönderilmiş gibi davranılmaz. Dev reset yalnız backend Development + gerçek loopback + ayrı secret koşulunda
PC'den alınır; anahtar mobile/EXPO_PUBLIC'a taşınmaz. [Phase 2A güvenlik blokajları](AUTH_PHASE2A.md) ve
[Phase 2B token/ağ sınırları](PHASE_2B_AUTH_MOBILE.md) korunur.

## Android cihazda çalıştırma

Fiziksel cihaz kabulü **YAPILMADI**. Bu bölüm kullanıcı uygulaması içindir; bu fazda firewall, telefon
veya dış build servisi değiştirilmedi.

### 1. Expo Go / build seçimi

Mevcut native modüller Expo Go ile kullanılabilir. SecureStore SDK 58 için `~58.0.3` önerilir ve
Expo Go içinde vardır; [resmi SecureStore belgesi](https://docs.expo.dev/versions/v58.0.0/sdk/securestore/).
Telefonda **SDK 58 destekleyen Expo Go** kullanın; daha yeni/uyumsuz client için uygulamanın SDK'sını
bu fazda değiştirmeyin. Uygun Android Expo Go sürümünü [Expo Go](https://expo.dev/go) sayfasından kontrol edin.

Expo Go native `evora://` scheme/özel APK/backup ayarlarının son kabulünün yerine geçmez.
Kendi development binary'si gerekiyorsa Android Studio/JDK/SDK ve ayrıca uyumlu `expo-dev-client`
kurulumu gerekir; [resmi development build yöntemi](https://docs.expo.dev/develop/development-builds/introduction/).
Bu fazda dev-client paketi, native klasör veya EAS hesabı/build eklenmedi. Bir binary zaten kurulmuşsa
onu kendi Metro/dev-client yöntemiyle açın; Expo Go QR'ı ile karıştırmayın.

### 2. Backend ve LAN (Windows PowerShell)

Telefon ve PC aynı güvenilir özel Wi-Fi'da olsun. `ipconfig` ile Wi-Fi IPv4 adresini bulun.
Aşağıdaki **192.168.1.20 örneğini değiştirin**. `localhost` telefonda PC değildir.

Repo kökünde ayrı terminal:

```powershell
docker compose ps
. ./backend/scripts/Set-DevelopmentEnvironment.ps1
$env:ASPNETCORE_ENVIRONMENT = 'Development'
$env:AllowedHosts = 'localhost;127.0.0.1;192.168.1.20'
& ./.tools/dotnet/dotnet.exe run --no-launch-profile --project backend/src/Evora.API --urls 'http://0.0.0.0:5080'
```

SQL kapalıysa yalnız bu repo Compose kapsamındaki `sqlserver` servisini başlatın: `docker compose up -d sqlserver`.
Gerçek SQL/auth secret'ları ignore edilen kök `.env` içinde kalır. SQL 14333 yalnız loopback'tedir;
telefon için SQL portunu açmayın. Port çakışmasında başka servisi durdurmayın; development API portunu
bind/URL/firewall'da birlikte güncelleyin.

Windows Defender Firewall gerekirse yalnız **Private profil + yerel subnet** için API TCP 5080 ve
Metro'nun terminalde gösterdiği TCP portuna (genellikle 8081) dar kapsamlı izin verin. Firewall'u kapatmayın.
Telefondan `http://192.168.1.20:5080/health/live` ve `/health/ready` kontrol edin; ready SQL için 200 olmalı.
Bu yalnız ağ kontrolüdür, gerçek auth kabulü ayrıca yapılır.

### 3. Mobil URL ve QR

`mobile/.env` varsa üzerine kopyalamayın; yalnız public adresi düzenleyin. Yoksa `.env.example` kopyasını kullanın:

```powershell
cd mobile
if (-not (Test-Path -LiteralPath .env)) { Copy-Item -LiteralPath .env.example -Destination .env }
# .env: EXPO_PUBLIC_API_URL=http://192.168.1.20:5080
npm.cmd ci
npx.cmd expo start --go --lan --clear
```

URL origin olmalı; `/api` eki, parola, signing key, SQL credential veya dev reset anahtarı bulunmamalı.
Expo Go ile terminal QR'ını okutun. Metro'nun seçtiği gerçek IP/portu kullanın. URL değişince Metro'yu
yeniden başlatın. VPN, misafir Wi-Fi ve AP isolation iki bağlantıyı da bozabilir. Metro QR çalışıp
API çalışmıyorsa API URL/bind/AllowedHosts/firewall'u ayrıca kontrol edin. Tunnel backend'i kendiliğinden açmaz.

Development HTTP şifrelenmez: güvenilir özel ağda yalnız test hesabı kullanın. Release client HTTP'yi
reddeder; production API için cihazın güvendiği sertifikalı **HTTPS** gerekir. Özel development binary'si
cleartext'i reddederse güvenilen development HTTPS kullanın; global cleartext veya TLS bypass açmayın.

### 4. Dış deep link regresyonunu telefonda deneme

Expo Go'da adres `exp://PC:METRO_PORT/--/tasks` biçimindedir; özel build'deki `evora://tasks` ile
aynı değildir. [Resmi Expo deep-link yöntemi](https://docs.expo.dev/linking/into-your-app/).
Android SDK/ADB ve USB debugging zaten hazırsa aşağıdaki isteği, telefonda auth açıkken ve logout
sonrasında ayrı ayrı gönderin (Metro adresini gerçek QR adresinden alın):

```powershell
adb devices
adb shell am start -W -a android.intent.action.VIEW -d "exp://192.168.1.20:8081/--/tasks"
# Kendi development binary'niz kuruluysa:
adb shell am start -W -a android.intent.action.VIEW -d "evora://tasks"
```

Telefonun USB debugging onayını verin; `unauthorized` listeleniyorsa devam etmeyin. ADB yoksa bunu
tamamlanmış saymayın; SDK kurulumu bu fazda yapılmadı. Linki tarayıcı adres çubuğuna yazmak her cihazda
intent açmaz; gerekirse tıklanabilir link kullanın. Kod/token içeren link, log veya ekran görüntüsü kullanmayın.

### 5. Bekleyen manuel kabul listesi

Tüm kutular bilinçli olarak boştur; sonuçları cihaz modeli/Android/Expo Go-build sürümüyle kaydedin.

- [ ] Anonim cold start/deep link → giriş; korumalı ekran flash olmaması.
- [ ] Login/register → `/me` doğrulanmış profil → Bugün; yanlış parola/validation/429 doğru hata.
- [ ] **Ana regresyon:** logout → geri tuşu → dış `/tasks` deep link; girişte sonlanır, takılma/tekrarlı navigasyon yok.
- [ ] Aynı kontrol `/today`, `/list/weekly`, parametreli görev rotası ve uygulama zaten açıkken URL intent'i ile.
- [ ] Geçerli SecureStore kaydıyla zorla kapat/aç: önce yüklenme, sonra doğru profil; boş depoda onboarding.
- [ ] Restore veya refresh sırasında interneti kes/geri getir: eski token replay edilmez; gerektiğinde yeni giriş.
- [ ] Refresh devam ederken logout; geç yanıt oturumu açamaz. Farklı hesapla yeniden girişte eski veri görünmez.
- [ ] 5 dakikalık access expiry/foreground dönüşünde tek refresh; sonsuz 401/retry yok.
- [ ] Offline logout → uygulamayı yeniden başlat; oturum geri gelmez. Uzak iptalin anında olduğu iddia edilmez.
- [ ] Açık/koyu tema, küçük ekran/büyük metin, klavye, dokunma hedefleri ve TalkBack hata duyuruları.
- [ ] Forgot503/gerçek reset sonucu; dev anahtarı telefona taşınmaz. Hane/görev/alışveriş DEMO sınırları korunur.
- [ ] Donanım SecureStore, cihaz kilidi/uygulama verisi silme ve kendi binary'sinde scheme/backup/ağ politikası.

## Phase 3 için karar

**NO-GO — tam kabul henüz verilmedi.** Otomatik navigasyon stabilizasyonu başarılı ve eski döngü
regresyonu artık geçiyor. Ancak kritik fiziksel Android logout/geri/dış intent/restore kabulü yapılmadı;
önce bu kutular tamamlanmalı. Production ayrıca SMTP/reset teslimi, kalan npm bulguları ve Phase 2A
operasyonel güvenlik kapıları nedeniyle blokludur. Sonraki fazın ürünü veya API'leri bu çalışmada eklenmedi.
