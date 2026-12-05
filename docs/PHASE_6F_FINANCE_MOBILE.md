# Phase 6F — Mobil gider ve gelir entegrasyonu

Tarih: **5 Aralık 2026**. Kapsam mevcut FinanceCore API'lerine mobil oluşturma, okuma ve düzenleme entegrasyonudur. Yeni backend domain/API, migration, paket, bütçe yönetimi, refund/void formu, recurring ödeme, araç veya belge yükleme geliştirilmedi.

## Kapsam revizyonu ve Git kontrol noktası

Phase 6A yol haritasında mobil finans CRUD işleri 6C'de, 6F ise araçlar başlığındaydı. Kullanıcının güncel talebiyle bu teslimat **6F — Mobil Expense/Income** olarak ele alındı; eski mimari/yol haritası dosyaları sessizce yeniden yazılmadı ve araç modülüne geçilmedi.

Branch `feature/phase-6e-profile-photo`, HEAD `0fdfcbd1bcc78ef7f3b14809b6f52fe0a674a872`. Başlangıç remote kontrolünde GitHub'da yalnız backup (`00cc9d4`) ve P0 (`0fdfcbd`) branch'leri vardı; Phase 6E henüz commit/push edilmemişti. Phase 6E'nin 34 değişen/yeni dosyası ve tracked patch, gitignored `.artifacts/phase-6f/checkpoint/` içine yerel kontrol noktası olarak kopyalandı. Son hash kontrolünde **34/34 aynı**; bu dosyalar değiştirilmedi. Commit/push, reset veya history rewrite yapılmadı. Yerel kontrol noktası GitHub yedeği yerine geçmez.

Başlangıçta yeniden çalıştırılan baseline: backend **397/397**, mobil **580/580**, kritik auth **105/105**, TypeScript/lint exit 0; migration 7, pending 0, snapshot tutarlı. Kritik baseline hatası yoktu. Phase 6E'nin fiziksel Android kabulü **kullanıcı tarafından PASS bildirildi**; bu, 6F'nin veya iki cihaz kabulünün tamamlandığı anlamına gelmez.

## Entegre edilen mevcut endpoint'ler

Kişisel kök: `/api/me/finance`. Ortak kök: `/api/households/{householdId}/finance`. Backend'in global bir FinanceSpace listeleme endpoint'i yoktur; kişisel seçenek ve mevcut hane üyeliklerinden erişilebilir seçenekler oluşturulup her scope için `/space` okunur.

| Yol | İşlem | Mobil kullanım |
| --- | --- | --- |
| `GET /space` | Alan metadata'sı | Scope/currency/timezone doğrulama; mevcut rapor istemcisi |
| `POST /space` | Alan oluşturma/idempotent kurulum | Açık para birimi ve saat dilimi onayı; `201` |
| `GET /categories` | Sayfalı kategori listesi | Gider seçimleri ve eski/arşivli kategori adları |
| `GET /expenses`, `GET /incomes` | Sayfalı işlem listeleri | Ayrı geçmiş görünümleri |
| `GET /expenses/{id}`, `GET /incomes/{id}` | Güncel detay | Düzenleme öncesi ve 409 sonrası doğrulama |
| `POST /expenses`, `POST /incomes` | Yeni işlem | `clientRequestId`, doğrulanmış `201` |
| `PUT /expenses/{id}`, `PUT /incomes/{id}` | Düzenleme | Quoted `If-Match`, doğrulanmış `200` |
| `GET /reports/overview` | Mevcut birleşik rapor | İşlem sonrası yenilenen özet, kategori, trend, bütçe ve upcoming |

Backend'in DELETE/void, refund ve bütçe uçları mevcut olsa da bu fazda mobil yönetim arayüzü eklenmedi. Tek kaydın audit `/history` endpoint'i ile işlem listesi birbirine karıştırılmadı: bu fazdaki “geçmiş”, sayfalı Expense/Income listesidir.

