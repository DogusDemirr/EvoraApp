# Phase 2B — Mobil Authentication Entegrasyonu

18 Kasım 2026. Kapsam yalnız mobil authentication, testler ve çalıştırma dokümantasyonudur.
Backend auth sözleşmesi, migration, SQL şeması, containerlar ve Phase 0.5/2A tarihsel risk raporları
değiştirilmedi. Hane, görev ve alışveriş hâlâ tipli, oturum içi **DEMO** verilerdir.

## Ekranlar ve gerçek sözleşme

| Ekran / işlem | Endpoint | Başarı / önemli hata |
| --- | --- | --- |
| Kayıt | `POST /api/auth/register` → login → me | 201 yalnız profil döndürür; token dönmez. Duplicate 409 |
| Giriş | `POST /api/auth/login` → `GET /api/auth/me` | Token çifti + profil; geçersiz/lockout 401, rate limit 429 |
| Oturum geri yükleme / yenileme | `POST /api/auth/refresh` → me | Rotation + profil doğrulaması; başarısızsa yerel çıkış |
| Profil / ayarlar | `GET /api/auth/me` | Bearer ile gerçek ad/e-posta; query hatasında tekrar deneme |
| Çıkış | `POST /api/auth/logout` | 204; yerel temizleme ağ sonucundan bağımsız |
| Şifremi unuttum | `POST /api/auth/forgot-password` | 202 hesap varlığını/teslimi doğrulamaz; 503 hizmet kullanılamıyor |
| Şifre sıfırla | `POST /api/auth/reset-password` | 204; 400 doğrulama, 401 geçersiz/süreli/tüketilmiş kod |

Kayıt alanları `email, password, displayName`; login `email, password`; refresh/logout `refreshToken`;
forgot `email`; reset `token, newPassword`. Profil `id, email, displayName`; token yanıtı
`accessToken, refreshToken, accessTokenExpiresAt, user`. Yanıtlar Zod ile doğrulanır.
Parola kayıt/reset için 12–128 karakter ve en az dört farklı karakter; ad trim sonrası 2–100,
e-posta en fazla 254 karakterdir. Login mevcut parola ile sunucuya doğrulatılır.

Karşılama artık kayıt/girişe yönlendirir. Başarılı `/me` olmadan korumalı uygulama açılmaz.
Hane kurulumu kayıt zorunluluğu değildir; giriş sonrası ana ekran açılır. Hane kurulumu ekranı
ayarlardan erişilen DEMO olarak korunur. Gerçek auth hatasından DEMO girişine geçiş yoktur.
Profilde gerçek hesap etiketi, domain ekranlarında DEMO etiketi ve sunucuya kaydedilmeme açıklaması vardır.

## Token ve istek mimarisi

- `mobile/src/auth/session.ts`: React/native bağımlılığı olmayan, test edilebilir oturum yöneticisi.
  Access token yalnız bellekte; Zustand yalnız durum/profil/güvenli mesaj taşır. Profil/tokenlar AsyncStorage'a yazılmaz.
- `storage.ts`: Expo SecureStore anahtarı `evora.auth.refresh.v1`. Kalıcı içerik yalnız
  refresh token ve `version/apiOrigin` metadata bilgisidir. Access token, parola veya profil yoktur.
  `WHEN_UNLOCKED_THIS_DEVICE_ONLY` iOS erişim seçeneğidir; Android şifreli SharedPreferences/Keystore kullanır.
  Biyometrik `requireAuthentication` zorunlu kılınmadı. SecureStore config plugin'i Android backup
  dışlamalarını yönetir. Cihaz üzerinde şifreleme/backup davranışı bu çalışmada test edilmedi.
- Açılış: SecureStore oku → origin kontrolü → refresh rotation → `/me` → yeni refresh'i sakla → ana ekran.
  Doğrulanmamış eski profil gösterilmez. Offline restore da yeniden giriş gerektirir.
- Rotation **single-flight**: eşzamanlı istekler aynı promise'i paylaşır. Gecikmiş eski 401,
  zaten yenilenmiş access tokenı kullanır. Backend replay korumasını tetikleyecek ikinci refresh gönderilmez.
- Eski kalıcı refresh, gönderilmeden **önce** silinir. İstek/yanıt belirsizse otomatik retry yapılmaz;
  uygulama o aralıkta kapanırsa tekrar giriş gerekir. Bu bilinçli güvenlik/UX tercihidir.
