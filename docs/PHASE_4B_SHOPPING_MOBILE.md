# Phase 4B — Mobil alışveriş entegrasyonu

27 Kasım 2026. Kapsam: mevcut alışveriş ekranlarını ve Dashboard alışveriş kartını
Phase 4A API'sine bağlamak. Backend sözleşmesi/migration, auth, SecureStore, refresh
rotation ve household navigasyonu değiştirilmedi. Görevler, hatırlatmalar ve bunların
DEMO verileri korunur. SignalR, görev API, ödeme, push veya Premium eklenmedi.

## Ekranlar ve bileşenler

- Alışveriş: aktif hane seçimi; gerçek, sayfalı liste koleksiyonu; aktif/arşivli
  ayrımı; tamamlanan/toplam ürün sayısı; yeni liste formu; boş/loading/hata/retry.
- Liste detayı: liste adı/açıklaması; gerçek ürünler; miktar/birim/not; completion;
  ürün ve liste düzenleme; onaylı silme; arşivleme/geri alma; pull-to-refresh.
  Liste yönetim eylemleri detay ekranındadır. Arşivli listede yalnız geri alma ve
  okuma kullanılabilir; checkbox ve tüm ürün yazma eylemleri engellenir.
- Dashboard: aktif liste sayısı ve ilk aktif listenin gerçek tamamlanan/toplam
  sayısı. Eski DEMO kalan ürün sayacı ve DEMO ürün checkbox'ları kaldırıldı.
  Tüm hane için eksik toplam hesaplanmış gibi gösterilmez. Görev kartları DEMO'dur;
  sayfa rozeti/alt metni gerçek alışveriş ile DEMO görev ayrımını açıkça belirtir.
- Page: gerçek alışveriş ve karma Dashboard metinleri, RefreshControl desteği.
- Yeni ListForm/ItemForm, ListCard, Failure/QueryState ve DashboardShopping;
  mevcut EvoraCard/Button/Input/Modal/Badge/Text ve light/dark token'ları kullanılır.

Yeni kaynaklar `mobile/src/shopping/`: api.ts, types.ts, hooks.ts, validation.ts,
forms.tsx, copy.ts, DashboardShopping.tsx. Güncellenen ekranlar:
`screens/ShoppingScreens.tsx`, `screens/DashboardScreen.tsx`; ortak `components/Page.tsx`.
Test fixture'ları gerçek JSON sözleşmesine uyarlandı; eski DEMO testlerinin
senaryoları kaldırılmadan sunucu onaylı davranışa taşındı.

## Doğrulanmış API sözleşmesi

Kaynak: backend `ShoppingEndpoints.cs`, Application/Shopping/Contracts.cs ve
[Phase 4A](PHASE_4A_SHOPPING_BACKEND.md). Alanlar tahmin edilmedi. `S` aşağıda
`/api/households/{householdId}/shopping-lists` anlamındadır.

| İşlem | İstek |
|---|---|
| Listeler | GET S, page, pageSize=20, includeArchived |
| Yeni liste | POST S: name, description |
| Liste detayı | GET S/{listId} |
| Liste düzenle | PUT S/{listId}: name, description, concurrencyToken |
| Liste sil | DELETE S/{listId}, If-Match: "Base64Version" |
| Arşivle/geri al | PATCH S/{listId}/archive: isArchived, concurrencyToken |
| Ürünler | GET S/{listId}/items, page, pageSize=100 |
| Ürün ekle | POST S/{listId}/items: name, quantity, unit, note |
| Ürün düzenle | PUT S/{listId}/items/{itemId}: name, quantity, unit, note, concurrencyToken |
| Ürün sil | DELETE S/{listId}/items/{itemId}, If-Match: "Base64Version" |
| Completion | PATCH S/{listId}/items/{itemId}/completion: isCompleted, concurrencyToken |

