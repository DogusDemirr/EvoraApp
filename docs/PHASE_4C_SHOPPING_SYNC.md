# Phase 4C — Multi-user shopping synchronization

28 Kasım 2026. Yalnız mevcut alışveriş modülünün refetch, odak/AppState,
concurrency ve bağlantı kararlılığı. SignalR/WebSocket, görev API, push, ödeme,
Premium veya yeni backend endpoint/migration eklenmedi. Yeni bağımlılık yok.

## Başlangıç kapısı ve güvenli baseline

Kod değişikliklerinden **önce** mevcut kritik auth suite'i 99/99 PASS, exit 0 oldu.
Phase 3B.2 sabit Stack/Tabs ve late-restore guard'ı; Phase 4B.1 storage deadline,
epoch/rotation korumaları ve remount/global loading düzeltmesi kodda doğrulandı.
Başlangıç suite'i başarısız olsaydı Phase 4C kodlamasına başlanmayacaktı.

Git branch hâlâ commitsiz ve dosyalar untracked. Git geçmişi silinmedi, reset,
otomatik stage/commit, remote oluşturma veya push yapılmadı. Çalışma başındaki
gitignore kapsamı dışındaki 240 dosyanın SHA256/path manifesti
`.artifacts/phase-4c/baseline-manifest.json` içine kaydedildi. İlgili mobil kaynak,
test, package/lock ve CI dosyalarının yerel kopyası aynı klasörde `baseline/`
altında tutuldu; ignored .env, SQL/JWT/User Secrets kopyalanmadı. Bunlar ignore
kapsamında yerel karşılaştırma kanıtıdır, Git geçmişi veya dış yedek değildir.
Kullanıcı secret incelemesi sonrası başlangıç commit'ini kendisi oluşturabilir;
bu çalışma kullanıcının dosyalarını veya repo geçmişini bunun için değiştirmedi.

Mevcut çalışan sürüm referansı: Phase 4B.1, son tam mobil 338, backend 150;
bu faz öncesinde tekrar doğrulanan kritik auth 99. Değişiklik envanteri
`.artifacts/phase-4c/changes.json` altında baseline hash'leriyle karşılaştırılır.

## Senkronizasyon stratejisi

`mobile/src/shopping/sync.ts` tek QueryClient için tek **ShoppingSync timer'ı** ve
tek shopping AppState aboneliği yönetir. Mevcut AppProviders'ın auth/focus AppState
aboneliği değiştirilmedi. `useShoppingSync` Expo Router useFocusEffect üzerinden
odaktaki ekran için lease alır; blur/unmount'ta lease bırakılır. Birden fazla
izleyici aynı QueryKey'i istese de union key set'i ve React Query in-flight
deduplication aynı veri için eşzamanlı gereksiz GET üretmez.

- Yapılandırma: `SHOPPING_SYNC.intervalMs=10000`, `maxBackoffMs=60000`.
  Constructor test/future configuration kabul eder; finite olmayan ve 1 saniye
  altı interval reddedilir. Kullanıcıya yeni ayar ekranı veya EXPO_PUBLIC değişkeni eklenmedi.
- Sağlıklı döngü: önceki turun bitiminden yaklaşık 10 saniye sonra yeni tur.
  HTTP süresi bu aralığa eklenir; maksimum 10 saniyede kesin teslim garantisi yoktur.
- Liste ekranı: seçili filtrede yüklenmiş liste sayfaları ve bu kartların ürünleri.
  Detay: yalnız o listenin metadata/items key'leri. Dashboard: aktif liste koleksiyonu
  ve ilk listenin ürünleri. Gizli sekmeler için yeni polling turu başlatılmaz.
