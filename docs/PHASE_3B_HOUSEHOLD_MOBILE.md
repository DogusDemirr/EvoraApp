# Phase 3B — Mobile Household Integration

27 Kasım 2026. Mobil hane ekranları mevcut Phase 3A API'lerine bağlandı. Backend sözleşmesi,
migration'lar, JWT/refresh/SecureStore mekanizması ve alışveriş/görev DEMO verileri değiştirilmedi.

## Ekranlar ve kullanıcı akışı

- **Hane oluştur / katıl (`/household-setup`):** ad (2–100), isteğe bağlı açıklama (500), tek kişilik
  başlangıç; loading, doğrulama, çift submit kilidi ve yalnız başarılı API yanıtından sonra başarı kartı.
  Katılma alanı token veya `evora://invite#token=...` bağlantısını kabul eder. Başarılı işlemden sonra
  hane aktif seçilir, liste sunucudan yenilenir, kullanıcı “Haneye git” ile Bugün'e geçer.
- **Bugün:** gerçek haneler için ayrı, “Gerçek hane” etiketli seçim kartı. Gerçek displayName ve yerel
  saatli karşılama korunur. Altındaki alışveriş/görev alanları ve örnek hane adı açıkça DEMO'dur;
  bu kayıtlar gerçek householdId'ye yazılmaz.
- **Hane ve üyeler (`/household`):** gerçek ad/açıklama, çağıranın rolü, gerçek üye adları ve rol etiketleri.
  Owner düzenleme, davet, çıkarma ve devir işlemleri; Member ayrılma işlemi. Gerçek listeye DEMO üye eklenmez.
- **Davet (`/invite`):** oturum restore bekleme, anonim kullanıcıya giriş eylemi, giriş sonrası açık kabul
  onayı, loading/hata/başarı. Bekleyen davet otomatik kabul edilmez.
- **Ayarlar:** mevcut hane bağlantısı yeni gerçek ekrana gider; diğer ayarlar ve DEMO bildirimler korunur.

Normal giriş hedefi Bugün'dür; tab sınırı önce yalnız household sorgusunu bekler. Liste boşsa setup'a
geçer; bir hanede otomatik seçim, birden çok hanede seçim kartı vardır. Household isteğinin 5xx/ağ hatası
auth state'i değiştirmez: tekrar deneme ve kullanıcının isteğiyle çıkış sunulur. Hane oluşturmayan
kullanıcı da setup'tan çıkış yapabilir. Auth restore/refresh ile household loading ayrı tutulur.

## Kaynaktan doğrulanmış API eşleştirmeleri

Tüm çağrılar mevcut authenticated Axios istemcisini kullanır; 401 single-flight refresh ve tek retry
mekanizmasından geçer. Şemalar `HouseholdView`, `MemberView`, `InvitationView` alanlarına göre Zod ile
doğrulanır. Gövdede kullanıcı kimliğine dayalı yetki varsayımı yoktur.

| Eylem | Endpoint / request |
| --- | --- |
| Oluştur | POST `/api/households` — name, description |
| Hanelerim | GET `/api/households` |
| Detay | GET `/api/households/{id}` |
| Düzenle | PUT `/api/households/{id}` — name, description, concurrencyToken |
| Üyeler | GET `/api/households/{id}/members` |
| Çıkar | DELETE `/api/households/{id}/members/{memberId}` |
| Davet | POST `/api/households/{id}/invitations` — maxUses (1–20) |
| İptal | DELETE `/api/households/{id}/invitations/{invitationId}` |
| Kabul | POST `/api/households/invitations/accept` — token |
| Ayrıl | POST `/api/households/{id}/leave` |
| Devir | POST `/api/households/{id}/transfer-ownership` — memberId, concurrencyToken |

Düzenleme başlatıldığındaki concurrencyToken tutulur; arka plan refresh'i eski formu yeni version ile
sessizce kaydettirmez. Devirde onay açılırken görülen version kullanılır. 409'da sunucu bilgileri
yenilenir; kullanıcı formu tekrar açarak güncel sürümle ilerler. Otomatik mutation retry yoktur.