Liste DTO: id, householdId, name, description, isArchived, createdByUserId,
createdAtUtc, updatedAtUtc, concurrencyToken. Ürün DTO: id, shoppingListId, name,
quantity, unit, note, isCompleted, completedByUserId, completedAtUtc,
createdByUserId, createdAtUtc, updatedAtUtc, concurrencyToken.
Sayfa: items, page, pageSize, totalCount. Zod ile yanıt doğrulanır. Yanlış JSON
biçimi güvenli uygulama hatasına dönüşür; ham Axios config/body UI veya cache'e taşınmaz.

## Sorgu, sayfalama ve oturum izolasyonu

Mevcut kimlik doğrulamalı Axios instance kullanılır; token/header elle saklanmaz.
Tek refresh ve sınırlı 401 retry mevcut auth katmanında kalır. Production HTTPS
kontrolü kaldırılmadı. Doğrulanan ignored `.env.development.local` public değeri:
`EXPO_PUBLIC_API_URL=http://192.168.1.155:5080`. Bu URL secret değildir; JWT/SQL
parolası EXPO_PUBLIC içine konulmaz. Paket/lock dosyaları değiştirilmedi.

Query scope: `['shopping', userId, sessionEpoch, activeHouseholdId]`.
Alt anahtarlar: `['lists', includeArchived]`, `['detail', listId]`, `['items', listId]`.
Enabled için authenticated user ve aktif hane gerekir. Liste ve detay alt ağacı
scope + listId ile key'lenir; hane/hesap değişiminde formlar ve önceki ekran verisi
yeniden kullanılmaz. Placeholder previousData kullanılmaz. Query AbortSignal Axios'a
aktarılır. API ayrıca session epoch değişmişse gecikmiş yanıtı reddeder.

Mutasyon closure'ı mount/epoch/aktif hane kontrolü yapar; eski haneye ait geç yanıt
yeni hanenin ekranında başarı veya hata uygulayamaz. Mevcut AppProviders kimlik
değişiminde cancelQueries + client.clear yapar; gerçek cache temizliği test edilir.
Hane değişiminde ayrı cache anahtarı kullanılır; kullanıcı değişiminde eski cache
silinir. 403/404 hane koleksiyonunu yeniletir; mevcut hane boundary'si geçerli seçimi
yeniden hesaplar. Shopping hatası kendi başına logout/login yönlendirmesi yapmaz.

Liste koleksiyonu React Query infinite query ile 20'lik sunucu sayfaları alır;
devamı açık Daha Fazla Göster eylemiyle gelir. Ürün sayaçları backend liste DTO'sunda
yoktur: bir listenin en fazla 500 ürünü 100'lük gerçek sunucu sayfalarından, en fazla
5 istekle okunur. Eksik/tekrarlı veri veya 500 üzeri sonuç tam sayaç diye gösterilmez.
Ürün DOM/native görünümü ilk 50 ile sınırlı başlayıp 50'şer genişler; bu son adım
istemci görüntüleme penceresidir, ayrı bir sunucu pagination iddiası değildir.

Bu seçim mevcut sözleşmeyi değiştirmeden doğru tamamlanan/toplam sayısını sağlar.
Liste kartları aynı items query cache'ini detayla paylaşır (30 saniye staleTime).
Maksimum büyüklükte çok liste için ek HTTP maliyeti vardır; aggregate count endpoint'i
bu aşamaya eklenmedi. Backend N+1 sorgusu eklenmedi. Farklı HTTP sayfaları atomik
snapshot değildir; yoğun eşzamanlı değişimde kullanıcı yeniden yüklemelidir.
Refresh ekran refetch'i, başarılı mutasyon ise ilgili shopping scope invalidation'ını
kullanır; parent liste rowversion ve sayaçlar birlikte yenilenir.

## Formlar, yazma ve çakışma

React Hook Form + Zod kullanılır. Name 1–100, description/note en fazla 500,
unit en fazla 20; kontrol karakteri kuralları backend ile eşleşir. Opsiyonel boş
metin null olur. Türkçe karakterler korunur.

