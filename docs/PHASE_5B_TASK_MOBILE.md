# Phase 5B — Gerçek Mobil Görev Entegrasyonu

Tarih: 30 Kasım 2026. Kapsam görev liste/form/detay/tamamlama/geçmiş ve Bugün
görev özetinin mevcut Phase 5A API'sine bağlanmasıdır. Backend, migration,
AuthSession, SecureStore, auth navigation guard, household ve shopping işleyişi
değiştirilmedi. SignalR, push, ödeme veya Premium eklenmedi.

## Başlangıç kontrolü ve kullanıcı dosyaları

Git çalışma ağacı başlangıçta untracked dosyalardan oluşuyordu; HEAD/commit yoktu.
İzinsiz commit/stage/branch/reset yapılmadı. Dolayısıyla yeni bir Git commit kontrol
noktası oluşturulmadı; bunun yerine değişiklikten **önce** git status çıktısı,
SHA-256 envanteri ve mevcut backend/mobile/docs/.github dosyalarının kopyaları
gitignore altındaki `.artifacts/phase-5b/baseline/` içinde saklandı. `.env`, User
Secrets ve node_modules kopyalanmadı. Başlangıç envanteri
`.artifacts/phase-5b/baseline.json`; son değişiklik envanteri aynı dizindedir.

Önce kritik auth 99/99, TypeScript ve lint geçti. SDK 58 resmi belgeleri okundu.
Phase 5A endpoint/DTO/service kodu dokümanla karşılaştırıldı. Başlangıçta API
başlatılıp LAN OpenAPI'de görev yolları doğrulandı; readiness 503 geldi. Docker
Desktop açıkça `manually paused` bildiriyordu. Implementasyon başlamadan kullanıcı
Resume yaptı; ardından gerçek SQL kimliği/model/migration ve LAN readiness 200
doğrulandı. Başka proje/container ayarına müdahale edilmedi.

## Ekranlar ve kullanıcı akışı

- **Görevler:** HouseholdBoundary + aktif hane seçimi; API verisi; Tümü/Bana
  atananlar/Bekleyenler/Tamamlananlar filtreleri. Başlık, açıklama, aktif sorumlu,
  yerel son tarih, öncelik, durum ve tekrar gösterilir. Sayı server totalCount'tur.
  İlk görev boş durumundan oluşturma açılır; hata halinde DEMO fallback yoktur.
  Loading, Türkçe error/retry, pull-to-refresh ve 20 satırlık sayfalama vardır.
  Üye listesi yüklenirken sorumlu kişi yanlışlıkla ayrılmış üye sayılmaz;
  üye bilgisi için ayrı yükleme metni gösterilir.
- **Oluşturma:** `/task/edit`, RHF + Zod. Başlık zorunlu; açıklama, aktif üye veya
  Atanmamış, opsiyonel tarih/saat; Low/Normal/High; None/Daily/Weekly/Monthly ve
  interval. Başarı yalnız sunucu cevabından sonra görünür; kullanıcı görevlere
  dönebilir veya oluşturulan kaydı açabilir.
- **Detay/düzenleme:** mevcut `/task/edit?id={taskId}` rotası kullanılır. Her aktif
  üye detay/geçmişi açabilir. Form yalnız Creator veya Owner ve Pending durumda
  görünür; silme Creator/Owner için onaylıdır. Completed tek seferlik görev önce
  geri alınmalıdır. 403/404 durumunda backend kararı esas alınır.
- **Tamamlama/geri alma:** gerçek PATCH; iyimser tamamlandı işareti yoktur. API
  cevabı + query invalidation sonrasında görünüm güncellenir. Tek seferlik Completed
  görev geri alınabilir; tekrarlayan geçmiş occurrence geri alma desteklenmez.
