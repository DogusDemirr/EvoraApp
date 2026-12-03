# Phase 2C.1 — Authentication Bug Fix & UX Improvements

21 Kasım 2026. Kapsam yalnız auth hata yönetimi, kayıt başarı deneyimi, navigasyon ve doğrulamadır.
Backend sözleşmesi/güvenliği, hane/görev/alışveriş DEMO içerikleri, SQL şeması ve paket sürümleri korunur.

## Doğrulanan kök nedenler

### 1. Hatalı login formu kaldırıyor ve hata kayboluyordu

`AuthSession.login` catch bloğu gerçek logout ile aynı `end()` metodunu kullanıyordu.
401/network veya post-login doğrulama hatası şu zinciri oluşturuyordu:

`authenticating → signing-out → session rotası → anonymous → / (welcome)`.

`signing-out`, public auth grubunu kapattığı için AuthScreen unmount oluyordu. Formun yerel
`setFailure` çağrısı artık görünür giriş formuna ulaşamıyordu; e-posta da yeni mount sırasında kaybolabiliyordu.
Önceki hızlı promise fixture'larında ara durumlar React batching içinde görünmeyebiliyordu.

Yeni regresyon önce kırmızı çalıştırıldı: login401 sonrasındaki ikinci SecureStore temizliği bir
deferred promise ile geciktirildi. E-posta input'u kayboldu; ekranda `Oturum kapatılıyor` görüldü.
Düzeltmeden sonra aynı geciktirilmiş işlem boyunca form mount kalıyor ve 401 mesajı girişte gösteriliyor.

**Düzeltme:** Başarısız public login, logout değildir. Login catch sadece aday oturumun belleğini/
güvenli depolamasını temizler; temizleme boyunca `authenticating`, ardından mesajlı `anonymous` kalır.
Gerçek logout/refresh iptali için `signing-out` ve epoch koruması devam eder. Depolama güvenle
temizlenemiyorsa eski `storage-error` blokajı korunur; güvenlik uğruna hata ekranı gösterilmesi engellenmedi.

### 2. Doğru bilgilerden sonra gizlenen ara adım hatası

Backend login200 tek başına authenticated kabul edilmez. Gerçek sıra:

`login200 → token yanıtı Zod doğrulaması → /me200 ve kullanıcı eşleşmesi → SecureStore yazma → authenticated`.

Önceden `/me` veya yazma başarısızlığı da yukarıdaki logout yoluna düşüp welcome'a gidiyordu;
hesap doğrulaması, yanlış parola ve cihaz depolaması nedenleri kullanıcıya ayırt edilemiyordu.
Artık `/me` hatası `profile`, depolama hatası `storage` olarak güvenli mesajla girişte kalır.
Hatalı aday refresh tokenı iptal edilir; sahte authenticated durum oluşturulmaz.

Tamamen başarılı 200→me200→yazma zincirinden welcome'a dönüş, bu çalışmanın gerçek API ve aşamalı
UI testlerinde yeniden üretilmedi. Kullanıcının Android cihazındaki geçerli parola denemesinin hangi
ara adımda bozulduğuna ilişkin HTTP/cihaz kaydı elimizde yoktur; o tekil sebep kesinleşmiş gibi
raporlanmaz. Doğrulanan ara-hata davranışı düzeltildi; fiziksel cihazdaki son kabul hâlâ gereklidir.

### 3. Kayıt başarı deneyimi yoktu

Backend register **201 + UserProfile** döndürür; token döndürmez. Mobil `register` helper'ı kayıt
sonrası otomatik login yapıyordu. Başarı ekranı olmadığı gibi, hesap oluşturulsa bile arkasındaki
login/me/depolama hatası kayıt sonucunu da belirsizleştiriyordu.

**Düzeltme:** UI register helper'ı yalnız kayıt endpoint'ini çağırır. Beklenen 201 ve geçerli profil
yanıtı doğrulanınca ekran içi başarı görünümü açılır. Login/token üretimi ancak kullanıcının ayrı
giriş işleminde gerçekleşir. Belirsiz timeout veya beklenmeyen 200 başarı ekranı açmaz.

### 4. Gizli tab index fazladan geri adımı üretiyordu

Yeni başarılı login testinde `canGoBack()` true oldu. `(tabs)/index` gizli bir sekme olarak `/` alias'ını
tutuyor ve tekrar `Redirect` ile Today açıyordu. Bu ekstra geçiş login sonrası geri yığınında kalıyordu.