### DTO ve Zod

- Expense create: `categoryId`, `amount`, `currencyCode`, `occurredOn`, `kind: "Purchase"`, `refundOfExpenseId: null`, `status: "Posted"`, `description`, `clientRequestId`.
- Income create: `amount`, `currencyCode`, `receivedOn`, `status: "Posted"`, `sourceLabel`, `clientRequestId`. Gelire kategori veya desteklenmeyen açıklama alanı eklenmez.
- Update aynı iş alanlarını gönderir; create kimliği gövdeye eklenmez. Örn. `If-Match: "AAAAAAAAAAE="`; token sunucudan alınır, örnek sabit tokenla kayıt yapılmaz.
- Yanıt şemaları UUID, decimal string, DateOnly, currency, status, revision ve concurrency token'ı doğrular. Beklenen `spaceId`, para birimi, detay kimliği ve yazılan alanlar ile uyuşmayan yanıt başarı sayılmaz. Epoch değişmişse yanıt reddedilir; Axios config/token hata nesnesinde tutulmaz.
- Sayfalama `items/page/pageSize/totalCount`: geçmiş `pageSize=20`, filtre `fromDate/toDateExclusive`, `includeInactive=true`. Voided/Draft/Refund kayıtları etiketli ve salt okunur gösterilir. Liste sırası mevcut backend'in oluşturulma zamanı/kimlik sırasıdır; işlem tarihine göre sıralandığı iddia edilmez.
- Kategoriler `pageSize=100` ile tüm sayfalardan alınır; 50 sayfalık güvenlik sınırına ulaşılırsa sessizce eksik liste sunulmaz, hata verilir. Başlangıç kategorileri gerçek API'nin `BILLS`, `GROCERIES`, `RENT`, `DUES`, `INTERNET`, `TRANSPORT`, `FUEL`, `OTHER` kodlarıdır. Mevcut özel kategori adları da okunur; elektrik/su/sağlık gibi örnekler için sahte ID üretilmez.

## Mobil ekranlar ve FinanceSpace

Mevcut Finans sekmesi/rapor ekranı yeniden kullanıldı. Yeni tab/route veya auth provider oluşturulmadı. Sayfa scope seçimi, takvim filtresi, gelir/gider aksiyonları, sayfalı geçmiş ve mevcut raporları bir arada sunar. Formlar mevcut erişilebilir modal, buton/input, tema ve native tarih bileşenleriyle açılır. TR/EN desteklenir; yeni bağımlılık yoktur.

- Alan yokken otomatik POST yoktur. Kurulum, para birimi ve IANA saat dilimini kullanıcıya gösterip açık onay ister. Kişisel alanı kullanıcı, ortak alanı yalnız Owner oluşturabilir; backend nihai yetkiyi doğrular.
- Aktif uygulama hanesi kişisel finansı otomatik ortak alana dönüştürmez. Finans scope seçimi bağımsızdır. Kişisel alan başkasının kullanıcı ID'siyle sorgulanmaz; `/me` JWT sahibidir.
- Son açık seçim yalnız kullanıcının kendi `evora.finance.scope.v1.{userId}` SecureStore anahtarında tutulur; tutar/taslak/token burada saklanmaz. Restore bounded, auth readiness'den bağımsızdır. Geç restore açık kullanıcı seçimini ezemez; hata halinde kişisel seçenek kullanılabilir ve tercih uyarısı gösterilir.
- Ortak seçim mevcut hane üyeliklerinden tekrar doğrulanır; doğrulanmamış/iptal üyelikle finans çağrısı başlatılmaz. Ortak finans 403/404 sonuçlarında üyelik listesi yeniden doğrulanır; auth logout tetiklenmez.
- Alan/hesap/para birimi değişince form instance'ı ve anahtarları ayrılır. Geç callback yeni alanın UI'sını değiştiremez. Değiştirilen veya silinen üyeliğin eski formu kullanılmaz.
- Alanın currency'si formda görünür ve sabittir; kur dönüşümü yapılmaz. Boş alan currency'si başka istemciden değiştirilirse eski TRY taslağı EUR tutarı olarak yorumlanmaz.