## State, cache ve yarış koşulları

- **Zustand:** yalnız `{ userId, activeId }`. Sunucu kayıtları veya token tutulmaz. Seçim diske
  yazılmaz; process restart sonrası doğrulanmış listedeki ilk hane seçilir. Kullanıcılar arası seçim taşınmaz.
- **React Query:** `['households', userId, authEpoch, 'list']`, aynı prefix altında `'detail', householdId`
  ve `'members', householdId`. Önceki hanenin placeholder verisi kullanılmaz.
- Liste seçimle mutabık hale getirilir; üyelik bitince seçim listeden düşer, başka hane veya setup görünür.
  Detayda 404 ve mutation'da 403/404/409, liste/detayların yeniden okunmasını tetikler.
- Logout/hesap değişimi query'leri iptal eder, cache ve seçimi temizler. Hesap/oturum epoch'u değişmiş
  geç yanıtlar API katmanında reddedilir. Hane değişiminde içerik yeniden mount edilir; eski üyeler,
  form, onay ve davet penceresi yeni haneye taşınmaz.
- Mutation'lar synchronous ref kilidi ve loading ile korunur. Tamamlanma callback'i güncel kullanıcı,
  epoch ve (hane yönetiminde) aktif hane kapsamına bağlıdır. Oluşturma/kabul, bağımsız hane seçimi
  işlemleri olduğu için eski aktif haneye bağlı değildir.
- İstekler AbortSignal kullanır. Liste/detaylar mount, foreground ve açık yenileme sonrası doğrulanır.
  Query cache kalıcı değildir. Hane hatası doğrudan logout çağırmaz; geçersiz 401 oturumu mevcut auth katmanı yönetir.

## Owner / Member

| İşlem | Owner | Member |
| --- | --- | --- |
| Hane/üye okuma, aktif hane değiştirme | Evet | Evet |
| Ad/açıklama düzenleme | Evet | Gösterilmez |
| Davet oluşturma/iptal | Evet | Gösterilmez |
| Üye çıkarma | Diğer üyeler; onay gerekir | Gösterilmez |
| Sahiplik devri | Aynı hanenin başka üyesine; onay gerekir | Gösterilmez |
| Ayrılma | Önce devretme açıklaması; ayrıl butonu yok | Onayla ayrıl |

İptal, çıkarma, ayrılma ve devir onay penceresi gerektirir. UI gizleme güvenlik sınırı değildir;
backend üyelik/rol kontrolleri her istekte devam eder. Son Owner'ın ayrılması gerçek API'de de 409 verir.
Hane silme endpoint'i bulunmadığından silme özelliği eklenmedi.

## Davet ve deep link

Backend tokenı 512 bit CSPRNG ile üretir ve yalnız hash saklar; bu protokol değişmedi. Mobil tokenı
Query mutation değişkeni/sonucu içine koymaz; yalnız işlem closure'ı ve görünür paylaşım penceresinin
belleğinde tutar. `InvitationView` ayrıştırıldıktan sonra davet listesine yalnız id/expiry/maxUses yazılır.
Paylaşım tokenı kapanma, ekran blur'u, background, rol kaybı, hane değişimi ve logout'ta bırakılır.

Android paylaşım menüsüne yalnız kullanıcının butona basmasıyla `Share.share({ message })` gönderilir.
Android'deki sharedAction **alıcının teslim aldığını kanıtlamaz**; UI teslim edildi mesajı göstermez.
Paylaşım hatası ham native hata/payload göstermeden, seçilebilir bağlantı ve uzun basarak kopyalama
seçeneği sunar. Otomatik clipboard yazımı veya yeni native clipboard bağımlılığı yoktur. Kullanıcının
kopyaladığı/başka uygulamaya paylaştığı token artık OS/pano/alıcının alanındadır; pano temizliği kullanıcıya anlatılır.

