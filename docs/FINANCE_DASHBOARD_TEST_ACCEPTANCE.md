# Finance Dashboard — izole SQL/API kabul verileri

4 Aralık 2026. Veriler **korunuyor**; Android kabulü ve sonraki açık temizleme talimatı gelmeden silinmeyecek. Gerçek finans bilgisi kullanılmadı. Uygulama/auth/shopping/task/navigation kaynakları bu görevde değiştirilmedi. Önceden bulunan değişiklikler korundu. Migration, paket kurulumu veya deployment yapılmadı.

## Ortam ve izole kapsam

- API: mevcut development LAN `http://192.168.1.155:5080`. `/health/ready` 200 ve development OpenAPI doğrulandı.
- Yalnız `/evora-dev-sqlserver-1`, SQL Server 2022 CU28, **Developer Edition**, veritabanı **Evora**, mevcut 6 migration. Diğer container/veritabanına işlem yapılmadı.
- Etiket: **TEST Finance Dashboard c35d206b**. Üç yeni sentetik hesap: owner, member, outsider. Owner ve member yalnız yeni TEST hanesinde; outsider üye değil.
- Personal ve Shared alanlar TRY / Europe/Istanbul. FinanceSpace modelinde ad alanı bulunmadığından ad uyduran DTO gönderilmedi; TEST etiketi hesap, hane ve gider açıklamalarında tutuldu.

| Test tanımlayıcısı | Kimlik |
| --- | --- |
| Owner — TEST Finance Dashboard owner | `cd81cb3b-30b9-4e67-9165-7c08d45ab7c9` |
| Member — TEST Finance Dashboard member | `a9c5962c-3c6b-47e5-993c-80cd12026f28` |
| Outsider — TEST Finance Dashboard outsider | `36521492-268e-458a-993a-10eda982d13e` |
| TEST hane | `f1e6cbce-d3bc-467a-967e-243b89dd08d2` |
| Owner kişisel FinanceSpace | `0a262b5b-6f59-4099-83fd-e240f512008b` |
| TEST hane ortak FinanceSpace | `0a8835cd-7e06-40cd-9b62-fc54954e7994` |

Bu kimlikler yalnız sentetik test kayıtlarının tanımlayıcılarıdır; giriş bilgisi veya token değildir. Mevcut kullanıcıların FinanceSpace kayıtları oluşturulmadı/değiştirilmedi.

## Doğrulanan sözleşmeler ve oluşturma

Kaynaklar: `FinanceEndpoints.cs`, `FinanceScheduleEndpoints.cs`, `FinanceReportEndpoints.cs`, `Contracts.cs`, `ScheduleContracts.cs`, `ReportContracts.cs`, `FinanceRules.cs` ve mevcut mobil overviewSchema/ReportBody.

Kayıt/login, TEST hane ve tek kullanımlık davet/kabul işlemlerinden sonra tüm finans verileri **mevcut API** ile oluşturuldu:

- `POST /api/me/finance/space` ve `/api/households/{testHouse}/finance/space`.
- GET categories; yalnız TEST alanlarındaki GROCERIES/BILLS/TRANSPORT/RENT adları If-Match ile güncellendi. Dört kod da varsayılan kategorilerde vardı; yeni kategori gerekmedi. Alan başına 8 varsayılan kategori, toplam 16 kategori var.
- `POST .../expenses`, `POST .../budgets`, `POST .../recurring-expenses`; reminder için önce preview, ardından If-Match ve preview token ile generate.
- `GET .../reports/overview` ve beş ayrı rapor endpoint'i.

Amount, kültürden bağımsız decimal string (`3500.00`); durum Posted, tür Purchase. Üretim API sözleşmesi değiştirilmedi. Seed idempotency anahtarları rastgele GUID'dir; harness mevcut credentials bulunursa yeniden seed'i reddeder. Kısmi hata halinde kayıt silmez ve körlemesine tekrar çalıştırmaz.

