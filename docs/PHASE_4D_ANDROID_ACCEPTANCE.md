# Phase 4D — Two-device shopping acceptance and release stability

28 Kasım 2026. Kapsam yalnız mevcut Phase 4 alışveriş modülünün kabulü ve dar
concurrency UX düzeltmesidir. Phase 5, görev API, SignalR/WebSocket, push, ödeme
ve Premium geliştirilmedi. Yeni paket yoktur. Auth/SecureStore/household, HTTP
production kuralları ve backend iş sözleşmeleri değiştirilmedi.

## Kabul kapısı

Kullanıcı **“Şu an tek cihaz var”** yanıtını verdi. Bu nedenle iki fiziksel Android
cihaz kabulü **NOT TESTED**. Önceki fazlardaki Android giriş/hane doğrulaması bu
fazdaki iki cihazlı alışveriş testlerine PASS olarak aktarılmaz. Headless Node,
RNTL veya SQL testleri fiziksel cihaz kabulünün yerine sayılmaz.

Önceki P0 login olayı **izlemede**; kesin cihaz kök nedeni kanıtlanmış veya kalıcı
olarak tamamen çözülmüş ilan edilmedi. Başlangıç kritik auth 99/99 geçti; mevcut
3B.2 navigator/restore ve 4B.1 storage timeout/remount korumaları korunur.

Phase 4C baseline dosyaları değiştirilmedi. Manifestin başlangıç SHA256'sı
`.artifacts/phase-4d/phase-4c-baseline-hash.json` içine kaydedildi; sonunda tekrar
karşılaştırıldı ve aynı kaldığı doğrulandı. 114 baseline kaynak kopyası ayrıca hash'leriyle kontrol edildi;
değişiklik 0. Korunan auth/provider/router/household ve backend production
kaynaklarında drift 0. Git hâlâ commitsiz/untracked; reset, force, remote push veya
otomatik commit yapılmadı. Kullanıcı dosyaları silinmedi.

## Parent rowversion ve metadata doğrulaması

İnceleme: ShoppingService child mutasyonunda parent UpdatedAtUtc'yi işaretler;
SqlShoppingStore.SaveAsync tracked parent'ın UpdatedAtUtc alanını **aynı tarih
değeri olsa bile Modified** yapar. SQL UPDATE parent rowversion'ı değiştirir.
Completion aynı hedef durum + güncel token ile no-op ise yazma yoktur; bu durumda
version değişmemesi kasıtlı ve mevcut idempotency sözleşmesidir.

Yeni gerçek SQL theory'si `EveryChildMutationChangesTheParentSqlRowversion` beş
ayrı test case çalıştırır. Owner listeyi oluşturur; Member mutasyonu uygular;
önce/sonra metadata token'ı ve doğrudan SQL'deki Version karşılaştırılır. Creation
tarihi korunur. SqlAuthApp.ProveSqlAsync SELECT 1 / gerçek SQL provider / pending
migration kontrolünü yapar; InMemory veya SQLite kullanılmaz.

| Ayrı case | Sonuç |
|---|---|
| Ürün ekleme | PASS: parent version değişir |
| Ürün düzenleme | PASS: parent version değişir |
| Ürün silme | PASS: parent version değişir |
| Pending → completed | PASS: parent version değişir |
| Completed → pending (undo) | PASS: parent version değişir |

Gerçek LAN kabulü ayrıca ad ve miktar düzenlemesini ayrı işlemler olarak ölçer.
Child → parent mekanizmasında hata bulunmadı; backend production kodu, API veya
migration değişikliği gerekmedi. Mevcut InitialAuth, HouseholdManagement ve
ShoppingLists uygulanmış; model/snapshot tutarlı, pending migration **0**.

## Concurrency kabulü ve düzeltme

Mevcut 409 akışı taslağı koruyor, açık reload ile token yeniliyor ve kullanıcıdan
tekrar Save istiyordu. Ancak güncel sunucu kaydı modalın içinde görülemiyordu.
Yeni ekran testi **düzeltme öncesinde FAIL** oldu: ilgili erişilebilir sunucu
inceleme alanı yoktu. Mevcut alışveriş ekranına yalnız bu eksik alan eklendi.

