# Phase 6D.2 — Alt navigasyon, tarih seçimi ve finans raporu tanısı

Son menü düzenlemesi: kullanım rehberi, KVKK ve gizlilik bağlantıları yalnız **Diğer** sayfasında tutulur; Profil/Ayarlar'daki tekrarları kaldırıldı. Kayıt ekranındaki mevcut yasal bağlantılar korunur. İlgili rehber/dil/navigasyon testleri Diğer üzerinden çalışır: 29/29 PASS; TypeScript ve lint PASS.

Tarih: 4 Aralık 2026. Kapsam yalnız mevcut mobil navigasyon/finans arayüzü; backend, migration ve auth mimarisi değiştirilmedi. Önceden bulunan P0 değişiklikleri korundu. Bu çalışma commit/push edilmedi.

## Kanıtlanan nedenler

| Bildirim | İnceleme / kanıt | Sonuç |
| --- | --- | --- |
| Finans sekmesi yok | Önceki `(tabs)/_layout.tsx` yalnız today, shopping, tasks, settings tanımlıyordu. Finans dosyası root Stack'teki `finance-reports.tsx` idi. | Finans hiçbir zaman tab olarak oluşturulmamıştı. |
| Diğer sekmesi yok | Tabs grubunda `more` dosyası/tanımı yoktu. Dördüncü sekme Ayarlar idi. | Beş sekmeli ürün hedefi kaynak kodda uygulanmamıştı. |
| Alışveriş cihazda yok | Shopping dosyası ve açık Tabs.Screen tanımı zaten vardı; gizleyen `href: null` veya auth/rol koşulu yoktu. | Cihazdaki kaybın nedeni henüz kanıtlanmadı. Eski bundle/cache veya cihaz çizim durumu olasılık; kesin neden olarak raporlanamaz. Güncel gerçek navigator testi shopping düğmesini bulup açıyor. |
| Tarih alanı metin input'u | Finans raporu iki EvoraTextInput kullanıyordu. | Mevcut native tarih seçici yeniden kullanıldı. |
| Raporla sonrası finans alanı hatası | Evora veritabanında salt okunur SELECT ile **FinanceSpaces = 0** doğrulandı. Backend Scoped metodu alan yoksa `finance.space_not_configured` / 404 döndürüyor. Alan sorgusu başarısızken rapor sorgusu açılmıyor. | Mevcut veride yapılandırma önkoşulu eksik. Bu durum çizim kütüphanesi hatasının kanıtı değil; grafik aşamasına ulaşılmıyor. |

Telefonun tam HTTP durum kaydı bu çalışma için paylaşılmadı; dolayısıyla kullanıcının her hata denemesinin kesin HTTP kodu iddia edilmiyor. Ancak mevcut veritabanında yapılandırılmış hiçbir kişisel/ortak alan bulunmadığı doğrulandı. Rapor ekranı salt okunur kalır. Para birimi/saat dilimi tahmin edilerek otomatik POST, sahte grafik, demo tutar, erişim kontrolü atlatma veya kullanıcı verisi değişikliği yapılmadı. Mevcut `POST /api/me/finance/space` ve hane karşılığı backend'de var; yapılandırma tamamlanmadan bu veritabanında gerçek finans grafiği kabulü **blokeli**. Bu görevde yeni alan oluşturma modülü eklenmedi.

## Route düzeni ve mevcut ekranların kullanımı

Tab sırası kesin olarak **Bugün → Alışveriş → Görevler → Finans → Diğer**:

| URL | Uygulama dosyası / davranış |
| --- | --- |
| `/today` | Mevcut `(tabs)/today.tsx` |
| `/shopping` | Mevcut `(tabs)/shopping.tsx`, gerçek alışveriş sorguları |
| `/tasks` | Mevcut `(tabs)/tasks.tsx`, gerçek görev sorguları |
| `/finance` | Yeni ince route wrapper `(tabs)/finance.tsx`, mevcut FinanceReportsScreen |
| `/more` | Yeni `(tabs)/more.tsx` → MoreScreen menüsü |
| `/settings` | Mevcut settings route'u Tabs grubundan root Stack'e taşındı; aynı SettingsScreen ve HouseholdBoundary korunur |
| `/finance-reports` | Eski bağlantılar için korumalı Redirect → `/finance`; ikinci rapor ekranı yok |

Diğer: Hane Yönetimi ve Üyeler aynı mevcut `/household` ekranına; Profil ve Ayarlar aynı mevcut `/settings` ekranına; kullanım rehberi mevcut UsageGuide modalına; yasal metinler mevcut KVKK/gizlilik ekranlarına gider. Mevcut ekranların kaynak kopyası oluşturulmadı. SettingsScreen'e Stack konumuna uygun geri düğmesi eklendi. Settings finans bağlantısı canonical `/finance` sekmesine gider.

