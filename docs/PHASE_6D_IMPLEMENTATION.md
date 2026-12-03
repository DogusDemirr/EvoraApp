# Phase 6D — Kapsam doğrulaması ve finans raporları

Tarih: **3 Aralık 2026**. Durum: **kontrollü geliştirme tamamlandı; fiziksel cihaz/pilot/production kabulü değildir**.

## 1. Onaylı kapsam ve önkoşullar

[6A mimarisi](PHASE_6A_PLATFORM_ARCHITECTURE.md), [yol haritası](PHASE_6_ROADMAP.md), [6B](PHASE_6B_BACKEND_IMPLEMENTATION.md), [6C](PHASE_6C_BACKEND_IMPLEMENTATION.md), `mobile/AGENTS.md` ve gerçek kaynak sözleşmeleri incelendi.

Yol haritasındaki **6D = analytics backend + grafik rapor ekranı + doğruluk/performans kabulü**. Gider/gelir CRUD, alan kurulum formu, kategori/bütçe/tekrar yönetimi ve ödeme onayı formları **6C-03/04/05** paketleridir. Önceki 6C yalnız backend olarak onaylanıp tamamlanmıştı; bu mobil paketler hâlâ eksik. Son isteğin “yalnız belgelerle doğrulanmış 6D” sınırı nedeniyle bunlar bu faza taşınmadı.

Uygulanan:

- Personal/Household yetkili summary, kategori, aylık trend, bütçe ve bekleyen ödeme raporları.
- Aynı tutarlı iki ayrı Expense, refund/draft/void, negatif net kategori, sıfır/kısmi bütçe, currency ve tenant izolasyonu için gerçek SQL kabulü.
- Ayarlar içinden açılan **salt okunur finans rapor ekranı**; alan ve tarih filtresi, grafik/metin alternatifi, TR/EN, light/dark, loading/error/retry/boş durumlar.
- 100 bin sentetik Expense ile gerçek SQL ölçümü; tüm eski regresyonların korunması.

Uygulanmayan: 6C mobil yazma/ödeme akışları, beşli sekme dönüşümü, yeni Bugün veri yüklemesi, medya/araç/AI/Premium, bankacılık/FX, production deployment. Yeni raporun açılması finans alanı veya mali kayıt oluşturmaz.

**Açık önkoşullar:** G0 iki Android cihaz/P0 kabulü ve G4 hukuk/operasyon kapıları kapanmadı. Bu çalışma izole geliştirme/testtir; entegre pilot açılmadı. Finans alanı kurulmamış hesap için 404/erişilemiyor durumu bilinçlidir; kullanıcıya sahte sıfır toplam gösterilmez. Gerçek ürünün finans giriş akışı için eksik 6C mobil paketleri ayrıca tamamlanmalıdır.

## 2. Başlangıç ve dosya koruması

Git HEAD yok; proje untracked. Reset/stage/commit/push veya kullanıcı dosyası silme yapılmadı. Başlangıç SHA-256 manifesti ve bütün çıktılar ignore kapsamındaki **`.artifacts/phase-6d/`** altında.

Kodlamadan önce yeniden doğrulandı:

| Baseline | Sonuç |
| --- | --- |
| Backend Release build | PASS, 0 uyarı/0 hata |
| Backend tüm testler | **344/344**, 0 fail/skip, exit0; yaklaşık 9 dakika |
| Mobil tüm testler | **490/490**, 37 suite, exit0 |
| Kritik auth | **99/99**, 10 suite, exit0 |
| Gerçek SQL/model | **6 applied / 0 pending**, snapshot tutarlı |

Finans hataları auth restore/login yoluna bağlanmadı. `AuthSession`, SecureStore, HTTP refresh/epoch, AppProviders, mevcut auth guard/redirect semantiği ve tab düzeni korunur. AuthNavigator'daki tek üretim değişikliği mevcut authenticated Protected grubuna `finance-reports` Screen kaydıdır; yeni redirect effect/key yoktur.

## 3. Backend sözleşmeleri ve API eşleştirmesi

Her iki protected kökte aşağıdaki **altı GET** bulunur:

- `/api/me/finance/reports`
- `/api/households/{householdId}/finance/reports`

| Ek yol | Yanıt / kullanım |
| --- | --- |
| `/overview` | Meta + Summary + Categories + MonthlyTrend + BudgetComparison + UpcomingPayments; mobil ekran tek yanıtı kullanır |
| `/summary` | Meta + dönem gross/refund/net/income/recordedDifference ve gerçek kayıt sayıları |
| `/categories` | Meta + kategori bazında gross/refund/net ve purchase/refund sayıları |
| `/monthly-trend` | Meta + boş ayları da içeren aylık bucket'lar; bucket'ın gerçek kesişim tarihleri |
| `/budget-comparison` | Meta + aktif genel/kategori bütçeleri, dönem/kesişim, spent/remaining/overBudget/percentage |
| `/upcoming-payments` | Meta + sayfalı Pending reminder'lar ve **tüm sayfaların** exact pendingAmount toplamı |

**12 yeni method/path işlemi**, FinanceCore/Schedules'ın 78 işlemiyle toplam **90** finance işlemi. Yeni rapor yollarında POST/PUT/DELETE yoktur. Mevcut Expense/Income/Budget/Schedule API sözleşmeleri değiştirilmedi. Eski contract testlerinin yalnız “henüz reports yok” önermesi yeni faza göre kaldırıldı; önceki endpoint assertion'ları ve sonraki faz sınırları korunarak yeni read-only contract testi eklendi.

Parametreler:

- Zorunlu DateOnly `fromDate`, `toDateExclusive`; **[from,to)**, en fazla 36 takvim ayı, 2000–9998.
- Optional `currencyCode`: yalnız alanın kendi currency'si; farklı veya küçük harfli/uygunsuz değer 400. Dönüşüm yapılmaz.
- `upcomingPage=1`, `upcomingPageSize=20`; en fazla 100000/100.
- Bounded sonuç: en fazla 500 gider kategorisi, 500 aktif bütçe ve 18500 aylık-kategori aggregate satırı; aşım sessiz kırpılmadan `409 finance.report_too_large`. 36 aylık keyfi gün aralığı iki uçtaki kısmi aylarla en fazla 37 bucket içerebilir.
- Sayısal taşma güvenli `409 finance.report_overflow`; invalid parametre 400, anonim 401, erişilemeyen alan 404. Financial body/token/error config loglanmaz. Production HTTPS ve no-store mevcut middleware ile korunur.

Meta: server-selected SpaceId/UserId/HouseholdId/ScopeKind, currency, ReportTimeZone, effective aralık, **OccurredOn / ReceivedOn / DueOn** tarih temelleri, GeneratedAtUtc, reportVersion1 ve Serializable consistency. Bu bir banka ekstresi veya kalıcı rapor snapshot ID'si değildir; farklı HTTP istekleri farklı güncel anları gösterebilir. Mobil bütün bölümler için tek overview kullanır.

## 4. Finans doğruluğu ve tutarlı okuma

