# Phase 2C.2 — Android Development API Connection

25 Kasım 2026. Kapsam public development API adresi, Windows LAN dinleme ve bağlantı doğrulamasıdır.
Authentication API, JWT/refresh/SecureStore, navigasyon, DEMO modüller ve production güvenliği değiştirilmedi.

## Durum özeti

| Katman | Doğrulanan sonuç |
| --- | --- |
| Eksik mobil API adresi | Düzeltildi; Expo Android dev bundle içinde doğru origin doğrulandı |
| Windows → API loopback/LAN | Çalışıyor; health/live/ready 200 |
| Gerçek LAN register/login/logout | PC'den LAN IP üzerinden 10/10 kontrol başarılı |
| Telefon → API | **AÇIK: kullanıcı health/ready için açılmama/zaman aşımı bildirdi** |
| Fiziksel Android uygulamasında son register/login kabulü | **Tamamlanmadı** |

Windows'un kendi LAN IP'sine erişmesi telefon erişimi sayılmaz. Bu rapor fiziksel cihaz başarısı iddia etmez.

## Doğrulanan kök nedenler

1. Mobil `src/lib/http.ts` doğrudan `process.env.EXPO_PUBLIC_API_URL` okur ve `__DEV__` ayrımını kullanır.
   Başlangıçta yalnız `.env.example` vardı; `.env`/local dosyası ve process değişkeni yoktu.
   `.env.example` Expo tarafından otomatik yüklenmez. `apiOrigin` boş değeri ağ isteğinden önce reddettiği
   için kullanıcıdaki “API adresi eksik veya güvenli değil” mesajı oluşuyordu.
2. Varsayılan API launch profile `http://localhost:5080`, AllowedHosts da loopback ile sınırlıydı.
   Bu ayarlar fiziksel telefona PC API erişimi sağlamaz. Production ayarları değiştirilmeden ayrı
   Development launcher eklendi.
3. Çalışma sırasında kullanıcı API'nin açılmadığını bildirdiğinde PID/health kontrolleri API'nin
   ayakta olduğunu, SQL readiness'in 503 olduğunu gösterdi. Docker Desktop daemon açıkça **manually paused**
   yanıtı verdi. Kullanıcı Resume yaptıktan sonra SQL healthy ve LAN readiness 200 oldu.
   Pause genel Docker durumuydu; başka proje containerı durdurulmadı/değiştirilmedi.

Telefonun sonraki timeout'unun kesin nedeni henüz doğrulanmadı. Windows Wi-Fi profili Public;
çalışan Debug API exe'si için etkin/OK Public allow kuralları zaten var. LAN rotası fiziksel Wi-Fi'da.
Bu nedenle kanıt olmadan yeni firewall kuralı eklenmedi, mevcut kurallar/ağ profili/VPN değiştirilmedi.
Telefonun yerel IPv4 adresi soruldu; aynı subnet, VPN veya Wi-Fi istemci izolasyonu kontrolü bekliyor.

## Ağ ve URL yapılandırması

| Değer | Bu makinedeki sonuç |
| --- | --- |
| Fiziksel adaptör | Intel Wi-Fi 6E AX211, Wi-Fi / ifIndex18, HardwareInterface=True, Up |
| Wi-Fi IPv4/prefix | **192.168.1.155/24** |
| Gateway | 192.168.1.1 |
| API origin | **http://192.168.1.155:5080** |
| Expo Go / Metro | **exp://192.168.1.155:8081** |
| WSL sanal adaptör | 172.18.192.1 — seçilmedi |
| PANGP VPN sanal adaptör | 10.125.67.123 — seçilmedi |

Port 5080 gerçek `Properties/launchSettings.json` içindeki `Evora.API.applicationUrl` değerinden
doğrulandı. 8081 Metro'dur; authentication API portu değildir. Adresler DHCP ile değişebilir; başka
bilgisayarda bu IP'yi kopyalamak yerine fiziksel adaptör adresi tekrar belirlenmelidir.