Miktar string olarak tutulur; virgül veya nokta tek ondalık ayırıcı olabilir.
0.001–999999999.999, en fazla 3 ondalık. Sıfır/negatif, exponent, binlik ayıracı,
karışık ayırıcı ve fazla ondalık reddedilir; parseFloat/toFixed ile sessiz yuvarlama
yoktur. JSON quantity number olarak, unit ayrı gönderilir. Quick-add miktarı 1'dir;
ad yazıp Ekle veya klavye done ile gönderilebilir. Form yalnız API başarısından
sonra sıfırlanır. İşlem sürerken eşzamanlı ref kilidi ve disabled/loading kullanılır.

Optimistic update yoktur: completion checkbox sunucu başarı yanıtından sonra query
yenilenince değişir. Hata sırasında önceki doğrulanmış durum korunur; kör retry yoktur.
Hatalı istek sonrasında yazma, açık yeniden yükleme yapılana kadar engellenir.
POST ağ hatasının sunucuya ulaşıp ulaşmadığı bilinmeyebilir; tekrar POST öncesinde
listeyi okuyun. Backend POST idempotency key sunmuyor.

PUT/PATCH gövdede concurrencyToken; DELETE tek quoted strong If-Match gönderir.
409 iş kuralı/capacity/arşiv/rowversion çakışması olabilir: Türkçe mesaj ve Güncel
Bilgileri Yükle eylemi gösterilir. Otomatik write retry yoktur. Liste/ürün edit formunun
girdisi korunur; başarılı açık reload güncel token'ı alır, kullanıcı tekrar Kaydet'e
basar. Eski token ile devam edilmez. Silme çakışmasında onay kapatılır; güncel kayıt
yeniden seçilip onaylanır. Refetch ağ hatasında mevcut form korunur; 403/404 erişim
kaybında kaynak içeriği gizlenir. Arşivli liste yeniden okunup yazma engellenir.

400/403/404/409/429/500/503 ve timeout/offline için merkezi Türkçe mesajlar vardır.
Sorgu retry false; kullanıcı retry/refresh seçer. Bekleyen async işlem ve silme modalı
iptali başarı gibi gösterilmez. Hassas body/token/kişisel veri loglanmaz.

## Otomatik ve gerçek LAN doğrulaması

| Kontrol | Durum |
|---|---|
| TypeScript, ESLint | PASS |
| Tüm mobil testler | 322/322 PASS; mevcut 275 senaryo + 47 yeni test |
| Backend | 150/150 PASS, 0 FAIL, 0 SKIP; gerçek SQL dahil |
| Expo Doctor | 20/20 PASS |
| Android Hermes bundle | PASS; .hbc üretildi |
| Gerçek LAN API + SQL shopping kabulü | 8/8 PASS |
| Fiziksel Android shopping kabulü | NOT TESTED; aşağıdaki plan kullanıcıda bekliyor |