- Liste veya ürün edit modalında explicit reload sonrası **Sunucudaki kayıt · son
  yükleme** kartı gösterilir. Ad/açıklama/arşiv veya miktar/birim/not/completion
  okunabilir. Bu bir son-okuma snapshot'ıdır; sürekli canlı olduğu iddia edilmez.
- Kullanıcının form girdisi değişmez. Güncel concurrencyToken yalnız mevcut açık
  reload akışında kabul edilir. Kartı görmek veya polling yeni yazma göndermez;
  yeniden Save kullanıcı eylemidir. Yeni ürün/household/auth özelliği eklenmedi.
- Modal açılış/kapanışında eski review sıfırlanır; veri kullanıcı/epoch/hane/list
  kapsamında mevcut Detail ağacındadır. Logout veya hane değişiminde taşınmaz.
- Testler ürün ve liste review'ünü, taslağın korunmasını ve otomatik ikinci PUT
  gönderilmemesini doğrular. Önceki edit/delete/completion/409 testleri korunur.

Gerçek LAN senaryoları: ilk edit başarı/ikinci stale edit 409; silinmiş ürün edit'i
404; arşivli listeye eski ekrandan yazma 409; eşzamanlı completion bir başarı/bir
409. HTTP sonuçları 200/201/204 ve mevcut concurrency kuralları değiştirilmedi.

Değişen ürün kaynakları yalnız `mobile/src/screens/ShoppingScreens.tsx` ve
`mobile/src/shopping/copy.ts`. Yeni test `shopping-release-acceptance.test.tsx`;
backend'de ShoppingFlowsTests.cs içine beş theory case eklendi. README ve bu rapor
güncellendi. Phase 4C sync algoritması, auth/provider/router, paket lock dosyaları
ve backend production kaynakları değişmedi.

## 15 dakikalık kontrollü ölçüm

Gerçek 10 saniyelik timer, iki bağımsız test kullanıcısı ve iki ayrı QueryClient
ile mevcut mobile factory'ler + ShoppingSync çalıştırılır. API gerçek LAN
192.168.1.155:5080; SQL yalnız yerel Evora/14333'tür. Token storage, AppState ve
route focus **Node modelleridir**, Android değildir. Her aşama relative monotonic
süreyle sınırlandırılır; keyfi hızlandırılmış timer bu uzun ölçümde kullanılmaz.

| Zaman (başlangıca göre) | Aşama ve ölçüm |
|---|---|
| Başlangıç–yaklaşık 100 sn | A/B ekleme/ad/miktar/silme/completion/undo; metadata, conflict ve arşiv senaryoları |
| Kabul bitişi–300 sn | Sağlıklı, değişmeyen listede gerçek LAN polling |
| 300–420 sn | Yalnız test shopping GET adapter'ına hata; ilk iki deneme 10 sn timeout, diğerleri offline |
| 420–480 sn | Hata kaldırılır; model active dönüşüyle gerçek API recovery |
| 480–600 sn | Background modeli; yeni shopping GET olmamalı |
| 600–660 sn | Blur modeli; polling kapalı, tek açık kontrol GET'i ayrı sayılır |
| 660–900 sn | Refocus ve normal polling; iki istemci güncel kaydı almalı |
| 900 sn sonrası | Oturum doğrulama, kontrollü logout ve exact-owned SQL cleanup |

Bu hata enjeksiyonu bilgisayarın/telefonun gerçek Wi-Fi'sini kapatmaz; başka
projeyi etkilemez. Auth HTTP'si enjeksiyonun dışında kaldığından tüm ağın kesildiği
ve refresh'in de çevrimdışı kaldığı fiziksel bir test olduğu söylenemez. Mevcut
auth offline/rotation unit ve integration testleri ayrıca çalışır.

Sayaçlar ikiye ayrılır: adapter'a gelen GET **denemesi**, gerçekten HTTP'ye
gönderilen **sends**. Yalnız shopping GET yanıtlarının UTF-8 gövde boyutu toplanır;
HTTP başlığı, TCP/TLS overhead'i ve cihaz radyo trafiği dahil değildir. Gövde veya
PII kaydedilmez. Süre/phase/check/status/adet/byte ve refresh başarı sayıları güvenli
olarak raporlanır. Manuel kontrol GET'i polling tüketimi gibi sunulmaz.

**Uzun koşu PASS: 900.001 ms, 17/17 kabul kontrolü.** Aşağıdaki sayılar iki
istemcinin toplamıdır; fiziksel cihaz ölçümü değildir.