Public ayar yalnız ignore edilen **`mobile/.env.development.local`** dosyasındadır:

```dotenv
EXPO_PUBLIC_API_URL=http://192.168.1.155:5080
```

Secret, JWT key, reset key veya SQL parolası mobil dosyaya eklenmedi. Expo'nun kendi environment
loader'ıyla Development'ta dosyanın okunduğu, Production'da okunmadığı doğrulandı. Process'te aynı
isimli değişken varsa dosyadan öncelikli olabilir; yanlış/eski override'ı kontrol edin. `.env.example`
gelecek kurulum için kopya yönergesini içerir.

| Host | Anlamı |
| --- | --- |
| `localhost`, `127.0.0.1` | Çalıştığı cihazın kendisi; telefonda Windows değildir |
| `10.0.2.2` | Android emülatörünün host erişimi; fiziksel telefon adresi değildir |
| `192.168.1.155` | Bu Windows PC'nin fiziksel Wi-Fi adresi; aynı ağdaki telefonun kullanacağı host |

## Development backend başlatma

Repo kökünde:

```powershell
powershell -NoProfile -ExecutionPolicy Bypass -File backend/scripts/Start-DevelopmentLan.ps1
# Birden fazla fiziksel LAN varsa açık seçim:
powershell -NoProfile -ExecutionPolicy Bypass -File backend/scripts/Start-DevelopmentLan.ps1 -LanIp 192.168.1.155
```

Launcher bağlı fiziksel/private IPv4 + gateway koşulunu arar; VPN/WSL/Hyper-V'yi seçmez. Birden fazla
adayda tahmin etmez. Port varsayılanı launchSettings'ten gelir. Gerektiğinde `-Port` açıkça verilebilir;
mobile URL de aynı porta güncellenmelidir.

Yalnız kendi process'i için Development ortamını, şu dinlemeleri ve host iznini ayarlar:

```text
http://127.0.0.1:5080
http://192.168.1.155:5080
AllowedHosts: localhost;127.0.0.1;192.168.1.155
```

`0.0.0.0` bind yoktur. Global/system environment, production appsettings, launch profile, firewall ve
SQL portu değişmez. Script çıkınca önceki process environment değerleri geri yüklenir. Startup auth
ayarları önceki aşamada hazırlanan Development User Secrets'tan gelir; fail-fast korunur.

Port doluysa launcher başka süreci durdurmaz, açıklayıcı hata verir. Health endpoint'i çalışıyorsa ikinci
API kopyası başlatmayın. Yeniden başlatma gerekiyorsa yalnız sahibi olduğunuz EVORA sürecini/terminalini
kapatın. SQL için Docker Desktop **Running/Resume**, EVORA SQL **healthy** olmalıdır; Paused durumda
API liveness 200 olsa bile readiness 503 olabilir. SQL'in 14333 portu telefona açılmadı.

## Expo / Metro başlatma ve cache

SDK58 Expo Go kullanılıyor; `expo-dev-client` veya elle oluşturulmuş Android/iOS dizini yok.
Yalnız native client'a geçmek için yeni paket eklenmedi.

```powershell
cd mobile
if (-not (Test-Path -LiteralPath .env.development.local)) { Copy-Item -LiteralPath .env.example -Destination .env.development.local }
# Dosyada EXPO_PUBLIC_API_URL adresini gerçek fiziksel PC IPv4 adresiyle düzenleyin.
# VPN'in Metro host seçimini karıştırmaması için yalnız bu terminalde:
$env:REACT_NATIVE_PACKAGER_HOSTNAME = '192.168.1.155'
npx.cmd expo start --go --lan --clear --port 8081
```

Bu host override'ının mevcut kilitli Expo58 CLI tarafından desteklendiği yerel CLI kodundan kontrol
edildi; global sisteme yazılmadı. Terminalde `.env.development.local` yüklendiği, `EXPO_PUBLIC_API_URL`
export edildiği ve **exp://192.168.1.155:8081** QR adresi görüldü. Gerçek Android dev bundle HTTP200
ile alındı; `__DEV__=true` ve doğru API origin'inin inline edildiği kontrol edildi. Bundle içeriği loglanmadı.

