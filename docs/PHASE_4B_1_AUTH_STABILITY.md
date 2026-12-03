# Phase 4B.1 — Authentication stability

27 Kasım 2026. Yalnız auth liveness, development tanısı ve regresyon koruması.
Backend sözleşmesi, JWT, authorization, SecureStore anahtar/erişim ayarları,
refresh rotation, household ve shopping iş kuralları değiştirilmedi. Yeni paket,
migration, domain özelliği veya production deployment yoktur.

## Sonuç ve kanıt sınırı

**Kullanıcı güncel kodla fiziksel Android'de “Şimdi giriş sağladı” yanıtını verdi.**
Bu, bu denemedeki temel giriş için kullanıcı bildirimli PASS'tir. Önceki takılmanın
cihaz trace'i alınmadı; hangi native/network await'inin takıldığı cihaz üzerinde
kesin olarak saptanmış değildir. Emülatör/ADB PATH'te ve standart yerel Android SDK
konumunda yok; otomatik Android UI E2E çalıştırılmadı.

İki kontrollü kusur, düzeltme öncesi başarısız testlerle kanıtlandı:

1. **Sınırsız SecureStore await'i.** AuthSession'ın serialized clear/write/read
   kuyruğu native promise'in tamamlanmasını sınırsız bekliyordu. Mevcut Axios
   10 saniyelik network timeout'u bu native işlemleri kapsamaz. Hiç dönmeyen
   storage.clear ve storage.write double'larında 17 saniye sanal zaman sonrasında
   login hâlâ settled değildi; state authenticating kalıyordu. İki test önce FAIL,
   storage deadline düzeltmesinden sonra PASS oldu. Bunlar native cihazın gerçekten
   bu şekilde davrandığının kanıtı değil, uygulamanın bu hata koşuluna açık olduğunun
   deterministik kanıtıdır.
2. **Remount sonrası yerel/global loading ayrışması.** /me beklerken AuthScreen
   yeniden mount edilince RHF isSubmitting false oluyor, global auth authenticating
   sürmesine rağmen yeni buton busy/disabled olmuyordu. Tam root/Router/query
   ağacındaki test önce FAIL, global auth durumu ile loading birleştirilince PASS oldu.
   Bu kusur tek başına telefondaki sonsuz spinner olayının kanıtı değildir.

**Regresyonu getiren belirli bir Phase 4B değişikliği kanıtlanamadı.** Git'te commit
yok; dosyalar başlangıçtan beri untracked. Bu nedenle git log/diff ile Phase 3B.2 →
4B karşılaştırması yapılamıyor. Ancak Phase 3C ve 4B LAN testlerinde saklanmış
transpile AuthSession çıktıları, çalışma başındaki session.ts'nin aynı TypeScript
derlemesiyle **birebir eşleşti**. Bu sınıfın Phase 4B'de eski sürüme döndüğü iddiası
desteklenmiyor. Tam proje için tarihsel diff/commit kanıtı yoktur. Geçerli durumu
gözden geçirilmiş commit'lerle sürümlemek sonraki regresyon incelemeleri için gereklidir;
bu çalışmada kullanıcı adına commit/stage yapılmadı.

## Phase 3B.2 ile karşılaştırma

| Olay | Kanıtlanan durum | Bu aşamadaki durum |
|---|---|---|
| 3B.2 | Hane loading'i tab navigator'ını kaldırıyordu; gecikmiş restore explicit login'i tekrar tüketebiliyordu | Sürekli bağlı Tabs ve restore status/epoch korumaları mevcut; eski testler PASS |
| 4B.1 bildirimi | Telefonda spinner; başarısız cihaz trace'i yok | Kontrollü native hang ve form remount açıkları bulundu/düzeltildi; kesin cihaz nedeni hâlâ belirsiz |
| Güncel Android denemesi | Kullanıcı girişin başarılı olduğunu bildirdi | Temel giriş PASS; tüm hata/yeniden başlatma/iki kullanıcı kabulü sayılmaz |