| Ölçüm | Durum |
|---|---|
| En az 900 saniye gerçek süre | PASS; 900.001 ms |
| Sabit normal evre (yaklaşık 210 sn) | 40 gerçek GET, 14.480 byte gövde; yaklaşık 11,4 GET/dakika |
| Enjekte hata evresi (120 sn) | 6 deneme (3/dakika); 2 timeout; gerçek HTTP gönderimi 0 |
| Recovery (60 sn) | 12 başarılı gerçek GET, 4.344 byte; beklenmeyen hata 0 |
| Background modeli (120 sn) | Yeni shopping GET 0 |
| Blur modeli (60 sn) | Polling GET 0; ayrıca tek açık kontrol GET'i, 539 byte |
| Refocus sonrası (240 sn) | 50 başarılı gerçek GET, 18.466 byte |
| Tüm koşudaki shopping GET | 161 deneme / 155 HTTP gönderimi; 6 istemci tarafı hata enjeksiyonu |
| Toplam shopping GET yanıt gövdesi | 59.718 byte (yaklaşık 58,3 KiB); diğer istekler/başlıklar/radyo hariç |
| Eklenen ürünün B'de görülmesi | 9.971 ms |
| Değişen ürün adının B'de görülmesi | 10.003 ms |
| Gerçek auth refresh | 5 başarılı çağrı; test sonunda iki session da authenticated |
| Fiziksel cihaz pil/CPU/radyo tüketimi | NOT TESTED |
| İki fiziksel cihazdaki senkronizasyon | NOT TESTED |

Son sonuç `.artifacts/phase-4d/live-result.json`, özet `performance-summary.json`,
ilerleme `progress.json`, cleanup kanıtı `live.log` altındadır. Temizlik tamamlandı:
yalnız iki yeni test kullanıcısı ve bunların iki hanesi/ilişkili kayıtları silindi;
kalan test kullanıcısı 0. Yalnız bu koşunun rastgele test e-postaları ve request-id'lerinden
oluşan exact-owned manifest SQL cleanup'ta kabul edilir; gerçek kullanıcı kayıtları
asla toplu silinmez. Başka veritabanı/container değiştirilmedi.

Kabul evresindeki iki HTTP 404 izolasyon testinin beklenen sonuçlarıdır; normal,
recovery ve refocused evrelerinde beklenmeyen GET hatası yoktur. Hata evresindeki
6 deneme gerçek sunucu 503'ü veya telefonun Wi-Fi kesintisi diye raporlanmaz.
Ölçüm küçük bir test listesi/tek kalıcı test ürünüyle yapıldı; 500 ürün veya çok
kalabalık hane için kapasite/batarya/SLA garantisi değildir. Normal evre süresi
checkpoint zamanına göre yaklaşık değerdir; toplam 15 dakika monotonic ölçümdür.

## Otomatik regresyon ve build kontrolleri

| Kontrol | Sonuç |
|---|---|
| Mobil tam suite | **363/363 PASS**, mevcut 361 + 2 review testi; 28 suite, 0 skip |
| Backend | **155/155 PASS**, mevcut 150 + 5 child metadata case; 0 skip |
| Kritik auth | Başlangıç ve değişiklik sonrasında **99/99 PASS** |
| TypeScript / ESLint | PASS |
| Backend Release build | PASS, 0 uyarı / 0 hata |
| EF inspect | Gerçek Evora; model/snapshot tutarlı, pending 0; migration uygulanmadı |
| NuGet transitive güvenlik taraması | 8 proje; bildirilen vulnerable paket 0, diagnostic log 0 |
| Expo Doctor | 20/20 PASS |
| Android Hermes bundle | PASS; .hbc üretildi |
| İki cihaz Android kabulü | NOT TESTED; kullanıcıda tek cihaz var |

CI'nin ayrı kritik auth kontrolü korunur; uzaktaki GitHub workflow'u bu çalışmada
çalıştırılmış sayılmaz. SecureStore deadline/queue, form remount busy, restore/login,
geç refresh/logout, shopping error/login spinner izolasyonu ve cache testleri aynı
suite'lerde korunur. P0 kanıt durumu değiştirilmedi.

Komutlar:

```powershell
# mobile dizininde
npm.cmd run typecheck
npm.cmd run lint
npm.cmd test -- --ci
npm.cmd run test:auth-regression
npx.cmd expo-doctor
npx.cmd expo export --platform android --output-dir .artifacts/phase-4d-android
# proje kökünde
.\.tools\dotnet\dotnet.exe build backend/Evora.slnx -c Release --no-restore
powershell -NoProfile -ExecutionPolicy Bypass -File backend/scripts/Test-Authentication.ps1
```

## İki fiziksel Android cihaz kabul formu

**Şimdiki durum: tek cihaz; tüm aşağıdaki satırlar NOT TESTED.** İkinci cihaz
olunca aynı fazı bu tabloyla tamamlayın. Node testini telefon B yerine saymayın.

Kayıt alanları: test tarihi/saat aralığı __; cihaz A model/Android __; cihaz B
model/Android __; Expo Go/development build sürümü __; uygulama baseline/build
referansı __; test eden rol __. E-posta/parola/davet linki yazmayın.

Hazırlık:

1. Gerçek hanelerden ayrı, yalnız test için bir hane ve liste seçin/oluşturun.
   İki kullanıcı A/B etiketiyle anılsın. Hesap veya parola paylaşmayın. Owner daveti
   yalnız mevcut güvenli UI ile iletsin; davet token'ını tanı kaydına koymayın.
2. İki cihaz + PC aynı özel Wi-Fi. API terminali açık; iki telefonda
   `http://192.168.1.155:5080/health/ready` Healthy/200. IP değişirse mevcut LAN
   başlatıcısı ve ignored EXPO_PUBLIC_API_URL eşleştirilir. QR erişimi API erişiminin
   kanıtı değildir; localhost telefonda PC değildir. Firewall genel olarak kapatılmaz.
3. `cd mobile` → `npx.cmd expo start --clear --lan`; mevcut SDK58 uyumlu Expo Go
   veya mevcut development build ile QR + tam reload. Yeni native modül eklenmedi.
   Production HTTP ayarı değiştirilmez.
4. Status alanını yalnız gözledikten sonra PASS/FAIL olarak değiştirin. FAIL'de
   aşağıdaki güvenli tanı bilgisi ve gözlenen/beklenen farkını kaydedin.