API URL değişince Metro'yu kendi terminalinde Ctrl+C ile durdurup bu komutla yeniden başlatın;
Expo Go'yu tam reload edin. Eski Metro başka portta/ağda kalmışsa eski QR'ı kullanmayın. 8081 zaten
kullanılıyorsa ikinci Metro açmak yerine mevcut projenin oturumunu kontrol edin.

Release/export Production modu Development dosyasını okumaz. Gerçek release için ayrı HTTPS origin
sağlanmalıdır. Güvensiz HTTP'yi release'de kabul ettirmek için `__DEV__`, NODE_ENV veya validator
değiştirilmez; kontrol fail-closed kalır. Hermes export bu fazda derleme kontrolüdür, production deployment değildir.

## URL güvenliği ve Android cleartext

Development HTTP yalnız private/loopback host sınırında kalır. Production her host için HTTPS ister.
Credentials, query, fragment ve `/api` suffix'i origin olarak kabul edilmez. Tek trailing slash normalize
edilir. Port0 ayrıca reddedildi; taşan/nonnumeric/negatif port zaten URL parser tarafından reddedilir.
Geçerli ama yanlış servis portunu (ör. 8081) URL validator ağ erişimi olmadan anlayamaz: o durumda
istek güvenli network/response hatasıyla sonuçlanır, sahte auth başarısı üretilmez.

Expo Go'nun kendi native binary'si kullanılır; projedeki app.json değişikliği bu binary'nin ağ izinlerini
değiştirmez. Global `usesCleartextTraffic=true`, TLS bypass veya production network exception eklenmedi.
Telefondaki **tarayıcı** health isteğinin de başarısız olması, o semptomun proje native manifest değişikliğiyle
çözüldüğünü iddia etmeye izin vermez. Önce gerçek telefon→PC bağlantısı çalışmalıdır.

Özel development binary'si ileride gerekirse onun cleartext/network-security politikası ayrıca,
yalnız development build ve gereken host kapsamında incelenmeli; güvenilen development HTTPS tercih
edilebilir. Bu fazda dev-client veya network config plugin kurulmadı.