- Detay/liste metadata önce okunur. Backend her ürün mutasyonunda parent rowversion'ı
  da değiştirdiğinden, ürün sayfaları yalnız parent version değişince, ilk polling
  turunda veya önceki ürün okuması hata verdiğinde tekrar alınır. Version bilinmiyorsa
  güvenli fallback olarak ürün sorgusu yenilenir. Başarısız/iptal edilmiş GET parent
  version'ı başarıyla görülmüş gibi işaretlemez (dataUpdateCount kontrolü). Metadata
  okunurken zaten devam eden paylaşılan items isteği daha eski SQL snapshot'ına
  dayanabileceği için dedup edilir, fakat o tur güncel parent-version kanıtı sayılmaz;
  gerekirse sonraki turda ayrıca doğrulanır. Bu geç-yanıt yarışı da test edilir.
- Interval yerine round tamamlandıktan sonra setTimeout planlanır; uzun HTTP işlemi
  sürerken ikinci polling turu açılmaz. Background/inactive'ta timer durur ve uygun
  aktif query okumaları iptal edilir. Active dönüşünde güncel veri hemen istenir;
  önceki tur hâlâ kapanıyorsa tek takip turu birleştirilir.
- Ekrana yeniden odaklanınca refetch; ilk mount'ta query'nin ilk okuması kullanılır.
  Shopping queries için global refetchOnWindowFocus/reconnect kapatıldı; hane/auth
  davranışı değişmedi. Ürün query'si mount'ta yeniden okunur; önceki cache yeni
  ekranın ilk veri yüklemesi yerine sessizce kabul edilmez.
- Ağ/timeout/500/503/429 hatasında query retry false; sonraki polling beklemesi
  20, 40, en fazla 60 saniyeye çıkar. Başarılı tur ve AppState active dönüşü normal
  ritme döner. Native bağlantı türünü otomatik algılayan yeni paket eklenmedi:
  Wi-Fi geri geldiğinde sonraki bounded tur, manuel retry veya active dönüşü toparlar.
- 403/404 terminal kaynak/erişim hataları otomatik tekrar GET döngüsüne sokulmaz.
  Mevcut hane koleksiyonu yenilenir; geçerli hane/üyelik yeniden değerlendirilir.
  Auth logout çağrısı bu coordinator'da yoktur. 401 yalnız mevcut bounded refresh
  ve single-flight mekanizmasını kullanır.

Bu **polling/refetch** yaklaşımıdır; arayüz yaklaşık aralığı ve anlık bağlantı
kullanılmadığını açıkça belirtir. SignalR veya sürekli canlı bağlantı iddiası yoktur.

## Odak devri, cache ve form güvenliği

Query key'leri değişmedi: `['shopping', userId, sessionEpoch, householdId, ...]`;
detay/ürün key'leri listId içerir. Hesap değişiminde mevcut AppProviders cancel +
clear yapar; logout ve generation guard'ları korunur. Yeni hane/key için eski veri
placeholder olarak gösterilmez. Eski HTTP sonucu yeni hane key'ine yazılmaz.

Blur, planlanan polling'i durdurur; **paylaşılan bir sorgu yalnız blur olduğu için
iptal edilmez.** Liste → detay devrinde yeni ekran aynı items sorgusunu kullanıyor
olabilir. Unobserved AbortSignal okumalarını React Query kendisi iptal eder;
retained eski hane cache'i de kimlik/hane key'iyle izoledir. Staged metadata okumadan
sonra focus/background durumu yeniden kontrol edilir; odak kaybedilmişse sonradan
yeni items GET başlatılmaz. Son lease bırakılınca timer, shopping AppState aboneliği
ve version izleme belleği temizlenir.

Geliştirme testleri iki gerçek yarış yakaladı ve düzeltildi:

1. Save pause sırasında bütün query'leri iptal etmek, mutasyon sonrası invalidate'ın
   taze okumalarını da iptal edebiliyordu. Pause artık timer'ı durdurur; mutasyonun
   kendi yenilemesini iptal etmez. Completion ve 409 reload regresyonları geçti.
2. Blur release'te ortak items query'sini iptal etmek yeni detay ekranını data'sız
   pending bırakabiliyordu. İlk geniş koşudaki mevcut yeni-liste navigasyon testi
   bu hatayı yakaladı. İptal kaldırıldı; ortak query handoff regresyonu eklendi ve
   önceki navigasyon senaryosu tekrar geçti. Auth kritik suite'i bu sırada bozulmadı.