| # | Hazırlık | İşlem | Beklenen sonuç | Durum | Güvenli tanı |
|---|---|---|---|---|---|
| 1 | A owner, B ayrı hesap | B davetle test hanesine katılır; ikisi aynı listeyi açar | Aynı hane/listenin kayıtları; hesaplar bağımsız | NOT TESTED | Ekran/eylem ve HTTP status; davet kaydedilmez |
| 2 | İki detay ekranı açık | A ürün ekler | B'de sonraki yaklaşık 10 sn + HTTP turunda görünür | NOT TESTED | Süre ve SHOPPING_QUERY_RESULT status |
| 3 | Ortak ürün görünür | A adını değiştirir | B yeni adı görür | NOT TESTED | Süre/status; ürün adını loga yazmayın |
| 4 | Aynı ürün | B miktarı 2,5 ve birimi değiştirir | A doğru miktar/birimi ayrı görür | NOT TESTED | Görünen/beklenen biçim; hassas olmayan status |
| 5 | B ürünü görmüş olmalı | A siler | B eski ürünü sonraki yenilemede göstermez | NOT TESTED | Süre, DELETE sonucu, GET sonucu |
| 6 | Pending ürün | B tamamlar | A completion ve sayaç değişimini görür | NOT TESTED | PATCH status, izlenen süre |
| 7 | Completed ürün | A undo yapar | B pending görür; completion bilgisi temizlenir | NOT TESTED | PATCH/GET status |
| 8 | B'de detay/ürün formu açık | A listeyi arşivler | B salt okunur; eski ekrandan yazma 409; taslak korunur | NOT TESTED | Status ve draft korunması, içerik paylaşılmaz |
| 9 | Liste arşivli | Üye/owner geri alır | İki cihazda aktif görünüm ve yazma açılır | NOT TESTED | Yaklaşık süre ve GET status |
| 10 | A edit modalını açıp taslak yazar | B aynı ürünü günceller; A eski tokenla Save | 409, taslak durur, otomatik overwrite/ikinci PUT yok | NOT TESTED | 409 ve correlationId/X-Request-ID |
| 11 | Önceki conflict | A Güncel Bilgileri Yükle der | Modalda son sunucu kaydı + korunan taslak; yeni Save açık eylem | NOT TESTED | UI karşılaştırması; token/PII kaydedilmez |
| 12 | A stale ürün formunda | B ürünü siler; A Save | Güvenli 404; auth oturumu domain hatasından kapanmaz | NOT TESTED | 404 ve güvenli ekran mesajı |
| 13 | Pending ürünü iki cihazda aç | Aynı anda tamamlamaya bas | Bir başarı/diğer stale ise 409; sessiz overwrite yok | NOT TESTED | İki PATCH status'u ve sıra |
| 14 | B listeyi açık bırakır | Background 60 sn → active; sonra Ayarlar → geri | Background/blur polling durur; dönüşte refetch, eski timer birikmez | NOT TESTED | Status sayısı/zaman; OS ölçümü yapılmadıysa not düşün |
| 15 | B ikinci haneye de üye | Hane değiştir; logout; başka hesapla login | Önceki kullanıcı/hane verisi görünmez; eski polling durur | NOT TESTED | Giriş/çıkış hedefi ve güvenli flow event'leri |
| 16 | Taze login ile liste açık | Wi-Fi 30–60 sn kes; aç; retry | Son veri eski olabilir uyarısı, finite hata ve kontrollü retry | NOT TESTED | Süre/status; domain hatası ile refresh hatasını ayırın |
| 17 | Geçerli oturum | Uygulamayı kapat/aç, Android back ve deep-link | Güvenli restore, doğru hane, yönlendirme döngüsü yok | NOT TESTED | AUTH/restore/navigation olayları |
| 18 | Küçük ekran/büyük yazı | Light/dark, klavye, TalkBack, edit/silme modalı | Okunabilir kontrast, ulaşılabilir kontrol, checkbox/hata etiketleri | NOT TESTED | Model/OS/yazı ölçeği; PII içeren ekran görüntüsü paylaşmayın |
| 19 | İki cihaz aynı listede | En az 15 dk normal/arka plan/ağ döngüsü | Timer/istek fırtınası yok; CPU/pil/ağ yalnız ölçüldüyse raporlanır | NOT TESTED | Ölçüm aracı/süre/adet/byte; tahmin PASS değildir |

Wi-Fi kesintisi access token expiry/refresh anına denk gelirse mevcut güvenli
refresh politikası ayrı bir auth sonucu üretebilir; bunu alışveriş 500'üyle aynı
olay gibi değerlendirmeyin veya gizlemeyin. Normal domain kesintisini ilk olarak
taze oturumla kısa süreli deneyin, expiry senaryosunu ayrıca kaydedin.

FAIL kaydı şablonu: senaryo __; hazırlık __; gözlenen __; beklenen __; süre __;
HTTP status __; güvenli correlationId/X-Request-ID __. Yalnız `[EVORA flow]`
allowlist olayları paylaşılabilir. Token, parola, e-posta, davet anahtarı, tam
Axios config/request/response ve kişisel alışveriş içeriği paylaşılmaz.

Tek cihazdaki kontrol iki cihaz PASS'i değildir. Kullanıcının oluşturduğu manuel
test kayıtları bu otomatik koşunun exact-owned manifestinde yoksa otomatik
silinmez; yalnız açıkça test olduğu bilinen alışveriş kayıtları kullanıcı tarafından
UI üzerinden temizlenebilir. Gerçek hane/hesaplara dokunulmaz.

## Güvenlik, production blokajları ve Phase 5

28 Kasım npm audit: all **22 moderate**, omit-dev **20 moderate**, high/critical
**0**. Sayılar bağımlılık grafiği propagasyonudur; bağımsız CVE veya doğrulanmış
Android runtime exploit sayısı değildir. Bulgular bastırılmadı, force upgrade
yapılmadı, audit kapatılmadı. Production SMTP/reset delivery ve TLS/deployment
eksikleri korunur. P0 login olayı izleme statüsündedir.

**Phase 5 için NO-GO:** gerçek iki fiziksel Android cihaz kabulü ve cihaz kaynak
tüketimi henüz doğrulanmadı; kullanıcıda tek cihaz var. Otomatik testlerin ve
kontrollü LAN ölçümünün geçmesi bu release gate'ini kapatmaz. Production da NO-GO.
Phase 5 görev geliştirmesi bu çalışmada başlatılmadı.
