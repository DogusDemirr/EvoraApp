# Phase 6G — Budget Management (reprioritized)

Tarih: **5 Aralık 2026**. Bu teslimat mevcut FinanceCore bütçe uçlarının mobil entegrasyonudur. Eski [Phase 6 yol haritasındaki](PHASE_6_ROADMAP.md) 6G dil/RTL/gizlilik/release kapsamı **korunmuştur ve uygulanmış sayılmaz**. Kullanıcının açık önceliklendirmesiyle bütçe yönetimi ayrı bir 6G teslimatı olarak ele alındı.

Git kontrol noktası öncesi kabul güncellemesi: kullanıcı **“PASS — Android manuel kabulü başarılı”** bildirdi. Bu sonuç kullanıcı tarafından doğrulanmıştır; agent fiziksel cihazı uzaktan test etmedi. İki ayrı cihaz/release kabulü ayrıca doğrulanmış sayılmaz.

Yeni backend endpoint/domain, migration, ana sekme, paket, araç, fiş/PDF, genel medya veya recurring ödeme formu geliştirilmedi. Testlerde kullanılan mevcut refund/recurring API'leri yalnız karşılaştırma doğrulaması içindir; yeni ürün entegrasyonu değildir.

## Başlangıç ve Git

Temiz çalışma ağacı ve `feature/phase-6e-profile-photo` branch'i doğrulandı. HEAD ve GitHub remote kontrol noktası eşleşti:

`1771bf65ea5b41ce5612adb14dfba975e29321ce` — Phase 6E/6F, 51 dosya.

Başlangıç kontrolleri yeniden çalıştırıldı: backend **397/397**, mobil **658/658**, kritik auth **105/105**, navigation/logout **44/44**, TypeScript ve lint exit 0. Yeni kritik baseline hatası yoktu. Bu fazın değişiklikleri çalışma ağacındadır; **commit/push yapılmadı**. Backend, mevcut migration/snapshot, auth/provider/route, fotoğraf, shopping ve task kaynakları değiştirilmedi.

## Ekranlar ve kullanıcı akışları

Mevcut beş ana sekme korunarak Finans ekranına **Bütçeler** bölümü eklendi:

- Kişisel/ortak etiket, currency ve native takvimle seçilen tam ay.
- Aktif/Tümü filtresi, backend sayfalaması, boş/loading/error/retry durumları.
- Kategori bütçesi ekleme; tutar, ay/yıl, kategori ve aktiflik. Genel bütçe oluşturma UI'sı bu teslimatta sunulmaz; mevcut genel bütçeler korunur, görüntülenir ve yetkili kişi tarafından düzenlenebilir.
- Düzenleme, güncel detay okuma ve 409 sonrası taslak/güncel kayıt karşılaştırması.
- **Pasifleştirme onayı**: kalıcı silme denmez. İnaktif kayıt ve revizyonları Tümü filtresinden erişilebilir.
- Revizyon geçmişinde işlem, tarih, revizyon ve güvenle ayrıştırılmış önceki/sonraki tutar, ay, aktiflik gösterilir. Raw audit JSON, actor/correlation kimlikleri veya gereksiz alanlar ekrana/loga dökülmez.
- Limit, net harcama, kalan, aşım ve uygun yüzde; erişilebilir ilerleme çubuğu. Aynı bileşen mevcut rapor ekranındaki bütçe karşılaştırmasında da kullanılır.

TR/EN metinleri, mevcut light/dark tema ve büyük metin desteği kullanılır. Ay seçimi session belleğinde kullanıcı/epoch/alan/currency bazında tutulur; pull-to-refresh revalidation'ında sıfırlanmaz. Bütçe bölümü tam ayı, mevcut dashboard ise kendi bağımsız tarih filtresini kullanır; bu fark ekranda açıklanır.

## API ve DTO/Zod sözleşmeleri

Kişisel kök `/api/me/finance`; ortak kök `/api/households/{householdId}/finance`.