- **Geçmiş:** aynı detay ekranında ayrı sorgu ve sayfalama; occurrence, tamamlayan,
  yerel tamamlanma/son tarih, varsa geri alan/tarih. API geçmişte kullanıcı adı
  değil GUID verdiğinden ad aktif member listesiyle eşleştirilir. Ayrılmış kişinin
  adı uydurulmaz: `Eski hane üyesi` gösterilir.
- **Bugün:** eski DEMO görev kartı ve sayıları çıkarıldı. Bekleyen toplamı ve
  `Bugün ve gecikenler` ayrı Pending sorgularının gerçek totalCount değeridir.
  İkinci sorgu yerel gün sonuna kadar dueBeforeUtc kullanır; gecikenleri de içerdiği
  açıkça yazılır. Tarihsiz görevler bekleyen toplamına dahil, bu son tarih filtresine
  dahil değildir. Yaklaşan kartlar sadece önizlemedir; ilk sayfa tüm görev sayısı
  gibi sunulmaz. DashboardShopping değiştirilmedi. Hatırlatma kartı DEMO kalır.

Page'e görev modu eklendi; gerçek görevler DEMO etiketi taşımaz. Hesap ekranındaki
eski “görevler DEMO” açıklaması yalnız metin olarak güncellendi; auth mantığına
dokunulmadı. Tema ve mevcut Evora bileşenleri kullanıldı. ChoiceChips'e form
gönderimi sırasında erişilebilir disabled desteği eklendi. Uzun başlıklarda üç
satır sınırı, dinamik yazı ve mevcut en az 48 dp dokunma alanları korunur.

## DTO ve endpoint eşleştirmesi

Kök `/api/households/{householdId}/tasks`. Mevcut auth Axios client kullanılır;
ayrı token deposu veya refresh uygulaması eklenmez.

| İşlem | HTTP ve gövde | Dönen veri |
| --- | --- | --- |
| Liste | GET kök; page/pageSize=20, status, assignedToUserId, dueBeforeUtc | TaskPage<TaskView> |
| Oluştur | POST kök; TaskInput + clientRequestId | 201 TaskView |
| Detay | GET `/{taskId}` | TaskView |
| Düzenle | PUT `/{taskId}`; TaskInput + concurrencyToken | TaskView |
| Sil | DELETE `/{taskId}`; güçlü `If-Match: "<token>"` | 204 |
| Tamamla/geri al | PATCH `/{taskId}/completion`; isCompleted + concurrencyToken | TaskView |
| Geçmiş | GET `/{taskId}/history`; page/pageSize=20 | TaskPage<TaskHistoryView> |

TaskInput: title, nullable description/assignedToUserId/dueAtUtc, string priority,
recurrenceType, integer recurrenceInterval. DTO ayrıca id, householdId,
createdByUserId, status, completedAtUtc/completedByUserId, createdAtUtc/updatedAtUtc,
concurrencyToken ve occurrenceNumber içerir. Runtime Zod doğrulaması GUID, enum,
UTC tarih, rowversion ve sayfa alanlarını kontrol eder. Detay/liste response'unda
hane kimliği, history'de taskId beklenen kaynakla uyuşmalıdır; aksi durumda güvenli
502 mesajı üretilir. Axios config, body, token ve Zod issue payload'ı UI hatasına
taşınmaz veya loglanmaz.

## Cache, hane ve oturum izolasyonu

Anahtar kökü `['tasks', userId, sessionEpoch, householdId]`; devamında list+filter,
detail+taskId, history+taskId ve ayrı draft/create-attempt kayıtları vardır. Form,
liste ve dashboard alt bileşenleri scope değiştiğinde yeniden mount edilir.
Önceki hanenin verisi placeholder olarak yeni hanede gösterilmez.

GET'ler AbortSignal tüketir. API cevabı başlangıç epoch'u ile karşılaştırılır.
Yazma sonucu, callback/notice/navigation öncesinde hâlâ aynı session epoch ve aktif
hane/kullanıcı mı kontrol edilir. Eski yazma sunucuya ulaşmışsa eski hanedeki
yetkili işlem gerçekleşmiş olabilir; istemci iptalinin DB rollback garantisi
olduğu iddia edilmez. Eski cevap yeni hanenin cache/UI'sini değiştiremez.