- Epoch kontrolü ve sıralı depolama yazıları; logout/eski login/eski refresh yanıtlarının yeni
  oturumu geri açmasını veya farklı kullanıcıya ait isteğin yeni hesaba taşınmasını engeller.
- `system.ts` merkezi authenticated Axios client'ı Bearer ekler, sadece aynı API origin'ine ait
  göreli `/api/` isteklerini kabul eder. Public auth endpointleri ayrı istemcidedir.
  401 → en fazla bir refresh ve bir retry; ikinci 401 çıkış. Timeout 10 saniye.
  Login/register/refresh/logout/forgot/reset otomatik refresh döngüsüne girmez.
- Access süresi istekte ve foreground dönüşünde kontrol edilir. Mobil normal UI akışları tek JS
  oturum yöneticisi kullanır; background task/çok runtime token paylaşımı bu fazda yoktur.
- Axios hata nesneleri config/body/token içerebildiği için UI'ya aktarılmaz. Allowlist durum
  mesajları kullanılır; token/parola loglama veya analitik yoktur. React Query mutation değişkenlerine
  credential/token konmaz; geçici işlem referansı tamamlanınca temizlenir, sonuç token taşımaz.
- Kimlik değişince QueryClient ve DEMO belleği temizlenir. Query key kullanıcı kimliğini içerir.
  Gerçek veri yetkilendirmesi backend'e aittir; UI guard veri güvenliğinin yerine geçmez.

Logout önce bellek ve SecureStore'u temizler, sunucu iptalini best effort gönderir. Çevrimdışıyken
uzak oturumun anında iptal edildiği iddia edilmez; server TTL/rotation politikası geçerlidir.
Delete başarısızsa token yerine signed-out tombstone yazılır. Her ikisi de başarısızsa uygulama
normal girişe izin vermeyen depolama hata ekranında kalır; tekrar temizleme veya cihazdan uygulama
verilerini silme gerekir. AsyncStorage/web fallback eklenmedi; hedef Android native'dir.

`Stack.Protected` anonim/korumalı/oturum bekleme rotalarını ayırır; navigator yüklenirken de mount edilir.
Bekleme, çıkış ve depolama hata durumu özel `session` rotasıyla gösterilir. Logout korumalı geçmişi kaldırır.

## Bağımlılıklar ve resmi uyumluluk

Tek yeni paket **`expo-secure-store 58.0.3`**, manifest aralığı `~58.0.3`, lock dosyasında kesin sürüm.
`npx.cmd expo install expo-secure-store` kullanıldı; app.json'a plugin eklendi. Mevcut bağımlılıkların
sürümleri değiştirilmedi: Expo 58.0.26, RN 0.88.1, React 19.3.0, TypeScript 6.0.3, Router 58.0.32.
Expo Doctor 20/20; SDK veya toplu major güncelleme/audit force uygulanmadı.