Save pending iken o ekranın polling lease'i pause olur; bitince tek timer devam
eder. Arka plan okumaları sırasında Save engellenmez: yakalanmış form token'ı
korunur, sunucu stale ise 409 verir. Polling formu resetlemez ve yeni token'ı
edit snapshot'ına sessizce yazmaz. Açık reload + yeniden Kaydet gerekir. Silme
If-Match tırnakları ve mevcut rowversion kuralları değişmedi.

Arşivli liste salt okunur kalır. Quick-add formu arşiv görünümünde gizlenir ve
erişilebilirlik ağacından çıkar; arşiv geri alındığında taslak korunur. Mevcut
düzenleme modallarının girdileri de değişmez. Silinen ürün üzerinde stale işlem
404 verir; güvenli hata ve yenileme kullanılır, auth kapanmaz.

## UI ve bağlantı kesintisi

Başarılı arka plan yenilemesi tam ekran loading göstermez. Küçük SyncStatus,
Güncelleniyor veya polling açıklaması gösterir. TalkBack'in her normal turda tekrar
konuşmaması için canlı bölge yalnız stale uyarısında polite olur. İlk veri yoksa
loading/error; veri varsa ağ hatasında son doğrulanmış içerik + eski olabilir
uyarısı ve retry gösterilir. 403/404 erişim kaybında özel içerik gizlenir.
DEMO fallback yoktur. Miktar, decimal doğrulama, light/dark ve touch alanları korunur.

Pull-to-refresh ve açık Güncel Bilgileri Yükle çalışır; manuel yenileme mevcut scoped
query'leri yenileyebilir. Bu nedenle manuel işlemlerin GET sayısı metadata odaklı
steady polling'den farklı olabilir. Başarı onayı yalnız gerçek API sonucundan gelir.
Görev ve hatırlatma DEMO davranışları değişmedi.

## Performans ve gerçek LAN/SQL kabulü

| Ölçüm | Sonuç |
|---|---|
| Beş dakika sanal zaman, bir item-only key | 30 tur / 30 GET işi |
| Aynı key, iki lease | Aynı 30 iş; ikiye katlanmadı |
| Metadata + değişmeyen ürünler, beş dakika | 30 metadata + 1 warm-up item okuması |
| Parent version değişimi | Sonraki turda ürün okuması yeniden yapıldı |
| Sürekli offline, beş dakika | 6 GET işi; retry fırtınası yok |
| Uzun işlem, 60 saniye sanal bekleme | Tek in-flight tur; paralel polling yok |
| Gerçek A ekler → B poll sonucu | 9.975 ms, yaklaşık 9,98 saniye |
| Gerçek B tamamlar → A poll sonucu | 9.981 ms, yaklaşık 9,98 saniye |

Sanal testler gerçek cihaz/CPU/batarya veya saatler süren soak değildir. Gerçek
gecikme değerleri bu iki LAN örneğidir; p95/SLA iddiası yoktur. Varsayılan 10 saniye
bu testlerde korundu. Her ürün okuması backend 500 sınırında en fazla 5 HTTP sayfası
alır; liste 20'lik sayfalarla gelir. Maksimum sayıda listeyi yüklemek ve çok sayıda
listenin aynı anda değişmesi daha fazla trafik üretir; aggregate-count endpoint
veya push bu fazda eklenmedi. Cihaz/batarya ve yoğun kullanım ayrıca ölçülmelidir.

Gerçek test aynı mobil auth/household/shopping factory'leri ve **ShoppingSync**
coordinator'ını Node'da gerçek HTTP adapter ile 192.168.1.155:5080'e bağladı.
React Native AppState ve secure token storage Node double'ıdır; fiziksel cihaz değildir.
İki bağımsız kullanıcı, ortak hane ve ikinci izolasyon hanesi kullanıldı.