## Aralık giderleri — her alanda ayrı ayrı

| Tarih | Açıklama | Kaynak kategori → görünen ad | Tutar |
| --- | --- | --- | ---: |
| 02.12.2026 | TEST Market 1 | GROCERIES → Market | 3.500 TL |
| 31.12.2026 | TEST Market 2 | GROCERIES → Market | 2.000 TL |
| 03.12.2026 | TEST Elektrik | BILLS → Faturalar | 1.250 TL |
| 04.12.2026 | TEST Internet | BILLS → Faturalar | 650 TL |
| 05.12.2026 | TEST Benzin | TRANSPORT → Ulaşım | 2.400 TL |
| 01.12.2026 | TEST Kira | RENT → Konut | 12.000 TL |

Elektrik/internet aynı BILLS kategorisinde, benzin TRANSPORT içinde tutuldu; böylece istenen dört kategori dağılımı doğrudan API'den gelir. Varsayılan INTERNET/FUEL kullanılmadı; rapor hesaplarını değiştirmek gerekmedi.

## Kasım trend kayıtları — her alanda

| Tarih | Kategori | Tutar |
| --- | --- | ---: |
| 01.11.2026 | Market | 1.000 TL |
| 15.11.2026 | Faturalar | 500 TL |
| 30.11.2026 | Konut | 1.500 TL |

Kasım toplamı **3.000 TL**, üç kayıt. Kasım+Aralık **24.800 TL**, dokuz kayıt. Kişisel ve ortak veri setleri birbirinden bağımsız aynı tutarlarla hazırlandı: veritabanında toplam 18 gider; iki alanın Aralık kayıtlarının toplamı 43.600 TL, Kasım kayıtlarının toplamı 6.000 TL. **Tek bir alanın raporu 43.600/49.600 TL göstermemeli.**

## Beklenen / gerçek API karşılaştırması

Aralık filtresi: `fromDate=2026-12-01`, `toDateExclusive=2027-01-01`, `currencyCode=TRY`. SQL sorgusu da aynı date-only sınırlarını doğruladı; 31 Aralık kaydı dahil, Kasım kaydı hariç.

| Kontrol | Beklenen | Personal gerçek | Shared gerçek | Durum |
| --- | --- | --- | --- | --- |
| Brüt/net gider | 21.800,00 | 21.800,00 | 21.800,00 | PASS |
| Gider sayısı | 6 | 6 | 6 | PASS |
| Market | 5.500,00 | 5.500,00 | 5.500,00 | PASS |
| Faturalar | 1.900,00 | 1.900,00 | 1.900,00 | PASS |
| Ulaşım | 2.400,00 | 2.400,00 | 2.400,00 | PASS |
| Konut | 12.000,00 | 12.000,00 | 12.000,00 | PASS |
| Gelir / iade | 0 / 0 | 0 / 0 | 0 / 0 | PASS |
| Kayıtlı dönem farkı | −21.800,00 | −21.800,00 | −21.800,00 | PASS |
| Kasım trendi | 3.000,00 | 3.000,00 | 3.000,00 | PASS |
| Aralık trendi | 21.800,00 | 21.800,00 | 21.800,00 | PASS |
| İki aylık toplam | 24.800,00 | 24.800,00 | 24.800,00 | PASS |

Gelir eklenmediği için negatif dönem farkı beklenir; banka bakiyesi değildir. Kasım/Aralık trendi için filtre başlangıcı 01.11.2026 olmalı. Aralık filtresinde tek aylık trend doğru davranıştır.

Her alanda gerçek API ile ayrıca:

| Kayıt | Beklenen / gerçek | Durum |
| --- | --- | --- |
| Genel Aralık bütçesi 25.000 TL | Harcanan 21.800, kalan 3.200, aşım 0, kullanım %87,20 | PASS |
| Market Aralık bütçesi 6.000 TL | Harcanan 5.500, kalan 500, kullanım %91,67 | PASS |
| 20.12.2026 tarihli 900 TL reminder | Pending, settledExpenseId null; bekleyen toplam 900 | PASS |
| Ödenmemiş reminder toplamı | 900 TL gider toplamına eklenmedi; gider 21.800 kaldı | PASS |
| USD rapor isteği / TRY alanına USD gider POST | HTTP 400 / HTTP 400; kayıt oluşmadı | PASS |

Toplam dört bütçe, iki recurring schedule ve iki reminder var. Reminder ödenmedi, `/pay` çağrılmadı. Ayrı USD veri seti oluşturulmadı; para birimi karışmasının reddi API üzerinden doğrulandı.

## İzolasyon ve veri koruma

- TEST member ortak raporu 200 ile ve **ortak spaceId/householdId** ile okudu.
- Member'ın owner kişisel giderini kendi personal URL'sinden ve shared URL'sinden okuması 404.
- Ortak gideri owner kişisel alan URL'sinden okuma 404.
- TEST outsider'ın ortak rapor ve gider erişimi 404; hane üyeliği yok.
- Member'ın kişisel alanı oluşturulmadı; personal GET 404. Bunun üzerinden owner kişisel verisi görünmedi.
- Başlangıçtaki kullanıcı/finans/hane/alışveriş/görev dahil mevcut tabloların satır sayısı ve SHA-256 digest'leri alındı. Son sorgu yalnız manifest'teki yeni TEST kullanıcı/hane/alanlar ve test request audit kayıtlarını hariç tuttu. **19 mevcut tablonun digest karşılaştırması eşleşti.**
- İlk preservation sorgusu RequestId'nin SQL uniqueidentifier biçimi nedeniyle başarısızdı. GUID biçimi düzeltildi, yalnız SELECT tekrarlandı ve PASS alındı; seed tekrar edilmedi.

## Otomatik kabul

| Kontrol | Sonuç |
| --- | --- |
| Gerçek LAN API + SQL kabul assertion'ları | **40/40 PASS** |
| SQL her alan için kayıt sayısı | 9 gider / 2 bütçe / 1 reminder, PASS |
| SQL Aralık/Kasım toplamı | 21.800 / 3.000, her iki alanda PASS |
| Mevcut kayıtların korunması | PASS |
| Gerçek API DTO'larının mobil schema doğrulaması ve ReportBody render'ı | **8/8 PASS**, personal/shared × Aralık/trend × light/dark |
| Render'da exact tutar, kategori, aylar, reminder ve finite yüzde genişlikleri | PASS; NaN veya 0–100 dışı chart width bulunmadı |
| Android fiziksel grafik görünümü / TalkBack / ekranda taşma | **NOT TESTED**, kullanıcı kabulü bekleniyor |
| Mobilde tarih filtresinin gerçek cihazda seçilmesi | **NOT TESTED**; API filtreleri doğrulandı, cihaz adımları aşağıda |
| Sonraki silme | **NOT EXECUTED**, veri tutuluyor |

İlk render harness'inde kurulu RNTL sürümünde bulunmayan UNSAFE_getAllByType kullanımı nedeniyle 8 test hata verdi. Harness mevcut `toJSON()` API'sine uyarlanıp tekrar çalıştırıldı; 8/8 PASS. Uygulama grafiğine kod düzeltmesi yapılmadı. Otomatik render ölçümü gerçek Android pixel/layout kabulü değildir.

Ana auth/shopping/task/navigation regresyonları bu veri hazırlama görevi için tekrar çalıştırılmadı; o kaynaklar değiştirilmedi. Önceki sonuçlar yeni sonuç olarak sunulmadı. Paket/Doctor/npm riskleri ve production SMTP durumu bu görevle kapanmaz.

## Güvenli TEST hesabı girişi