Giriş öncesi davet modülün özel belleğinde en fazla **15 dakika** bekler; token Zustand, AsyncStorage,
SecureStore, query cache, router params, analytics veya loga yazılmaz. Native intent token fragment'ını
ayrıştırıp Router'a yalnız `/invite` döndürür; tanınan hatalı invite URL'leri de payload'sız rotaya çevrilir.
Kabul veya iptalde bekleyen token temizlenir. Başka hesaba geçiş/gerçek logout bekleyen daveti siler;
uygulama öldürülürse kalıcı restore yoktur. Sadece anonim → giriş akışında bellekte bekler.

**Development native/debug build:** mevcut `evora` custom scheme kullanılır. **Expo Go:** custom
`evora://` scheme'in kayıtlı olduğu varsayılmaz; davet bağlantısını/tokenı uygulamanın “Davetle katıl”
alanına elle yapıştırın. **Production App Links:** doğrulanmış domain/assetlinks.json veya intent filter
eklenmedi; HTTPS App Links çalışıyor iddiası yoktur. Custom scheme'in OS seviyesinde domain doğrulaması
yoktur; production güvenilir link taşıması ayrı kabul gerektirir. Web davet linki ürünü eklenmedi.

Mevcut API geçmiş/açık davetleri listeleyen GET sağlamaz. Bu nedenle UI sadece bu ekran oturumunda
oluşturduğu davetlerin metadata'sını ve iptalini gösterebilir; önceki tokenı tekrar okuyamaz. Backend
sözleşmesi genişletilmedi. Bu sınır UI'da açıkça belirtilir.

Expired/revoked/full/unknown token aynı 404 sözleşmesini kullandığından mobil bunları kesin sebep
uydurmadan ortak açıklamayla gösterir. Zaten üye olan kişinin aktif daveti tekrarı backend'in idempotent
200 yanıtına uygun karşılanır; liste tekrar yüklenir. İptal/expiry sonraki tekrarlar reddedilir.

## Hata davranışı

400 alanları kontrol et; 401 mevcut auth yenilemesi; 403 Owner yetkisi; 404 erişilemiyor;
409 güncel veriyi yükle/devretme kuralı; 429 bekle; 500/503 geçici sunucu sorunu; timeout/ağ hatası bağlantı
kontrolü. İstek yanıtı kaybolduysa sunucuda tamamlanmış olabileceği belirtilir; özellikle create'i tekrar
göndermeden listeyi yenilemek gerekir. Başarısız istekten başarı bildirimi veya otomatik onboarding yoktur.
Axios config/body, ham server mesajı ve Zod issue'ları cache/UI hatasında tutulmaz.

## Bağımlılık hizalaması

İlk Expo Doctor **19/20** döndü: güncel SDK 58 metadata'sı üç daha yeni sürüm bekliyordu.
Resmi SDK 58 bundledNativeModules ve Expo changelog doğrulandı; React **19.3.0**, RN **0.88.1** sabit kaldı:

| Paket | Önce | Sonra |
| --- | --- | --- |
| expo | 58.0.26 | 58.1.0 |
| expo-router | 58.0.32 | 58.0.33 |
| jest-expo (yalnız devDependencies) | 58.0.15 | 58.0.16 |

Yeni doğrudan bağımlılık eklenmedi; package-lock senkronize edildi. Expo CLI ile kurulum yapıldı;
jest-expo'nun yanlışlıkla runtime dependencies'e yazılan kopyası kaldırıldı, dev sürümü korundu.
Audit fix/force/override/exclude uygulanmadı. Native modüller değiştiğinden eski özel native/debug
build kullanılıyorsa yeniden derlenmelidir; JS export başarılı olmak cihazdaki binary uyumluluğunu kanıtlamaz.

## Doğrulama ve kanıtlar

