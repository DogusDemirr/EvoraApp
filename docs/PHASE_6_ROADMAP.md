# Phase 6 — Ürün kapsamı, iş paketleri ve kabul kapıları

Tarih: **2 Aralık 2026**. Bu, [Phase 6A mimarisinin](PHASE_6A_PLATFORM_ARCHITECTURE.md) uygulanabilir geliştirme planıdır. **Phase 6B–6G uygulanmadı**; aşağıdaki model, route, migration, paket, job ve ekranlar öneridir. Phase 6A yalnız iki doküman üretmiştir.

## 1. Başlangıç kanıtı ve karar kapıları

Kaynak/log doğrulaması: Phase 5B **436/436 mobil**, Phase 5B.1 **490/490 mobil / 37 suite / exit 0**, backend **222/222**, auth **99/99** önce/sonra; Doctor **20/20**, Hermes ve Release build başarılı. Dört mevcut migration: InitialAuth, HouseholdManagement, ShoppingLists, HouseholdTasks. Son kaydedilmiş SQL kontrolünde pending 0 ve canlı kabul 14/14; bunlar Phase 6A'da yeniden çalıştırılmış canlı testler değildir. Bu aşamada TypeScript/lint yeniden exit 0 verdi. Artan toplamlar yeni minimum baseline olarak tutulur; sırf sayıyı sabitlemek için test silinmez veya skip edilmez.

| Kapı | Gerekli kanıt | Mevcut durum / etkisi |
| --- | --- | --- |
| G0 — Mevcut Android kabulü | İki gerçek cihaz, iki hesap; login/restore/logout, davet/rol/hane, shopping/task eşzamanlılık, offline/retry/back, P0 spinner/remount; model/OS ve sonuç kaydı | **AÇIK / NOT TESTED.** Önceki tek cihaz doğrulaması iki cihaz yerine geçmez. Önceki release NO-GO değişmez; yeni entegre mobil pilot açılmaz |
| G1 — Finans kararları | Personal/Household scope, visibility, para/tarih, refund/void ve role tablosu ADR'leri; negatif yetki test planı | ÖNERİ HAZIR; ürün/teknik karar henüz kabul edilmiş sayılmaz |
| G2 — Güvenli geliştirme DB'si | EVORA hedef kimliği, izole SQL test ortamı, migration SQL review, backup/restore provası, baseline regresyon | Yeni migration öncesi zorunlu; prod veya başka proje DB'si kullanılmaz |
| G3 — Native/chart/media | SDK 58 peer/registry/lisans/audit, development build, iki cihaz a11y/performance/permission kabulü | Henüz yapılmadı; kurulum/uyumluluk iddiası yok |
| G4 — Hukuk/operasyon | Gerçek veri sorumlusu ve iletişim, amaç/hukuki sebep/retention/transfer onayı, production SMTP/TLS, SQL lisansı, backup, güvenlik risk kararı | **AÇIK; production NO-GO** |

**Phase 6B önerisi:** G1/G2 ve güncel regresyonlar tamamlanınca yalnız izole, üretim dışı backend geliştirmesine **koşullu GO**. Bu belge koşulların tamamlandığı anlamına gelmez. G0/G4 açıkken entegre mobil pilot veya üretim için GO yoktur. İzole geliştirmeye izin verilmesi eski kabul eksiklerini kapatmaz. Bu çalışmada hiçbir sonraki faz başlatılmadı.

## 2. MVP ve sonraki sürümler

| Modül | Phase 6 MVP | Sonraya bırakılanlar |
| --- | --- | --- |
| Dil | TR/EN korunur; DE, FR, ES, IT, PT kaynakları; ayrı native kabulüyle AR/RTL | Otomatik kullanıcı içeriği çevirisi, tüm bölgesel lehçeler; uzman incelemesiz hukuki locale yayını |
| Finans | Kişisel/ortak scope, manuel Expense/Income, kategori, aylık bütçe, audit/void; tekrar/ödeme onayı | Banka/ödeme bağlantısı, tahsilat/borç bölüşümü, vergi/muhasebe ürünü, otomatik FX, OCR/AI |
| Analytics | Aylık net/gross/refund/gelir ayrı, kategoriler, bütçe, 12–24 ay trend, upcoming; araç maliyeti sonra aynı Expense'ten | Data warehouse, tahmin/AI, gerçek zamanlı dağıtık projection, büyük interaktif chart |
| Medya | Private profil/hane resmi, expense fişi/PDF, karantina/tarama/EXIF temizliği, thumbnail, yetkili indirme ve purge | Public paylaşım linki, video, sınırsız dosya, otomatik belge içeriği çıkarma, offline belge arşivi |
| Araç | Personal/Household araç, yakıt/km, bakım, sigorta/muayene belgesi/uyarı, canonical maliyet linki | OBD/konum takibi, resmi tescil/sigorta doğrulaması, servis sağlayıcısı entegrasyonu |
| Gizlilik | Kaynak bazlı yetki, export/silme iş akışı ve testleri; gerçek politika onayı | Hukuki gerekçe olmadan süresiz saklama veya “tam uyumlu” iddiası |