## Para ve tarih

Para ayrıştırmada `Number`, `parseFloat`, exponent veya floating-point toplama kullanılmaz. TR virgül, EN nokta kullanır; binlik ayıracı kabul edilmez. Örn. TR `1250,5` → `"1250.50"`; EN `1250.50` → `"1250.50"`. `1.000,00`, `1,000.00`, karışık/yanlış locale, sıfır/negatif ve scale aşımı reddedilir; sessiz yuvarlama yapılmaz.

Backend ile aynı desteklenen currency/scale: TRY/EUR/USD/GBP/CHF 2; JPY 0; KWD/BHD 3; CLF 4. En fazla 12 tam sayı hanesi ve currency minor-unit sınırı uygulanır. Gösterimler mevcut `exactMoney` fonksiyonunu kullanır; rapor toplamı mobil sayfa kayıtlarından hesaplanmaz.

Tarih mevcut `EvoraDateTimePicker` ile seçilir; elle tarih input'u yoktur. Expense `OccurredOn`, Income `ReceivedOn`, API formatı `YYYY-MM-DD`; UTC'ye dönüştürülmez. Rapor/geçmiş aralığı **[başlangıç, bitiş hariç)**. Ay/yıl ve leap-day sınırları testlidir.

## Idempotency, draft ve concurrency

- Yeni mantıksal create, mevcut `expo-crypto` ile UUID üretir. Synchronous lock QueryClient + user/epoch/scope/space/currency/resource bazındadır; ikinci dokunma/remount aynı isteği paralel gönderemez.
- İstek kimliği ve **dondurulmuş payload** gönderim öncesinde session-memory query cache'e yazılır. Belirsiz ağ/timeout/5xx/yanıt doğrulama sonucunda aynı request/payload ile retry sunulur; alanlar bu sırada kilitlidir. Modal kapanıp tekrar açılınca attempt ve draft korunur.
- İçeriği değiştirmek, önceki isteğin geçmişte kontrol edildiğinin açıkça onaylanmasını ve yeni mantıksal işlem başlatılmasını gerektirir; yeni kimlik üretilir. Bilinen 400/403/404 reddinde uygun bilgi düzeltme akışı gösterilir. Doğrulanmamış sunucu cevabına “kaydedildi” denmez.
- Kalıcı/offline outbox yoktur. Uygulama process'i tamamen kapanırsa belirsiz istek kimliği/taslak kaybolur; yeni işlem oluşturmadan önce sunucu geçmişi kontrol edilmelidir. Sıfır bağlantıda kalıcı yazma garantisi sunulmaz.
- Düzenleme öncesi detay yeniden okunur. 409'da otomatik overwrite yoktur; taslak korunur. Güncel tutar/tarih/kategori/not/status karşılaştırması → bu sürüme karşı hazırlama → ayrıca **Kaydet** adımları vardır. Voided/Refund veya yetkisiz güncel kayıt bu yolla düzenlemeye açılamaz.
- Scope'a bağlı query key'leri kullanıcı, session epoch, Personal/Household kimliği, Space ID ve kayıt/taslaklarda currency içerir. Başarılı mutation yalnız ilgili scope'un liste/rapor sorgularını invalidate eder; detay tekrar açıldığında yeniden okunur. Sunucuda onaylanmamış optimistic tutar eklenmez.
- Tarih filtresi dışına kayıt girildiğinde açık uyarı verilir; o döneme zorla eklenmez. Hatırlatmalar gider sayılmaz, farklı para birimleri birleştirilmez. Mevcut renkli dairesel kategori grafiği ve raporların veri kaynağı SQL/API olarak kalır.