3B.2 çözümü navigator/restore yarışını hedefliyordu; native storage promise'inin
sonlu sürede bitmesini veya remount edilen formun global pending durumunu izlemesini
garanti etmiyordu. Bu nedenle önceki testlerin geçmesi, her native hata durumunun
korunduğu anlamına gelmiyordu. Shopping sorgularının auth promise'ine eklendiğine
dair kaynak veya test kanıtı bulunmadı; rastgele redirect/cache.clear/logout eklenmedi.

## Mevcut sorumluluklar ve doğru sınırlar

```mermaid
flowchart TD
  Root[RootLayout] --> Providers[AppProviders: QueryClient ve identity temizliği]
  Providers --> Session[AuthSession: epoch, storage kuyruğu, restore ve rotation]
  Providers --> Guard[AuthNavigator: sürekli Stack ve Protected guard]
  Guard --> Form[AuthScreen: RHF ve submit kilidi]
  Form --> Login[login HTTP → me doğrulaması → SecureStore yazımı]
  Login --> Auth[authenticated]
  Auth --> Tabs[Sürekli bağlı Tabs]
  Tabs --> HH[Screen HouseholdBoundary: loading / error / setup / içerik]
  HH --> Shopping[Dashboard veya Shopping ekranındaki scoped queries]
```

Ayrı global HouseholdProvider/ShoppingProvider yoktur; bu kaynaklar hook/query
katmanındadır. Root ve tab navigator kendi navigator'larını sürekli döndürür.
Auth authenticated olmadan household query enabled değildir; shopping için ayrıca
aktif hane gerekir. Query key'ler kullanıcı + epoch + hane/liste kapsamlıdır.
Hane/shopping başarısı auth login promise'inin parçası değildir.

Mevcut güvenlik sırası **login → /me doğrulama → SecureStore → authenticated**
korundu. Önerilen akış listesindeki kalıcı yazım/profil adımlarının yerini değiştirmek
yerine mevcut daha sıkı profil-doğrula-sonra-kaydet davranışı bırakıldı. Access bellekte,
refresh SecureStore'dadır. Doğrulanmamış profil veya başarısız storage authenticated
üretmez. Auth sonrası hane/shopping hatası domain error/retry olarak kalır.

## Uygulanan değişiklikler

- `auth/storageDeadline.ts`: serialized işlem **bekleyicisine** 8 saniye deadline.
  Bu bir başarı bekletmesi/race workaround'u değildir: süre dolunca güvenli hata verir.
  Mevcut network request timeout'u 10 saniyedir; toplam login için tek bir 8 saniye
  iddiası yoktur. Native süre bütçesi henüz cihaz percentile ölçümüne dayanmıyor;
  farklı Android cihazlarda izlenmelidir. JS askıya alınırsa timer da resume'u bekler.
- Gerçek native promise iptal edilemez. **Gerçek serialized kuyruk resetlenmez veya
  timeout promise'iyle değiştirilmez.** Geç yazma bitmeden daha yeni clear/write öne
  geçemez. İptali doğrulanmamış storage durumunda storage-error, giriş kapalı ve
  kontrollü retryClear kalır. Yeni kullanıcıya sessiz fallback yoktur.
- `AuthSession`: clear/read/write wait'leri bounded; aday refresh başarısız kabulde
  mevcut mekanizmayla revoke edilir. Geç native yazma + queued clear + yeni login,
  stuck restore, eski refresh/login sonucu için testler vardır. Önceki epoch,
  single-flight rotation ve logout korumaları korundu. İlk clear storage-error
  üretmişse login catch aynı bloke kuyruğu tekrar sınırsız beklemez.
- `AuthScreen`: loading = RHF isSubmitting **veya** global authenticating.
  Remount yeni API login isteği başlatamaz. Component unmount sonrasında setFailure,
  setRegistered, resetField/mutation.reset uygulanmaz. Global auth çalışması tek
  session sahibinde sonlanır; navigator'a rastgele replace eklenmedi.