Alışveriş tamamlamak gider yaratmaz; task tamamlamak ödeme yapmaz; PaymentReminder planı gerçek harcama değildir. “Ödendi” işlemi açık kullanıcı onayı ve tek canonical Expense oluşturur. Bildirim/SMTP/push kurulmadıysa yalnız uygulama içi vade görünümü sunulur.

## 3. Bağımlılık sırası

```mermaid
flowchart LR
  A[6A Tasarım] --> B[6B Finans backend]
  B --> C[6C Mobil finans ve tekrar]
  C --> D[6D Analytics ve chart kabulü]
  B --> E[6E Private medya]
  D --> F[6F Araç ve maliyet]
  E --> F
  C --> G[6G Diller RTL gizlilik release]
  F --> G
```

G0 manuel test çalışmaları ve G4 hukuk/tedarikçi araştırması bekletilmeden paralel yürütülür. Yeni modül metinleri ilk günden TR/EN key'leriyle yazılır; RTL tasarım kuralları 6B/6C'de dikkate alınır, 6G'ye kadar hardcoded LTR borcu biriktirilmez. Medya sağlayıcı seçimi 6B'de araştırılabilir, fakat gerçek belge/veri aktarımı 6E güvenlik kapısından önce açılmaz.

## 4. Phase 6B — Finans çekirdeği, backend önce

**Önkoşul:** G1/G2; mevcut auth API sözleşmesi korunur. Ürün kararı listesi: scope başına currency ve timezone, personal/household create ekranının açık paylaşım seçimi, creator/Owner sınırı, audit/revision alanları, finans kategorileri.

İş paketleri:

1. **6B-01 ADR ve sözleşme:** FinanceSpace + Expense/Category/Budget/Income, decimal string DTO, OccurredOn DateOnly, half-open dönem, void/refund ve idempotency kararları. Hane Owner'ı kişisel alanın yetkilisi değildir.
2. **6B-02 Domain/Application:** amount/currency/scale/limit, scope/category/refund aynı alan kontrolü; mevcut Household transaction/membership portlarıyla uyumlu use-case; altyapı referansı yok.
3. **6B-03 Persistence:** additive FinanceCore migration önerisi; filtered unique scope index, rowversion, composite tenant FK, `(SpaceId, CreatorId, ClientRequestId)` unique; ilk kullanımda idempotent alan/kategori açma. Eski hesaplara veri uyduran seed yok.
4. **6B-04 API:** household finans yolları ve `/api/me/finance`; JWT'den actor, resource authorization, machine error code, sayfalama, version/If-Match. Yeni personal path'in HTTPS/no-store kapsamı açıkça test edilir. Scope/user/actor spoof reddi.
5. **6B-05 Test/çıktı:** gerçek SQL amount/roundtrip/constraint/concurrency testleri, OpenAPI contract fixture, Threat Model v1 ve kaynak sahipliği cleanup manifesti.

**Çıkış:** syntetik iki üye + üçüncü yetkisiz kullanıcı + kişisel alanlarla CRUD/void/refund ve toplamların SQL kabulü. Yeni mobil form veya sekme bu fazda açılmaz. **6B tahmini: 2–3 hafta**, kararların hazır olduğu dört kişilik ekip varsayımıyla; takvim taahhüdü değil.

## 5. Phase 6C — Gerçek mobil finans ve ödeme planı

**Önkoşul:** 6B contract ve SQL kabulü; entegre mobil kullanım için G0 kapanmış olmalı. Gerçek kullanıcı finans verisinden önce aydınlatma/erişim kuralları karara bağlanmalı; geliştirmede sentetik veri kullanılır.