Gereksiz iki satırlık index redirect dosyası kaldırıldı (başlangıç kopyası `.artifacts/phase-2c-1/`
altında korundu). Tabs için `anchor: 'today'` ve `backBehavior="initialRoute"` kullanılır. Tek post-auth
hedef `getAuthenticatedDestination()` üzerinden Bugün'dür; public/korumalı guard hedefleri açık kalır.
Yeni başarılı login testlerinde auth geçmişine geri adım kalmıyor; önceki zorla rota döngüsü testleri de geçiyor.

## Kayıt başarı tasarımı

`RegistrationSuccess` mevcut Page/Card/Button/Text/Icon, spacing/radius ve light/dark tokenlarını kullanır:

- Büyük, 104 dp yuvarlak açık yeşil/teal yüzey içinde zarif onay ikonu; renk tema accent tokenıdır.
- **Hesabın başarıyla oluşturuldu!**
- **EVORA'ya hoş geldin. Artık hesabınla giriş yapabilir ve evini düzenlemeye başlayabilirsin.**
- Birincil **Giriş Yap** butonu public giriş rotasını `replace` ile açar.

Başarı yalnız mevcut kayıt ekranının belleğinde tutulur; deep link/query parametresiyle taklit edilemez.
Şifre girişe aktarılmaz; e-posta prefill opsiyonu bu fazda kullanılmadı. Böylece e-posta da Router
URL/geçmişine yazılmaz. Buton sonrası başarı formuna geri dönülmez. Başarı ekranında form geri butonu
yoktur; native geri ancak önceki public ekrana dönebilir, hesap oluşturmayı tekrar çağırmaz.
Ekran yeniden başlatılırsa eski başarı saklanmaz.

Submit kilidi async Zod doğrulamasından **önce** alınır. Hem form ref'i hem mutation action referansı
eşzamanlı tekrar girişi engeller; loading/disabled buton davranışı korunur. Backend duplicate/unique/rate
limit güvenliği değiştirilmedi. Timeout hesabın kesin oluşmadığı anlamına gelmez; sahte onay verilmez,
yeniden kayıt öncesinde giriş denemesi/duplicate409 güvenli yolu kullanılabilir.

## Login hata eşleştirmesi

| Durum | Arayüz / davranış |
| --- | --- |
| Boş/kısa/zayıf parola, geçersiz e-posta | Zod/input hatası; request ve redirect yok |
| Login401 | **E-posta adresi veya şifre hatalı.** Girişte kalır; refresh isteği yok |
| Login400 | Genel kontrol mesajı ve input altında e-posta/şifre alanını inceleme mesajları |
| Login403 | İşleme şu anda izin verilmediği açıklanır; public form kalır |
| Login429 | **Çok fazla giriş denemesi yapıldı. Lütfen daha sonra tekrar deneyin.** |
| Login500/503 | Sunucunun işlemi tamamlayamadığı açıklanır; SMTP mesajı login'e taşınmaz |
| Timeout / offline | Ayrı zaman aşımı veya bağlantı mesajı; e-posta korunur, yeniden giriş mümkün |
| Login200 fakat me401/diğer me hatası | Profil doğrulanamadı mesajı; yanlış parola denmez; aday oturum iptal |
| Login200/me200 fakat SecureStore yazma hatası | Güvenli depolama mesajı; authenticated veya welcome'a geçiş yok |

Backend'in mevcut 400 ProblemDetails yanıtında alan bazlı `errors` haritası yoktur. Bu faz backend
sözleşmesini değiştirmedi: hangi alanın kesin hatalı olduğu uydurulmaz, ilgili inputlara güvenli
inceleme mesajı verilir. Keyfi server title/body/PII gösterilmez. Şifre gönderimden sonra temizlenir;
sunucu kaynaklı input hataları temizleme sırasında kaybolmaz.

Hatalar mevcut card/danger tokenları, canlı ekran okuyucu duyurusu ve EvoraTextInput hata alanlarıyla
gösterilir. Auth hata durumu `anonymous + message` olarak ifade edilir; restore ve logout loading
durumlarından ayrıdır. Axios request/config hata nesneleri UI'ya/loglara aktarılmaz.

## Navigasyon ve gelecekteki hane kararı