Owner'ın güncel kısa giriş adresi: **`test@evora.test`**. Kullanıcı talebiyle yalnız manifest'teki owner kaydının Email/NormalizedEmail alanları transaction içinde değiştirildi; adresin başka hesapta kullanılmadığı kontrol edildi. Mevcut 12 karakterlik parola korunarak yeni e-postayla login/logout doğrulandı. Eski uzun owner adresi artık kullanılmamalı. Yerel şifreli giriş dosyası, sahiplik manifest'i ve gelecekteki cleanup guard'ı güncellendi; hane/FinanceSpace kimlikleri aynı.

İlk parolalar kriptografik rastgele 32 bayttan üretildi. Telefon kullanım geri bildirimi üzerine yalnız **owner** parolası mevcut development reset API'siyle **12 rastgele, kolay ayırt edilen küçük harf/rakam** olacak şekilde değiştirildi; backend'in minimum 12 karakter / 4 farklı karakter kuralı korunur. Yeni parola ile login ve ardından logout doğrulandı. Finans API'sine yazma isteği gönderilmedi. Member/outsider parolaları değiştirilmedi. Parolalar yalnız Windows kullanıcısına bağlı DPAPI korumalı, Git tarafından ignored `.artifacts/finance-dashboard-acceptance/credentials.xml` içinde tutulur. Access/refresh/invite/preview tokenları dosyaya veya rapora yazılmadı; test API oturumları işlem sonunda logout edildi. Secret terminal çıktısı yok.

Proje kökünde, kendi Windows oturumunuzda:

```powershell
powershell.exe -NoProfile -ExecutionPolicy Bypass -File .\scripts\finance-dashboard\Show-TestLogin.ps1 -Account owner
```

Yalnız yerel pencere açılır; parola başlangıçta maskelidir. Penceredeki göster kutusunu kullanıp telefonda elle girin, ardından pencereyi kapatın. Parolayı terminale, sohbete, screenshot'a veya rapora kopyalamayın. Helper otomatik clipboard kullanmaz. Member ve outsider için `-Account member` / `-Account outsider` kullanılır. Başka Windows kullanıcısının DPAPI dosyasını okuyamaması beklenir. Bu GUI yardımcı yöntemi statik olarak kontrol edildi; agent GUI'yi açıp parolayı görüntülemedi. Gerçek telefon girişini kullanıcı doğrulayacak.

## Android numaralı kabul planı

1. Mevcut hesabınızdan normal çıkış yapın; yukarıdaki owner TEST hesabıyla giriş yapın. Kullanıcı adı **TEST Finance Dashboard owner**, hane **TEST Finance Dashboard c35d206b** olmalı. Gerçek hesabınızın hane/finans kayıtlarını kullanmayın.
2. Finans → **Kişisel**. Başlangıç **01.12.2026**, bitiş **01.01.2027 (hariç)** seçin; Raporu göster'e basın. API tutarları ekranda TRY olarak biçimlenir (TL ile aynı para birimi). Net gider 21.800,00 TRY; kategoriler 5.500 / 1.900 / 2.400 / 12.000 olmalı.
3. Genel bütçe 25.000, kalan 3.200; Market bütçesi 6.000, kalan 500; bekleyen ödeme 900 görünmeli. Gider **22.700 olmamalı**. Sıfır gelir ve −21.800 dönem farkı doğru; banka bakiyesi değildir.
4. Aynı aralıkla Raporu göster'e tekrar basın; yenileme tamamlanmalı. Yüklenme sonsuza gitmemeli. Ekran boş/NaN olmamalı; kategori etiketleri, çubuklar, tutarlar okunmalı.
5. Başlangıcı **01.11.2026** yapın; bitiş aynı kalsın. Toplam 24.800; trend Kasım 3.000, Aralık 21.800 olmalı. Sonra Aralık filtresine geri dönün. Varsayılan son 12 ay filtresi Kasım kayıtlarını da içerdiğinden ilk açılışta 24.800 görülebilir; bu toplam hatası değildir.
6. **Ortak · TEST Finance Dashboard c35d206b** seçin, aynı kontrolleri tekrarlayın. İki alan bağımsızdır; toplamlar aynı hazırlandı, tek alan toplamı 43.600 olmamalı. Kişisel/ortak geçişte eski alanın verisi yükleme boyunca gösterilmemeli.
7. Light/dark, küçük ekran, büyük yazı, TalkBack ve uygulama background/active kontrolü yapın. Native takvimde iptal seçimi değiştirmemeli; yerel tarih kaymamalı. Ekran görüntüsü paylaşmadan PASS/FAIL ve görsel sorunu tarif etmek yeterli.
8. İsteğe bağlı member TEST hesabıyla ortak alanı görün; kişisel alanın yapılandırılmamış olması beklenir. Outsider TEST hesabı test hanesinin/ortak finansın verisini görememeli. Gizli davet linki paylaşmayın; üye bağlantısı API ile önceden kuruldu.
9. Sonuçları bildirin. Testten sonra verileri kendiliğinden silmeyeceğim; **kabul ve temizleme talimatınızı bekliyorum**.