[Expo SDK 58](https://docs.expo.dev/versions/v58.0.0/),
[SecureStore SDK 58: önerilen sürüm, Expo Go ve Android backup](https://docs.expo.dev/versions/v58.0.0/sdk/securestore/),
[Expo Router protected routes](https://docs.expo.dev/router/advanced/protected/),
[Expo ortam değişkenleri](https://docs.expo.dev/guides/environment-variables/),
[Axios interceptors](https://axios-http.com/docs/interceptors),
[TanStack mutations](https://tanstack.com/query/latest/docs/framework/react/guides/mutations).

SecureStore Expo Go içinde vardır; bu kullanım için yalnız paket eklenmesi development build
zorunluluğu doğurmaz. Telefonda Expo SDK 58 destekleyen Expo Go gerekir. SDK uyumsuz Expo Go varsa
uygun sürüm veya development build gerekir. EAS hesabı/build/deployment oluşturulmadı.

## Windows PC ve Android LAN bağlantısı

1. SQL için mevcut EVORA Compose servisini kullanın; başka projelerin container/portlarını değiştirmeyin.
   Gerçek şifreler yalnız ignore edilen kök `.env` dosyasındadır. `Auth__*` ve SQL bilgileri mobile'a taşınmaz.
2. Windows `ipconfig` ile Wi-Fi IPv4 adresini bulun; örnekte `192.168.1.20` yerini gerçek adresle değiştirin.
   Telefon ve PC aynı güvenilir özel Wi-Fi ağında olsun; misafir ağı/AP client isolation kapalı olmalıdır.
3. Repo kökünde **ayrı bir PowerShell terminalinde**, yalnız Development için:

   ```powershell
   . ./backend/scripts/Set-DevelopmentEnvironment.ps1
   $env:ASPNETCORE_ENVIRONMENT = 'Development'
   $env:AllowedHosts = 'localhost;127.0.0.1;192.168.1.20'
   & ./.tools/dotnet/dotnet.exe run --no-launch-profile --project backend/src/Evora.API --urls 'http://0.0.0.0:5080'
   ```

   `0.0.0.0` bind adresidir; telefonun API URL'si değildir. Bu terminal kapanınca process ortamı biter.
   Backend'in varsayılan AllowedHosts değeri loopback ile sınırlıdır; LAN IP'yi yalnız bu development
   process'inde eklemek gerekir. Production host/HTTPS kontrollerini kaynakta gevşetmeyin.
4. Windows Defender Firewall gerekiyorsa yalnız özel ağ profilinde, yalnız geliştirme portu 5080 ve
   yerel subnet kapsamıyla izin verin. Firewall'u kapatmayın; SQL 14333'ü telefona açmayın.
5. Telefon tarayıcısında `http://192.168.1.20:5080/health/live` ve `/health/ready` erişimini kontrol edin.
   Bu adım gerçek auth testi değildir ama ağ/host/firewall sorunlarını ayırır. PC'de port çakışırsa başka
   servisi durdurmayın; seçilen development portunu bind, firewall ve mobile URL'de birlikte değiştirin.
6. `mobile/.env` mevcutsa koruyup sadece public adresi düzenleyin. Yoksa:

   ```powershell
   cd mobile
   Copy-Item .env.example .env
   # .env içindeki örnek adresi gerçek PC IPv4 adresiyle değiştirin.
   npm.cmd ci
   npx.cmd expo start --lan --clear
   ```

   `EXPO_PUBLIC_API_URL=http://192.168.1.20:5080` yalnız origin'dir; `/api` eklemeyin.
   QR'ı Expo Go ile okutun. URL değişince Metro'yu yeniden başlatın. Telefon `localhost`u telefonun
   kendisi olarak yorumlar; Android emülatörde PC için `10.0.2.2` kullanılabilir.
7. Expo QR bağlantısı ile backend bağlantısı ayrıdır. Metro açılıyor fakat API açılmıyorsa URL,
   AllowedHosts, Windows private firewall, VPN ve Wi-Fi izolasyonunu kontrol edin. Tunnel açmak
   otomatik olarak backend'i erişilir yapmaz. Port forward/public tunnel bu fazda kurulmadı.

**HTTP yalnız güvenilir yerel Development testi içindir; test hesabı/parolası kullanın.** Auth verisi
HTTP üzerinde şifrelenmez. Release (`__DEV__ === false`) HTTP origin'ini istemcide reddeder; public
HTTPS API, geçerli cihazca güvenilen sertifika ve backend production ayarları zorunludur. Özel development
build Android cleartext policy yüzünden HTTP'yi reddederse güvenilen yerel HTTPS kullanın; release için
global cleartext/TLS bypass açmayın. Backend production auth HTTP'yi ayrıca reddeder.

## Şifre sıfırlama ve SMTP blokajı

Production SMTP adaptörü hâlâ yoktur. 503 durumunda UI hizmetin kullanılamadığını, e-posta gönderiminin
doğrulanmadığını söyler; sahte başarı göstermez. 202 de teslim veya hesap varlığı kanıtı değildir.

Development kodu sadece backend `Development`, gerçek loopback adresi ve ayrı güçlü
`X-Evora-Dev-Key` koşullarındaki `/api/dev/auth/reset-token` endpoint'inden, geliştirici PC'sindeki
özel test yöntemiyle alınır. Anahtar kök ignore `.env`/process ortamında kalır; **EXPO_PUBLIC'a ve telefona
yazılmaz**. LAN üzerinden bu özel endpoint'in 404 vermesi beklenir. Inbox tek okumalı ve RAM'dedir;
backend restart ederse yeniden forgot talebi gerekir. Kod 15 dakika/tek kullanımlıdır.

Manuel geliştirmede PC'de alınan tek kullanımlık kodu, test hesabı için telefonun sıfırlama alanına
güvenli biçimde aktarın. Kodu terminal transkripti, ekran görüntüsü, issue veya loga koymayın.
Mobil tokenı URL/deep-link/query parametresinden almaz; yalnız secure-entry form belleğinde tutar ve
işlem sonrası temizler. Gerçek e-posta teslimi veya production deep link çözümü bu fazda eklenmedi.

## Otomatik doğrulama

| Kontrol | Sonuç |
| --- | --- |
| `npm.cmd run typecheck` | Başarılı |
| `npm.cmd run lint` | Başarılı |
| `npm.cmd test -- --silent` | 107/107, 8 suite, 0 başarısız, 0 skip |
| `npx.cmd expo-doctor` | 20/20 |
| `npx.cmd expo export --platform android --output-dir dist/phase-2b --clear` | Android Hermes `.hbc` başarılı |
| `backend/scripts/Test-Authentication.ps1` | 52/52, 0 başarısız, 0 skip; 31 gerçek SQL integration + 16 unit + mevcut 5 |
| Gerçek Axios → Kestrel → SQL Server smoke | 15/15 kabul adımı başarılı |
| Gerçek `SELECT 1`, migration incelemesi | Başarılı; hedef yalnız yerel Evora:14333, pending 0 |

Mevcut 50 mobil test silinmedi/skip edilmedi. Demo auth varsayımları gerçek auth guard ve test-only
Axios server fixture'ına uyarlandı. Ürün kodunda fake auth veya test bypass yoktur. Yeni testler:
başarılı/hatalı/duplicate auth, `/me` doğrulaması, Zod kuralları, expiry, restore, refresh rotation,
single-flight 401, ikinci 401 sınırı, offline/timeout, logout/geç yanıt yarışı, storage hatası,
public/protected nav, gerçek profil ve forgot 503/reset ekranları. SecureStore native testleri
mock adapter sözleşmesini kontrol eder; hardware kabulü sayılmaz.

Dağılım: mevcut 50 + oturum yaşam döngüsü 23 + Axios/config 14 + auth navigasyon/ekran 14 +
SecureStore adapter 6 = **107**. TypeScript/lint ve tam testler son kaynak değişikliğinden sonra
tekrar başarılı oldu; final Doctor 20/20 ve Hermes export da son kaynaklarla yeniden çalıştırıldı.

Canlı smoke bellekte storage test double kullanarak ürünün aynı `AuthSession`/Axios katmanını gerçek
HTTP adapter ile çalıştırdı. Register→login→me, duplicate409, yanlış login401, restore rotation,
eşzamanlı expiry single-flight, logout sonrası sunucu401, development forgot202, korumalı PC reset
teslimi, reset204, token reuse401, eski parola401 ve yeni parola login doğrulandı. Bu fiziksel cihaz
ve SecureStore testi değildir. Sadece üretilen rastgele test kimliği ve ona ait audit/request kayıtları
scope doğrulanarak temizlendi; başka kullanıcı veya veritabanına dokunulmadı. API test process'i durduruldu;
mevcut SQL servisi açık bırakıldı. Kanıtlar ignore edilen `.artifacts/phase-2b/` altında; secret içermez.

Kontrol geçmişindeki başarısızlıklar: İlk üç eski UI testi yeni auth hedefi/buton adı nedeniyle
başarısız oldu ve gerçek sözleşmeye uyarlandı. Yeni testte çıkıştan sonra kapalı rotaya zorla
`router.push('/tasks')` çağrısı SDK 58 test ortamında update döngüsü/Node heap hatası üretti; başarılı
sayılmadı. Test gerçek kullanıcı çıkışı ve `canGoBack() === false` kontrolüne dönüştürüldü; anonim
korumalı başlangıç deep link'i ayrı testte doğrulandı. Aktif oturumdan çıkış sonrası dış deep-link
yeniden açma davranışı fiziksel cihaz kabulünde ayrıca bekliyor. İlk Hermes denemesi kısıtlı ortamda
derleyici çalıştırma hatası verdi; normal Windows izinleriyle aynı komut başarılı oldu. Son tam
çalıştırmaların sonuçları esas alınır; önceki bu hatalar gizlenmedi.

## Güvenlik bulguları: açık

Kurulum öncesi lockfile kopyası aynı gün registry audit ile ayrıca ölçüldü; kullanıcı lockfile'ı geri
alınmadı. Tek sürüm farkı SecureStore eklenmesidir.

| npm audit profili | Önce | Sonra |
| --- | --- | --- |
| Tüm bağımlılıklar | 78: 72 high, 6 moderate | 79: 73 high, 6 moderate |
| `--omit=dev` | 67: 61 high, 6 moderate | 67: 61 high, 6 moderate |
| All/prod sayısal farkı | 11 high | 12 high |

Ek raporlanan düğüm `@types/jest → expect` yayılımıdır; yeni SecureStore advisory'si raporlanmadı.
Bu sayılar birbirinden bağımsız 79 zafiyet veya Android runtime exploit kanıtı değildir. Prod npm
ağacı Expo CLI/build paketlerini de kapsar; otomatik olarak cihaz runtime riski sayılmaz.
Phase 0.5 sınıflandırması/raporu korunur; bu faz güvenlik düzeltme fazı değildir.

Bilinen kökler: `picomatch` ReDoS [GHSA-fc5q-39xc-vjpf](https://github.com/advisories/GHSA-fc5q-39xc-vjpf),
`minimatch` amplification [GHSA-g3hv-75wg-m249](https://github.com/advisories/GHSA-g3hv-75wg-m249),
`glob` iptal sonrası filesystem traversal [GHSA-3g3m-2fjr-6pw4](https://github.com/advisories/GHSA-3g3m-2fjr-6pw4).
Detaylı paket sürümleri/zincirler ve çalışma ortamı için [Phase 0.5](phase-0.5-security-review.md).
Audit kapatılmadı/bastırılmadı; force, override veya Expo downgrade yapılmadı. Uyumlu upstream
düzeltmesi ve runtime/build ulaşılabilirlik değerlendirmesi hâlâ release kapısıdır.

## Fiziksel Android kabulü — YAPILMADI

Aşağıdakiler uzaktan yapılmış sayılmadı; test hesabıyla cihaz modeli, Android/Expo Go sürümü ve sonucu kaydedin.

- [ ] Açık/koyu tema; küçük ekran/büyük metin; klavye/parola alanları; TalkBack etiket ve hata duyuruları.
- [ ] Onboarding → kayıt; geçersiz e-posta/zayıf parola/tekrar uyuşmazlığı; gerçek kayıt/giriş → gerçek profil.
- [ ] Duplicate ve yanlış parola/429; offline ve yanlış API adresinde gerçek hata, DEMO oturumu açılmaması.
- [ ] Hane/görev/alışveriş DEMO etiketleri; gerçek API'ye domain kaydı gönderilmemesi.
- [ ] Uygulamayı zorla kapat/aç; SecureStore restore ve `/me`; hesaba ait profil, flash demo profil olmaması.
- [ ] Access süresini (backend varsayılan 5 dakika) beklet, foreground ve profil isteğinde tek rotation.
- [ ] Refresh sırasında ağı kes; yeniden denemede eski tokenı tekrar tüketmeden güvenli çıkış.
- [ ] Logout → Android geri/predictive back; korumalı geçmişin açılmaması. Açık uygulamaya dış deep link
      ile korumalı rota yeniden gönderme; anonime yönlenme ve update döngüsü olmaması ayrıca doğrulansın.
- [ ] Offline logout ve tekrar açılışta oturumun geri gelmemesi; server iptali online olduğunda ayrıca doğrulansın.
- [ ] Aynı cihazda farklı test hesabına geçince eski profil/query/DEMO değişikliklerinin temizlenmesi.
- [ ] Forgot503 doğru hizmet mesajı; development PC koduyla reset, kodun tek kullanımlı olması ve eski şifrenin reddi.
- [ ] Native SecureStore, cihaz kilidi/backup/uygulama verisi silme; Expo Go yerine development build kullanılıyorsa
      Android ağ/cleartext politikasının da kabulü. APK signing/release dağıtımı bu fazda yapılmadı.

## Phase 3 kararı

**Genel kabul / production: NO-GO.** Mobil entegrasyon ve yerel API/SQL kontrolleri başarılı olsa da
fiziksel Android/TalkBack/SecureStore kabulü (özellikle çıkış sonrası dış deep link), bilinen npm
bulguları ve production reset teslimi/SMTP blokajı kapanmadı. Phase 2A'daki TLS, issuer/key rotation,
çok instance rate limit, audit retention, en az yetkili SQL hesabı ve e-posta sahipliği/MFA sınırlamaları
değişmedi. Kapalı geliştirmede sonraki faz planlanabilir; yeni ürün modülü veya deployment uygulanmadı.