| Endpoint | Kullanım |
| --- | --- |
| `GET /budgets` | `page`, `pageSize=20`, `fromDate`, `toDateExclusive`, `includeInactive` ile liste |
| `GET /budgets/{id}` | Yönetim öncesi güncel detay; 409 sonrası yeniden okuma |
| `POST /budgets` | `clientRequestId` ile create; doğrulanmış `201` |
| `PUT /budgets/{id}` | Güncel quoted `If-Match`; doğrulanmış `200` |
| `DELETE /budgets/{id}` | Quoted `If-Match`; doğrulanmış `204`, `IsActive=false` |
| `GET /budgets/{id}/history` | `page`, `pageSize=20` ile revizyonlar |
| `GET /reports/budget-comparison` | Seçilen tam ayın bütçe karşılaştırması |
| `GET /reports/overview` | Mevcut dashboard karşılaştırması; başarılı mutation sonrası yenilenir |

Create gövdesi: `categoryId`, `amount`, `currencyCode`, `periodStart`, `periodEndExclusive`, `isActive`, `clientRequestId`. Update create kimliği içermez. `categoryId=null` genel bütçedir. Income'a kategori veya yeni finans alanı eklenmedi.

Budget yanıtı ayrıca `id`, `spaceId`, `createdByUserId`, `createdAtUtc`, `updatedAtUtc`, `revision`, `concurrencyToken` içerir. Sayfa: `items/page/pageSize/totalCount`. Audit: `entityType=Budget`, `entityId`, `revision`, `action`, `atUtc`, `beforeJson/afterJson` ve metadata.

Zod; GUID, currency/scale, DateOnly/tam ay, nonnegative decimal string, aktiflik, revision ve rowversion biçimini doğrular. Yanıtın istenen Space/currency/id/payload ve sayfa ile uyuşması gerekir. Comparison meta'sında actor/scope/Space/currency/tarih aralığı denetlenir. Raw Axios config/body/token hata cache'ine taşınmaz.

Mevcut hata sözleşmeleri `finance.invalid_input`, `finance.category_invalid`, `finance.request_reused`, `finance.conflict`, `finance.forbidden`, `finance.notfound` ve `finance.space_not_configured` gibi sabit kodlardır. API'nin isimleri yeniden tasarlanmadı. SQL unique ve rowversion çatışmaları her zaman ayrı kodlara sahip değildir; create 409 mesajı bu nedenle “aktif ay/kategori veya istek çakışması” der, kesin neden uydurmaz.

Bütçe istemcisi yalnız güvenli `finance.*` machine code'u ve HTTP status'ünü saklar. Domain 400/403/404/409 yanıtları doğrulanıp `BudgetError` olur. **401 özellikle validateStatus dışında bırakılır**, mevcut single-flight refresh ve sınırlı retry interceptor'ı çalışmaya devam eder; bunun regresyon testi vardır.

## Yetki, veri ve cache izolasyonu

- Kişisel bütçeyi yalnız sahibi yönetir. Hane Owner'ı başka kullanıcının kişisel alanına erişemez.
- Ortak alanda mevcut üyeler okur/history görür; create/update/deactivate yalnız **Owner**. Member yönetim butonlarını görmez. Backend yetkilendirmesi değiştirilmedi ve doğrudan gerçek API negatif istekleriyle doğrulandı.
- Ortak 403/404 sonuçlarında üyelik listesi yeniden doğrulanır; gereksiz logout yapılmaz. Owner rolü kaybolduğunda açık yönetim modalları kapatılır.
- Query/draft/attempt anahtarları actor, session epoch, Personal/Household kimliği, Space ID, currency, ay, filtre/sayfa veya entity ID içerir. Detay/history scope ve entity bazındadır; ay alanı detay DTO'sundan gelir.
- Scope/currency değişiminde bütçe paneli ayrı key ile yeniden kurulur. Geç yanıtlar epoch ve mevcut seçim/Space kontrolünden geçer; başka hesabın ekranına uygulanmaz. Mevcut AppProviders cache temizliği korunur.
- Tutar ve taslak SecureStore'a yazılmaz. Yeni auth/provider/route yoktur. Ortak `useFinanceAction` yalnız read işlemlerinde gereksiz invalidation'ı önleyen isteğe bağlı parametreyle genişletildi; mevcut yazma davranışının varsayılanı aynı kaldı.
- Başarılı budget create/update/deactivate ilgili scope'un list/detail/history/comparison/overview sorgularını yeniler. Phase 6F gider/gelir yazmaları aynı scope prefix'ini invalidate ettiği için bütçe karşılaştırması da yenilenir.