- Session finally, success/failure için AUTH_SUBMIT_FINISHED üretir. Outcome bu
  girişin sonucuna bağlıdır; eski isteğin sonlanması yeni kullanıcının authenticated
  state'ini kendi başarısı gibi raporlamaz.

Native write timeout'unda aday refresh revoke denenir ve cleanup sıraya alınır.
Hanging native işlem hâlâ tamamlanmazsa uygulama güvenli storage-error'da kalır.
Telefonu/uygulamayı yeniden başlatmadan native API'nin kendisinin düzeleceği garanti
edilemez. Keychain/Keystore devre dışı bırakılmadı, bellekte kalıcı fallback eklenmedi.
Network timeout'unda sunucunun token üretip üretmediği belirsiz olabilir; otomatik
login/refresh replay eklenmedi. Yeni açık login denemesi ayrı sunucu oturumu üretebilir;
backend token expiry/rotation politikası korunur.

## Güvenli development tanısı

`[EVORA flow]` kayıtlarında run, rastgele correlationId (legacy attempt ile aynı),
event, ölçülen durationMs, HTTP status ve allowlist durum/outcome/route/count bulunur.
Legacy olaylar eski tanıyla uyum için korunur. En fazla 120 kayıt yalnız bellektedir.
Production'da logger ve kayıt biriktirme kapalıdır; test edilmiştir. Native stage
alanları yalnız storage-read / storage-write / storage-clear sabitleridir.

Temel olaylar:

```text
AUTH_SUBMIT_STARTED
SECURE_STORE_STARTED → SECURE_STORE_NATIVE_STARTED → SECURE_STORE_COMPLETED / FAILED
AUTH_REQUEST_SENT → AUTH_HTTP_RESULT
ME_HTTP_RESULT
SECURE_STORE_STARTED → SECURE_STORE_NATIVE_STARTED → SECURE_STORE_COMPLETED / FAILED
AUTH_STATE_AUTHENTICATED / FAILED
AUTH_SUBMIT_FINISHED
NAVIGATION_TARGET
HOUSEHOLD_QUERY_STARTED → HOUSEHOLD_QUERY_RESULT
SHOPPING_QUERY_STARTED → SHOPPING_QUERY_RESULT
```

React navigation/query effect'lerinin sırası mikro görev scheduling'i nedeniyle
SUBMIT_FINISHED ile iç içe geçebilir; nedensellik login promise'inin domain sorgusunu
await etmemesidir, tüm event satırları için zorunlu toplam sıra değildir.
SECURE_STORE_STARTED kuyruk beklemesini de kapsar; NATIVE_STARTED yoksa native çağrı
henüz başlamamış olabilir. Sonucu gelmeyen HTTP, native clear/read/write ve navigation
bu şekilde ayrılır. durationMs yalnız ölçülen aralıkta eklenir; bilinmeyen alan ve
dinamik route redakte edilir. Ham body/config, hata nesnesi, token/parola/e-posta,
user/household kimliği veya davet bağlantısı kaydedilmez.

run değişimi modül yeniden kurulmasını gösterir; tek başına tam Metro reload kanıtı
değildir. Aynı run/correlation içinde mount/unmount/path tekrarı JS navigasyonuyla
ilişkilidir. Metro reload/Fast Refresh bilgisi ayrıca değerlendirilmelidir.

## Testler ve CI

Önce FAIL, sonra PASS kanıtları ignore kapsamındaki `.artifacts/phase-4b-1/` altında:
`before.log` (2 storage hang FAIL), `remount-before.log` (remount busy FAIL),
`after-unit.log`, `after-integration.log`, `critical.log`, `mobile-final.log`.
Mevcut testler kaldırılmadı. Yeni dosyalar auth-liveness.test.ts,
auth-remount-p0.test.tsx ve auth-stability-integration.test.tsx'dir.