1. **6C-01 Backend tamamlayıcı:** RecurringExpense ve PaymentReminder; occurrence unique/idempotency; manuel “ödendi” → tek Expense atomik transaction. Worker varsa persistent lease/outbox ve bounded catch-up; process başlatılınca bütün geçmiş ayları körlemesine harcama olarak eklemez. Push/e-posta kapsam dışı.
2. **6C-02 API contract kabulü:** tarih/ay sonu ve reminder state machine; pause/resume sonrası hangi occurrence'ların üretileceği önizlemeli ve onaylı; mevcut TaskRules değişmez.
3. **6C-03 Mobil:** Finance scope seçimi; liste/detay/ekle/düzenle/void onayı, income, kategori, bütçe, repeat/upcoming. Kişisel/ortak etiketi her formda görünür; kişisel gelir aktif hane seçili diye ortak alana otomatik yazılmaz. RHF/Zod; localized parsing; exact para gösterimi; loading/error/empty.
4. **6C-04 Cache/yazma:** mevcut Axios/epoch/refresh; module-scope keys; aynı clientRequestId ile belirsiz retry; geç callback ve hesap/hane değişimi izolasyonu. Finans offline/outbox MVP yok: bağlantı hatasında kaydedilmiş gösterilmez.
5. **6C-05 Navigasyon:** beşli sekme düzeni yalnız küçük bağımsız route değişikliğiyle: Bugün, Alışveriş, Görevler, Finans, Diğer. Mevcut Settings/Hane/davet ve public legal adresleri uyumluluk testleriyle korunur. Provider/guard key veya redirect effect değişmez.

**Çıkış:** iki fiziksel Android'de aynı scope/iki farklı personal scope, logout/refresh/network/back ve form draft kabulü; yeni auth bağımlılığı yok. Hane üyesi çıkarılınca finans 403/404 oturumu kapatmamalı. **Tahmin: 2–3 hafta.**

## 6. Phase 6D — Analytics ve grafik dashboard

1. **Backend önce:** summary/category/budget/trend/upcoming read port + SQL aggregation. Expense tabanında tekil sayım; date/currency/meta contract. Bütçe, gelir ve net gider ayrı anlamlar taşır. Migration ilk etapta yalnız gerekli indeksler; ölçüm gerekçesi olmadan warehouse/materialized tablo yok.
2. **Altın veri seti:** aynı tutarlı iki ayrı Expense, refund, void/draft, ay/gün sınırı, aynı Expense'e çok attachment/VehicleCost, sıfır bütçe ve negatif net kategori. SQL sonuçları bağımsız beklenen decimal hesapla eşleştirilir. Negatif net kategori pie'a zorlanmaz; bar/ayrı refund görünümü, toplam sıfırda yüzde “tanımsız” veya uygun boş durum.
3. **Chart spike:** mevcut kaynak manifestleriyle Chart Kit ilk aday, Gifted alternatif; npm yayımlı exact sürüm ve SDK 58 peer matrisi bu fazda yeniden doğrulanır. Victory'nin incelenen Skia uyumsuzluğu giderilmeden seçilmez; SDK yükseltmesi otomatik çözüm değildir. Paketler ancak onaylı spike kapsamında SDK resolver ile kurulur.
4. **Mobil:** Finance grafik ekranı; exact tablo/metin alternatifi; 12–36 nokta/az kategori, iki tema, reduced motion, renk dışı legend, TalkBack/200% yazı. “Bugün” kartları bağımsız query/hata sınırındadır; chart hatası login/dashboard'un tamamını bloklamaz.
5. **Ölçüm:** sentetik 100 bin Expense/scope, soğuk/sıcak rapor P95 hedef <1 sn; SQL plan/IO ve cihaz render/bellek/bundle farkı kaydedilir. Bunlar henüz ölçülmüş sonuç değildir; sonuç geçmezse index/bucket veya basit SVG fallback uygulanır.

**Çıkış:** summary = bucket toplamı; grid/tooltip exact tutar; farklı timezone/currency tek yanlış toplam yaratmıyor. **Tahmin: 1.5–2.5 hafta.**

## 7. Phase 6E — Private medya altyapısı

**Önkoşul:** sağlayıcı/bölge/veri işleyen ve transfer kararı; dosya politikası, kota ve scanner seçimi. Teknik sağlayıcı seçimi hukuk onayının yerine geçmez. Hedef kaynak yetki sözleşmeleri hazır olmalı.