AuthNavigator'a yalnız root `settings` ekran kaydı eklendi; guard şartları aynı. Auth/household/query provider'larına key, yeni provider, remount veya session reset eklenmedi. Hane gerektiren ekranların mevcut sınırları ve hane oluştur/katıl yönlendirmesi korunur. Root'taki liste detayı, görev düzenleme, hane, bildirim ve legal ekranlar Tabs çocuğu değildir; menüye fazladan sekme olmaz.

`backBehavior="initialRoute"` ve `anchor: 'today'` korunur. Sekme geri davranışı Bugün'e dönmektir. Ayarlar'dan Finans'a geçmek artık ayrı rapor Stack'i açmaz; mevcut tab'a geçer, geri Bugün'e döner. Bu istenen tab semantiği testte açıkça belirtilir. Diğer'den açılan profile/hane/legal Stack ekranlarının geri geçmişi Diğer'e döner. Eski URL auth korumasını aşamaz.

## Küçük ekran, ikonlar ve çeviri

- Etiketler her yönde ikon altında; beş eşit tab öğesinde minimum genişlik zorlaması yok. Önceki yan yana etiket yerleşimine platform/landscape kararına bırakılmadı.
- 11 pt etiket, minimum 72 dp bar, mevcut safe-area mekanizması; sabit dar ekran genişliği veya yatay scroll yok. Native label font scaling kapatılmadı. Android 320/360 dp, büyük yazı ve landscape taşma kontrolü **fiziksel kabul bekliyor**; Jest pixel ölçümü yerine geçmez.
- Mevcut tema aktif/pasif renkleri, native selected state ve erişilebilir tam tab etiketleri korunur. Finans için mevcut kod tabanlı Icon sistemine bar grafiği şekli eklendi; diğer mevcut ikonlar yeniden kullanılır.
- TR/EN kataloglarında Finance/More karşılıkları eklendi. Dil değişimi navigator key'ini veya kimliği değiştirmez.

## Tarih seçici ve hata ayrımı

FinanceReportsScreen metin input'ları yerine mevcut EvoraDateTimePicker'ın yeni `dateOnly` seçeneğini kullanır. Sadece gün seçilir; saat girişi sunulmaz. Yerel takvim günü date-only API sözleşmesine gider; UTC string kırpma veya timezone tahmini yok. Bitiş tarihi halen **hariç**; tarih aralığı ve 36 aylık sınır doğrulaması korunur. Presetler, raporu uygula ve sayfa sıfırlama aynı davranır.

Picker seç/iptal/temizle ve lifecycle korumaları mevcut bileşenden gelir. Alan sorgusunun 404'ü için TR/EN açıklayıcı mesaj eklendi; rapor endpoint'inin 404'ü ayrı mevcut mesajını korur. 403, ağ, 400/409 ve sözleşme doğrulama hataları saklanmaz. Grafik ve exact decimal tutar hesapları değiştirilmedi. Yeni bağımlılık yok; kurulu datetimepicker **9.2.1**, [SDK58 resmi önerisiyle](https://docs.expo.dev/versions/v58.0.0/sdk/date-time-picker/) eşleşiyor. Router yaklaşımı [resmi JavaScript Tabs rehberiyle](https://docs.expo.dev/router/advanced/tabs/) kontrol edildi.

## Test sonuçları

| Kontrol | Güncel sonuç |
| --- | --- |
| Tüm mobil | **547/547 PASS**, 42 suite, exit 0 |
| Kritik auth | **105/105 PASS**, 11 suite, exit 0; önceki P0 korumaları korunuyor |
| TypeScript | PASS, exit 0 |
| ESLint | PASS, exit 0 |
| Son Android Hermes export | PASS, `.hbc` üretildi; cihazda yüklendiği anlamına gelmez |
| Expo Doctor | **19/20**, exit 1; Expo ~58.1.1 / Router ~58.0.34 önerisi, mevcut 58.1.0 / 58.0.33 |
| Backend build/test | Bu arayüz değişikliği için tekrar çalıştırılmadı; önceki P0 doğrulamasında 374/374 ve Release build PASS. Backend dosyası değişmedi. |
| Gerçek SQL kontrolü | Yalnız Evora hedefinde SELECT; FinanceSpaces 0; kayıt/şema değiştirilmedi |
| Fiziksel Android güncel bundle | **NOT TESTED / kullanıcı yanıtı bekleniyor** |