| Senaryo | Otomatik durum / kapsam |
|---|---|
| Başarılı login/me/household/home; 0/1/çoklu hane | PASS; gerçek root/guard/AppProviders/query ağacı |
| Hane yok; household timeout/404/500; retry | PASS; authenticated domain hata ekranı, sahte boş liste yok |
| Shopping timeout/500/503 | PASS; auth submit settled, oturum korunur |
| Native clear/write hiç dönmüyor; cold read hiç dönmüyor | PASS; fake timer deadline, güvenli error |
| Native write timeout'tan sonra geç dönüyor | PASS; queued cleanup, yeni login'e taşınma yok |
| Restore/refresh gecikiyor; logout/new login | PASS; mevcut epoch ve single-flight regresyonları |
| AuthScreen remount; root guard değişimi | PASS; global busy ve doğru home hedefi |
| Login401/429/500; offline/reconnect; art arda submit | PASS; güvenli hata, yeniden kullanılabilir form, tek istek |
| Unhandled rejection ve runtime fallback | PASS; mevcut testler korundu |
| Logout/login, hesap/hane değişimi, cache, back/deep-link | PASS; önceki auth/shopping suite'leri korundu |
| Development redaksiyon/correlation/duration; production sessizliği | PASS |

Yeni `npm.cmd run test:auth-regression`: 10 dosya, detectOpenHandles, 15 saniye
test timeout'u; kontrollü fake timer ile 8 saniyelik native bekleme sanal zamanda
ilerletilir. Gerçek uzun sleep veya forceExit yoktur. Guard geçiş sayısı, tek login
isteği, pending domain sırasında submit finally ve domain error sonrası auth durumu
assert edilir. Sonsuz router/promise testi assertion/test timeout'u ile başarısız olur.

GitHub Actions mobil job'unda lint sonrası bu suite için ayrı **5 dakika** step
sınırı vardır; mevcut tüm test/coverage adımı korunur. Süreç açık handle ile
çıkamazsa CI adımı timeout ile başarısızdır. GitHub workflow uzaktan çalıştırılmadı;
yerel script sonucu CI çalışmış gibi raporlanmaz. Test sonucu/başarısızlık gizlenmez.

| Kontrol | Sonuç |
|---|---|
| Kritik regresyon suite'i | İki ayrı koşuda 99/99 PASS; normal exit 0, açık handle uyarısı yok |
| TypeScript / ESLint | PASS |
| Tüm mobil testler | 338/338 PASS; 25 suite, 322 mevcut + 16 yeni; 0 FAIL / 0 SKIP |
| Backend | 150/150 PASS, 0 FAIL, 0 SKIP; gerçek SQL dahil |
| Expo Doctor | 20/20 PASS |
| Hermes Android export | PASS; .hbc üretildi |
| Gerçek LAN API + SQL | 9/9 PASS; aynı güncel mobile factory'ler |
| Fiziksel Android temel giriş | Kullanıcı bildirimli PASS: “Şimdi giriş sağladı” |
| Emülatör E2E / Android tüm hata senaryoları | NOT TESTED |

Gerçek LAN testi güncel auth/household/shopping TypeScript factory'lerini gerçek
HTTP adapter ile kullandı; storage bellek double'ıdır. Register/login/me/empty
households/household oluşturma/shopping, ortak kullanıcılar, 409/404 ve arşiv
kontrol edildi. SQL'de oluşturulan alışveriş satırları ve completion doğrulandı.
Yalnız 3 yeni test hesabı ve bunların 2 test hanesi/ilişkili kayıtları temizlendi;
kalan test kullanıcısı 0. Gerçek hesap/hane/alışveriş verisi silinmedi.

API gözlemi: başlangıç health denemesi bağlantı kuramadı; ayrı bir başlatma denemesi
mevcut workspace süreci bildirip güvenli biçimde reddedildi. Bu geçici gözlemlerden
cihaz olayına kesin sebep atanmadı. Son durumda workspace Debug API PID 65304,
tek Evora.API; build DLL zamanı process başlangıcından önce, kontrollü LAN
başlatıcı açılışı logda. Loopback ve 192.168.1.155:5080 readiness 200. PID geçicidir;
gelecekte bu sayıya göre process öldürmeyin. Başka proje/container değiştirilmedi.

## Android tekrar kabulü

