# P0 Authentication Incident 3 — 4 Aralık 2026

## 1. Android semptomu ve kapsam

Kullanıcı giriş butonunun sürekli döndüğünü bildirdi. İlk cihaz kaydı yalnız `AUTH_REQUEST_SENT` aşamasına kadar ulaşıyordu. API başlatıldıktan sonraki denemede kullanıcı **giriş sağlandığını** bildirdi; cihaz logunda hane seçimi başarılı ve alışveriş sorgusu HTTP 200 / 150 ms görüldü. Bu, temel fiziksel giriş kabulüdür; bütün Android kabulünün tamamlandığı anlamına gelmez. Expo Go/development build türü henüz bildirilmedi.

Çalışma yalnız P0 tanısı, sınırlı düzeltme ve regresyonları kapsar. Backend sözleşmesi, migration, veritabanı şeması, paket sürümleri ve ürün modülleri değiştirilmedi. Kullanıcı kayıtları temizlenmedi. Yeni doğrudan LAN test hesabı oluşturulmadı.

## 2. Olay sırası

1. Backup commit `00cc9d44bf54ca75898ce6c0d4ebe914c76ece1a` ve temiz çalışma ağacı doğrulandı; `fix/p0-auth-incident-3` branch'i açıldı. Backup korunuyor; bu düzeltme commit/push edilmedi.
2. Auth formu, session/restore, SecureStore gerçek native kuyruğu, refresh epoch kontrolü, Axios retry, provider yaşam döngüsü, root guard ve domain sorguları incelendi. Önceki 3B.2/4B.1 önlemleri mevcut.
3. Kullanıcı spinner semptomunu ve `AUTH_REQUEST_SENT` olayını paylaştı.
4. EVORA API sürecinin ve 5080 listener'ının bulunmadığı, LAN health bağlantılarının başarısız olduğu doğrulandı. Mobil public origin fiziksel LAN IPv4 ile eşleşiyordu.
5. Mevcut Release API, Development yapılandırmasıyla başlatıldı. Health/readiness 200 oldu; SQL bağlantısı doğrulandı.
6. Kullanıcı yeni denemede girişin çalıştığını bildirdi. Bu noktaya kadar üretim kaynak kodunda değişiklik yoktu.
7. Ayrı bir çevrimdışı mutation beklemesi regresyonda üretildi, küçük düzeltme uygulandı. Güvenli tanı olayları tamamlandı ve testler genişletildi.

## 3. Kök neden ve kanıt sınırı

**Kanıtlanan operasyonel problem:** doğru LAN adresindeki API çalışmıyordu. API başlatılınca cihazdan temel giriş başarılı oldu. Bu olayda API erişilebilirliği gerçek bir engeldi.

**Henüz kanıtlanmayan bölüm:** önceki cihaz denemesindeki HTTP promise'inin neden hata/timeout ile sonuçlanmadığı. `AUTH_REQUEST_SENT`, Axios çağrısından önce üretilir; native XHR'ın gerçekten gönderdiğini veya süresiz takıldığını tek başına kanıtlamaz. Tamamlanma/başarısızlık/settled olayları o deneme için paylaşılmadı. Cihaz runtime exception veya unhandled rejection kaydı da sağlanmadı. Jest'te hata yolunun unhandled rejection üretmediği doğrulanıyor; bu bir native cihaz kanıtı değildir.

**Ayrı, deterministik olarak üretilen zayıflık:** TanStack Query varsayılan `online` mutation modu, onlineManager çevrimdışıysa login mutation fonksiyonunu çalıştırmadan bekletiyor. Form bu sırada submitting kalıyor. `useLogin` için yalnız `networkMode: 'always'` kullanıldı: kullanıcı işlemi mevcut HTTP transportuna hemen ulaşır; hata gösterilir ve yeniden bağlantı credentials içeren işi kendiliğinden tekrar oynatmaz. `retry: false` ve `gcTime: 0` korunur. Kullanıcının ilk denemesi zaten `AUTH_REQUEST_SENT` aşamasına ulaştığı için **bu ikincil zayıflık o denemenin kanıtlanmış kök nedeni değildir**.

TanStack'ın resmi açıklaması: [network modes](https://tanstack.com/query/latest/docs/framework/react/guides/network-mode). SDK58 rehberleri incelendi: [Expo SDK58](https://docs.expo.dev/versions/v58.0.0/), [SecureStore](https://docs.expo.dev/versions/v58.0.0/sdk/securestore/). Yeni native API/dependency kullanılmadı.

## 4. Önceki önlemler ve mimari inceleme

3B.2 navigator'ın hane yüklenirken değiştirilmesini ve geç restore yarışını; 4B.1 SecureStore bekleyicisinin sınırsız kalmasını ve remount sonrası yerel loading uyumsuzluğunu ele almıştı. Bu önlemler API sürecini ayakta tutmaz ve Query'nin HTTP'den önceki offline mutation kuyruğunu yönetmez. Bunların geri alındığına ilişkin fark bulunmadı.