## Decimal ve DateOnly

Bütçe için ayrı `budgetMoney` doğrulaması vardır: **0 geçerli, negatif geçersiz**. Gider/gelirin pozitif tutar parser'ı değiştirilmedi. TR virgül/EN nokta; binlik ayıracı, exponent, karışık/yanlış locale ve aşırı scale reddedilir. Örn. `0` → TRY `"0.00"`, JPY `"0"`. Para dönüşümünde Number/parseFloat veya yuvarlama kullanılmaz.

Currency, seçili FinanceSpace'ten salt okunur alınır; API katmanı da eşleşmeyen gövdeyi gönderim öncesi reddeder. Desteklenen scale mevcut backend ile aynıdır: TRY/EUR/USD/GBP/CHF 2; JPY 0; KWD/BHD 3; CLF 4. En fazla 12 tam sayı hanesi.

Ay seçicisi seçilen günü ayın ilk gününe normalleştirir. Örn. 31.12.2026 → `[2026-12-01, 2027-01-01)`. Leap year, ay/yıl geçişi ve backend'in 2000–9998 sınırları kontrol edilir; bitiş 9999'a taşıyorsa kabul edilmez. UTC timestamp'e dönüştürülmez.

Bütçe listesi filtresi backend'de **PeriodStart** üzerinden çalışır; rapor ise kesişen dönemleri alır. Bu nedenle yönetim bölümü tam ay kullanır, keyfi dashboard alt aralığını liste filtresine kopyalamaz.

## Idempotency, concurrency ve pasifleştirme

- Her yeni mantıksal create mevcut Expo Crypto UUID'sini kullanır. QueryClient/scope/currency/ay veya entity bazlı senkron kilit çift submit'i engeller.
- Dondurulmuş payload ve UUID gönderim öncesi session-memory attempt cache'ine konur. Belirsiz ağ/timeout/5xx/yanıt doğrulama sonucunda alanlar kilitlenir; **aynı istek** retry edilir. Modal kapatılıp açılsa da cache korunur.
- İçerik değişimi için önce eski isteğin listede kontrol edildiği onaylanır ve yeni mantıksal işlem başlatılır. Bilinen 400/403/404 reddinde düzeltme akışı vardır. Aktif ay/kategori unique constraint'i create 409 ile korunur.
- Update/deactivate gerçek detayın `concurrencyToken` değerini `If-Match: "..."` olarak gönderir. 409 otomatik overwrite veya otomatik tekrar kaydetme oluşturmaz. Taslak korunur; güncel tutar/ay/kategori/aktiflik gösterilir, versiyon kabulü ve ayrıca Kaydet gerekir.
- DELETE yalnız onaydan sonra çağrılır. Kayıt, geçmiş ve harcamalar kalır; bütçe pasif olur ve karşılaştırmadan çıkar. İnaktif kaydın aktif slotu yeni bütçe için kullanılabilir; backend unique/role kuralları nihai otoritedir.
- Kalıcı/offline outbox eklenmedi. Tam process restart'ta belirsiz attempt/taslak kaybolabilir; yeni işlemden önce aktif **ve pasif** listeler kontrol edilmelidir. Sunucu onayı olmadan başarı iddia edilmez.

## Karşılaştırma ve grafik anlamı