Mevcut AppProviders kimlik değişiminde cancelQueries + client.clear yaptığı için
task verisi, form taslağı ve oluşturma girişimi logout/hesap değişiminde temizlenir.
Bu aşamada ayrıca provider tamamen unmount olduğunda kendi QueryClient'ını
cancel/clear etmesi sağlandı; kapanmış ağaçtaki sorgu/GC kaynakları tutulmaz.
AuthSession/restore/SecureStore/navigasyon semantiği değiştirilmedi.
Yeni bir auth logout kuralı yoktur. Task 403/404/429/500/503 ve network hatası auth
state'i kapatmaz. 401 mevcut tek refresh/sınırlı retry mekanizmasına bırakılır.
Task sorguları login veya /me promise'ine dahil değildir; household sonrasında
bağımsız çalışır. Sorgular otomatik retry yapmaz; kullanıcı retry/pull-to-refresh
yapabilir. Ekran focus ve uygulama focus dönüşünde aktif sorgular yenilenir.
Native bağlantı izleme paketi/polling/SignalR eklenmedi; çevrimdışından dönüşte
kullanıcı retry yapabilir. Bunun otomatik gerçek zamanlı eşzamanlama olduğu söylenmez.

Başarılı yazma tüm **aynı scope** görev sorgularını invalidate eder: liste,
dashboard filtreleri, detay, history. Form taslakları ve girişim kayıtları network
query değildir (enabled:false, gcTime:Infinity); sadece aynı QueryClient oturum
belleğinde tutulur. Başarıda ilgili kayıt temizlenir; logout client.clear hepsini
temizler. Bu seçim, belirsiz girişimin beş dakika sonra kaybolup yeni UUID ile
mükerrer kayıt oluşturma riskini önler. Disk/SecureStore'a task taslağı yazılmaz.

## Concurrency, idempotency ve hata ekranları

Phase 5A'da **tamamlama requestId alanı yoktur**. İstemci hayalî alan göndermedi.
Aynı mantıksal completion/undo retry'sinin kimliği yakalanmış concurrencyToken ve
isCompleted değeridir. Eski tokenla tekrar 409 olur; yeni token otomatik alınarak
tekrar completion yapılmaz. Yeni occurrence'ı tamamlamak ayrı açık kullanıcı
işlemidir. Tek occurrence için tek geçmiş kaydı SQL kabulünde doğrulandı.

POST için expo-crypto randomUUID, ortak senkron yazma kilidi **alındıktan sonra**
üretilir. Scope başına belirsiz oluşturma girişimi aynı UUID ve dondurulmuş ilk
TaskInput ile tutulur. Ağ/timeout/bozuk başarı cevabında form sabitlenir ve
`Aynı Oluşturmayı Yeniden Dene` gösterilir. Form remount olsa da aynı gövde/UUID
gönderilir. Başarılı oluşturma ve sonraki yeni mantıksal görev farklı UUID alır.
Definitif validation/erişim/çatışma hataları yeni inceleme için formu açabilir;
otomatik yeni UUID retry yapılmaz. Uygulama process'i tamamen kapanırsa yalnız
bellekteki belirsiz girişim kurtarılamaz: önce görev listesini kontrol edip sonra
yeni kayıt oluşturmak gerekir. Diskte kalıcı outbox bu aşamanın kapsamında değildir.

QueryClient başına WeakMap içindeki paylaşılan in-flight kilitler aynı task/new
kaynağını korur; çift tap ve screen remount ikinci gönderim başlatamaz. Başarısız
tamamlama iyimser durum üretmez. 409 form taslağını ve onun **orijinal tokenını**
korur. Güncel Kaydı Yükle başarılı olduğunda sunucu özeti açıkça gösterilir,
taslak korunur, token yenilenir; sonraki Kaydet ayrı kullanıcı kararıdır. Başarısız
reload tokenı yenilemez veya otomatik save yapmaz. Remount sonrası eski taslağın
sessizce yeni tokenla eşleşmemesi ayrıca testlidir. Silme onayı açıldığı andaki
görev/token yakalanır; arka planda refetch eski onayı yeni versiyonla birleştirmez.