## Güvenli sonraki temizlik yöntemi

Yerel ignored `owned.json` tam kullanıcı/hane/space/record/request kimliklerini tutar. `cleanup-preview.sql` bu manifeste bağlı üretildi; **çalıştırılmadı**. Varsayılan `@Execute=0` yalnız kapsam önizlemesi yapar ve transaction'ı rollback eder.

Sonraki açık temizleme talimatında:

1. Telefonu TEST hesabından çıkarın. Mevcut manifest ve SQL hedefi tekrar doğrulansın; işlem yalnız Evora development DB üzerinde yapılır.
2. Gerçek kayıtlar için yeni baseline alınsın. TEST hesap kimliği + TEST e-posta prefix'i + hane sahibi + tam iki alanın sahipliği yeniden kontrol edilsin. TEST hanesinde gerçek üye veya TEST hesabında başka hane/ek alan/alışveriş/görev varsa otomatik temizlik **reddedilir**.
3. Önizleme incelendikten sonra yalnız bu manifeste ait betik yürütülsün. SERIALIZABLE transaction içinde guard'lar çalışır; finance audit → reminders → schedules → refund/expense → income/budget/category → space → TEST invitation/membership/household → TEST auth kayıtları → TEST user sırası kullanılır. Şema/drop/migration işlemi yoktur.
4. Kapsam dışı kayıt digest'leri yeniden karşılaştırılsın. Test kayıtlarının kalmadığı doğrulandıktan sonra DPAPI credential dosyası ve yerel fixture çıktılarını yalnız bu görev klasöründe temizleme ayrıca değerlendirilsin. Bu aşamada hiçbir silme uygulanmadı.

Temizlik SQL'inin execution yolu henüz çalıştırılmadığından temizleme için PASS iddiası yok. Yeni ortamda seed'i yeniden çalıştırmak yerine bu oturumdaki verileri kullanın; `Prepare.ps1` mevcut credential dosyası varken yeni seed'i engeller.

## Teslim edilen araçlar ve kanıtlar

Kaynak araçlar: `scripts/finance-dashboard/Prepare.ps1`, `Seed.cjs`, `Fingerprints.sql`, `Build-Preservation.cjs`, `Show-TestLogin.ps1`. PowerShell parser ve Node syntax kontrolleri geçti. Yeni özellik kodu değildir; development kabul araçlarıdır. Prepare mevcut yerel EVORA SQL helper'ını kullanır; Docker yeniden kurulursa bu helper'ın varlığı doğrulanmadan işlem yapılmaz.