1. **6E-01 Domain/state machine:** Attachment, tipli target FK'leri, quota reservation; UploadPending/Quarantined/Processing/Ready/Rejected/DeletePending/Purged geçişleri. Ready öncesi indirme yok.
2. **6E-02 Infrastructure:** tek private storage adapter; staging ve clean ayrımı; scanner/decoder fail closed; thumbnail/EXIF temizliği; outbox/lease/orphan reconciliation. SQL commit ve blob write arasında çöküş/retry matrisi test edilir.
3. **6E-03 API:** authorize reservation → bounded upload → finalize/bind → authorized metadata/thumbnail/content → delete. Mevcut global 16 KiB limit sadece upload için dar override ile ele alınır; auth endpoint limiti büyütülmez. Binary log ve tokenlı public URL yok. Download sonrası üyelik değişimi her yeni istekte kontrol edilir.
4. **6E-04 Mobil:** profil/hane görseli, Expense fiş/PDF, belge durumu; SDK 58 uyumlu ImagePicker/DocumentPicker adayları, özel kamera gerekirse ayrıca Camera. Permission deny/cancel, büyük/bozuk dosya, yüklemede logout/üyelik iptali, app restart ve pending durumları. İlk sürümde diskte kalıcı upload kuyruğu yoktur.
5. **6E-05 Kabul:** gerçek scanner/storage test ortamı ve emülatör testleri ayrılır. Üretim verisi olmadan signed URL, bypass upload, MIME spoof, EXIF, decompression bomb ve aktif PDF testleri; gerçek servis doğrulanmadıysa “NOT TESTED”.

**Çıkış:** hiçbir private dosya anonim/public URL ile okunamıyor; profiler orijinali ve hane avatar türevi ayrılmış; purge orijinal/türev/version'ları kapsıyor ve başarısızlık alarm veriyor. **Tahmin: 3–4 hafta; sağlayıcı/hukuk bekleme süresi hariç.**

## 8. Phase 6F — Araçlar ve canonical maliyet

1. **Backend model:** Vehicle/FuelEntry/Maintenance/Document/Reminder + VehicleCost unique ExpenseId. Aynı Space/Vehicle kontrolü; tipli FK ve XOR source check; arşivleme/rowversion. Maliyet bilinmeyen event raporda sıfır gider diye sunulmaz.
2. **Use-case:** olay + Expense + maliyet bağlantısını tek transaction'da kaydet; aynı request tekrarında tek işlem. Fuel/servis Amount alanı ikinci kaynak olarak tutulmaz. Ortak hane toplamı ve araç toplamı aynı Expense'e referans verir.
3. **Analitik:** dolu-depo segmentleri, aradaki kısmi dolumlar, missing kayıt/gap, odometer reseti ve km/L doğrulaması. Araç maliyet raporunun alt toplamı finans genel toplamına **eklenmez**, onun alt kümesidir.
4. **Mobil:** Diğer → Araçlar → detay/yakıt/bakım/belgeler/yaklaşanlar; form ve medya izinleri; kişisel/hane araç etiketi. Plaka fotoğrafı/servis belgesi, avatar gibi paylaşılmaz.
5. **Kabul:** iki hesaplı rol/kişisel alan izolasyonu; tek işlem çift tap; belge erişimi kaldırma, expiring belge ve km eşiği. Kullanım verisi yokken yapay tüketim rakamı yok.

**Çıkış:** örneğin tek yakıt Expense'i finans, araç ve dashboard'da görünür, genel giderde **bir kez** sayılır. **Tahmin: 2–3 hafta.**

## 9. Phase 6G — Altı yeni dil, RTL, gizlilik operasyonu ve release kabulü

Bu faz birbirini gizlemeyen alt teslimatlara ayrılır; dil paketi hazır diye bütün faz PASS sayılmaz.