400 yerel RHF/Zod alan doğrulaması ve genel Türkçe server validation mesajıdır.
Backend ayrıntılı field-error sözlüğü döndürmediğinden olmayan alan hataları
tahmin edilmez; atama içeren 400'de üye alanı ve aktif üyeler tekrar kontrol edilir.
403 yetki, 404 bulunamama/erişim, 409 yeniden inceleme, 429 bekleme, 500/503
sunucu, timeout/offline bağlantı mesajı gösterir. API hatasında DEMO görev dönmez.

## UTC, yerel tarih ve tekrar

Kullanıcı yerel `YYYY-AA-GG` ve `SS:DD` alanlarını girer; gerçek cihaz saat dilimi
ile `toISOString()` UTC'ye dönüşür. Sabit UTC+3 yoktur. Geçersiz gün, DST'de olmayan
ve iki kez yaşanan yerel saat girişleri açık doğrulama hatasıdır; sessiz saat
kaydırması yapılmaz. Böyle saatlerde farklı, tek anlamlı bir saat seçilmelidir.
Tarih aralığı backend gibi 2000–9998'dir. Sadece metin düzenlenirken orijinal UTC
saniye/fraction değeri korunur; dakika hassasiyetindeki form gereksiz schedule
resetine yol açmaz. Son tarih tamamen boşken None mümkündür; tekrarda tarih zorunlu.

Daily/Weekly/Monthly ve 1–366 interval backend'e gönderilir. None yalnız interval=1
kabul eder. İstemcide ayrı bir next-occurrence algoritması yoktur. Aylık
31 Ocak → 28 Şubat → 31 Mart davranışı canlı API'de doğrulandı. Complete cevabı
Pending ve yeni dueAtUtc döndürdüğünde bu mevcut occurrence olarak gösterilir;
eski tamamlamalar geçmiştedir. UTC takvim tekrarının sabit yerel saat garantisi
olmadığı formda açıkça yazılır. Gün sonu cihazın yerel takviminden hesaplanır;
focus/AppState dönüşü ve gün sınırındaki tek timer ile dashboard filtresi yenilenir.

## Doğrulama sonuçları

| Kontrol | Sonuç |
| --- | --- |
| Başlangıç auth CI | 99/99 PASS |
| Son kritik auth CI | 99/99 PASS; ara koşu da 99/99 |
| Mobil tam test | **436/436 PASS**, 33 suite, skip yok; önceki 363 + 73 yeni test |
| Backend regresyon | **222/222 PASS**, 0 skip; gerçek SQL integration dahil |
| TypeScript / lint | PASS; final logları artifact dizininde |
| Expo Doctor | **20/20 PASS** |
| Android Hermes | PASS; `.hbc` yaklaşık 3,9 MB, Android export metadata üretildi |
| LAN API + SQL | **13/13 PASS**, telefon testi değil |
| Migration | Phase 5A dört migration uygulanmış; model tutarlı, pending 0; yeni migration yok |
| Fiziksel Android / native SecureStore | **NOT TESTED**; kullanıcı kabulü bekliyor |

İlk tam UI koşusunda 9 eski DEMO etiket/veri beklentisi başarısızdı; bu testler
silinmeden gerçek API fixture akışına uyarlandı. Yeni testlerde etiket/async bekleme
hataları düzeltildi. Control-character regex lint hataları kural bastırılmadan
karakter doğrulamasıyla giderildi. İnaktif query/draft GC timer'ları ilk test
process'lerini açık tutuyordu; oturum-belleği ve provider kapanış temizliği
düzeltildi. Kilitli bir eski loga yazılamayan tekrar ayrı logla çalıştırıldı.
Son testler forceExit olmadan exit 0
ile tamamlandı. İlk Hermes çalışması sandbox `permission denied`, Doctor ve paket
indirmesi sandbox ağ izni hatası verdi; izinli ortamda yeniden geçtiler. Başarı
olarak raporlananlar son başarılı koşulardır; başarısız loglar da saklandı.