## Test ve doğrulama sonuçları

| Kontrol | Baseline | Son durum |
| --- | --- | --- |
| Backend tüm testler | 397/397 | **397/397 PASS**, fail/skip 0 |
| Mobil tüm testler | 580/580 | **658/658 PASS**, 49 suite |
| Kritik auth | 105/105 | **105/105 PASS**, 11 suite; mobil toplamın alt kümesi |
| Yeni 6F mobil testleri | — | **78 PASS**: para/tarih/izin kuralları, API, ekran ve tercih izolasyonu |
| TypeScript / ESLint | PASS / PASS | **PASS / PASS** |
| Backend Release build | — | **PASS**, 0 uyarı/hata |
| Gerçek LAN API + EVORA SQL | — | **21 kabul kontrolü PASS** |
| Migration / snapshot | 7 / tutarlı / pending 0 | **Değişmedi**, 7 / tutarlı / pending 0 |
| Android Hermes | — | **PASS**, `.hbc` üretildi |
| Expo Doctor | bilinen 19/20 | **19/20**, mevcut Expo/Router patch farkları açık |
| Fiziksel Android 6F | NOT TESTED | **NOT TESTED** |

Yeni testler; kişisel/ortak gider, kategori ve gelir sourceLabel, locale/precision/DateOnly, create/retry/çift submit, değişmiş payload, iki kaynak güncellemesi, 409 taslak/review, sayfalama, restore/preference failure, hesap/scope/currency değişimi, üyelik iptali, gecikmiş yanıt, rapor invalidation, beş tab ve profil fotoğrafına erişimi kapsar. Mevcut auth/hane/shopping/task/avatar/finans testleri korunur. Native picker/TalkBack ve iki cihaz görüntüsü otomatik testlerle PASS sayılmaz.

İlk yeni test turundaki üç başarısızlık test harness kaynaklıydı: bulunmayan matcher, üyelik fixture'ında gerçek rol kaynağının güncellenmemesi ve dil restore mock'unun tercihi TR'ye çevirmesi. Bunlar düzeltildi; test atlanmadı/bastırılmadı. Sonradan eklenen currency-draft regresyonu da son tam suite'e dahildir. Oturum kesintisinde tamamlanan kontrollerin logları korundu; başlamamış backend/Hermes kontrolleri sonradan çalıştırıldı.

### Gerçek LAN/SQL kabulü ve temizlik

Development API fiziksel LAN adresi `http://192.168.1.155:5080` üzerinde kullanıldı; adres ağ değişince yeniden doğrulanmalıdır. Üç benzersiz TEST kullanıcısı ve bir TEST hanesi oluşturuldu. Parolalar/tokenlar yalnız bellekte kaldı; rapora, kaynak koda veya terminale yazılmadı.

- Kişisel gider 20 + 30; ilk gider 25'e düzenlendi → **55 TRY**. Tekrarlanan create ID aynı kaydı döndürdü; aynı ID/değişmiş payload **409**. Eski rowversion **409**.
- Gelir 100 → 120; 1 Ocak kaydı Aralık raporundan dışlandı. İlk doğrulama: gider **55**, gelir **120**, fark **65**; kategori/trend gideri yalnız bir kez saydı.
- Ortak Owner gideri 10 + Member gideri 7,50 → Owner düzenlemesiyle **18,50 TRY**. Member'ın başka creator kaydını düzenlemesi **403**; Owner'ın Member kaydını düzenlemesi başarılı.
- Başka hesabın kişisel gider ID'si, non-member liste/rapor erişimi **404**. Ortak alan kurulumunda Member **403**. Yabancı kategori ve yanlış currency **400**. Üyelikten ayrıldıktan sonra finans **404**, `/auth/me` hâlâ **200**.
- İkinci hesabın kişisel EUR gideri **12,34 EUR**, TRY toplamlarına karışmadı.
- **Gerçek mobil `records-api.ts` ve Zod kodu**, native singleton sınırı yerine gerçek Axios/Authorization kullanan Node HTTP harness'inde çalıştırıldı: setup/categories/expense create/update/detail/list ve income create/update doğrulandı. Native Android testi değildir. Son kişisel sonuç: gider **55,20 TRY**, gelir **122 TRY**, fark **66,80 TRY**; SQL raporu bu sonucu doğruladı.