Resmi kaynaklar: [Expo environment variables](https://docs.expo.dev/guides/environment-variables/),
[SDK58](https://docs.expo.dev/versions/v58.0.0/),
[Expo cihaz bağlantısı](https://docs.expo.dev/get-started/start-developing/),
[Expo Go link biçimi](https://docs.expo.dev/linking/into-your-app/).

## Testler ve gerçek SQL

| Kontrol | Sonuç |
| --- | --- |
| TypeScript / lint | Başarılı |
| Mobil testler | **167/167**, 11 suite, 0 başarısız, 0 skip |
| Yeni URL testleri | **24**; eksik, localhost/loopback/emülatör, private/public sınırları, HTTPS production, HTTP production red, portlar, slash, credentials/query/fragment |
| Backend testleri | **52/52**, gerçek SQL testleri dahil; 0 başarısız, 0 skip |
| Expo Doctor | **20/20** |
| Android Hermes | Başarılı; `mobile/dist/phase-2c-2/`, yaklaşık 3.7 MB `.hbc` |
| Metro status / gerçek Android dev bundle | 200 / 200; beklenen public API origin doğrulandı |
| Windows'tan LAN health/live/ready | **200 / 200 / 200** (Docker Resume sonrası) |
| Gerçek LAN auth kabulü | **10/10** |
| SQL SELECT1 / pending migration | Başarılı / 0 |
| LAN launcher korumaları | WSL/VPN IP'si, geçersiz port ve dolu port reddedildi; çalışan API korunuyor |

LAN auth testi Expo'nun okuduğu Development dosyasından aynı URL'yi alıp gerçek Axios HTTP adapter ile
**192.168.1.155:5080** adresine gitti. Register201 (otomatik login yok), duplicate409, yanlış parola401
(refresh yok), login200 + me200, authorized me, açık test tetiklemesiyle single-flight rotation,
logout ve sunucuda oturum iptali401 doğrulandı. Storage bellek test double'ıdır; donanım SecureStore
ve telefon auth testi değildir. API log/payload/token/parola basılmadı.

Yalnız testte oluşturulan UUID kapsamlı 1 kimlik ve ona ait session/audit kayıtları scope doğrulanarak
temizlendi. Gerçek kullanıcı verisi silinmedi; başka proje containerı/volume/portu değiştirilmedi.
Kanıtlar ignore edilen `.artifacts/phase-2c-2/` altındadır.

Yeni/değişen bağımlılık **yok**; package-lock başlangıçla byte olarak aynıdır. Güncel audit **all22 /
prod20 moderate**, 0 high/critical; audit exit1 korunur, bastırma/force yoktur. `glob`/`minimatch` risk
takibi ve production SMTP/reset teslim eksikliği açıktır. Auth, SecureStore, refresh ve navigasyon kodu değiştirilmedi.

## Değişen dosyalar

- `mobile/.env.development.local`: yalnız public Development API origin; gitignore kapsamında.
- `mobile/.env.example`: doğru Development dosyası kopyalama yönergesi.
- `mobile/src/auth/config.ts`: port0 reddi; mevcut HTTPS/private-host kuralları korunur.
- `mobile/__tests__/api-url.test.ts`: 24 URL/network regresyonu.
- `backend/scripts/Start-DevelopmentLan.ps1`: fiziksel LAN seçimi, Development bind/AllowedHosts, port çakışması koruması.
- `README.md` ve bu rapor: çalıştırma/telefon kabul yönergeleri.

## Telefon için kalan doğrulama

1. Telefonun bağlı Wi-Fi ayrıntılarında IPv4 adresini kontrol edin. Bu PC `192.168.1.155/24` üzerindedir;
   telefonun IP/gateway/aynı güvenilir LAN bilgisi doğrulanmalıdır. Telefona ait IPv4 yanıtı henüz alınmadı.
2. Telefon tarayıcısında tam **http://192.168.1.155:5080/health/ready** adresini kullanın (https değil).
   Beklenen cevap Healthy/HTTP200'dür. Kullanıcının bu fazdaki son bildiriminde adres açılmadı/timeout oldu.
3. PC firewall'ında çalışan Debug exe için etkin Public allow kuralı doğrulandı. Yeni geniş kural,
   firewall kapatma, ağ profilini körlemesine değiştirme veya kurumsal VPN politikasını devre dışı bırakma yapılmaz.
   Telefon IP'siyle subnet/Wi-Fi misafir ağı/client isolation/VPN yerel ağ erişimi birlikte incelenmelidir.
   Ek izin gerçekten gerekirse yalnız telefon IP'si, fiziksel Wi-Fi, ilgili process ve 5080/8081 portlarıyla sınırlanmalıdır.
4. Health çalışınca Metro QR'ını Expo Go ile okutun; Metro adresi **exp://192.168.1.155:8081**.
   QR/Metro bağlantısı ile API5080 erişimi ayrı bağlantılardır; Expo tunnel backend'i kendiliğinden erişilir yapmaz.
5. Geliştirme test hesabıyla kayıt→başarı→giriş→gerçek profil→logout ve geri/deep-link kabulünü tekrar yapın.
   Test ekran görüntüsü/loglarda e-posta, parola, token veya reset kodu paylaşmayın.

**Kabul durumu:** Kod/Windows LAN/API testleri başarılı; telefon erişimi hâlâ açık ve fiziksel auth kabulü
tamamlanmış değildir. Bu engel kapanmadan Android kabulü verilmez. Phase 3 özelliği eklenmedi.