Yeni test kapsamı: tipli client ve tüm yollar/header'lar; status hata sınıfları;
IDOR; epoch sonrası cevap; 20'den fazla görev/gerçek totalCount; validation,
UTC/İstanbul/New York ve DST sınırları; ay sonu sunucu cevabı; Owner/Creator/Member;
aktif atama ve reddedilen atama; complete/undo/history/pagination; çift submit;
belirsiz create ve aynı body/UUID; farklı mantıksal create; remount/orijinal token;
409 review/taslak; hane/hesap değişimi; gecikmiş cevap; logout cache temizliği;
yavaş task sorgusu sırasında login akışının ilerlemesi; light/dark/uzun başlık.
Mevcut auth ve shopping testleri korunup geçti.

### Gerçek LAN/SQL kabulü ve temizlik

Mobile auth/household/task factory'leri Node HTTP adapter ile gerçek
`http://192.168.1.155:5080` API'sine bağlandı. İki rastgele test hesabı, iki exact-owned
hane ve üç görev oluşturuldu. Gerçek register/login/me; üye daveti; create/assign;
aynı POST kimliği retry ve farklı body 409; Member edit 403; Owner update;
complete/history; eski completion token retry 409; undo ve geri alma geçmişi;
aylık tekrar; iki hesabın eşzamanlı completion'ında tek kazanan/tek occurrence;
üye create/self-assignment; hane IDOR; çıkarılmış üye erişimi 404 ve auth oturumunun
korunması doğrulandı. Completion gövdesinde yalnız isCompleted/concurrencyToken
olduğu kontrol edildi; olmayan requestId veya JWT actor alanı eklenmedi.

Cleanup aracı önce gerçek DB_NAME=Evora, yerel port 14333 ve exact-owned manifest
kimliklerini doğruladı. Üç görevin atamasının temizlendiği, dört history kaydında
occurrence tekrarının olmadığı ve bir geri alma bulunduğu SQL'den okundu. Sonuç:
**2 test kullanıcısı, 2 test hanesi, 3 test görevi temizlendi; kalan test hesabı 0.**
Yalnız o kimlikler/requestId audit kayıtları temizlendi. Gerçek kullanıcı verileri,
başka haneler, alışveriş kayıtları ve PayAhead kaynaklarına müdahale edilmedi.
Bu koşuda storage bir bellek modelidir; Android native SecureStore/TalkBack/radyo
testi yapılmış sayılmaz.

## Android manuel kabul planı — tamamı bekliyor

Güncel Release API development ortamında 5080 loopback + doğrulanmış Wi-Fi LAN
IP'sinde başlatıldı ve test için açık bırakıldı. Firewall/üretim ayarı değişmedi.
IP DHCP ile değişirse fiziksel adaptör adresini ve gitignored Expo API URL'sini
yeniden kontrol edin; Docker/WSL IP'si kullanmayın. API hâlen açıksa ikinci örnek
başlatmayın. Kapalıysa proje kökünden:

```powershell
powershell.exe -NoProfile -ExecutionPolicy Bypass -Command ". ./backend/scripts/Set-DevelopmentEnvironment.ps1; ./backend/scripts/Start-DevelopmentLan.ps1"

cd mobile
npx.cmd expo start --clear --lan
```

SDK 58 ile uyumlu Expo Go ve aynı Wi-Fi kullanın. Expo Crypto SDK 58'de Expo Go'ya
dahildir. Önceden kurulmuş custom development build'e yeni native modül sonradan
eklendiyse uygulamayı yeniden derlemek gerekir (`npx.cmd expo run:android`, yerel
Android toolchain gerekir); yalnız Metro reload native modül eklemez. Production
HTTP izni açılmadı. Bu Hermes export, imzalı APK veya cihaz kabulü değildir.