Yeni `bottom-tabs.test.tsx` sekme isimlerini kaynak metinden veya dosya varlığından okumaz; gerçek Expo Router ağacının ürettiği tab bar düğmelerine basar, erişilebilir etiket ve selected state'i kontrol eder. Native ekranlar Jest'te retained kalabildiği için sorgular gerçek tab düğmesinin testID'si ve ilgili ekran eylemiyle sınırlandı. Navigator mock'u kullanılmadı; HTTP ve native bridge test double'dır.

Zorunlu regresyon eşleştirmesi:

1. Giriş sonrası beş düğme: mevcut kayıt/giriş navigation testi yeni beşli sırayla güncellendi; ayrıca gerçek tab bar'da tam beş düğme testi.
2. Alışveriş: tab basışı, fixture API'nin gerçek DTO listesi, `/shopping` ve liste açma düğmesi.
3. Görevler: tab basışı, fixture API görev başlığı, `/tasks`.
4. Finans: tab basışı, API DTO dönem özeti, `/finance`.
5. Diğer: tüm menüler, rehber, mevcut Stack hedefleri ve geri dönüş.
6. Oturum: değişmeyen session epoch, tek login, sıfır refresh, root unmount olmaması ve tek Tabs mount olayı.
7. Hane izolasyonu: Bugün'den ikinci haneye geç → Alışveriş'te eski liste yok.
8. Dil: beş TR/EN tab etiketi; auth epoch korunur.
9. Android geri: kayıtlı gerçek hardwareBackPress işleyicisini çağırma → Diğer'den Bugün, oturum korunur. Bu native tuşa fiziksel basış yerine geçmez.
10. FinanceSpace izolasyonu: kişisel → ortak, tablar arasında gidip gelme, eski tutarların görünmemesi ve doğru hane endpoint'i.

Yeni tarih-only takvim testi ve mevcut finans tarih/invalid-range testleri de native picker olaylarıyla çalışır. Toplam dokuz yeni test var; önceki testler kaldırılmadı. İlk tam koşularda eski dört sekme/Settings etiketi ve eski rapor Stack geri beklentileri ile modal arkasındaki yeni geri düğmesinin test sorgusu çakışması yakalandı; yeni route semantiği ve modal düğme ayrımıyla düzeltildi. Ara koşular 6 FAIL, ardından 1 FAIL içeriyordu; son tam koşu 0 FAIL. Kontroller bastırılmadı.

## Değişen dosyalar

- `src/app/(tabs)/_layout.tsx`, yeni `finance.tsx` / `more.tsx`.
- `(tabs)/settings.tsx` → `src/app/settings.tsx`; `src/app/finance-reports.tsx` legacy yönlendirmesi.
- `src/auth/AuthNavigator.tsx`: yalnız settings route kaydı.
- `src/settings/MoreScreen.tsx`, `SettingsScreen.tsx`.
- `src/components/EvoraDateTimePicker.tsx`, `ui.tsx` (grafik ikonu).
- `src/finance/FinanceReportsScreen.tsx`, `copy.ts`.
- `src/i18n/tr.ts`, `en.ts`; `src/diagnostics/flow.ts`.
- Test fixture'ı, yeni bottom-tabs testi, mevcut navigation/finance/date-picker/legal-help-language testleri; bu rapor.

Çalışma başında mevcut olan `auth/hooks.ts`, `auth/system.ts`, `package.json`, P0 test/rapor değişiklikleri korunur; bunlar bu görevde yeniden uygulanmadı. `diagnostics/flow.ts` içindeki önceki P0 olayları korunarak yalnız tab mount olayı/route allowlist'i genişletildi.

## Android kabul ve güncel bundle kanıtı