Sadece bu çalışmanın sahiplik manifestindeki kullanıcı kimliği + tam sentetik e-postalar + oluşturduğu hane kontrol edilerek transaction içinde temizlik yapıldı. Üç TEST hesabı ve ilişkili finans/hane/auth kayıtları temizlendi. **Mevcut tüm tabloların satır sayıları ve SHA-256 içerik özetleri öncesi/sonrası aynı**. Başka testlerin kayıtlarına veya gerçek kullanıcı verilerine dokunulmadı. Yeni migration uygulanmadı. Yerel harness/loglar `.artifacts/phase-6f/` içindedir ve Git dışındadır; credentials dosyası üretilmedi.

### Çalıştırılan ana komutlar

```powershell
# Proje kökü
powershell.exe -NoProfile -ExecutionPolicy Bypass -File backend/scripts/Test-Authentication.ps1
./.tools/dotnet/dotnet.exe build backend/Evora.slnx -c Release --no-restore
# mobile dizini
npm.cmd run typecheck
npm.cmd run lint
npm.cmd test -- --ci
npm.cmd run test:auth-regression
npx.cmd expo-doctor
npx.cmd expo export --platform android --output-dir ../.artifacts/phase-6f/android-bundle
```

## Fiziksel Android kabul planı — NOT TESTED

Mevcut SDK 58 uyumlu Expo Go/development build kullanılabilir; bu faz native paket/config eklemez. API durmuşsa proje kökünden:

```powershell
powershell.exe -NoProfile -ExecutionPolicy Bypass -Command ". .\backend\scripts\Set-DevelopmentEnvironment.ps1; .\backend\scripts\Start-DevelopmentLan.ps1"
```

Başka terminalde `cd mobile` → `npx.cmd expo start --clear --lan`. Aynı güvenilir Wi-Fi, telefondan API `/health/ready` erişimi, doğru gitignored `EXPO_PUBLIC_API_URL` ve güncel bundle doğrulanmalı. Firewall/production HTTP politikası değiştirilmedi.

1. Yalnız bu kabul için kendi seçeceğiniz ayrı TEST hesabıyla giriş yapın. Bugün/Alışveriş/Görevler/Finans/Diğer ve profil fotoğrafının çalıştığını doğrulayın. Mevcut gerçek finans kayıtlarıyla test yapmayın.
2. Finans → Kişisel; alan yoksa currency **TRY** ve uygun IANA saat dilimini açıkça onaylayın. Kişisel seçim aktif hane yüzünden ortak olmamalı.
3. Takvim filtresi 01.12.2026–01.01.2027 (bitiş hariç). Takvimle Aralık tarihi seçerek Market gideri **20,00 TRY**, gelir **100,00 TRY** oluşturun. Boş TEST alanında özet gider 20, gelir 100, fark 80 olmalı; dairesel grafik Market'i göstermeli.
4. Gideri **25,00**, geliri **120,00** düzenleyin. Özet 25/120/fark95 olmalı. Tarih/not/sourceLabel ve currency korunmalı; gelirde kategori olmamalı.
5. 1 Ocak gideri ekleyin; Aralık toplamları değişmemeli ve filtre dışı uyarısı görünmeli. EN'de noktalı giriş, geçersiz ayraç/sıfır/fazla basamak, büyük tutar ve ay/yıl sınırlarını deneyin.
6. Kaydet'e hızlı iki kez dokunun. Wi-Fi'yi kesip geri açın. Belirsiz sonuçta aynı isteği retry edin; yeni işlem başlatmadan önce geçmişi kontrol edin. “Kaydedildi” yalnız doğrulanmış sonuçta görünmeli.
7. Modalı kapatıp açın; session içindeki taslak/attempt korunmalı. Tam process kapanışı sonrası belirsiz create için önce geçmişi kontrol edin; kalıcı offline kuyruk yoktur.
8. Ortak haneye açıkça geçin. Owner kurulum yapabilmeli, Member yapamamalı. İki hesapla kendi kaydını/Owner yetkisini ve başkasının kişisel alanına erişememeyi doğrulayın. Üyelik iptalinde eski form kullanılamamalı; auth oturumu gereksiz kapanmamalı.
9. Mümkünse iki cihazla aynı kaydı değiştirip **409 → güncel kaydı yükle → taslağı karşılaştır → açıkça yeniden kaydet** akışını uygulayın. İkinci cihaz yoksa bu adımı NOT TESTED bırakın.
10. Pull-to-refresh, boş/hata/retry, 20'den fazla kayıtla sayfalama, uygulama restart/restore ve hesap değişimini deneyin. Toplam ilk sayfadan türetilmemeli.
11. Light/dark, büyük font, küçük ekran, klavye, TalkBack, modal/native takvim iptali, Android geri ve sekmeler arası gezinmeyi doğrulayın. Yeni kullanıcı veya alan önceki finans tutarlarını göstermemeli.