Session epoch ve single-flight refresh korunuyor; geç restore/refresh yeni oturumu açamıyor. Native SecureStore kuyruğu timeout sonrası sıfırlanmıyor: geç write tamamlanmadan clear öne geçemez. Token doğrulaması veya production HTTPS kuralı gevşetilmedi. Auth promise'i domain sorgularını beklemiyor. Household/finance 403/404/500 auth hatası olarak yorumlanmıyor. İkinci 401 sonrası sınırlı retry ve güvenli oturum sonlandırma mevcut davranış olarak korunuyor.

Provider remount, restore/login/refresh yarışları, background/active ve dil/tema kontrolleri mevcut testlerle kapsanıyor. Paylaşılan tekrarlı fakat sonlanan `households.selection` kayıtları tek başına navigator döngüsünün kanıtı değildir. Rastgele redirect, cache clear, yeni timeout veya logout eklenmedi.

## 5. Değiştirilen dosyalar

- `mobile/src/auth/hooks.ts`: yalnız interaktif auth mutation için offline kuyruk beklemesini kaldırır.
- `mobile/src/auth/system.ts`: login ve `/me` için başlangıç, doğrulanmış tamamlanma ve başarısızlık olayları.
- `mobile/src/diagnostics/flow.ts`: geçmiş olaylarla uyumlu canonical aşama adları.
- `mobile/__tests__/p0-auth-incident-3.test.tsx`: altı ek regresyon.
- `mobile/package.json`: yeni regresyon dosyasını kritik auth komutuna ekler; dependency değişikliği yok.
- Bu rapor.

## 6. Önce kırmızı, sonra yeşil

`regression-before.log`: onlineManager offline iken beklenen `/api/auth/login` hiç çağrılmadı; **1/1 FAIL**. Aynı test bir satırlık mutation modu düzeltmesinden sonra **1/1 PASS** oldu.

Genişletme sırasında explicit retry testinde parola yeniden girilmediği için bir koşuda **102 PASS / 1 FAIL** görüldü. Formun güvenlik amacıyla parolayı temizlemesi doğruydu; test ikinci deneme öncesi parolayı yeniden dolduracak şekilde düzeltildi. Üretim parola temizleme davranışı değiştirilmedi.

Yeni testler: offline kuyruk/hata/explicit retry ve otomatik replay olmaması; finance 403; finance 500; finance 401 tek refresh/retry; yeni session nesnesiyle kalıcı refresh restore; güvenli diagnostic sınırları ve production sessizliği. Router + gerçek uygulama provider ağacı fixture'ı kullanılır; HTTP/native depolama test double'ları fiziksel cihaz yerine geçmez.

## 7. Otomatik kontroller

Sonuç kanıtları gitignore kapsamındaki `.artifacts/p0-auth-incident-3/` altında tutulur; secret/body dump rapora veya repoya eklenmedi.

| Kontrol | Sonuç |
| --- | --- |
| Başlangıç tüm mobil | 532/532 PASS, 40 suite |
| Başlangıç kritik auth | 99/99 PASS, 10 suite |
| Backend Release testleri | 374/374 PASS, 0 skip/fail; 146 unit + 9 sözleşme + 219 gerçek SQL entegrasyon |
| Backend Release build | PASS |
| Son tüm mobil | 538/538 PASS, 41 suite, exit 0 |
| Son kritik auth, üç koşu | 105/105 PASS × 3, 11 suite, her koşu exit 0 |
| TypeScript / ESLint | PASS / PASS, son test eklerinden sonra tekrar çalıştırıldı |
| Expo Doctor | 19/20; exit 1, patch sürüm uyumsuzluğu açık |
| Android Hermes export | PASS; Android `.hbc` üretildi |
| Android emulator UI E2E | NOT TESTED; adb PATH'te bulunamadı |

## 8. API ve SQL

Public mobile origin: **`http://192.168.1.155:5080`**. `.env.development.local` ile fiziksel LAN adresi eşleşti; dosya değiştirilmedi. LAN'dan `/health`, `/health/live`, `/health/ready` 200. `/ready` 404: projede böyle endpoint yok; doğru readiness `/health/ready`.

Gerçek SQL hedefi Evora / loopback 14333 doğrulandı. Altı migration uygulanmış; pending 0; model/snapshot tutarlı. Migration oluşturulmadı/uygulanmadı. Readiness gerçek SELECT 1 ile çalışır; backend 219 entegrasyon testi gerçek SQL kullanır. Fiziksel login sonrası hane/alışveriş 200 kayıtları ve mevcut `/me`-öncesi-authenticated olamama kuralı gerçek API auth akışını destekler. Bu oturumda Windows'tan ayrı kullanıcı credentials ile doğrudan login/me probe yapılmadı; kullanıcıdan parola istenmedi. Testlerin kendi fixture yaşam döngüsü dışında gerçek kullanıcı kaydı silinmedi.

## 9. Expo / Router ilişkisi