**9/9 PASS:** login/me; A ekler B polling ile görür; stale edit 409; B completion
A polling ile görür; eşzamanlı completion bir başarı/bir 409; silinmiş ürün 404;
arşiv yazma engeli/üye geri alma; hesap/hane IDOR 404; üyelikten çıkarılan kullanıcı
404 alırken auth korunması. İzlenen iki turda hesap başına 2 metadata ve 2 item
okuması oldu. SQL'de gerçek quantity/completion alanları kontrol edildi. Yalnız
iki yeni test hesabı ve bunların iki hanesi/ilişkili kayıtları temizlendi;
kalan test kullanıcısı 0. Başka veritabanı/container veya gerçek kullanıcı verisi silinmedi.

## Regresyon sonuçları

| Kontrol | Sonuç |
|---|---|
| Baseline kritik auth | 99/99 PASS; koddan önce |
| Değişiklik sonrası kritik auth | İki ayrı koşuda 99/99 PASS |
| Tam mobil | 361/361 PASS, 27 suite; 338 mevcut + 23 yeni |
| Backend | 150/150 PASS, 0 FAIL / 0 SKIP; gerçek SQL |
| TypeScript / ESLint | PASS |
| Expo Doctor | 20/20 PASS |
| Android Hermes export | PASS; .hbc üretildi |
| Fiziksel Android Phase 4C | NOT TESTED |

Yeni 15 coordinator ve 8 ekran testi; iki kullanıcı yansıması, metadata/version,
409, silme, arşiv/draft, polling pause, stale bağlantı, focus/background/active,
logout, eski hane sonucu, shared query handoff, interval validation, uzun kullanım
request budget ve iki eşzamanlı 401 → tek refresh senaryolarını kapsar. Mevcut
kullanıcı/hane/cache, deep-link/back, restore/logout/login ve SecureStore/remount
testleri korundu. Query ve mutation otomatik write retry eklenmedi. Kritik auth
script'i CI içinde zorunlu kalır; workflow uzaktan çalıştırılmış sayılmaz.

Yerel komutlar (mobil dizininde):

```powershell
npm.cmd run typecheck
npm.cmd run lint
npm.cmd test -- --ci
npm.cmd run test:auth-regression
npx.cmd expo-doctor
npx.cmd expo export --platform android --output-dir .artifacts/phase-4c-android
```

Kökten backend:
`powershell -NoProfile -ExecutionPolicy Bypass -File backend/scripts/Test-Authentication.ps1`.
Loglar `.artifacts/phase-4c/` altında. Başarısız geliştirme kontrolleri başarı sayılmadı;
son koşularda kalan test başarısızlığı yoktur. Polling süresi testleri fake timer kullanır,
gerçek LAN gözlemi ise gerçek 10 saniyelik timer ile yapıldı; keyfi uzun sleep/forceExit yok.

## Değişen dosyalar

- Yeni: mobile/src/shopping/sync.ts, useShoppingSync.ts, SyncStatus.tsx.
- Güncellenen: shopping/hooks.ts, shopping/copy.ts, shopping/DashboardShopping.tsx,
  screens/ShoppingScreens.tsx.
- Yeni testler: shopping-sync.test.ts, shopping-sync-screens.test.tsx.
- README ve bu doküman. Auth, AppProviders, Router, backend kaynakları ve paket
  lock'ları değişmedi; manifest karşılaştırmasıyla doğrulanır. Yeni native modül yoktur.

## Kullanıcıda bekleyen Android kabulü

Tüm aşağıdaki Phase 4C kontrolleri **NOT TESTED**. Önceki Android giriş/hane PASS'i
bu alışveriş senaryolarına aktarılmadı. Tercihen iki telefon ve aynı Wi-Fi kullanın.

API terminali açık olmalı. Telefon tarayıcısında
`http://192.168.1.155:5080/health/ready` Healthy/200 doğrulayın; IP değiştiyse mevcut
güvenli LAN başlatıcısı ve ignored EXPO_PUBLIC_API_URL'yi eşleştirin. Metro:
`cd mobile` → `npx.cmd expo start --clear --lan`. SDK58 uyumlu mevcut Expo Go veya
mevcut development build ile QR okutun. Production HTTP açmayın/firewall'ı kapatmayın.