- SQL `GROUP BY`/conditional `SUM` ile yalnız aynı SpaceId'nin **Posted** Expense kayıtları toplanır. Gross=Purchase, Refund ayrı pozitif toplam, Net=Gross−Refund. `SUM(DISTINCT Amount)` veya child join yoktur; aynı tutarlı iki gerçek gider iki kez, aynı Expense tek kez sayılır.
- Income yalnız Posted/ReceivedOn üzerinden ayrı SQL aggregate'dır. **RecordedDifference = Income−NetExpenses**, banka bakiyesi değildir. Taslak/void, shopping/task completion, recurring plan ve Pending/Cancelled reminder gerçek gidere girmez.
- Reminder ödendiğinde mevcut canonical Expense sayılır; reminder ikinci parasal katkı oluşturmaz. İptal edilen planın geçmiş Posted gideri korunur. Ödeme geçmişi/komutları eski 6C endpointlerinde kalır; bu ekran “ödendi” yazmaz.
- C#/SQL decimal korunur. SQL aggregate sonucu entity Amount alanına geri daraltılmaz; API invariant decimal string ve currency minor-unit kullanır. Mobil tutarları Number'a çevirerek toplamaz/yuvarlamaz. Number yalnız grafik geometrisi içindir; tüm etiketler kaynak exact string'den gelir. Geçersiz money/currency/shape yanıtları UI'ya başarı olarak geçirilmez.
- Kategori arşivlenince geçmiş gider/iade başka kategoriye taşınmaz. Negatif net kategori solda/eksi tutarla gösterilir; pie/yüzde dağılımı uydurulmaz. Sıfır kayıt sayısı ile gerçek kayıtlardan oluşan sıfır toplam ayrıdır.
- BudgetSpent, yalnız raporla kesişen mali günlerdeki ilgili net giderdir. BudgetAmount tam aylık limittir; **kısmi ayda orantılama ve yüzde yapılmaz**, DTO/UI bunu açıklar. Sıfır bütçede yüzde null; remaining=limit−spent, overBudget=max(0,spent−limit). Genel ve kategori bütçeleri üst üste toplanmaz.
- Tarihler UTC'ye dönüştürülüp başka aya taşınmaz. Timezone metadata ve UTC rapor zamanı ayrı anlamdadır. Takvim günü DST'den kaymaz; native cihaz timezone kabulü ayrıca bekler.

Application `IFinanceReports` portu, Infrastructure `SqlFinanceReports` SQL aggregation uygular. Mevcut FinanceService scope yetkilendirmesi yeniden kullanılır; report read sırasında **güncel üyelik app-lock'ı + SQL Serializable transaction** tutulur. Port Serializable transaction yoksa çalışmaz. Böylece bir overview içindeki çoklu sorgular aynı tutarlı okuma sınırında kalır; DB snapshot seçeneği/NOLOCK varsayımı yoktur. Eski yazma işlemlerinin isolation/rowversion/idempotency kuralları değiştirilmedi. Okuma hiç FinanceChange veya kaynak satırı yazmaz.

## 5. Yetki ve mobil state

| Konu | Davranış |
| --- | --- |
| Personal | Yalnız JWT actor'unun alanı; Household Owner başka kişinin kişisel raporuna erişemez |
| Household | İlgili hanenin güncel Owner/Member'ı okur; non-member/başka hane/çıkarılmış üye reddedilir |
| Scope seçimi | Raporun yerel filtresidir; aktif hane veya kişisel veriler sessizce taşınmaz; varsayılan Personal |
| Cache | `finance,userId,sessionEpoch,scopeKind,scopeId,spaceId,currency,range,page` ayrımı; placeholder ile önceki scope gösterilmez |
| Geç yanıt / hesap değişimi | HTTP epoch kontrolü, response Space/User/Household/currency/aralık doğrulaması; eski yanıt yeni kullanıcıya gösterilmez |
| Revalidation/hata | Fetch/403/404 sırasında eski mali toplam gizlenir; hatayı sıfır veya başarıya çevirmek yok |
| Ağ / retry | GET'ler AbortSignal tüketir; focus/reconnect/manual refresh; otomatik polling veya yazma retry'si yok |
| Auth | Finance 403/404/409/500 veya ağ hatası oturumu gereksiz kapatmaz; yalnız mevcut 401/refresh mekanizması auth kararı verir |

Rowversion conflict yazma UX'i bu fazda uygulanmış sayılmaz: **yazma formu yoktur**. Mevcut backend 409 regresyonları korunur; yeni read client 409'da kayıt yazmaz ve kullanıcıyı logout etmez.

## 6. Mobil ekran ve grafik kararı

Giriş: **Ayarlar → Finans raporları**, protected `/finance-reports`. Beşli tab/ana navigasyon dönüşümü yapılmadı; geri navigasyonu mevcut stack kullanır. Bugün/login/provider başlangıcına finans sorgusu eklenmedi.

Ekran: kişisel/üye olunan hane seçimi; varsayılan son12ay ve Bu ay preset'i; YYYY-MM-DD tarih taslağı/uygulama; alan currency etiketi; özet, kategori ve aylık grafikler, bütçe ve bekleyen ödeme sayfalaması. Currency seçimi alanın tek currency'siyle sınırlıdır; sahte FX kontrolü yoktur. Alan kurulmamışsa veya erişim yoksa açık hata/retry; mevcut alanda kayıt yoksa gerçek empty/zero-count durumu gösterilir.