Backup ile package ve lock dosyaları karşılaştırıldı; 6D kaynaklı dependency upgrade kanıtı yok. Expo **58.1.0**, Router **58.0.33**, RN **0.88.1**, React **19.3.0**, TS **6.0.3**. Doctor sırasıyla `~58.1.1` ve `~58.0.34` öneriyor. Bu fark giriş hatasının nedeni olarak gösterilemez. Paket yükseltmesi/dışlama yapılmadı; Doctor başarısızlığı saklanmadı.

## 10. Fiziksel Android kabulü

Her kontrol yalnız kullanıcı doğrulamasıyla PASS olur. Aynı Wi-Fi kullanılmalı; önce telefon tarayıcısından `http://192.168.1.155:5080/health/ready` açılmalı. Browser testi ayrıca doğrulanmadı; uygulamadaki temel giriş kullanıcı tarafından doğrulandı.

| Adım | Beklenti | Durum |
| --- | --- | --- |
| 1. Geçerli giriş | Spinner sonuçlanır, hane/ana ekran açılır | PASS — kullanıcı bildirimi, API başladıktan sonra |
| 2. Logout → login | Eski kullanıcı verisi kalmaz, tek submit tamamlanır | NOT TESTED |
| 3. Tam kapat → aç | SecureStore restore sonuçlanır; yeni login gereksiz değildir | NOT TESTED |
| 4. Background → active | Session ve rota korunur | NOT TESTED |
| 5. Hane değiştir | Önceki hanenin verisi gösterilmez | NOT TESTED |
| 6. Alışveriş/görev/finans | Domain hatası auth'u kapatmaz | Alışveriş sorgusu 200; diğer ekranlar NOT TESTED |
| 7. İnternet kes → geri getir | Anlaşılır hata; düğme serbest; explicit retry | NOT TESTED |
| 8. En az üç logout/login turu | Tekrarlanan spinner/döngü olmaz | NOT TESTED |

Sorun yinelenirse yalnız o denemenin `[EVORA flow]` satırları, son olay, beklenen süre ve kullanılan Expo Go/development build türü paylaşılmalı. Hesap/parola, HTTP header/body veya token paylaşılmamalı. Tanı logu development-only, 120 kayıtla sınırlı ve alan allowlist'iyle korunur. Canonical olaylar: `AUTH_SUBMIT`, `AUTH_HTTP_STARTED/COMPLETED/FAILED`, `SECURESTORE_STARTED/COMPLETED/FAILED`, `AUTH_ME_STARTED/COMPLETED/FAILED`, `AUTH_STATE_CHANGED`, `HOUSEHOLD_STARTED/COMPLETED/FAILED`, `ROUTER_NAVIGATION`, `AUTH_SUBMIT_SETTLED`. Aynı correlationId altındaki en son aşama bekleme sınırını gösterir; olay tek başına nedensellik ispatı değildir. SecureStore başlangıcı bekleyici sınırıdır; gerçek native başlangıcı ayrıca `SECURE_STORE_NATIVE_STARTED` ile ayrılır.

## 11. Tekrarı önleme ve geliştirme başlatma

API'yi kullanıcının açık tutacağı VS Code terminalinde çalıştırın. Bu oturumdaki doğrulama API'si test için açık bırakıldı; geçici araç sürecinin sonraki oturumlarda yaşayacağı garanti edilmez. Port zaten kullanımdaysa ikinci API başlatmayın; önce health kontrol edin, gerekirse yalnız EVORA terminalinde Ctrl+C ile kontrollü devralın. Başka süreç/container durdurulmaz.

Proje kökünden, API durmuşken:

```powershell
. ./backend/scripts/Set-DevelopmentEnvironment.ps1
./backend/scripts/Start-DevelopmentLan.ps1
```

Başka terminalde:

```powershell
cd mobile
npx.cmd expo start --lan
```

Bu düzeltme yüklenirken bir kez Metro yeniden başlatılıp telefon tam reload yapılabilir; env/cache bozulması kanıtlanmış neden değildir. Veri/uygulama temizliği yapılmamalı. LAN IP değişirse launcher'ın doğruladığı fiziksel IP ile ignored development public URL eşleştirilmeli. Firewall/production TLS güvenliği değiştirilmedi. CI için `npm.cmd run test:auth-regression` artık yeni regresyonları içerir.

## 12. Release gate ve açık riskler

**P0 OPEN / yeni Phase ve release için NO-GO.** Temel cihaz girişi düzeldi, API erişilemezliği kanıtlandı ve ayrı offline kuyruk zayıflığı giderildi. Ancak önceki cihaz isteğinin neden settle olmadığı ve kalan native kabul matrisi henüz doğrulanmadı. Başarılı Jest/Hermes sonucu native spinner kök nedeninin tamamen kapandığı şeklinde yorumlanamaz.

Önceki 6D raporundaki npm **all/prod 21 moderate** riski açık; bu sayılar bu görevde tekrar audit edilmedi, bağımsız 21 exploit kanıtı değildir. Audit kapatılmadı/bastırılmadı. Production SMTP/UnavailableResetDelivery, Doctor patch uyumu, iki cihaz kabulü, TLS ve hukuk/operasyon release kapıları açık kalır. Yeni özellik, migration, deployment veya GitHub push yapılmadı.