- **6G-L1:** DE/FR catalog + ana dil incelemesi, sonra ES/IT/PT; key/plural/error/date/number/currency ve uzun metin/a11y testleri. Bölgesel fallback ve eski dil koduyla tercihi geri yükleme. Yeni dil auth token servisine veya kullanıcı e-postasına bağlanmaz.
- **6G-L2:** AR/RTL native config ve development build; logical start/end, karma LTR metinler, back/swipe/chart, OS picker dili. Yön geçişi için açık, ertelenebilir restart UX; form/davet bağlamını kaybetme ve logout yok. Sadece metin çevrilip AR yayımlanmaz.
- **6G-P1:** export job ve güvenli download; kişisel/ortak veri ayrımı ve re-authorization. Kullanıcı silme/son Owner devri, ortak geçmişte hak değerlendirmesi, dosya/thumbnail/version purge, backup restore sonrası suppression manifesti. Phase 6B'de tasarlanan FK/retention kararları uygulanır; gerçek saklama süreleri hukuk onayıyla belirlenir.
- **6G-P2:** gerçek amaç/sağlayıcı/ülke ve iletişimle sekiz dilde hukuki metinlerin kapsamı; uzman incelemesi olmayan pazarı açmama. Privacy notice ile rızayı ayırma; bağımsız opsiyonel işlem varsa ayrı tercih. Draft metni onaylı diye işaretleme yok.
- **6G-R:** iki cihaz/release build kabulü, güvenlik/dep seçimi, SMTP/TLS/en az yetki SQL, restore/purge drill, alarm/kota ve rollback provası. SMTP gerçek test e-postaları kontrollü yapılır; bağlantı kuruldu diye teslimat başarı sayılmaz.

**Çıkış:** G0–G4 kapıları kanıtla kapanmış; açık kritik/yüksek riskler ve moderate bağlamları yazılı değerlendirilmiş; mağaza/release için gerçek native test sonucu. Hukuk/tedarikçi bekleme dahil edilmeden **tahmin: 3–5 hafta**. Uzman çeviri ve hukuki onay dört kişilik geliştirme ekibinin kendi kendine verebileceği onay değildir.

## 10. Migration planı ve veri güvenliği

| Faz | İsim önerisi — henüz dosya yok | Plan / veri geçişi |
| --- | --- | --- |
| 6B | `FinanceCore` | Yeni scope, category, expense, income, budget/revision; mevcut User/Household'a FK; uygulama ilk kullanımda alan açar; eski satırları değiştirmez |
| 6C | `FinanceSchedules` | RecurringExpense, PaymentReminder, occurrence unique; gerekirse worker outbox; otomatik geçmiş gider seed yok |
| 6D | `FinanceReportIndexes` | Yalnız ölçülen query planına göre indeks; persistent projection gerekirse ayrı ADR/migration |
| 6E | `PrivateMedia` | Attachment, tipli binding, quota/upload/outbox/deletion; mevcut avatar/metin verileriyle sahte blob backfill yok |
| 6F | `VehicleManagement` | Vehicle/event/document/reminder/cost link; medya target FK'lerinin additive genişlemesi |
| 6G | `PrivacyLifecycle` (gerekirse) | Export/deletion/retention/hold metadata; mevcut User FK Restrict kaldırılmadan açık tasfiye/anonimleştirme kararı |

Ortak uygulama sırası:

1. Repo/baseline hash ve mevcut migration geçmişini doğrula; eski migration/snapshot geçmişi elle düzenlenmez. SQL review'da veri kaybı, cascade, nullability, lock süresi ve indeks maliyeti kontrol edilir.
2. Önce izole CI SQL instance'ında **Evora** DB + sentetik kayıtlar üzerinde empty upgrade ve önceki dört migration'dan upgrade test edilir. Port/DB guard'larını test kolaylığı için gevşetme; yerelde mevcut port doluysa başka projeyi durdurma. Başka DB/PayAhead hedefi yasak.
3. Yalnız EVORA geliştirme DB'sine uygulamadan önce gerçek hedef/server/DB_NAME/migration listesi ve backup/restore kanıtı; secret yazdırmadan mevcut hedef korumalı araç. Startup otomatik migration/EnsureCreated eklenmez.
4. Expand → API → mobile sırası. Yeni nullable referans gerekirse önce nullable ekle, doğrulanan backfill sonra constraint; bu planın MVP'sinde eski finans kaydı bulunmadığından sahte veriyle NOT NULL doldurma yok.
5. Rollback ilk tercihi feature flag kapatma ve eski binary ile additive şemada çalışmadır. Finans/dosya verisi oluşmuşken `Down` ile tabloları silme yok; düzeltici forward migration veya doğrulanmış restore runbook'u. Blob purge, migration rollback'inin parçası olarak körlemesine yapılmaz.
6. Model/snapshot tutarlılığı, pending migration 0, tüm legacy regresyonlar ve yalnız oluşturulan test kayıtlarının cleanup'ı raporlanır. Migration uygulanması veri doğruluğu/restore testi yerine geçmez.