Yerel ignored kanıtlar: `results.json`, `preservation-result.json`, `before.log`/`after.log` (yalnız digest/sayı), personal/shared December/trend API JSON'ları, `owned.json`, `owned-counts.sql`, `cleanup-preview.sql`; `.artifacts/finance-dashboard-acceptance/` altında. Gerçek API verisiyle render testi `mobile/.artifacts/finance-dashboard-acceptance.test.tsx` ve `mobile-render-final.log` içinde; sentetik veriler ve credential dosyası Git'e eklenmedi.

Durum: **API/SQL hazırlığı PASS; Android fiziksel kabul NOT TESTED; veriler RETAINED.**

## Kullanıcı geri bildirimi — en altta yuvarlak renkli grafik

Kullanıcı veri ve raporun göründüğünü doğruladı; ardından çizgi/çubuk istemediğini, en altta yuvarlak renkli grafik istediğini belirtti. Finans raporundaki yatay çubuklar kaldırıldı. Aylık trend sayısal ay/tutar listesi olarak korunur. Son rapor kartı artık renkli **halka grafik** ve kategori/tutar/yüzde açıklamalarıdır. Renkler kategori koduna göre sabittir; light/dark paletleri farklıdır. Responsive SVG viewBox ve maksimum 280 dp genişlik kullanılır.

Grafik **brüt gider** paylarını gösterir; başlığı ve açıklaması bunu açıkça belirtir. İadeler negatif dilime veya mutlak değere çevrilmez; net ve iade tutarları exact API string'leriyle açıklamalarda görünür. Ödenmemiş reminder, gelir ve bütçe limite ait tutarlar gider dilimlerine katılmaz. Çizim geometri/yüzde hesabı yaklaşık floating point, para metinleri mevcut exactMoney ile çalışır. Sıfır/negatif/geçersiz geometri verileri için yanıltıcı dolu halka çizilmez.

Yeni dependency: **react-native-svg 15.16.0**, `npx.cmd --no-install expo install react-native-svg` ile kuruldu. Sürüm [Expo SDK58 SVG belgesindeki](https://docs.expo.dev/versions/v58.0.0/sdk/svg/) öneriyle eşleşir ve Expo Go'da bulunur. Başka dependency sürümü bilinçli yükseltilmedi. Npm kurulum çıktısında mevcut 21 moderate risk sürdü; audit bastırılmadı. Expo Doctor halen 19/20; önceki Expo/Router patch farkları açık. Android Hermes export PASS. Yeni native modülü içermeyen development build kullanılıyorsa yeniden build gerekir; Expo Go için güncel Metro bundle'ını Reload etmek yeterlidir. Kullanılan cihaz türü henüz bildirilmedi.

Değişiklikler: `ReportChart.tsx` halka çizimi, yeni saf `donut.ts` geometri/renk yardımcıları, `FinanceReportsScreen.tsx` son kart yerleşimi ve çubuksuz aylık tutarlar, TR/EN finans metinleri, package/lock ve `report-chart.test.tsx`. Önceki rehber taşımasından kalan bir navigation testi de rehberi artık Diğer'den açacak şekilde güncellendi. Backend, auth mimarisi ve SQL verileri değiştirilmedi; TEST kayıtları korunuyor. Fiziksel cihazda yeni halka grafiğin kabulü bekliyor.

Son doğrulama: **559/559 mobil test**, 43 suite PASS; gerçek SQL/API DTO'larıyla halka render kontrolü **8/8 PASS**; TypeScript ve lint PASS. Geometri testleri Aralık paylarını, toplam pay 1 olmasını, tek kategori/sıfır/negatif/NaN/Infinity durumlarını ve temalarda sabit kategori renklerini kapsar. İlk renkli-çubuk test taslağı kullanıcı halka istediğinde halka testleriyle değiştirildi; test tablosunun argüman yapısındaki hata ve eski rehber konumu beklentisi düzeltilerek tam koşu tekrarlandı. Başarısız ara koşular başarı olarak sunulmadı.