Değişen kaynaklar: mobile/src/auth/{session,storageDeadline,system,AuthNavigator},
mobile/src/screens/AuthScreen.tsx, mobile/src/diagnostics/flow.ts,
mobile/src/households/api.ts ve mobile/src/shopping/api.ts. Son iki dosyada yalnız
güvenli query tanısı eklendi; API request sözleşmesi değişmedi. Üç yeni test dosyası,
mobile/package.json test script'i, .github/workflows/ci.yml, README ve bu rapor eklendi/
güncellendi. Backend kaynakları, kullanıcı secret dosyaları ve paket lock'ları değişmedi.

1. API terminali açık kalsın. Telefon ve PC aynı Wi-Fi; telefondan
   `http://192.168.1.155:5080/health/ready` Healthy/200 olmalı. QR bağlantısı API
   erişimini tek başına kanıtlamaz. IP değişirse ignored public URL'yi güncelleyin.
2. `cd mobile`, `npx.cmd expo start --clear --lan`; SDK58 uyumlu mevcut Expo Go ile
   QR + tam reload. Yeni native modül yok. Bu restart yeni kodu/tanıyı yükler;
   root cause yerine cache temizleme çözümü olduğu iddia edilmez.
3. **PASS (kullanıcı):** güncel kodla normal giriş. Sonrasında home/hane ve shopping
   yüklenmesini ayrı kontrol edin; tüm cihaz kabulünün geçtiği anlamına gelmez.
4. **NOT TESTED:** yanlış parola; API kapalı; Wi-Fi kesik/geri; domain loading/hata;
   logout/login ve ikinci hesap; uygulamayı kapat/aç; hızlı çift submit; Android
   geri/deep-link. Her seferinde formun finite hata veya doğru hedefe ulaştığını,
   eski kullanıcının verisinin görünmediğini doğrulayın.
5. Tekrar takılırsa bir denemenin yalnız `[EVORA flow]` kayıtlarını alın. Son
   STARTED/RESULT/NATIVE_STARTED/FINISHED olayları ile correlationId yeterlidir.
   Parola/e-posta/token/response/config veya kişisel veri göndermeyin. Busy butonu
   sonsuz kalırsa süreyi ve uygulamanın background'a alınıp alınmadığını belirtin.

## Açık riskler ve karar

- Cihazdaki önceki takılmanın kesin await'i ve Phase 4B'de bunu getiren spesifik
  değişiklik kanıtlanamadı. Happy-path cihaz PASS'i bu kanıt boşluğunu kapatmaz.
- Native timeout hata koşulu kontrollü double ile üretildi; cihazda native hang
  zorla üretilmedi. Android SecureStore native iptali yok; timeout güvenli error
  sağlar, Keystore'un kendisini tamir etmez.
- Son Phase 4B npm audit: all 22 moderate, omit-dev 20 moderate, high/critical 0;
  glob/minimatch GHSA-3g3m-2fjr-6pw4 ve GHSA-g3hv-75wg-m249 açık izlenir.
  Bu grafik sayıları bağımsız CVE/runtime exploit sayısı değildir. Paketler bu aşamada
  değişmedi; audit bastırılmadı/force-fix yapılmadı. Production SMTP eksikliği sürer.
- Git geçmişi bulunmadığından tam release/baseline karşılaştırması yapılamadı.

**Kalıcı P0 kapanışı ve Phase 4C için NO-GO:** kullanıcı talebindeki kesin kök neden /
hangi değişiklikle geri geldiğinin kanıtı henüz tamamlanmadı. Kodda bulunan açıklar
düzeltildi ve cihaz normal girişi doğrulandı; “kalıcı olarak çözüldü” denmiyor.
Tanı olayları tekrar halinde eksik kanıtı toplayacak şekilde hazırdır. Production
için de NO-GO. Bu aşamada Phase 4C veya başka ürün özelliği uygulanmadı.

Resmî API dayanağı: [Expo SDK58 SecureStore](https://docs.expo.dev/versions/v58.0.0/sdk/securestore/),
[Expo Router SDK58](https://docs.expo.dev/versions/v58.0.0/sdk/router/).