Backend `amount/spent/remaining/overBudget/percentage/isPartialPeriod` alanları kullanılır. Spent yalnız Posted purchase − geçerli refund'dur; gelir ve ödenmemiş reminder dahil değildir. Remaining negatif olabilir; OverBudget ayrı, nonnegative tutardır.

Genel ve kategori bütçeleri toplanmaz. Donut grafik yalnız gider dağılımını göstermeye devam eder; bütçe limiti gider olarak eklenmez. Kısmi ayda aylık limit prorate edilmez ve yüzde null'dır. Sıfır limitte de yüzde null'dır.

İlerleme yalnız çizim için yaklaşık Number'a dönüştürülür, 0–100 aralığına sıkıştırılır; exact tutar ve gerçek aşım yüzdesi metinde kalır. Sıfır/null/kısmi ay veya negatif net harcamada sahte doluluk çubuğu gösterilmez. Negatif net harcama iade açıklamasıyla korunur. TalkBack için accessible progressbar, exact `accessibilityValue.text`, renk dışında etiketler ve scalable metin vardır.

## Otomatik doğrulamalar

| Kontrol | Sonuç |
| --- | --- |
| Backend baseline / final | **397/397 → 397/397 PASS**, fail/skip 0 |
| Mobil baseline / final | **658/658 → 734/734 PASS**, 53 suite |
| Yeni bütçe testleri | **76 PASS**, 4 suite: rules/API/progress/screens |
| Kritik auth önce/sonra | **105/105 PASS**, mobil toplamın alt kümesi |
| Navigation/logout önce/sonra | **44/44 PASS**, mevcut suite'ler korundu |
| TypeScript / ESLint | **PASS / PASS** |
| Backend Release build | **PASS**, 0 uyarı/hata |
| Gerçek LAN/SQL kabulü | **32 kontrol PASS** |
| Migration/snapshot | **7 mevcut migration, pending 0**, model tutarlı; yeni migration yok |
| Android Hermes | **PASS**, `.hbc` üretildi; native cihaz kabulü değildir |
| Expo Doctor | **19/20**; Expo 58.1.0 / beklenen ~58.1.1, Router 58.0.33 / ~58.0.34 |
| npm audit all / omit=dev | **23 moderate / 21 moderate**, high/critical 0 |
| Fiziksel Android 6G | **Kullanıcı tarafından PASS bildirildi**; agent cihaz testi yapmadı |

Testler para/tarih/scale/zero, genel-kategori ayrımı, Personal/Shared, duplicate ve farklı payload'la aynı UUID, timeout retry, quoted If-Match, 409/taslak/review, pasifleştirme/history, pagination, eski epoch ve scope yanıtları, hesap değişimi, Member read-only, 401 refresh, diğer domain hatalarında auth'un korunması, tema/TalkBack/büyük yazı davranışlarını kapsar. Mevcut P0/avatar/finance CRUD ve beş sekme regresyonları korunur.

İlk regresyonda mevcut işlem paneliyle bütçe panelinin aynı React key'ini kullandığı saptandı; yeni panele ayrı key verilerek düzeltildi. İlk erişilebilirlik testleri progressbar View'ında `accessible` eksikliğini yakaladı; eklendi. EN testi sabit Türkçe kategori yerine mevcut locale resolver'ını kullanacak şekilde düzeltildi. Testler atlanmadı/bastırılmadı; eski finans ekran testleri tekrar **30/30 PASS** verdi.

Ham kanıtlar gitignored `.artifacts/phase-6g/` altındadır. Ana komutlar:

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
npx.cmd expo export --platform android --output-dir ../.artifacts/phase-6g/android-bundle
npm.cmd audit --json
npm.cmd audit --omit=dev --json
```

## Gerçek LAN/SQL kabulü ve veri koruma

Development API fiziksel LAN adresi `http://192.168.1.155:5080` üzerinde test edildi; IP değişirse mevcut başlatıcıyla yeniden doğrulanmalı. Gerçek mobil `budget-api.ts` ve Zod kodu Node/Axios HTTP harness'inde çalıştırıldı; native singleton sınırı dışında üretim istemci kodu kullanıldı. Bu bir fiziksel Android testi değildir.