| Kontrol | Sonuç |
| --- | --- |
| TypeScript | Başarılı |
| ESLint | Başarılı |
| Mobil testler | 234/234, 0 başarısız, 0 atlanan; eski 209 senaryo + 25 yeni |
| Backend Release / regresyon | 0 uyarı/hata; 99/99 test, 0 atlanan |
| Expo Doctor | Son koşu 20/20 |
| Android Hermes export | .hbc üretildi; başarılı |
| Gerçek mobil API factory + HTTP + SQL | 12 kabul kontrolü; iki ayrı rastgele test hesabı |
| Veri temizliği | Yalnız iki test kullanıcısı ve bir test hanesi, ilişkili test satırları temizlendi |
| Migration inspect | Mevcut iki migration uygulanmış; model/snapshot tutarlı, pending 0 |
| Fiziksel Android / native sharing / OS deep link | **Yapılmadı; aşağıdaki manuel kabul bekliyor** |

Gerçek kabulde mobile TypeScript auth sistemi ve household API factory Node'a transpile edilip gerçek
Axios HTTP adapter ile kullanıldı; SecureStore yerine bellek test double'ı vardı. 5087'de yalnız bu
kontrole ait geçici Kestrel başlatıldı, readiness 200 doğrulandı ve sonunda kapatıldı. Mevcut API/Docker
süreçleri durdurulmadı. SQL hedefi yalnız `127.0.0.1:14333 / Evora`; PayAhead'a dokunulmadı.
Kontroller: register/login/me, solo Owner, outsider404, davet/idempotent kabul/üyeler, Member403,
update/stale409, revoke404, ayrılma, çıkarma, sahiplik devri, son Owner409, logout.

İlk mobil koşular 178/209, sonra 228/234 geçti; eski DEMO hane beklentileri gerçek API test adapter'ına
taşındı, async yükleme beklemeleri eklendi. Testler silinmedi/bastırılmadı. Çift “Haneye git” butonu da
yakalanıp kaldırıldı. Son tam sonuç üstteki tablodadır. İlk Hermes denemesi Windows temp access denied
nedeniyle başarısızdı; gerekli Windows erişimiyle aynı komut başarılı oldu. Paket hizalamasından sonra
kontroller tekrar çalıştırıldı. Installer'ın @parcel/watcher native install-script uyarısına kör onay verilmedi;
mevcut lint/test/Hermes kontrolleri buna rağmen geçti.

Kanıtlar gitignored `.artifacts/phase-3b/` altındadır; gerçek secret/token çıktısı paylaşılmaz.

## Manuel Android kabulü — tamamlanmadı

API'yi mevcut güvenli LAN script'iyle başlatın; port meşgulse başka süreç otomatik durdurulmaz:

```powershell
# Proje kökü, ayrı terminal
powershell -NoProfile -ExecutionPolicy Bypass -File backend/scripts/Start-DevelopmentLan.ps1
# mobile/.env.development.local içindeki EXPO_PUBLIC_API_URL bu terminaldeki fiziksel LAN adresi olmalı.
# Bu bilgisayardaki mevcut değer: http://192.168.1.155:5080 — ağ değiştiyse yeniden doğrulayın.
cd mobile
npx.cmd expo start --clear --lan
```

Telefon ve PC aynı Wi-Fi'de olmalı. Telefon tarayıcısında önce `http://<PC-LAN-IP>:5080/health/ready`
200/Healthy sonucunu görün; sonra QR'ı SDK 58 uyumlu Expo Go ile açın. Metro QR erişimi, API 5080
erişimini tek başına kanıtlamaz. VPN/guest Wi-Fi/AP isolation ve Windows ağ profilini kontrol edin;
firewall'ı genel kapatmayın, gerekirse yalnız development portuna gerekli yerel ağ kuralını uygulayın.
EXPO_PUBLIC değişkeni secret içermemeli; production HTTPS zorunluluğu değişmedi.

Custom scheme kabulü için Android SDK/JDK ortamı hazırken yerel native/debug build:

```powershell
# USB debugging açık cihaz; Android araç zinciri kurulu olmalı. Bu komut burada çalıştırılmadı.
npx.cmd expo run:android --device
```