Expo Doctor ilk koşusunda sandbox npm ağına, Hermes ise sandbox executable iznine
takıldı; izinli tekrarlarında geçti. Hatalar başarı sayılmadı. Expo 58.1.0,
Router 58.0.33 ve mevcut React Native 0.88.1 kullanıldı; yeni bağımlılık yok.
SDK58 ve Router resmî belgeleri incelendi:
[SDK58](https://docs.expo.dev/versions/v58.0.0/),
[Router](https://docs.expo.dev/versions/v58.0.0/sdk/router/).

Yeni testler decimal sınırları, API sözleşmeleri, DELETE header'ı, boş liste/create
başarı/hata, edit/delete onay, archive/restore/read-only, ürün ekle/edit/delete,
completion/geri alma/hızlı çift dokunma/hata, 409 form koruma, network retry,
session/household/cache izolasyonu, geç yanıt, pagination, light/dark ve uzun adları
kapsar. Mevcut auth/household navigation regresyonları tam test koşusunda korunur.

Yeni test dosyaları: shopping-api.test.ts, shopping-screens.test.tsx,
shopping-cache.test.tsx ve shopping-fixture.ts. Auth/router fixture'ları ile mevcut
navigation ve screens-and-theme testleri gerçek shopping verisine uyarlandı.
İlk tam koşuda tüm testler geçti fakat query GC zamanlayıcısı Jest çıkışını geciktirdi.
Cache izolasyonu testi query lifetime'ını test içinde gcTime=Infinity + açık
cleanup/cancelQueries/clear ile yönetir; production cache ayarı değişmedi.
Odaklı `--detectOpenHandles` koşusu 2/2 geçip normal çıktı; forceExit kullanılmadı.
Ardından tüm 22 suite / 322 test yeniden geçti ve süreç exit code 0 ile, açık
handle uyarısı olmadan normal sonlandı. Son TypeScript ve lint de PASS.

Gerçek LAN kabulü Node ortamında **aynı mobil createAuthSystem/createHouseholdApi/
createShoppingApi** implementasyonlarını çalıştırdı; Axios gerçek HTTP adapter,
geçici bellek token storage kullandı. SecureStore veya cihaz testi değildir.
Üç rastgele test hesabı, iki geçici hane oluşturuldu. A owner/B member aynı listeye
ürün ekledi, B tamamladı; gerçek SQL'de miktar, completion ve tamamlayan alanları
kontrol edildi. C hesabı ve C'nin farklı hanesinden erişim 404; eski token 409;
üye düzenlemesi, arşivli yazma engeli ve geri alma doğrulandı. Yalnız bu manifestteki
test kullanıcıları/request-id'ler ve bu kullanıcıların oluşturduğu haneler transaction
içinde temizlendi; kalan test kullanıcısı 0. Kullanıcı verilerine dokunulmadı.

Komutlar (proje kökünden mobile için önce `cd mobile`):

```powershell
npm.cmd run typecheck
npm.cmd run lint
npm.cmd test -- --ci
npx.cmd expo-doctor
npx.cmd expo export --platform android --output-dir .artifacts/phase-4b-android
npm.cmd audit --json
npm.cmd audit --omit=dev --json
```

Backend proje kökünden:
`powershell -NoProfile -ExecutionPolicy Bypass -File backend/scripts/Test-Authentication.ps1`.
Ignore kapsamındaki doğrulama logları `.artifacts/phase-4b-*`, LAN test özeti ve
SQL cleanup doğrulaması `.artifacts/phase-4b/` altındadır; gerçek secret içerikleri
rapora yazılmaz. LAN test harness'i ignored doğrulama aracıdır, yeni ürün modülü değildir.

## Kullanıcıda bekleyen fiziksel Android kabulü

Bilgisayar ve telefon aynı Wi-Fi'de olmalı. API hazır değilse proje kökünde:

```powershell
powershell -NoProfile -ExecutionPolicy Bypass -File backend/scripts/Start-DevelopmentLan.ps1
```

Başka EVORA API zaten açıksa ikinci süreç açmayın. Telefondan
`http://192.168.1.155:5080/health/ready` 200/Healthy olmalı; IP değişirse başlatıcıdaki
güncel fiziksel LAN adresini ve ignored mobile `.env.development.local` public URL'sini
eşleştirin. localhost telefonda bilgisayar değildir. Metro:

```powershell
cd mobile
npx.cmd expo start --clear --lan
```

Mevcut SDK58 uyumlu Expo Go ile QR okutun; bu aşamada yeni native modül eklenmedi.
Uyumsuz Expo Go veya özel native yapı kullanılıyorsa mevcut SDK58 development build
ile aynı Metro'ya bağlanın; production HTTP açmayın. QR/Metro erişimi API erişimini
kanıtlamaz. Zaman aşımında Wi-Fi client isolation/VPN ve mevcut Windows özel ağ
firewall kuralını kontrol edin; global firewall kapatmayın. Gerçek cihazda HTTPS
release için geçerli sertifika ve production API gerekir.

Tüm satırlar **NOT TESTED** durumundadır; kullanıcı sonucu gelmeden PASS sayılmaz.

| # | Cihazda işlem | Beklenen |
|---|---|---|
| 1 | A ile giriş; boş hanede Alışveriş | Gerçek veri rozeti, boş durum, İlk Listeni Oluştur |
| 2 | Liste adı/açıklamasıyla oluştur; geri gel | Liste SQL'den tekrar okunur; DEMO liste görünmez |
| 3 | Sadece adla ürün ekle; sonra 1,125 kg ve notla ikinci ürün ekle | Miktar/birim ayrı; hızlı işlem; başarı sonrası alan temizlenir |
| 4 | 0, negatif, fazla ondalık ve boş ad dene | Türkçe hata; sunucuya geçersiz kayıt gönderilmez |
| 5 | Ürün düzenle; completion'a hızlı iki kez bas | Tek yazma; sunucu onaylı durum ve doğru sayaç |
| 6 | Tercihen ikinci cihazda B üye olarak aynı listeyi aç | Aynı kayıtlar; manuel yenileyince diğer cihaz değişikliği görünür |
| 7 | A edit formunu açık tutarken B aynı ürünü değiştir; A Kaydet | 409, girdiler korunur; reload + açık Kaydet gerekir |
| 8 | Ürün/liste silmede önce Vazgeç, sonra onay | İptal silmez; onay yalnız seçilen kaydı siler |
| 9 | Listeyi arşivle; arşivleri göster; geri al | Arşivde checkbox/form/silme kapalı; geri alınınca açılır |
| 10 | Hane değiştir; logout; başka hesapla giriş | Eski kullanıcı/hanenin satırları ve formları görünmez |
| 11 | B üyeliğini kaldır; B yenilesin | Erişim kaybı güvenli; eski shopping verisi gizli, gereksiz logout yok |
| 12 | Wi-Fi kes, yazmayı dene; ağı aç, Güncel Bilgileri Yükle | Sahte başarı yok; otomatik mükerrer POST/PATCH yok; retry çalışır |
| 13 | Uygulamayı kapat/aç; Android geri; farklı sekmeler | Auth restore korunur; doğru hane; yönlendirme döngüsü yok |
| 14 | Uzun ad/not, küçük ekran, büyük yazı, klavye, light/dark, TalkBack | Metin/dokunma/scroll kullanılabilir; checkbox durumu ve hatalar okunur |
| 15 | Çok liste/üründe Daha Fazla ve pull-to-refresh | Tekrarlı satır yok; sayaçlar gerçek; loading ve hata açık |

Hata kaydında yalnız senaryo numarası, ekran/eylem, HTTP durum kodu, zaman ve
X-Request-ID paylaşın. Metro `[EVORA flow]` satırları auth/navigation tanısında
kullanılabilir; shopping için yeni hassas payload logger eklenmedi. Token, parola,
davet bağlantısı, e-posta, tam Axios config/body veya kişisel liste içeriği göndermeyin.

## Riskler ve karar

Güncel npm audit: all **22 moderate**, omit-dev **20 moderate**, high/critical **0**.
Bu fark dev-only bağımsız CVE sayısı değildir; grafik propagasyonudur. Bilinen glob/
minimatch advisory'leri açık izlenir, suppress/override/force-fix veya audit kapatma yoktur.
Production SMTP/reset delivery eksikliği korunur. Production dağıtım, TLS ve gerçek
cihaz alışveriş kabulü bu çalışma ile tamamlandı sayılmaz.

**Phase 4C kabul/stabilizasyon çalışması için GO. Production için NO-GO.** Yeni
ürün modülüne geçmeden yukarıdaki fiziksel Android alışveriş kabulü tamamlanmalıdır.