Üç benzersiz TEST hesabı ve bir TEST hanesi oluşturuldu. Parola/tokenlar yalnız bellekte kaldı, kaynak veya loga yazılmadı. Örnek sentetik sonuçlar:

| Senaryo | Beklenen = gerçek |
| --- | --- |
| Kategori limiti 100; purchase 30+80, refund 10 | spent **100**, remaining **0**, yüzde **100** |
| Genel limit 1000, aynı kayıtlar | spent **100**, remaining **900**; kategori limitiyle toplanmadı |
| Sıfır limit | yüzde **null** |
| 16 Aralık–1 Ocak alt aralığı | kategori spent **70**, partial true, yüzde **null**, limit hâlâ 100 |
| Önceki ay purchase'ına bu ay refund: kategori limiti 50 | spent **−20**, remaining **70**, yüzde **−40** |
| Yeni kategori gideri 20 | kategori spent **120**, aşım **20**, yüzde **120**; bir kez sayıldı |
| Kategori limiti 150'ye update | spent **120**, remaining **30**, yüzde **80** |
| Gelir 5000 ve unpaid reminder 200 | budget spent'e eklenmedi |
| Ayrı kullanıcı EUR bütçesi | **12,34 EUR**, TRY ile karışmadı |

Ek kabul: aynı UUID aynı kayıt, aynı UUID farklı payload 409; aktif duplicate 409; eski rowversion 409; iki eşzamanlı update bir kazanan/bir 409; deactivate sonrası detay/history korunması ve comparison'dan çıkarılma; arşivli kategori yeni bütçede 400, eski kayıtta kategori koruyarak update başarılı. Owner/Member doğrudan API yazma denemeleri, non-member ve başka kişisel alana IDOR engelleri, üyelik iptali ve geçerli `/auth/me` yanıtı doğrulandı.

Temizlik yalnız manifestteki exact kullanıcı kimliği + sentetik e-posta + oluşturulan hanenin sahipliği doğrulanarak transaction içinde yapıldı. **Üç TEST hesabı ve yalnız ilişkili test kayıtları temizlendi. Mevcut tabloların satır sayıları ve SHA-256 içerik özetleri öncesi/sonrası aynı.** Başka projeye/container'a dokunulmadı. Migration apply/drop veya gerçek kullanıcı verisi temizliği yapılmadı.

## Fiziksel Android kabul planı — kullanıcı PASS bildirimi

İlk teslimatta aşağıdaki plan NOT TESTED olarak verilmişti. Kullanıcı Git kontrol noktası öncesinde **6G Android manuel kabulünü PASS** bildirdi. Cihaz modeli/OS ve iki ayrı cihaz senaryosu için ek kanıt kaydedilmedi; bunlar otomatik olarak PASS sayılmaz. Yeni paket/native config yok; mevcut SDK 58 uyumlu Expo Go veya development build kullanılabilir.

API durmuşsa proje kökünden:

```powershell
powershell.exe -NoProfile -ExecutionPolicy Bypass -Command ". .\backend\scripts\Set-DevelopmentEnvironment.ps1; .\backend\scripts\Start-DevelopmentLan.ps1"
```

Başka terminalde `cd mobile` → `npx.cmd expo start --clear --lan`. Aynı güvenilir Wi-Fi, telefondan `/health/ready`, doğru gitignored `EXPO_PUBLIC_API_URL` ve güncel bundle doğrulanmalı; firewall veya production HTTP politikası değiştirilmedi.