1. API/LAN bağlantısını kontrol edin. Yalnız EVORA Metro terminalinde Ctrl+C; `cd mobile` → `npx.cmd expo start --clear --lan`. Yeni QR'ı açın ve tam Reload yapın. Hesap/SecureStore verisini silmeyin; başka Metro süreçlerini topluca kapatmayın.
2. Girişten sonra tam sırayla **Bugün, Alışveriş, Görevler, Finans, Diğer** görünmeli. Development logunda yeni **`navigation.tabs.ready` / `count: 5`** olmalı. Eski bundle bu yeni olayı üretmez. Bu işaret ve görünür beş tab birlikte cihazdaki güncel kod için kabul kanıtıdır; henüz kullanıcı tarafından paylaşılmadı.
3. Her sekmeye basın, aktif ikon/etiketi kontrol edin. Alışveriş ve Görevler hane kayıtlarını; Finans seçili alanın raporunu açmalı. Mevcut DB'de finans alanı olmadığı için açıklayıcı alan mesajı beklenir; bu koşulda grafik PASS sayılmaz.
4. Diğer'den hane/üyeler, profil/ayarlar, rehber ve iki yasal metni açıp geri dönün. Tab sayısı hep beş; detay ekranları sekme olmaz.
5. İkinci haneye geçip eski alışveriş/görev verisi olmadığını kontrol edin. Yapılandırılmış finans alanı olan ortamda kişisel/ortak alan değiştirip eski tutarların kaybolmasını doğrulayın. Başka kullanıcıya veri sızmamalı.
6. TR/EN ve açık/koyu tema; küçük ekran, landscape, büyük yazı, TalkBack etiketi/selected state. Native takvim aç/iptal/seç/temizle; manuel tarih klavyesi açılmamalı. Bitiş-hariç ve ters aralık hatasını kontrol edin.
7. Android geri tuşu: Diğer/Finans'tan Bugün; Stack detayından önceki sayfa; login döngüsü/oturum kaybı yok. Logout sonrası `/finance`, `/settings`, eski `/finance-reports` linkleri auth'u aşamaz. Özel scheme deep-link kabulü yalnız kullanılan Expo ortamı gerçekten destekliyorsa PASS olur.
8. Uygulamayı kapat/aç ve background/active sonrası kontrol edin. Development build kullanılıyorsa Metro QR'ını o build'de açın; yalnız JS değişiklikleri nedeniyle native yeniden kurulum gerekmez. Expo Go/build türü henüz bildirilmedi; native cihaz kabulü varsayılmadı.

## Açık kapılar

Kaynak düzeltmesi ve otomatik testler PASS. **Cihaz kabulü ve grafik için yapılandırılmış FinanceSpace önkoşulu bekliyor; release için NO-GO.** Alışverişin eski cihaz bundle'ında kaybolmasının kesin nedeni halen açık. P0 fiziksel kabulünün diğer adımları, production SMTP eksikliği ve önceki npm all/prod 21 moderate bulgusu açık kalır (bu görevde audit yeniden çalıştırılmadı). Doctor uyumsuzluğu gizlenmedi; paket güncellemesi, migration, auth gevşetmesi veya deployment yapılmadı.

## Cihaz geri bildirimi sonrası rapor düğmesi düzeltmesi

Kullanıcı Finans ekranının açıldığını; alışverişe “20,00 ekmek” ekledikten sonra rapor beklediğini, Raporu göster düğmesinin tepki vermediğini ve alan yapılandırması mesajını gördüğünü bildirdi. Bu bildirim beş sekmenin veya tüm grafik kabulünün PASS olduğu şeklinde yorumlanmadı.

Kaynak sözleşme kontrolünde ShoppingItem yalnız quantity/unit/note içeriyor; fiyat/harcama tutarı ve otomatik gider oluşturma bağlantısı yok. Miktar alanına yazılan 20,00 bir para tutarı olarak yorumlanamaz. Alışveriş ürünü eklemek bir Expenses kaydı oluşturmaz. Bu görevde alışveriş-finans entegrasyonu eklenmedi ve kullanıcının eklediği kayıt değiştirilmedi.

Ayrı gerçek düğme hatası: uygulanan range/page değişmiyorsa Query key aynı kalıyor; `setRange({ ...draft })` yeni ağ isteği sağlamıyor. Yeni regresyon önce **1 FAIL / 13 PASS** verdi. Aynı tarih ve ilk sayfada explicit submit artık mevcut scope refresh'ini çalıştırır; farklı tarihte normal key değişimi korunur. İstek sırasında loading gösterilir. Alan yokken buton pasif, gerekçesi yanında; genel hata başlığı yerine “Finans alanı hazır değil” ve alışveriş/gider ayrımı TR/EN olarak görünür. Yetki sınırları ve salt okunur davranış korunur. Alan oluşturulmadığı için gerçek grafik önkoşulu halen açık; yalnız düğme ve geri bildirim hatası giderildi.

Yeni test aynı tarihlerle tekrar submit'in ağ isteğini artırdığını; alan 404 durumunda düğmenin pasif ve açıklamanın görünür olduğunu kontrol eder. Takip doğrulaması: **548/548 mobil PASS**, 42 suite; TypeScript/ESLint PASS; güncel Android Hermes export PASS. Önceki tablodaki 547 sonuç bu ek testten önceki baseline'dır. Backend ve bağımlılıklar değiştirilmedi; cihazda son düğme düzeltmesi henüz doğrulanmadı.