Her adım için PASS/FAIL/NOT TESTED kaydedin. Hesap, parola, token veya gerçek finans içeriği paylaşmayın; yalnız adım ve hassas olmayan hata açıklaması yeterlidir. Manuel kabulde oluşturacağınız yeni TEST verileri bu otomatik temizlik kapsamında değildir; sonra yalnız sahiplik doğrulanarak ayrıca temizlenmelidir.

## Açık riskler ve karar

- Expo Doctor **19/20**: Expo 58.1.0 / beklenen ~58.1.1; Router 58.0.33 / ~58.0.34. Kontrol bastırılmadı, ilgisiz upgrade yapılmadı.
- npm son taraması **all 23 moderate / omit=dev 21 moderate**, high/critical 0; zincirler bağımsız 23 exploitable runtime açığı olarak yorumlanmaz. Audit/force fix ile bastırma yoktur.
- Phase 6E production fotoğraf depolaması/provider/scanner/retention ve güvenli operasyon kararları açık; non-Development avatar 503 davranışı korunur.
- Production SMTP/TLS, hukuk/KVKK/gizlilik, SQL lisansı/least privilege/backup ve iki fiziksel Android/release kabul kapıları açık.
- Draft/uncertain attempt yalnız session belleğinde; process restart sonrası exactly-once offline garantisi yoktur. Kullanıcı geçmişi kontrol etmelidir. Çok cihazlı concurrent create, aynı mantıksal işleme ayrı UUID verilirse iki farklı kayıt sayılır; cihazlar arası otomatik finans birleştirmesi yoktur.
- Yeni bağımlılık, finans backend değişikliği, migration veya production deployment yoktur. Kaynaklar commit/push edilmemiştir; Phase 6E/6F güvenli Git yedeği ayrıca tamamlanmalıdır.

**6F fiziksel Android kabulüne GO. Sonraki geliştirmeye geçiş, 6F manuel kabulü ve Git kontrol noktası sonrası koşullu GO; production/release NO-GO.** Bir sonraki modül bu çalışmada başlatılmadı.

SDK doğrulama kaynakları: [Expo SDK 58](https://docs.expo.dev/versions/v58.0.0/), [Crypto UUID](https://docs.expo.dev/versions/v58.0.0/sdk/crypto/), [SecureStore](https://docs.expo.dev/versions/v58.0.0/sdk/securestore/). Mevcut paketler yeniden kullanıldı; backend sözleşmeleri kaynak koddan doğrulandı.