1. Ayrı bir TEST hesabı/hane kullanın. Finans → Kişisel → Bütçeler → ay seçimi. Aktif hanenin kişisel seçimi otomatik ortak yapmadığını doğrulayın.
2. Market için **1000 TRY** aktif kategori bütçesi ekleyin. 0, negatif, fazla ondalık, TR/EN ayracı ve takvim ay/yıl geçişini deneyin. Genel bütçe varsa ayrı kaldığını kontrol edin.
3. Aynı kategori/ay için ikinci aktif bütçe deneyin; anlaşılır 409, otomatik overwrite olmamalı.
4. Phase 6F üzerinden aynı aya Market gideri **250 TRY** ekleyin: limit1000/spent250/remaining750/yüzde25. Gelir eklemek spent'i değiştirmemeli. Toplamı 1100'e çıkarınca aşım100 ve yüzde110 metinde görünmeli; çubuk taşmamalı.
5. Limiti1200'e düzenleyin; yeni karşılaştırmayı ve revizyonları kontrol edin. Mümkünse ikinci cihazla aynı kaydı düzenleyip 409 → güncel kayıt → taslak karşılaştırması → açık Kaydet akışını doğrulayın.
6. Pasifleştirmede İptal ve onayı ayrı deneyin. Kalıcı silme denmemeli; Tümü filtresinde kayıt/history kalmalı, comparison'dan çıkmalı.
7. Ortak Owner yönetim, Member read-only; iki farklı kişisel alan, başka hane ve üyelik iptalinde izolasyon. Finance 403/404/409 oturumu kapatmamalı.
8. Hızlı çift dokunma, Wi-Fi kesilmesi, belirsiz sonuçta aynı retry, modalı kapatıp açma, tam restart ve hesap/scope değişimini deneyin. Tam restart sonrası yeni istekten önce aktif/pasif kayıtları kontrol edin.
9. Genel raporda kısmi ay ve sıfır/negatif net örneklerini kontrol edin; null yüzde ve iadeli net negatif için sahte çubuk olmamalı. Donut gider toplamı bütçe limitleriyle büyümemeli.
10. Light/dark, küçük ekran, büyük font, klavye, TalkBack etiket/değerleri, native takvim/modal geri tuşu, beş sekme, profil fotoğrafı, login/restore/logout ve gelir/gider CRUD dönüşlerini doğrulayın.

Sonuçları adım bazında PASS/FAIL/NOT TESTED kaydedin. Hesap/parola/token veya gerçek finans verisi paylaşmayın. İkinci fiziksel cihaz yoksa iki cihaz senaryosunu NOT TESTED bırakın. Manuel kabulde ayrıca oluşturacağınız TEST kayıtları otomatik temizlik kapsamında değildir; sonra yalnız sahiplik doğrulanarak temizlenmelidir.

## Açık riskler ve GO/NO-GO

- **Development Android bütçe kabulüne GO.** Sonraki ürün fazına geçiş 6G manuel kabulü ve güvenli Git kontrol noktası sonrasında koşullu GO; bu çalışmada sonraki modül başlatılmadı.
- **Production/release NO-GO:** Doctor patch farkları ve npm moderate zincirleri açık; audit bastırılmadı/force fix yapılmadı. Sayılar bağımsız runtime açık sayısı olarak yorumlanmaz.
- Production SMTP/TLS, profil fotoğrafı production private storage/scanner/retention, hukuk/KVKK/gizlilik, SQL lisansı/least privilege/backup ve iki fiziksel cihaz/release kapıları açık.
- Tarih ve para stringleri exact tutulur; çizim yaklaşık olabilir. Aktif bütçe raporu backend'in mevcut 500 budget sınırına tabidir; limit aşıldığında sahte/truncated sonuç yerine hata gösterilir.
- Kalıcı offline outbox yoktur; restart sonrası belirsiz attempt için geçmiş kontrolü gerekir. Provider/auth mimarisi değiştirilmedi; yeni native paket eklenmedi.
- Eski 6G dil/RTL/gizlilik işleri ayrı, henüz tamamlanmamış kapsam olarak kalır.

SDK doğrulama kaynakları: [SDK 58](https://docs.expo.dev/versions/v58.0.0/), [Expo Crypto](https://docs.expo.dev/versions/v58.0.0/sdk/crypto/). Gerçek DTO, hata, yetki ve rapor kuralları repository backend kaynaklarından doğrulandı.