- Guard tek yönlendirme sahibidir; submit içine rastgele başarı redirect'i eklenmedi.
- `entry: 'sign-in'` yalnız bellekte tutulan, public giriş niyetidir. Logout/sona eren oturum girişe
  döner; başlangıç restore'unda boş depo onboarding açabilir. Bu alan her state yayınında açıkça
  güncellenir/sıfırlanır; SecureStore'a veya başka kalıcılığa yazılmaz.
- Restore bitmeden public form veya korumalı içerik açılmaz. Başarısız public login sırasında
  `signing-out` yayınlanmadığı için form gereksiz remount edilmez.
- Login başarısı me/yazma tamamlandıktan sonra guard üzerinden doğrudan Bugün'e gider.
- `getAuthenticatedDestination()` gerçek hane sözleşmesi geldiğinde setup/Bugün kararının tek
  noktasıdır. Şimdilik kontrollü DEMO ana akışı döndürür. DEMO hane varlığı gerçek üyelik kanıtı sayılmaz;
  gerçek hane sorgusu veya API'si eklenmedi.
- Logout → giriş, korumalı deep link → giriş, geri tuşu/public geçmiş, restore ve önceki
  `push/replace/navigate('/tasks')` döngüsü regresyonları korunur.

Resmi referanslar: [Expo SDK 58 Router](https://docs.expo.dev/versions/v58.0.0/sdk/router/),
[Protected routes](https://docs.expo.dev/router/advanced/protected/),
[Tabs](https://docs.expo.dev/router/advanced/tabs/),
[Router anchor ayarları](https://docs.expo.dev/router/advanced/router-settings/).

## Dosyalar

| Dosya | Değişiklik |
| --- | --- |
| `mobile/src/auth/session.ts` | Public form hata temizliğini logout'tan ayırma; profil/depolama hata bağlamı; public entry niyeti |
| `auth/types.ts`, `auth/AuthNavigator.tsx` | Bellekte entry metadata ve tek guard hedefleri |
| `auth/hooks.ts`, `auth/system.ts` | Register-only UI helper, çift action kilidi, kesin201 yanıt doğrulaması |
| `auth/copy.ts`, `auth/formErrors.ts`, `auth/navigation.ts` | Türkçe metinler, HTTP bağlam eşleştirmesi, tek post-auth karar noktası |
| `screens/AuthScreen.tsx`, `screens/RegistrationSuccess.tsx` | Form hata/pending/submit ve gerçek kayıt başarı görünümü |
| `src/app/(tabs)/_layout.tsx`, kaldırılan `(tabs)/index.tsx` | Today anchor; gizli redirect/back adımı kaldırma |
| `__tests__/auth-bugfix.test.tsx` | 24 yeni regresyon |
| Mevcut auth/navigation testleri ve fixture | Yeni register→başarı→login ve logout→login sözleşmesi; async depolama kontrolü |
| README / bu belge | Güncel kabul bağlantısı ve rapor |

DEMO domain ekranları, backend kaynakları, auth API sözleşmesi, Compose ve migration değiştirilmedi.
Yeni/değişen bağımlılık **yok**; lockfile SHA-256 başlangıçla aynıdır.

## Doğrulama sonuçları

| Kontrol | Son sonuç |
| --- | --- |
| `npm.cmd run typecheck` | Başarılı |
| `npm.cmd run lint` | Başarılı |
| Mobil unit/integration | **143/143**, 10 suite, 0 başarısız, 0 skip |
| Backend testleri | **52/52**, 0 başarısız, 0 skip; 31 gerçek SQL + 16 unit + mevcut 5 |
| `npx.cmd expo-doctor` | **20/20** |
| Android Hermes export | Başarılı; `mobile/dist/phase-2c-1/`, yaklaşık 3.7 MB `.hbc` |
| Gerçek Axios → Kestrel → SQL kabulü | **16/16** |
| Gerçek SQL SELECT 1 / pending migration | Başarılı / **0** |

Mevcut **119** test silinmedi/skip edilmedi. Yeni **24** test; kayıt başarısı/hataları/timeout/beklenmeyen
200, başarıdan giriş, light/dark onay, çift submit, eksik parola, login401/400/403/429/500/503,
timeout sonrası tekrar deneme, me401, depolama yazma hatası ve geciktirilmiş me/yazma sırasını kapsar.

Başlangıçtaki iki yeni regresyon kırmızıydı (formun kaybolması ve başarı ekranının olmaması).
Ara tam çalıştırmada eski auto-login/welcome hedefi bekleyen beş assertion yeni UX'e uyarlandı.
Sonraki iki başarılı login testi gizli index geri adımını yakaladı; index/anchor düzeltmesiyle geçti.
Bu hatalar saklanmadı; son tam çalıştırma 143/143'tür.

Gerçek wire izi yalnız method/path/status içerir: register201, yanlış login401, doğru login200,
me200, duplicate409, refresh200, logout204 ve iptal sonrası me401 doğrulandı. Ayrıca restore/rotation,
tek kullanımlık development reset ve eski/yeni parola kontrolleri geçti. Test-only storage bellek
adapter'ıdır; bu sonuç **Android SecureStore testi değildir**. Korumalı dev reset anahtarı yalnız
PC process ortamında kaldı. Token/parola/reset kodu/kullanıcı profili loglanmadı.

Sadece üretilen UUID kapsamlı test hesabı ve ona ait audit/reset/session kayıtları hedef doğrulanarak
temizlendi (1 kimlik). Başka kullanıcı/veritabanı/container değiştirilmedi. Test API process'i kapatıldı;
mevcut SQL servisi açık bırakıldı. Kanıtlar ignore edilen `.artifacts/phase-2c-1/` altında.

Komutlar:

```powershell
cd mobile
npm.cmd run typecheck
npm.cmd run lint
npm.cmd test -- --silent
npx.cmd expo-doctor
npx.cmd expo export --platform android --output-dir dist/phase-2c-1 --clear
# Repo kökünde:
powershell -NoProfile -ExecutionPolicy Bypass -File backend/scripts/Test-Authentication.ps1
```

## Güvenlik ve Android kabulü

Güncel npm audit: **all22 / prod20 moderate**, 0 high/critical. Audit her iki profilde de exit1;
bulgular bastırılmadı. `glob`/`minimatch` ve araç zinciri ulaşılabilirlik değerlendirmesi açık.
Paket güncellenmedi/force kullanılmadı. Önceki picomatch advisory geri çekilmesi ve sayı değişimi için
[Phase 2C raporu](PHASE_2C_AUTH_STABILIZATION.md#bağımlılıklar-ve-güncel-güvenlik-durumu).
Production SMTP/reset teslimi hâlâ eksik; forgot503 mesajı ve backend güvenlik kontrolleri korunur.

**Bu düzeltmeyle fiziksel Android yeniden testi yapılmadı.** Kullanıcının önceki cihaz hata gözlemi
geçerlidir; yeni kabul tamamlanmış sayılmaz. [Windows LAN/AllowedHosts/firewall/HTTPS ve QR adımları](PHASE_2C_AUTH_STABILIZATION.md#android-cihazda-çalıştırma)
korunur. Uygun SDK58 Expo Go ile test için mobile içinde: `npx.cmd expo start --go --lan --clear`.
Gerçek test hesabı yerine geliştirme hesabı kullanın; API adresi yalnız public LAN origin olmalı.

- [ ] Gerçek kayıt → yeşil onay → Giriş Yap; parola boş, otomatik login yok.
- [ ] Doğru login → yüklenme → gerçek me profili → Bugün; geri welcome'a dönmüyor.
- [ ] Yanlış/boş/kısa parola; doğru hata girişte kalıyor, e-posta korunuyor ve yeniden giriş yapılabiliyor.
- [ ] Login sırasında timeout/offline, ardından tekrar bağlantı; sahte başarı veya welcome'a atma yok.
- [ ] Logout → giriş; geri tuşu ve dış `/tasks`/liste deep link koruması; önceki redirect döngüsü yok.
- [ ] Force-stop/restart ile SecureStore restore; yanlış public ekran flash olmaması.
- [ ] Açık/koyu tema, küçük ekran/büyük metin, klavye ve TalkBack hata/onay duyuruları.
- [ ] Cihazın gerçek SecureStore davranışı; depolama/profil hatası varsa yalnız güvenli mesaj ve
      operasyon/HTTP durumu kaydedilsin; token, e-posta, parola veya reset kodu paylaşılmasın.

## Phase 3 kararı

**NO-GO — fiziksel Android auth kabulü bekliyor.** Otomatik ve gerçek API/SQL doğrulamaları başarılı;
ancak daha önce cihazda görülen semptomların bu sürümle kapandığı telefonda tekrar doğrulanmalı.
Production ayrıca SMTP ve açık güvenlik/operasyon kapıları nedeniyle blokludur. Phase 3 uygulanmadı.