| # | İşlem | Beklenen |
|---|---|---|
| 1 | A ve B aynı hanede aynı listeyi açar; A ürün ekler | B'de sonraki yaklaşık 10 sn + ağ turunda görünür; anlık olduğu iddia edilmez |
| 2 | B tamamlar; A ekranı açık bekler | A'da durum/sayaç güncellenir |
| 3 | A edit formunu açık tutar; B aynı ürünü değiştirir | A girdisi korunur; Save stale ise 409, açık reload gerekir |
| 4 | İki cihaz aynı pending ürünü aynı anda tamamlar | Biri başarılı; diğeri stale ise 409; sonsuz retry/overwrite yok |
| 5 | A siler; B eski formu kaydeder | Güvenli 404; auth oturumu gereksiz kapanmaz |
| 6 | A arşivler/geri alır | B'de salt okunur/açık görünüm yenilenir; taslak korunur |
| 7 | B uygulamayı arka plana alır, sonra active yapar | Background polling durur; active dönüşü hemen refetch |
| 8 | Ekranı Ayarlar'a değiştir; hane/hesap değiştir; logout | Eski ekran polling'i durur; eski kullanıcı/hane verisi görünmez |
| 9 | Wi-Fi kes, açık ekranı beklet; ağı aç ve retry yap | Son veri eski olabilir uyarısı; istek fırtınası yok; retry toparlar |
| 10 | Owner B üyeliğini kaldırır; B yenileme bekler | Kaynak gizlenir, hane listesi yenilenir; domain hatası logout değildir |
| 11 | Light/dark, küçük ekran, büyük font, klavye, TalkBack | Form/silme modalı kullanılabilir; normal her poll sesli tekrar üretmez |
| 12 | En az 10 dakika gezinme, geri/deep-link, yeniden açma | Döngü yok; doğru session/hane; istek ve batarya davranışı gözlenir |

Kayıtta senaryo numarası, süre, HTTP status ve gerekirse hassas veri içermeyen
`[EVORA flow]` correlationId/X-Request-ID kullanın. Token, parola, e-posta,
davet bağlantısı, tam request/response veya kişisel liste içeriği paylaşmayın.

## Açık riskler ve karar

- Önceki P0 login olayının kesin cihaz kök nedeni hâlâ **izlemede**. Phase 4B.1
  normal giriş kullanıcı tarafından geçmişti; bu faz auth'u kalıcı olarak tamamen
  çözmüş saymaz. Yeni auth regresyonu gözlense Phase 4C NO-GO olacaktır; otomatik
  baseline/sonraki kritik koşuların hepsi geçti.
- 28 Kasım npm audit: all 22 moderate, omit-dev 20 moderate, high/critical 0.
  glob/minimatch bulguları bastırılmadı; sayılar bağımsız CVE veya doğrulanmış
  Android runtime exploit sayısı değildir. Force upgrade/audit kapatma yoktur.
- Production SMTP/reset delivery eksikliği ve production TLS/dağıtım engelleri korunur.
- İki gerçek Android cihazda shopping ve uzun kullanım/batarya kabulü bekler.

**Phase 4D geliştirme hazırlığı için koşullu GO:** otomatik ve gerçek LAN/SQL
kontrolleri geçti; iki cihaz kabulü sonraki stabilizasyonun giriş kontrolü olmalı.
**Fiziksel Phase 4C kabulü tamamlandı veya production hazır denemez; production NO-GO.**
Bu çalışma Phase 4D veya yeni ürün modülünü uygulamadı.

Resmî kaynaklar: [Expo SDK58](https://docs.expo.dev/versions/v58.0.0/),
[Router SDK58](https://docs.expo.dev/versions/v58.0.0/sdk/router/),
[TanStack focus refetch](https://tanstack.com/query/latest/docs/framework/react/guides/window-focus-refetching).