## 11. Dört kişilik ekip için önerilen iş dağılımı

Bu bir ekip planıdır; bu çalışma sırasında paralel ajan veya yeni ekip kaynağı oluşturulmadı.

| Rol | Birincil sorumluluk | Bağımsız inceleme / kritik sınır |
| --- | --- | --- |
| A — Principal/backend | Scope/yetki ADR, finance use-case/API, public contract ve auth sınırları | B'nin migration/storage/security PR'larını inceler; auth çekirdeğine dokunulan işi ayrı kabul kapısına taşır |
| B — Backend/data/infra | EF/SQL, aggregation, recurrence/outbox, media adapter/scanner, maliyet ölçümü | A'nın authorization/concurrency işlemlerine ikinci göz; başka projelerin infra'sına müdahale etmez |
| C — Senior mobile/UX/i18n | TR/EN finans, route eklemesi, chart spike, medya ve locale/RTL UX | A API kontratını, D cihaz/restore/remount sonuçlarını inceler; provider değişimi varsayılan çözüm değildir |
| D — QA/DevOps | Contract/SQL E2E, güvenli fixture cleanup, CI ölçümü, iki cihaz test kayıtları, release/restore matrisi | Risk/migration kabul kanıtını toplar; auth ve ürün regresyonlarını her fazda raporlar; başarısızlığı skip etmez |

Legal reviewer, ana dil çeviri incelemesi ve gerektiğinde güvenlik uzmanı dış bağımlılıktır; bu dört rol hukuki onay rolünü üstlenmez. A/B backend hazırlar, C mock contract fixture ile yalnız UI geliştirir, D erken negatif senaryoları yazar; gerçek entegrasyon API kabulünden sonra açılır. Mock ürün verisi gerçek kayıt gibi gösterilmez.

Kritik yol kaba olarak **14–21 hafta**; %20–30 teknik belirsizlik payıyla **17–27 hafta** rezerv düşünülebilir. Bu bir teslim tarihi değildir; gerçek velocity, izinler, iki cihaz, storage/scanner, çeviri ve hukuk beklemesi tahmini değiştirebilir. Media altyapı araştırması/çeviri hazırlığı paralel yürüyebilir; veri-yetki kapıları atlanmaz.

## 12. Zorunlu test matrisi

| Katman / konu | En az test edilecek sınırlar | Kanıt türü |
| --- | --- | --- |
| Auth/P0, **her faz** | restore timeout, single-flight, refresh sırasında logout, eski cevap/yeni hesap, login form draft/loading, protected route/back/deep-link | Mevcut auth suite önce ve sonra; yeni regresyonlar; gerçek Android restore ayrıca |
| Household/shopping/task, **her faz** | Owner/Member, invite, çıkarılma, multi-household, aynı kayıtta concurrency, idempotent retry, UTC/ay sonu, cache izolasyonu | Tüm mevcut mobil/backend suite'leri; SQL kabulü ve iki cihaz gate'i |
| Finance para | 0/negatif/limit/scale, TRY/EUR ve farklı minor-unit, `0.1+0.2`, büyük SUM, aynı tutarlı iki kayıt, JSON locale parsing | Pure unit + gerçek SQL decimal roundtrip ve exact expected toplam; EF InMemory yeterli değil |
| Finance tarih | Ay/yıl sonu, leap day, UTC audit ile DateOnly farkı, timezone değişimi, [from,to) ve DST, repeat clamp/pause/catch-up | Unit + SQL/report + iki cihaz farklı locale/timezone |
| Finance erişim | A Owner, B Member, C non-member; personal A/B, başka hane; IDOR ve actor/scope spoof; permission sonrası liste/count/export/attachment | Doğrudan API negatif istekleri; yetkisiz veri/metadata/toplam sızıntısı yok |
| Yazma | İki create aynı request, aynı ID farklı body 409, eski rowversion/If-Match, iki eşzamanlı refund/paid/void | Gerçek SQL paralel transaction; tek canonical kayıt, toplam/audit atomik |
| Analytics | Alt toplam eşitliği, negatif net/refund, sıfır bütçe/bölme, attachment join çoğalması, category archive, farklı currency | Altın fixture + bağımsız beklenen hesap; SQL plan/performance sonuçları |
| Media | Anonim GET, MIME/extension spoof, EXIF/GPS, büyük/pixel bomb, malware/active PDF, quota race, scanner down, object key overwrite, failed finalize | Sentetik güvenlik fixture; gerçek provider/scanner kabulü ayrı işaretlenir |
| Revocation/purge | Upload sırasında çıkarma, Ready/thumbnail/download/export'ta üyelik iptali; orijinal/thumb/version/backuplar; retry ve restore | API/SQL + storage integration + audit/purge manifesti; geçmiş indirilen kopya için garanti yok |
| Vehicle | Full-to-full, kısmi/eksik dolum, sıra/km reseti, litre/ücret bilinmiyor, duplicate expense link, farklı scope | Unit + SQL cost/report + Android form/doküman kabulü |
| Locale/RTL/a11y | Sekiz dil key/plural/error, uzun metin, para exactliği, preference timeout/restart, AR mixed LTR, TalkBack/büyük yazı/tema/native picker | Otomasyon + gerçek Android/native build + ana dil incelemesi; yalnız snapshot yeterli değil |