| # | Hazırlık / işlem | Beklenen sonuç | Durum |
| --- | --- | --- | --- |
| 1 | Telefon + PC aynı Wi-Fi; telefonda `http://192.168.1.155:5080/health/ready` aç | 200 Healthy; değilse Wi-Fi/AP isolation/VPN/Windows Private firewall kontrolü; diğer servisleri durdurma | NOT TESTED |
| 2 | Metro QR'ı Expo Go ile tara; tam reload | SDK/native modül hatası yok; API URL değişmişse Metro --clear ile yenilenir | NOT TESTED |
| 3 | Test hesabıyla login, aktif hane seç, Görevler'i aç | Login beklemez; gerçek veri/boş durum; DEMO görev yok | NOT TESTED |
| 4 | Boş başlık, geçersiz gün/saat, 0/367 aralık dene | Alan hatası; API'ye geçersiz kayıt/çift POST yok | NOT TESTED |
| 5 | Tarihsiz görev oluştur; aktif üyeye ata; normal görev düzenle | Sunucu onayından sonra başarı, ad/üye/öncelik/durum doğru | NOT TESTED |
| 6 | Günlük/haftalık/aylık, UTC açıklamasını incele; ay sonu görev tamamla | Yerel tarih anlaşılır; sonraki occurrence API'den; yerel sabit saat vaadi yok | NOT TESTED |
| 7 | Complete'e hızlı iki dokunuş; tek seferlik görevi geri al | Pending sırasında düğme kilitli; tek history; geri alma history'de işaretli | NOT TESTED |
| 8 | Detay/geçmiş ve 20+ görev/geçmişle Daha Fazla | Ayrı pagination; count backend toplamı; eski occurrence/current ayrımı | NOT TESTED |
| 9 | Owner/Creator/başka Member hesaplarıyla aynı görevi aç | Member detay/complete görebilir; yetkisiz edit/delete yok; doğrudan API de engeller | NOT TESTED |
| 10 | Silme aç → iptal; tekrar aç → onay | İptalde kayıt kalır; onay/sunucu cevabından sonra kaldırılır | NOT TESTED |
| 11 | İki oturumda aynı görev düzenle, ikinci stale kaydet | 409 Türkçe; taslak kalır; güncel sunucu özeti; otomatik overwrite yok | NOT TESTED |
| 12 | Oluşturma sırasında bağlantıyı kes; geri getir; aynı girişimi yeniden dene | Aynı UUID/gövde; tek kayıt. Process tamamen kapandıysa önce listeyi kontrol et | NOT TESTED |
| 13 | Hane değiştir; logout A → login B | Eski görev/taslak görünmez; gecikmiş cevap yeni haneyi etkilemez | NOT TESTED |
| 14 | Üyeyi çıkar/ayrıl; yenile | Atama null; çıkarılan hesap görev okuyamaz; task 404 tek başına logout oluşturmaz | NOT TESTED |
| 15 | Küçük ekran/büyük yazı, klavye, light/dark, TalkBack, Android geri tuşu, background/return/restart | Taşma/klavye engeli/yönlendirme döngüsü yok; roller/alanlar okunur; uygun güncel sorgu | NOT TESTED |
| 16 | Alışveriş ekle/tamamla ve hesap restore/refresh regresyonunu dene | Önceki gerçek akışlar çalışır; iki fiziksel cihaz alışveriş kabulü ayrıca bekler | NOT TESTED |

Tek cihaz varsa A/B hesaplarıyla sıralı oturum izolasyonu kontrol edilebilir;
iki cihazlı eşzamanlı kabul yerine geçmez. Güvenli tanı: endpoint türü, HTTP status,
zaman, UI hata türü ve X-Request-ID; auth/navigation için yalnız mevcut `[EVORA flow]`
olayları. Parola, token, davet linki, tüm Axios config/body veya kişisel verili
log/screenshot paylaşmayın. Fiziksel testler kullanıcı doğrulamadan PASS olamaz.