TR/EN tipli module catalog ve özel kullanıcı kategori adlarının aynen gösterilmesi; light/dark mevcut theme tokenları; büyük dokunma alanları, sarılan metin, erişilebilir exact etiketler, negatif/pozitif ayrımı ve statik/animasyonsuz grafik. Grafik üzerindeki aynı exact metinler erişilebilir tablo alternatifi işlevi görür; yalnız renk/tooltip'e bağımlılık yoktur. TalkBack/200% font gerçek cihaz kabulü henüz yapılmadı.

Paket değerlendirmesi:

- SDK58 resmî belgeleri ve [React Native View](https://reactnative.dev/docs/view) incelendi. Chart Kit **7.0.2** registry metadata'sı React>=19.1<20, RN>=0.81<1, SVG>=15.12.1<16, MIT bildiriyor; bunlar tam native kabul değildir. Kaynak: [resmî manifest](https://raw.githubusercontent.com/chart-kit/react-native-chart-kit/master/package.json).
- Bu dar statik çubuk grafik için mevcut View bileşenleri kullanıldı. Chart/SVG/Skia paketi eklenmedi; Chart Kit için cihaz/renderer spike PASS iddiası yoktur. Bu karar yeni native yüzey açmadan exact erişilebilir raporu sunar; G3 cihaz performans kapısı kapanmaz.
- RN0.88.1/React19.3.0/TS6.0.3, Expo58.1.0 ve Router58.0.33 korundu. **Yeni veya güncellenen bağımlılık yoktur**; package/lock hash'leri aynı.

### Doctor'ın açık patch önerisi

Güncel Doctor **19/20, exit1**: `expo ~58.1.1` ve `expo-router ~58.0.34` öneriyor; mevcut kesin pinler 58.1.0/58.0.33. Registry peer/engine metadata ve resmî [Expo changelog](https://raw.githubusercontent.com/expo/expo/sdk-58/packages/expo/CHANGELOG.md), [Router changelog](https://raw.githubusercontent.com/expo/expo/sdk-58/packages/expo-router/CHANGELOG.md) incelendi. Expo patch'i Metro/package-resolution değişiklikleri, Router patch'i Android Activity relaunch davranışı içeriyor. İki cihaz/P0 kabulü açıkken bu altyapı değişikliği finans raporu teslimatına katılmadı. **FAIL açık**, kontrol/exclude/audit kapatılmadı. Ayrı kontrollü patch yükseltmesi ve auth/native kabulü gerekir; eski 20/20 sonucu yeni koşu gibi kullanılmaz.

## 7. Gerçek SQL, performans ve LAN kanıtı

**Şema değişmedi:** yeni tablo/migration/index yok; eski altı migration ve model snapshot aynen kaldı. Son gerçek `Evora.Database inspect`: **6 applied / 0 pending**, model tutarlı. Migration/restore/EnsureCreated çalıştırılmadı; mevcut backup'lar ve başka proje containerları değiştirilmedi.

100 bin sentetik Expense, yalnız test-owned Personal alanında üretildi; uygulama/API finans kayıt akışı yerine doğrudan DB kullanılan bu bölüm bir benchmark fixture'ıdır. Scope tamamıyla test kimliklerine aittir ve teardown'da temizlenir. Son tam koşu:

- **100000 satır**, exact net **10000.00 TRY**, purchaseCount100000.
- İlk ölçülen HTTP overview: **699.907 ms**. Sonraki16 istekte sıcak P95: **198.2057 ms**; yerel <1sn hedefi karşılandı.
- Örnek aggregation actual plan/IO kaydedildi: **Clustered Index Scan, Hash Match, Compute Scalar**; Expenses **2879 logical reads / 0 physical reads**. Seek veya production ölçek garantisi iddia edilmez. Tek sentetik scope, yerel SQL/cache ve bu makine ölçümüdür; SQL servis restart'ı yapılarak cold disk testi yapılmadı.
- Mevcut indekslerle hedef geçtiği için “FinanceReportIndexes” migrationı sırf isim planlandı diye oluşturulmadı.
- Hermes bytecode: önceki6C **4016231 bayt**, 6D **4046925 bayt**, **+30694 bayt**. Bu bytecode farkıdır; APK, RAM veya cihaz render ölçümü değildir.

Artifact'lar: `report-performance-final.json`, `.plan.xml`, `.io.log`, `bundle-size.json`.

**Gerçek LAN kabulü 7/7:** fiziksel adaptörden doğrulanan **192.168.1.155:5096** üzerinde geçici Development/Release API; iki CSPRNG parolalı sentetik hesapla gerçek register/login, kişisel exact rapor/bütçe, beş read endpoint, üye olarak ortak rapor, kişisel/ortak izolasyon ve anonim401 doğrulandı. Invite/JWT/parola yalnız process belleğinde kaldı; test manifesti yalnız sahiplik kimliklerini tuttu.

Cleanup transaction'ı exact test userId+email ve created-by household sahipliğini doğruladı; yalnız onların finance scope/hane/auth kayıtlarını temizledi. Gerçek **19 tablonun** önce/sonra satır ve içerik digest karşılaştırması **aynı**. `live-results.json`, `live-preservation.json`, `live.log` kanıttır. Bunun telefon testi olduğu iddia edilmez.

Loopback ve LAN'da `/health`, `/health/live`, `/health/ready` altı kontrolde200. Geçici5096 API yalnız kendi process'i kapatılarak durduruldu; firewall veya mobil env değiştirilmedi. SQL `evora-dev-sqlserver-1` loopback14333'te kaldı. Son sayımda FinanceSpaces/Expenses/Incomes/Budgets/RecurringExpenses/PaymentReminders **0**; bu test-owned teardown sonucudur, gerçek veri toplu silinmedi.

## 8. Son test sonuçları

| Kontrol | Sonuç / artifact |
| --- | --- |
| Backend Release build | **PASS**, 0 uyarı/0 hata; `build-backend-final.log` |
| Backend tam paket | **374/374**, 0 fail/skip, exit0; `backend-final.log` |
| Backend dağılım | **146 unit + 9 contract + 219 gerçek SQL**; eski344 + yeni17/1/12 =374 |
| Odak rapor SQL | **12/12 PASS**; `sql-reports-first.log`; son DTO'lar tam pakette tekrar geçti |
| Mobil tam paket | **532/532**, 40 suite, exit0; eski490 + yeni42; `mobile-final.log` |
| Kritik auth önce/sonra | **99/99 + 99/99**, 10 suite, exit0; mobil toplamın alt kümesi |
| Mobil odak finans | **42/42**, üç suite; `mobile-finance-pass.log` |
| TypeScript / ESLint | **PASS / PASS**, exit0; `typecheck-verified.log`, `lint-verified.log` |
| Expo Doctor | **FAIL 19/20**, iki patch önerisi; `doctor.log` |
| Android Hermes export | **PASS**, `.hbc`, exit0; `hermes.log` |
| SQL/model/migration | **PASS**, 6 applied/0 pending; `database-final.log` |
| Gerçek LAN/API kabulü | **7/7 PASS**, own fixture cleanup +19 tablo koruması |
| Health/readiness | Loopback+LAN **6/6 HTTP200**; `health.json` |
| NuGet transitive scan | **8 projede bildirilen vulnerable kayıt yok**, exit0; `nuget.json` |
| npm all / omit-dev | **21 moderate /21 moderate**, high/critical0; exit1; risk açık |
| Native APK/dev-build, fiziksel Android/TalkBack/render-RAM | **NOT TESTED**; adb/java PATH'te bulunamadı, kurulum/deployment yapılmadı |

Yeni mobil testler: exact büyük/negatif tutar ve minor-unit formatı, DateOnly/leap/range, scope/epoch cache keys, response actor/space/currency/aralık ve numeric-money reddi, 403/404/409/500'de auth korunması, eski epoch cevabı, yeni AuthSession ile storage restore, report loading/validation/retry, Personal/Household ve hesap değişimi, protected deep-link/back/logout, long name/light-dark ve canlı TR/EN değişimi. Test mock'ları yalnız `__tests__` içindedir; runtime DEMO tutarı yoktur.

İlk başarısız denemeler gizlenmedi: yeni SQL fixture tuple adları build'de CS8123 verdi, test düzeltildi; yeni Jest matcher/map tipi TSC'de reddedildi, doğru assertion ile düzeltildi. Eklenen restore UI testi ilk **40/41** koşusunda aynı logout edilmiş session'ı yeniden boot etmeye çalıştığı için başarısızdı. Mevcut restore guard gevşetilmedi; yeni session gerçek restore testi ve UI restoring guard testi ayrıldı; son finans42 ve tam532 geçti. Doctor19 ise hâlâ açık kontroldür, PASS'e çevrilmedi.

## 9. Android manuel kabul planı — tamamı bekliyor

Mevcut gerçek hesap kayıtları değişmedi ve sentetik kabul verileri temizlendi. Gerçek rapor kabulü için yetkili, yalnız teste ait Personal/Household finans verisi gerekir; 6C mobil kayıt/kurulum formları henüz yoktur. Alan yoksa “bulunamadı/erişim yok”, mevcut alanda veri yoksa boş durum beklenir; bu durum grafik kabulünün tamamlandığı anlamına gelmez.

1. Backend terminalinde yalnız mevcut EVORA API'sini Ctrl+C ile kapatın; başka servisi durdurmayın. Repo kökünde process kapsamındaki geliştirme ortamını yükleyip mevcut LAN launcher'ı çalıştırın:

   ```powershell
   . ./backend/scripts/Set-DevelopmentEnvironment.ps1
   ./backend/scripts/Start-DevelopmentLan.ps1
   ```

   Gerekirse yalnız bu PowerShell process'i için script execution izni kullanın. Launcher fiziksel IPv4 ve portu doğrular; varsayılan port **5080**. Testte kullanılan5096 kalıcı ayar değildir. Port doluysa başka süreç otomatik kapatılmaz.
2. Telefon ve bilgisayar aynı Wi-Fi'de olsun. Telefon tarayıcısından **http://192.168.1.155:5080/health/ready** açın; IP değiştiyse launcher'ın doğruladığı güncel fiziksel IP'yi kullanın. Bilgisayardaki LAN200, telefondan erişimi kanıtlamaz. Timeout'ta doğru IP/ağ, misafir ağ/AP isolation ve Windows özel ağ/firewall kuralını inceleyin; firewall'ı genel kapatmayın.
3. `mobile/.env.development.local` içindeki **EXPO_PUBLIC_API_URL** yalnız development LAN origin'i olmalı; telefonda localhost bilgisayar değildir. Secret/JWT/SQL parolası koymayın. Ayrı terminal:

   ```powershell
   cd mobile
   npx.cmd expo start --clear --lan
   ```

   SDK58 destekleyen mevcut Expo Go/development client ile QR'ı açın. Yeni native paket eklenmedi; fakat Doctor patch önerisi ve gerçek build kabulü açık. Production APK'da LAN HTTP'yi etkinleştirmeyin; production HTTPS zorunluluğu korunur.
4. A hesabı → Ayarlar → Finans raporları. Personal etiketi, gerçek dönem/currency, exact gross/refund/net/income/difference değerlerini API fixture beklentisiyle eşleştirin. Sahte demo adı/tutar bulunmamalı.
5. Ortak hane ve Personal arasında geçin; loading sırasında önceki alanın tutarı görünmemeli. Başka hane varsa aynı kontrolü tekrarlayın. Alan currency'si kur olmadan değişik currency ile toplanmamalı.
6. Bu ay/son12ay/keyfi tarih aralığı, hatalı gün, 36 ay sınırı ve partial budget metnini doğrulayın. Negatif net kategori/0 bütçe “tanımsız” yüzdesini kontrol edin; iki aynı tutarlı gider ikisi de sayılmalı.
7. Pending reminder yalnız planlanan bölümde; ödeme sonrası canonical Expense yalnız bir kez toplamda görünmeli. **Ödeme komutu bu ekranda yoktur**; 6C API/sentetik fixture üzerinden ayrı hazırlanan durum okunur.
8. Wi-Fi'yi kesin → refresh: eski tutar başarı olarak kalmamalı, hata/retry olmalı, auth logout olmamalı. Ağı açıp refresh edin; veri geri gelmeli. İstek sırasında alan/hesap değişiminde geç cevap yeni alana görünmemeli.
9. A logout → B login, uygulamayı kapat/aç/session restore; önceki kullanıcının Personal tutarı görünmemeli. Yetkili Owner üyenin erişimini kaldırdıktan sonra B refresh/focus ile ortak tutar gizlenmeli; B auth hesabı gereksiz kapanmamalı.
10. Ayarlar→rapor→Android geri; logout sonrası zorla protected link; giriş/restore/back döngüsü/spinner olmamalı. Mevcut household/shopping/task akışlarını da yeniden kontrol edin.
11. Light/dark, küçük ekran, %200 font, uzun kategori/hane adı, tarih alanında klavye ve TalkBack okuma sırası/etiket/dokunma alanlarını kontrol edin. Grafik yanında exact metinler okunmalı; renk tek anlam taşıyıcısı olmamalı.
12. Mümkünse iki fiziksel cihaz/iki hesapla aynı Shared ve farklı Personal scope'ları karşılaştırın; bu rapor canlı push/polling vaat etmez, focus/manual refresh kullanın. Tek cihaz sonucu eşzamanlı iki cihaz kabulü sayılmaz. Model/Android/Expo client sürümü ve PASS/FAIL/NOT TESTED kaydedin; sorun paylaşırken yalnız hassas olmayan `[EVORA flow]` olay türü/durumları ve HTTP status/request correlation kullanın. Token, e-posta, parola, davet linki ve finans içeriklerini log olarak göndermeyin.

## 10. Dosyalar ve açık riskler

Yeni backend: `ReportContracts.cs`, `FinanceReportService.cs`, `SqlFinanceReports.cs`, `FinanceReportEndpoints.cs` ve üç unit/contract/SQL test dosyası. Mevcut store/DI/scope wrapper'a sınırlı report transaction/port kaydı eklendi. Yeni mobil: `src/finance/{types,api,format,copy,hooks,ReportChart,FinanceReportsScreen}` + route, üç test dosyası ve bir fixture; Settings entry ve mevcut router/mock fixture'ları genişletildi. Auth/Provider çekirdeği veya eski migrationlar yeniden yazılmadı. Son SHA-256 karşılaştırması: **325 başlangıç dosyası, 11 değişen mevcut dosya, 20 yeni dosya, 0 silinen dosya; migration/snapshot değişikliği0, paket/lock/proje bağımlılığı değişikliği0, auth/session/storage/system/navigation/AppProviders çekirdek değişikliği0**. AuthNavigator yalnız protected Screen kaydıyla değişti. Tam manifest: `source-preservation.json`.

Açık riskler: **Doctor19/20 patch uyumu**, npm21moderate (glob/minimatch/terser zincirleri; bağımsız21exploit iddiası değil), production SMTP/UnavailableResetDelivery, KVKK/gizlilik/retention/işleyen onayı, TLS/least-privilege SQL/Developer edition lisansı/backup-audit operasyonu, G0 iki cihaz/P0 kabulü ve cihaz bellek/render/TalkBack ölçümü. Audit/Doctor dışlama veya `--force` kullanılmadı. Finans verisi gerçek pilotuna hukuk/operasyon onayı olmadan geçilmez.

**Karar:** izole 6D rapor backend'i ve salt okunur UI için otomatik kabul **GO**; bütün 6D release kapıları tamamlanmış değildir. **Sonraki entegre mobil faz/pilot ve production için NO-GO**. Önce eksik6C mobil paketleri, kontrollü Expo/Router patch değerlendirmesi ve gerçek Android/G0/G3/G4 kabulü tamamlanmalı. Bu çalışma 6E veya başka yeni faz başlatmadı.