Her faz sonunda: TypeScript, lint, tam mobil testler, **auth suite iki kez**, backend Release build/test, gerçek SQL migration/integration, Doctor, Android Hermes. Native paket/config/route değiştiğinde ayrıca development/release build ve fiziksel cihaz kabulü. Finans/media testlerinin gerçek provider/DB kullandığı raporlanır; emülatör sonucu production entegrasyonu sayılmaz. CI'nin mevcut auth ve SQL işleri korunur; genişletme ayrı değişikliktir, bu aşamada workflow değişmedi.

Başarısız/çalıştırılamayan kontrol açık FAIL/NOT TESTED; komut exit kodu ve suite sayısı kaydedilir. `forceExit`, audit disable, geniş major upgrade veya mock servisi gerçek diye raporlama yok. Testler yalnız benzersiz kendi kayıtlarını cleanup manifestiyle siler; gerçek kullanıcı verisi toplu temizlenmez.

## 13. Risk kaydı ve son öneri

| ID | Açık risk | Çözüm / sahip / kapı |
| --- | --- | --- |
| R1 | P0 login geçmişi, son native auth kabulü ve iki cihaz eksik | C+D; G0, route/provider değişimi öncesi baseline ve her faz auth 99+ regresyon |
| R2 | Kaydedilmiş audit 21 moderate; glob/minimatch/terser araç zinciri ve kaynak haritası bağlamı | B+D; güncel audit + bağımlılık incelemesi; bastırma yok; önceki raporlar açık |
| R3 | Production SMTP yok | A+B; gerçek güvenli reset teslimi ve teslimat kanıtı; G4 production blokajı |
| R4 | Hukuki kimlik/iletişim, retention, transfer/provider onayı yok | Ürün sahibi + hukuk; veri akışı envanteri ve belge/locale incelemesi; G4 |
| R5 | Para double/yanlış scope/tarih/çoklu join ile hatalı toplam | A+B+D; G1/altın fixture ve gerçek SQL negatif testler |
| R6 | Private dosyada public/bearer URL, MIME/EXIF/scan veya silme hatası | B+D; G3, auth proxy/private storage, fail closed, purge/restore drill |
| R7 | Victory peer uyuşmazlığı / native paket ve RTL etkisi | C+D; SDK 58 spike, pin/lisans/audit, fiziksel test; SDK yükseltmesi scope dışı |
| R8 | SQL Developer edition ve development LAN HTTP üretime taşınması | B; üretim lisansı/SQL least privilege/TLS ve maliyet kararı; G4 |
| R9 | Git ağacı untracked, HEAD yok | Proje sahibi; izinsiz commit/push yok. Geliştirmeden önce gözden geçirilmiş geri dönüş/baseline yöntemi; bu çalışmada hash karşılaştırması |

Maliyet planı ve kapasite varsayımları mimari belgenin 11. bölümündedir; bütçe onayı/sağlayıcı satın alma yapılmadı. **Phase 6A tamamlandı; Phase 6B için koşullu izole geliştirme GO, entegre pilot/production için mevcut NO-GO korunur.** G1/G2 sağlanmadan migration/kod geliştirmesi başlatılmaz. G0'ın iki gerçek cihaz sonucu ve G4 operasyon/hukuk kapıları otomatik testlerle kapatılmış sayılamaz.