## Bağımlılık, riskler ve karar

Tek ek runtime bağımlılığı **expo-crypto 58.0.9** (`~58.0.9`), SDK uyumlu
`npx expo install expo-crypto` ile kuruldu. package-lock kesin sürümü sabitler.
Gerekçe güvenli UUID; Math.random tabanlı istek kimliği kullanılmadı. Diğer paket
sürümleri değiştirilmedi. Doctor 20/20 bunu destekler; native cihaz kabulü yerine geçmez.

Güncel npm audit: all **22 moderate**, omit-dev **20 moderate**; high/critical 0.
Önceki sayılarla aynı. Bunlar bağımlılık grafiği/meta-vulnerability sayılarıdır;
22 bağımsız Android runtime exploit kanıtı olarak yorumlanmaz. Mevcut glob/minimatch
zincir bulguları ve Phase 0.5 risk takibi açıktır; audit kapatılmadı, ignore/force
fix uygulanmadı. Production SMTP eksikliği sürer. P0 login olayı izleniyor;
bu aşamada kalıcı çözüldü diye kapatılmadı. Üretim TLS/key yönetimi, fiziksel
cihaz/native storage ve iki cihaz shopping kabulü release blokajlarıdır.

Görev senkronizasyonu anlık değildir. Çok kullanıcılı değişen sayfalama bir DB
snapshot'ı sunmaz; güncel liste için refresh gerekir. Cihaz performansı ve gerçek
iki kullanıcı/iki cihaz görev kabulü Phase 5C'de doğrulanmalıdır.

**Phase 5C kontrollü kabul/stabilizasyon çalışması için GO. Production/release
NO-GO:** bekleyen gerçek Android/iki cihaz ve açık güvenlik/SMTP koşulları kapanmadı.
Bu çalışma Phase 5C'yi uygulamaz.

## Dosya envanteri ve komutlar

Yeni `mobile/src/tasks/`: api, types, copy, dates, validation, hooks, components,
forms, screens ve DashboardTasks. TaskScreens mevcut route'ları bu modüle aktarır.
Güncellenenler: DashboardScreen, Page, ChoiceChips; AppProviders yalnız kapanışta
sorgu/cache temizliği; auth/copy yalnız gerçek/DEMO
açıklaması; package.json/lock; test auth-fixture, navigation ve screens-and-theme.
Yeni testler: tasks-api, tasks-dates, tasks-screens, tasks-isolation, tasks-remount.
Backend ve `.github` başlangıç hash'leri değişmedi. Tam envanter artifact altında.

```powershell
# mobile/
npm.cmd run typecheck
npm.cmd run lint
npm.cmd run test:auth-regression
npm.cmd test -- --ci --detectOpenHandles
npx.cmd expo-doctor
npx.cmd expo export --platform android --output-dir .artifacts/phase-5b-android --max-workers 2
npm.cmd audit --json
npm.cmd audit --omit=dev --json

# proje kökü; SQL test env'i mevcut güvenli script ile yüklenmişken
./.tools/dotnet/dotnet.exe test --solution backend/Evora.slnx -c Release --no-restore
```

Kanıt logları `.artifacts/phase-5b/`: auth-before/auth-acceptance, mobile-acceptance,
backend, typecheck-final/lint-final, doctor-final, bundle-acceptance, audit-all/prod,
live/live-result ve final-inventory. Bunlar gitignore altındadır; secret içermezler.

Resmi kaynaklar: [Expo SDK 58](https://docs.expo.dev/versions/v58.0.0/),
[SDK 58 Crypto / Expo Go / randomUUID](https://docs.expo.dev/versions/v58.0.0/sdk/crypto/),
[Expo Router dokümantasyon dizini](https://docs.expo.dev/llms.txt).