Bu fazda EAS hesabı/projesi veya cloud build oluşturulmadı. Native build/Expo Go desteği cihazda ayrıca
doğrulanmalı; Expo Go ile deep link yerine manuel yapıştırma kullanın. Tokenı komut satırı/ekran görüntüsü/loga koymayın.

- [ ] Hesap A ile giriş, hane yok → davetsiz solo oluştur; başarı yalnız yanıt sonrası.
- [ ] İkinci hane oluştur, aktif haneyi değiştir; eski üye/form/rol/pencere görünmüyor.
- [ ] Gerçek üyeler ve Owner/Member etiketleri; DEMO Defne/Ege gerçek listede yok.
- [ ] Ad/açıklama düzenle; iki cihazda aynı eski version ile değişiklik → 409 ve yenileme.
- [ ] Davet oluştur; süre/hak, yerel paylaşım, iptal, seçerek kopyalama ve pencere kapanınca token temizliği.
- [ ] Hesap B ile yapıştırarak kabul; A iki üyeyi görür; B Owner butonlarını görmez.
- [ ] Özel native build'de cold/warm `evora://invite#token=...`; anonim giriş → açık kabul onayı.
- [ ] İptal/48 saat expiry/hak dolması/yanlış token açıklaması; aynı kullanıcının retry'ı.
- [ ] Çıkarma/ayrılma/devir onayı ve vazgeçme; son Owner'ın ayrılmaması.
- [ ] Logout/başka hesap; eski hane/üye/token kalmıyor; uygulamayı öldür/aç ve restore.
- [ ] Ağ kesintisi/yeniden bağlantı, 429, hızlı çift dokunma, geç yanıt ve hane değişimi.
- [ ] Android geri tuşu, klavye, 320 dp, büyük yazı, light/dark, TalkBack; paylaşım uygulamasından dönüş.
- [ ] Görev/alışveriş hâlâ görünür DEMO; gerçek veri kaydı izlenimi yok.

## Açık riskler ve karar

Yeni audit çalıştırıldı: güncelleme öncesi all **22 moderate**, sonrası all **22 moderate**,
`--omit=dev` **20 moderate**, high/critical 0; audit bulgu exit1 üretir. Bunlar bağımsız CVE veya
Android runtime açık sayıları değildir; npm transitif etki düğümlerini de sayar. Omit-dev grafiği Expo
build araçlarını içerebilir. Glob/minimatch riskleri kapanmadı; production runtime erişilebilirliği ve
uyumlu upstream giderimi ayrı güvenlik işi olarak açık. Production SMTP/reset teslimi eksikliği sürüyor.

Production App Links/domain doğrulaması, gerçek Android native paylaşım/deep link kabulü ve eski native
build'lerin yeniden oluşturulması bekliyor. Geçmiş davet listeleme mevcut API sınırıdır. Household create
yanıtının ağda kaybolmasına yönelik backend idempotency key sözleşmesi yoktur; UI çift submit'i engeller,
belirsiz ağ sonucunda liste yenilenmesini ister. Bu faz backend sözleşmesini genişletmez.

**Phase 3C: fiziksel Android kontrol listesinin tamamlanması koşuluyla GO. Production yayın: NO-GO.** Bu karar Phase 4/5,
alışveriş/görev API'si, push veya ödeme geliştirmesine başlandığı anlamına gelmez.

## Resmi kaynaklar

- [SDK 58 bundled versions (RN/React dahil)](https://github.com/expo/expo/blob/sdk-58/packages/expo/bundledNativeModules.json)
- [Expo 58.1.0 changelog](https://github.com/expo/expo/blob/sdk-58/packages/expo/CHANGELOG.md)
- [Expo Router SDK 58](https://docs.expo.dev/versions/v58.0.0/sdk/router/)
- [Native intent](https://docs.expo.dev/router/advanced/native-intent/), [custom scheme / Expo Go ayrımı](https://docs.expo.dev/linking/into-your-app/)
- [React Native Share](https://reactnative.dev/docs/share), [AppState](https://reactnative.dev/docs/appstate)
