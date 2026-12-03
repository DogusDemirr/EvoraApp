# Phase 6A — Smart Household Platform mimarisi

Tarih: **2 Aralık 2026**. Durum: **önerilen tasarım; uygulanmış özellik veya üretim onayı değildir**. Bu aşamada yalnız bu belge ve [Phase 6 yol haritası](PHASE_6_ROADMAP.md) oluşturuldu. Kod, paket/lock dosyası, migration, container, veri ve çalışan uygulama akışları değiştirilmedi; dış servis kaynağı oluşturulmadı.

## 1. Doğrulanan mevcut durum

Kaynak kod, `mobile/AGENTS.md`, Phase 2–5 raporları ve mevcut yerel test artifact'ları incelendi. `architecture.md` içindeki “henüz domain modeli yok / hiçbir ekran API isteği yapmaz” gibi Phase 0 paragrafları tarihsel notlardır; güncel gerçeklik olarak kullanılmadı. Git ağacı untracked; HEAD/commit yok. Kullanıcı dosyaları silinmedi, commit/push yapılmadı.

| Alan | Kaynakla doğrulanan durum |
| --- | --- |
| Backend | `net10.0`, SDK pin 10.0.404, EF Core/ASP.NET paketleri 10.0.15; mevcut Domain/Application/Infrastructure/API projeleri |
| Mobil | Expo 58.1.0, RN 0.88.1, React 19.3.0, TS 6.0.3; Expo Router 58.0.33, Query 5.108.0, Zustand 5.1.0 |
| Auth | `UserProfile(Id, Email, DisplayName)`; access token bellekte, refresh SecureStore'da; epoch/single-flight refresh, korumalı navigator, bounded restore |
| Hane | Household/Member/Invitation; Owner/Member; çoklu hane, hash davet, üyelik bazlı API kontrolleri |
| Shopping | Gerçek liste/ürün CRUD, rowversion; focus/lease kontrollü polling/backoff; SignalR yok |
| Tasks | Gerçek görev/atama/completion/history; idempotent create, concurrency; backend UTC recurrence ve ay sonu ankrajı |
| Veri | Tek EvoraDbContext; SQL Server 2022 CU28 Developer, yalnız loopback 14333; dört migration kaynakta mevcut |
| I18n | Tipli TR/EN catalog, ayrı cihaz dil tercihi, locale formatları; AR/RTL yok, config `supportsRTL:false` |
| Medya/finans/araç | Model, endpoint ve native picker/kamera paketi henüz yok; dosya depolama sağlayıcısı seçilmemiş |
| Hukuk | Ayrı, herkese açık TR/EN KVKK ve gizlilik taslakları; kimlik/iletişim/retention TODO; onaylı değil |

**Geçmiş doğrulama ile bu aşamanın kontrolü ayrıdır:**

| Kanıt | Son doğrulanmış sonuç | Phase 6A'da işlem |
| --- | --- | --- |
| Phase 5B raporu | 436/436 mobil, 222/222 backend, 99/99 auth, 13 LAN/SQL kontrolü | Rapor okundu; sayı tahmin edilmedi |
| Phase 5B.1 raporu + `.artifacts/phase-5b-1/mobile-final.log` | **490/490**, 37 suite, exit 0; 54 yeni vaka | Mevcut log incelendi; yeniden tüm-suite çalıştırılmadı |
| `backend.log` / `auth-after.log` | **222/222**, 0 skip; **99/99** auth | Mevcut loglar incelendi; SQL yazan testler çalıştırılmadı |
| Doctor / Hermes / Release build | **20/20**, `.hbc` export, 0 uyarı/0 hata | Önceki artifact'lar doğrulandı; APK/cihaz testi sayılmaz |
| SQL inspect / canlı kabul sonucu | Dört applied, pending 0; gerçek LAN/SQL **14/14** | Önceki inspect/result dosyası okundu; güncel canlı DB durumu yeniden sorgulanmadı |
| TypeScript / ESLint | Phase 6A'da ikisi de **exit 0** | Mevcut komutlar çalıştırıldı; paket yüklenmedi |
| İki fiziksel Android / native medya / RTL | **NOT TESTED** | Hiçbiri PASS'e çevrilmedi |

Phase 5B.1 kapanış düzeltmesi kaynakta mevcut: AppProviders sahiplik generation kontrolüyle cancellation sonrası unmount temizliği; test client'larının orphan GC timer temizliği. Yeni modüller bunu geri almamalı.

## 2. Genişleme yaklaşımı ve P0 sınırları

**Modüler monolith korunur.** Yeni servis/mikroservis, ikinci auth sistemi, ikinci ORM veya ayrı mobil QueryClient eklenmez. Domain `Finance`, `Vehicles`, `Media` klasörleri; Application use-case/portları; Infrastructure EF/store/object-storage uygulamaları; API endpoint/composition root kayıtları mevcut projelere eklenir. Domain dış framework'e bağımlı olmaz. Application → Domain; Infrastructure → Application; API → Application/Infrastructure yönü değişmez.

```mermaid
flowchart LR
  UI[Mobil ekranlar] --> HTTP[Mevcut Axios ve AuthSession]
  HTTP --> API[API ve kaynak yetkilendirmesi]
  API --> APP[Application use-case ve portlar]
  APP --> DOMAIN[Domain kuralları]
  SQL[Infrastructure SQL store] -. port uygulaması .-> APP
  OBJECT[Private object storage adaptörü] -. port uygulaması .-> APP
  SQL --> DB[(EVORA SQL)]
  OBJECT --> BLOBS[(Karantina ve temiz nesneler)]
```

**Değişiklik sınırı:**

- `auth/session.ts`, `storage.ts`, `storageDeadline.ts`, `system.ts`, `navigation.ts`, `AuthNavigator`, root ve AppProviders semantiği modül geliştirmesinin parçası olarak yeniden yazılmaz. Gerekli route eklemesi küçük, ayrı incelemeli değişikliktir; bir redirect effect zinciri eklenmez.
- Restore/login `/me` yoluna finans, araç, chart, belge veya dil kataloğu ağ yüklemesi bağlanmaz. Domain sorgusu hatası oturumu kapatmaz. Yalnız mevcut 401/refresh kararı auth state'i etkiler.
- Router/provider'a dil/hane/theme/feature-flag `key` verilmez. Dil değişimi logout veya root reset istemez. Form remount ve spinner kilidi regresyonları korunur.
- Yeni cache kökü: `[module, userId, sessionEpoch, scopeKind, scopeId, ...filters]`. Mevcut task/shopping anahtarları değiştirilmez. Kişisel ve ortak finans aynı anahtarı paylaşmaz; eski hane placeholder olarak gösterilmez. Para birimi/dönem içeren rapor filtreleri anahtara dahildir.
- Her GET AbortSignal tüketir; geç cevap ve write callback mevcut epoch/scope ile kontrol edilir. Üyelik iptali cache ve dosya erişimini geçersiz kılar; bu bir logout gerekçesi değildir. Finans için ilk sürümde focus/manual refresh yeterlidir; shopping polling servisi tüm modüllere yayılmaz.
- Mevcut Household transaction/app-lock sınırı üyelik ile işlem arasındaki yarışları korur. Yeni ortak yazmalar aynı hane üyelik kilidi disiplinine uyar; uzun dosya aktarımı boyunca hane kilidi tutulmaz.

ASP.NET kaynak yetkilendirmesi, kullanıcı oturumuna ek olarak yüklenen kaydın erişimini değerlendirir; yalnız `[Authorize]` veya UI'da buton gizleme yeterli değildir. Yeni handler/port tasarımı bunun üzerine kurulur. [Microsoft resource authorization](https://learn.microsoft.com/en-us/aspnet/core/security/authorization/resource-based?view=aspnetcore-10.0).

## 3. Finans domain modeli

### Scope ve erişim kararı

Yeni **FinanceSpace** ortak bir erişim/muhasebe alanıdır; mevcut Household'un yerine geçmez. `Kind=Household` için HouseholdId zorunlu/UserId null; `Kind=Personal` için UserId zorunlu/HouseholdId null. DB CHECK ve filtered unique index ile kişi/hane başına bir alan. Mevcut hesaplara sahte finans verisi backfill edilmez; alan ilk yetkili kullanımda idempotent açılır.

MVP'de alan başına tek ISO 4217 para birimi ve raporlama IANA timezone seçilir. Cihaz dili para birimini belirlemez. İlk posted hareketten sonra currency değişimi engellenir; ileride çoklu para birimi ayrı ADR/kur tablosu ister. Timezone değişimi audit edilir, tarih içeren mevcut mali kayıtları yeniden tarihlemez.

| İşlem | Kişisel alan | Ortak hane alanı |
| --- | --- | --- |
| Okuma, liste, rapor, export | Yalnız ilgili kullanıcı | Her mevcut üye; yalnız bu scope |
| Expense/Income ekleme | Sahibi | Mevcut üyeler |
| Kayıt düzenleme/void | Sahibi | Hâlen üye olan creator veya Owner; diğer Member 403 |
| Kategori/bütçe/tekrar yönetimi | Sahibi | Owner |
| Kişisel veriye Owner erişimi | **Yok** | Household Owner başka kullanıcının kişisel alanına erişemez |
| Ayrılma/çıkarılma | Kişisel alan korunur | Ortak kayıt, rapor, belge ve yeni download erişimi hemen reddedilir |

Özel kayıt ortak alanda `isPrivate` filtresiyle saklanmaz; ayrı Personal scope kullanılır. Liste/toplam/sayaç/thumbnail dahil tüm yüzeyler bu ayrımı uygular. Kişisel → ortak paylaşım MVP dışıdır; ileride açık onay ve audit gerektirir, sessiz kopyalama yapılmaz. Ortak alan kayıtları, oluşturan üye ayrılınca otomatik kişisel mülkiyete dönüşmez.

### Önerilen entity'ler — henüz oluşturulmadı

| Model | Temel alanlar ve ilişkiler | Bütünlük / yaşam döngüsü |
| --- | --- | --- |
| FinanceSpace | Id, Kind, UserId veya HouseholdId, CurrencyCode, ReportTimeZone, Version | Tek scope; Parent FK, rowversion; üyelik canlı kontrol |
| Expense | SpaceId, CategoryId, Amount, CurrencyCode, OccurredOn, Kind, RefundOfExpenseId?, Status, Description?, CreatedBy, zamanlar, Version, ClientRequestId | Tek gerçek harcama kaynağı; Purchase/Refund; Draft/Posted/Voided; currency/scope eşleşmesi |
| ExpenseCategory | SpaceId, sabit Code, kullanıcı adı veya translationKey, IsArchived | Fatura, market, kira, aidat, internet, ulaşım, yakıt, diğer; tarihli kaydı olan kategori silinmez |
| Budget | SpaceId, CategoryId? (genel bütçe), PeriodStart/EndExclusive, Amount, Currency, Version | Aylık MVP; aynı scope/kategori/dönem unique; genel ve kategori bütçeleri raporda üst üste toplanmaz |
| Income | SpaceId, Amount, Currency, ReceivedOn, SourceLabel?, Status, creator, Version, RequestId | Gelir ayrı toplamdır; bankaya bağlanmaz, harcama veya hesap bakiyesi sayılmaz |
| RecurringExpense | SpaceId, kategori/tutar taslağı, AnchorDate, frequency/interval, EndDate?, timezone, IsPaused, Version | **Şablon**, gerçek harcama değildir; görev recurrence kodunu değiştirmez |
| PaymentReminder | SpaceId, ScheduleId?, OccurrenceDate, DueOn, Status, SettledExpenseId? | Yaklaşan/overdue kayıt; ödeme doğrulanana kadar gider toplamı yok; push/e-posta garantisi yok |
| FinanceChange | EntityId/Type, SpaceId, actor, timestamp, action, alan değişimi/revision, request correlation | Append-only; API düzenlemez; finans ayrıntısı genel console loguna yazılmaz |
| Attachment | Güvenli ortak medya metadata'sı ve tipli kaynak bağlantısı | Ayrıntı bölüm 7; binary SQL'e veya Expense satırına gömülmez |

Tüm ilişkiler için kaynakların aynı SpaceId içinde olması application doğrulaması **ve mümkün olan composite FK/unique constraint** ile korunur. Kategoriler code üzerinden çevrilir; kullanıcının kategori adı çevrilmez. Category arşivi geçmiş tutarını “Diğer”e taşımaz.

### Finans doğruluk kuralları

1. **Para float/double değildir.** SQL/C# `decimal(19,4)` / decimal; Amount > 0 ve en fazla 999999999999.9999 iş limiti. ISO currency metadata'sının desteklenen minor-unit sayısı ayrıca doğrulanır; DB scale tek başına para hassasiyeti kuralı değildir. [EF precision/scale](https://learn.microsoft.com/en-us/ef/core/modeling/entity-properties#precision-and-scale).
2. JSON Amount ve toplamlar invariant **decimal string** olarak taşınır (`"1234.50"`); mobil TypeScript `number` ile parasal toplama yapmaz. Yerel virgül/nokta parsing ayrı doğrulanır, binlik ayıracı belirsiz giriş reddedilir. Chart için yalnız çizim koordinatı yaklaşık number olabilir; etiket/tablo/tooltip exact string kullanır.
3. Varsayılan muhasebe tarihi `OccurredOn: DateOnly`; kullanıcıya gösterilen işlem günüdür. Oluşturulma/düzenleme/audit anları UTC DateTimeOffset. Rapor aralığı **[fromDate, toDateExclusive)** bu mali tarihe uygulanır; kayıt cihaz timezone değiştirdi diye başka aya taşınmaz.
4. Posted Purchase pozitif katkı, Posted Refund negatif katkıdır; iade aynı scope/currency'deki asıl Expense'e bağlıdır ve creator/Owner yetkisi asıl kayıt üzerinde de doğrulanır. Net gider = purchase − refund. Gelir ayrı gösterilir. İadenin toplamı asıl tutarı aşamaz; eşzamanlı iadeler transaction/lock altında kontrol edilir. İadeli asıl gider silinmez; kontrollü void/reversal akışı gerekir.
5. Draft, Voided, PaymentReminder ve RecurringExpense toplam dışıdır. Alışveriş listesinin tamamlanması bir ödeme veya fiyat kanıtı değildir. Listeyi harcamaya dönüştürmek ancak ileride kullanıcının tutar/tarih/onayıyla yapılabilir; otomatik expense üretilmez.
6. Bir işlem bir **Expense.Id** üretir. Finans, araç kartı, belge ve Bugün bu kayda referans verir. Raporlar child join satırlarını toplamaz; `Expense` tabanından scope/status/date ile agregasyon, child filtreleri için `EXISTS` kullanır. `SUM(DISTINCT Amount)` çözüm değildir: iki ayrı aynı tutarlı harcama da sayılmalıdır.
7. Currency'ler kur olmadan toplanmaz. MVP farklı currency'yi 400 ile reddeder. Sonraki çoklu currency raporu ayrı gruplar verir; kur kaynağı, tarih, yön ve rounding versiyonu belirlenmeden tek “genel toplam” üretmez.
8. Create için `(SpaceId, ActorUserId, ClientRequestId)` unique + canonical fingerprint; aynı kimlik/gövde aynı kaydı verir, değişen gövde 409. Update/void rowversion/If-Match ile optimistic concurrency; eski sürüm otomatik yeniden yazılmaz. Fingerprint yerel biçimlendirmeye bağlı değildir.
9. Posted düzenleme MVP'de izinli fakat revision/audit olmadan olmaz; finansal alan değişimi ve audit aynı transaction'da yazılır. Silme soft void/tombstone'dur, listeden ve toplamdan çıkar; idempotency kimliği korunur. Fiziksel imha ayrı saklama politikasıdır; soft-delete “KVKK silindi” demek değildir.
10. Tekrar şablonu bir occurrence için en fazla bir Reminder üretir: unique `(ScheduleId, OccurrenceDate)`. Ödendi onayı tek Expense ve aynı transaction'da SettledExpenseId üretir. Worker retry'si ikinci gider oluşturmaz. Monthly anchor Ocak 31 → Şubat sonu → Mart 31; finans tarih kuralı mevcut **UTC task** recurrence'dan ayrıdır. Hatırlatma saatlerinde DST için açık doğrulama/önizleme gerekir.

Budget limitinin sıfır olması desteklenebilir; gider/gelir tutarı ise pozitif olmalıdır. Sıfır limitte yüzdeye bölme yapılmaz. SQL SUM daha geniş decimal hassasiyetinde hesaplanır; toplama sonucu tekrar `decimal(19,4)`e daraltılmaz. API decimal aralık taşması ve chart koordinat dönüşümü ayrı kontrol edilir; exact toplam yuvarlanmış grafik sayısından üretilmez.

### Modüller arası veri akışı

| Tetikleyici | Yetkili yazma / sonuç | Rapor etkisi |
| --- | --- | --- |
| Alışveriş ürünü tamamlandı | Mevcut ShoppingItem güncellenir | **Yok**, ödeme kanıtı değildir |
| Finans formu onaylandı | Expense + FinanceChange + idempotency aynı transaction | Posted ise tek Expense katkısı |
| RecurringExpense vadesi geldi | Tek PaymentReminder occurrence | Yaklaşan tahmin; gerçek gider toplamına girmez |
| Reminder “ödendi” onayı | Expense + SettledExpenseId aynı transaction | Tek gerçek gider; reminder ayrıca toplanmaz |
| Yakıt/servis kaydı ve ücret onayı | Vehicle event + Expense + VehicleCost aynı transaction | Finans ve araç raporu aynı Expense'i okur |
| Fiş/fotoğraf yükleme | Ayrı private karantina → tarama → Ready/bind | Sıfır ek tutar; attachment sayısı gideri çoğaltmaz |

Mobil yazma sonrası yalnız aynı user/epoch/scope query'leri invalidate edilir. Analytics yeni server sonucunu okur; istemci grafik ve liste tutarlarını kendi arasında ikinci kez toplamaz. Dosya hazır olmaması harcamanın gerçekliğini değiştirmez; tarama hatası ödeme veya yeni gider yaratmaz.

## 4. Analytics ve read API tasarımı

Önerilen yollar, şu anda kayıtlı endpoint değildir:

| Yüzey | Önerilen sözleşme |
| --- | --- |
| Ortak finans | `/api/households/{householdId}/finance/{expenses,incomes,categories,budgets,payment-reminders}` |
| Kişisel finans | `/api/me/finance/...` — userId body/query'den alınmaz |
| Özet | `GET .../reports/summary?fromDate=...&toDateExclusive=...` |
| Kategori / bütçe | `GET .../reports/categories`, `.../budget-comparison` |
| Trend / yaklaşan | `GET .../reports/monthly-trend`, `.../upcoming-payments` |
| Araç maliyeti | `GET .../reports/vehicle-costs?vehicleId=...` (Phase 6F) |

Yanıt meta'sı: scope, currency, effective date range, ReportTimeZone, dateBasis=`OccurredOn`, generatedAtUtc, reportVersion/asOf, decimal string totals ve exact tutarlı buckets. Bütçe cevabı limit/spent/remaining ayrı verir; gelir olmadığı için bütçe grafiği “bakiye” adını almaz. Veri yok ile tüm tutarlar sıfır farklı durumdur. Yaklaşan ödemeler vade bazlı projection'dır, gerçekleşen gidere eklenmez.

Application `IFinanceReports` portu, Infrastructure SQL GROUP BY/koşullu SUM ile çalışır; istemci tüm sayfaları çekerek toplam hesaplamaz. Yetki predicate'i agregasyondan **önce** uygulanır. İndeks adayları `(SpaceId, Status, OccurredOn, Id)` ve category/currency include'ları; vehicle filtresi maliyet linkinden gelir. İlk ölçüm hedefi: 100 bin sentetik Expense/scope, 12–24 ay, P95 rapor <1 saniye (ölçülmemiş hedef), en fazla 36 ay/endpoint ve bounded kategori grupları.

Aynı cevabın özet/bucket değerleri aynı veri snapshot'ından hesaplanır: mümkünse tek SQL statement; çok komut gerekiyorsa doğrulanmış snapshot transaction. Mevcut DB isolation seçeneği varsayılmaz; yalnız EVORA için ayrı deployment kararı gerekir. `NOLOCK` kullanılmaz. MVP'de dağıtık rapor cache'i yoktur; ileride cache anahtarı authorization/scope/currency/aralık/revision içerir, üyelik her istekte yeniden doğrulanır. Materialized projection gerekirse outbox, replay ve freshness watermark eklenir; stale toplam “güncel” gösterilmez.

## 5. Grafik kütüphanesi değerlendirmesi

2 Aralık 2026'da resmi repo manifestleri ve SDK 58 belgeleri incelendi. Aşağıdaki sürümler **incelenen kaynak manifest sürümleridir**; npm dist-tag, lock veya cihaz uyumluluğu onayı değildir. Hiçbiri kurulmadı. Bakım/performans sütunları mimari değerlendirmedir; benchmark sonucu değildir.

| Aday | SDK 58 / bağımlılık değerlendirmesi | Performans ve bakım maliyeti | Lisans / erişilebilirlik |
| --- | --- | --- | --- |
| React Native Chart Kit, manifest 7.0.2 | React >=19.1 <20, RN >=0.81 <1, SVG >=15.12.1 <16 aralıkları mevcut sürümlerle teorik eşleşiyor | MVP'nin 12–36 trend noktası/az kategori grafiği için ilk spike adayı; SVG render/label ölçümü gerekir. Eski chart-kit makaleleri yeni repo durumuna kanıt değildir | Manifest MIT; TalkBack, tablo ve label davranışı ayrıca test |
| Gifted Charts, manifest 1.4.81 | SVG + gifted-charts-core; opsiyonel gradient peer'leri; `*` peer aralığı SDK 58 garantisi değildir | Çok grafik tipi/özelleştirme; ilk aday başarısızsa alternatif. Ek API yüzeyi ve gradient paketi bakım yükü olabilir | Manifest MIT; otomatik a11y yeterli varsayılmaz |
| Victory Native, manifest 43.1.1 | Gesture/Reanimated/Worklets/Skia peer'leri; incelenen manifest `react-native-skia >=2.15.5` ister, Expo 58 belgesi `@shopify/react-native-skia 2.14.0` önerir: sürüm **ve paket adı** uyuşmazlığı çözülmeden uygun sayılmaz | Yoğun etkileşim için değerlendirilebilir; mevcut MVP için daha büyük native/konfigürasyon maliyeti. SDK major yükseltmesi gerekçe yapılamaz | Manifest MIT; canvas içeriği için semantik alternatif gerekir |
| Basit SVG bileşeni | SDK 58 SVG 15.16.0; tek bar/trend için az native yüzey | Az dependency, fakat eksen/tooltip/RTL/a11y bakımı ekipte; hazır kütüphaneler geçmezse dar fallback | Kendi kodu + SVG ve transitif lisans incelemesi |

Kaynaklar: [Chart Kit manifesti](https://raw.githubusercontent.com/chart-kit/react-native-chart-kit/master/package.json), [Gifted manifesti](https://raw.githubusercontent.com/Abhinandan-Kushwaha/react-native-gifted-charts/master/package.json), [Victory manifesti](https://raw.githubusercontent.com/FormidableLabs/victory-native-xl/main/lib/package.json), [Expo 58 SVG](https://docs.expo.dev/versions/v58.0.0/sdk/svg/), [Expo 58 Skia](https://docs.expo.dev/versions/v58.0.0/sdk/skia/).

**Karar:** Phase 6D'de Chart Kit ile izole spike; peer/registry sürümü, release/issue sağlığı, tüm transitif lisanslar ve audit yeniden doğrulanınca pin seçimi. Faz 6A bir paket seçimini üretim için onaylamaz. Gereksiz animasyon yok; düşük cihazda açılış/render/pan, Hermes bundle farkı, bellek, 200% metin ve reduced motion ölçülür. Her grafikte aynı API'den exact tablo, kısa metin özeti, boş/hata/loading ve renkten bağımsız legend bulunur. Yalnız canvas/SVG çizgileri TalkBack için yeterli değildir. Eksen sırası RTL'de bilinçli tasarlanır.

## 6. Araç yönetimi

| Model | Önerilen kapsam |
| --- | --- |
| Vehicle | Id, SpaceId, görünen ad, plaka? (hassas/opsiyonel), yakıt türü, odometer unit, creator, archived, Version |
| FuelEntry | VehicleId/SpaceId, FilledOn, OdometerKm, Litres decimal(12,3), IsFullTank, segment/gap bilgisi, Version; maliyet ilişki üzerinden |
| VehicleMaintenance | Araç, tarih, km?, servis türü/not, Version; maliyet olmasa da kayıt olabilir |
| VehicleDocument | Araç, belge türü (sigorta/muayene/servis), IssueOn?/ExpiresOn?, AttachmentId; belge tutarı gider değildir |
| VehicleReminder | Araç, DueOn? veya odometer threshold, kaynak belge/bakım, status; MVP yalnız uygulama içi yaklaşanlar |
| VehicleCost | ExpenseId **unique**, VehicleId, FuelEntryId? veya MaintenanceId?; CHECK tam bir event, composite FK aynı scope/araç |

Araç bir Personal veya Household FinanceSpace'e aittir. Kişisel araca hane Owner'ı erişemez; ortak araçta mevcut üyeler okur, creator/Owner yönetir; üyeler kendi yakıt/bakım kaydını ekleyebilir, değişiklik creator/Owner kuralına uyar. Araç sahibi etiketi mevcut User FK'si olabilir fakat erişim kararı bu serbest etiketten alınmaz. Araç/hane sahipliği devri kapsam değişimi değildir; kişisel ↔ ortak devir MVP dışıdır.

Yakıt/servis tutarı yalnız **Expense**'te saklanır. FuelEntry ve Maintenance içinde ikinci authoritative Amount yoktur; API gerekiyorsa canonical tutarı projection olarak döndürür. VehicleCost aynı Expense'in hem yakıt hem servis olarak iki kez bağlanmasını önler. Ücret bilinmiyorsa olay kaydı yapılabilir fakat maliyet oluşturulmaz; tek karma faturanın maliyet dağılımı MVP dışıdır. Araç + Expense + CostLink yazımı aynı SQL transaction'ında idempotent olmalıdır. Attachment çokluğu toplamı artırmaz.

Araç iadesi ayrı bir Refund Expense'tir: araç maliyet filtresi doğrudan VehicleCost bağlantısı **veya** RefundOfExpenseId'nin asıl maliyet bağlantısı üzerinden ilgili aracı bulur. Böylece refund'u unutmaz, aynı iade için ikinci bağımsız yakıt/servis maliyeti yaratmaz. İade kendi mali tarihinde negatif katkı verir; asıl harcamanın geçmiş ayı sessizce değiştirilmez. İlgili araç/Expense scope'u aynı olmalıdır.

Tüketim ancak güvenilir **dolu depo → dolu depo** segmentinde hesaplanır: bitiş km − başlangıç km > 0; başlangıç dolumunun litresi hariç, aradaki kısmi dolumlar ve bitiş dolumu dahil litre / km ×100. Eksik dolum, sayaç reseti/değişimi, yanlış sıra veya birim belirsizliğinde “yeterli veri yok”; sıfır tüketim gösterilmez. km/mi ve L/gal dönüşümü açık birimle yapılır; MVP km/L. Yakıt fiyatı toplam / litre olabilir, tüketim için tek fiş yeterli değildir. Sigorta/muayene süresi dolma tarihi bilgi kaydıdır; resmi doğrulama veya ödeme entegrasyonu yoktur.

## 7. Ortak medya / attachment stratejisi

### Sağlayıcı ve veri sınırı

**Private object storage + SQL metadata** önerilir. Teknik ilk aday .NET ekosistemi için Azure Blob; S3 veya R2, bölge/tedarikçi sözleşmesi/transfer/maliyet kararına göre alternatif. Sağlayıcı ve ülke henüz seçilmedi; “yerel veri” veya KVKK uyumu varsayılmaz. `IPrivateObjectStore`, `IMediaScanner`, `IAttachmentAuthorization` portları uygulamayı sağlayıcıdan ayırır; tek adapter MVP için yeterlidir.

| Seçenek | Değerlendirme |
| --- | --- |
| Azure Blob | Managed identity/user-delegation SAS imkânı; .NET uyumu; bölge, işlem ve internet çıkış maliyeti doğrulanmalı |
| S3 | IAM ve presigned operasyonlar; region/transfer ve GET/PUT/egress maliyetleri doğrulanmalı |
| R2 | S3 uyumlu presigned erişim, farklı egress fiyat yapısı; residency/alt işleyenler ve .NET adapter özellikleri ayrıca incelenmeli |

[Azure sınırlı SAS](https://learn.microsoft.com/en-us/azure/storage/blobs/storage-blob-user-delegation-sas-create-dotnet), [S3 presigned davranışı](https://docs.aws.amazon.com/AmazonS3/latest/userguide/using-presigned-url.html), [R2 presigned](https://developers.cloudflare.com/r2/api/s3/presigned-urls/). İmzalı URL bearer yetkisidir; kısa ömür bile anlık üyelik iptali garantisi vermez ve tek kullanımlık olduğu varsayılamaz. Bu nedenle hassas belge okumada MVP tercihi **her istekte auth/resource kontrolü yapan API streaming proxy**; public URL/public bucket/CDN yok. Depolama anahtarı veya SAS istemci config'ine girmez.

Attachment metadata: Id, uploader, Personal/Household scope, rastgele object key, doğrulanmış MIME/size/digest, status, createdAtUtc, retention/deletion state, thumbnail key, rowversion. Hedef bağlantısı tipli FK'lerle tasarlanır (profil, hane, Expense, Vehicle/Document); “resourceType + serbest GUID” tek başına bütünlük sayılmaz. Bir blobun tek authoritative sahibi vardır; aynı masrafın farklı ekranlarda görünmesi yeni attachment oluşturmaz. Vehicle bağlantıları ilgili fazda additive FK migration'ı ile eklenir.

### Yükleme ve okuma akışı

1. Kullanıcı hedef kaynağa yazmaya yetkili mi ve kota uygun mu kontrol edilir; server upload ID/object key üretir. Hedef henüz oluşturulmadıysa yalnız uploader'a ait unbound staging kaydı, kısa TTL ile tutulur; ortak görünmez.
2. MVP upload API üzerinden **bounded streaming** ile özel karantina nesnesine yapılır; Base64 JSON veya tüm dosyayı RAM'e alma yok. Sonradan direct upload seçilirse byte/kota kontrolünün sağlayıcıda gerçekten enforce edildiği kanıtlanır; client Content-Length/Content-Type güvenilir değildir.
3. Gerçek magic bytes/decode/MIME, byte sayısı/digest, görüntü pixel limiti, PDF güvenliği ve malware kontrolü yapılır. JPEG/PNG decode/re-encode ile EXIF/GPS kaldırılır; istemcide EXIF istememek sunucu temizliğinin yerine geçmez. Scanner/decoder unavailable ise **fail closed**, dosya Pending kalır ve okunamaz.
4. Temiz türev + thumbnail ayrı private key'e yazılır; DB state Ready olur. Hedefe bind sırasında yetki ve scope yeniden doğrulanır. Yükleme sırasında çıkarılan üye dosyayı paylaşamaz. Bir işlemde SQL + object storage atomik değildir: outbox/lease, idempotent worker, retry ve orphan cleanup gerekir.
5. GET metadata/thumbnail/content ayrı ayrı resource authorization uygular. `no-store`, güvenli Content-Disposition ve `nosniff`; download/audit logunda signed URL, dosya adı/içeriği veya token yok. Sayfalı belge listesi dosya içeriğini önceden indirmez.
6. Silme hemen erişimi kapatır; outbox ana nesne + thumbnail + eski sürümleri idempotent siler. DB kaydı DeletePending → Purged; başarısız silme alarmı ve retry. Backup kopyası retention politikasına tabidir. Üyelikten çıkınca yeni okuma engellenir; daha önce indirilmiş kopya/ekran görüntüsü uzaktan geri alınamaz.

Önerilen ilk limitler **ürün kararı, uygulanmış ayar değil**: fotoğraf 5 MiB/20 MP; PDF 10 MiB/20 sayfa; JPEG/PNG/PDF allowlist; SVG/HTML/arşiv/video/şifreli veya aktif içerikli PDF reddi. Hane toplam 250 MiB, kişisel 50 MiB pilot kota; staging ve türevler kotaya dahil, aşım 413/429/ürün hatasıyla anlaşılır döner. Yeni dosya taranırken mevcut temiz resim korunur. Kotalar kullanıcı başına eşzamanlı upload limiti ve backend scanner bellek/CPU/time limitleriyle birlikte test edilir. Ham EXIF'li fotoğraf temizlenince kalıcı tutulmaz; hata karantinası için kısa TTL ayrı politikadır.

**Mevcut kod kısıtı:** API Kestrel global body limiti **16 KiB**. Medya için bunu tüm endpoint'lerde yükseltmek yasaktır. İleride yalnız upload endpoint'ine streaming öncesi metadata/feature üzerinden dar override ve proxy limiti gerekir; auth/normal JSON limitleri korunur. Ayrıca mevcut TLS/no-store middleware'i `/api/auth`, `/api/dev/auth`, `/api/households` path'lerine bağlıdır. Yeni `/api/me/finance`, medya ve export yolları otomatik kapsanmaz; HTTPS/auth/cache kontrolleri açıkça eklenip negatif test edilmelidir. [ASP.NET upload güvenliği](https://learn.microsoft.com/en-us/aspnet/core/mvc/models/file-uploads?view=aspnetcore-10.0).

### Mobil seçim ve yetki politikaları

SDK 58 resmi önerileri: [ImagePicker ~58.0.10](https://docs.expo.dev/versions/v58.0.0/sdk/imagepicker/), [Camera ~58.0.14](https://docs.expo.dev/versions/v58.0.0/sdk/camera/), [DocumentPicker ~58.0.5](https://docs.expo.dev/versions/v58.0.0/sdk/document-picker/). Üçü de belgede Expo Go kapsamındadır; **bu projede kurulmadı**. MVP'de sistem fotoğraf seçimi/tek fotoğraf çekimi için ImagePicker yeterli aday; özel kamera önizlemesi gerekmedikçe Camera eklenmez. Mikrofon/video izni istenmez; ImagePicker'ın varsayılan Android ses izni config'te kapatılmalıdır. Permission deny/cancel normal akıştır; logout olmaz. Eski development build/config plugin değişiminde yeniden native build ve gerçek cihaz testi gerekir.

Profil orijinali yalnız sahibine; ortak hane üyelerine gösterilecek avatar için yalnız sanitize edilmiş küçük türev ve ayrıca üyelik yetkisi. Hane resmi üyelerce okunur/Owner tarafından değiştirilir. Fiş/fatura Expense scope'unu, servis belgesi/araç fotoğrafı Vehicle scope'unu miras alır. Profil görseli ile ortak fatura aynı paylaşım politikası kullanmaz. Cihaz geçici dosyaları/logout cache temizliği tasarlanır; kullanıcı fotoğraf kütüphanesindeki orijinal silinmez.

## 8. Dil, locale ve RTL genişlemesi

Sıra: mevcut TR/EN korunur → DE/FR → ES/IT/PT → **ayrı kabul kapısıyla AR**. Sekiz dilin tamamı plan kapsamındadır; otomatik çeviri çıktılarını onaylı kabul etmeyiz. PT varsayılanı için pt-PT, bölgesel pt-BR ihtiyacı ürün kararıdır; currency ikisinden de türetilmez. Desteklenen cihaz locale listesinin ilk eşleşmesi, açık cihaz tercihi ve TR fallback sırası tasarlanır. Bölgesel tag → base language → TR fallback; yayınlanan dilde eksik anahtar varsa build/review başarısız olmalı, fallback yarım çeviriyi gizlememeli.

`Locale` union, catalog resolver, `supportedLocale` ve bugün yalnız TR/EN seçen `localeTag` birlikte genişletilmeli. `extra.ts` ters metin eşlemesi geçiş adaptörüdür; yeni modüller stable error code + message key kullanmalı. Çoklu dilde çoğul/sayı/currency ve cümle sırası için tipli key-param/ICU benzeri bir katman değerlendirilmeli; native paket zorunlu değildir. Uygulama verileri çevrilmez. Para için exact decimal/ISO code ayrı tutulur; tarih/ay/gün/24h ve Arap rakamı tercihi format katmanında, ASCII decimal API sözleşmesi sabittir.

RTL yalnız metin çevirisi değildir: `start/end`, logical padding, ikon yönü, swipe/back, tab sırası, karma Arapça–plaka–IBAN/e-posta LTR izolasyonu, chart eksen/legend ve TalkBack okuma sırası test edilir. Plaka/para metni ters çevrilmez. Güncel native config `supportsRTL:false`; AR görünür yapılmadan config/native build ve native locale testleri gerekir. [Expo Localization](https://docs.expo.dev/versions/v58.0.0/sdk/localization/) ve [RN I18nManager](https://reactnative.dev/docs/i18nmanager) doğrultusunda `forceRTL` normal dil değişim handler'ına eklenmez: native yön değişimi sonraki açılış gerektirebilir. LTR dil değişimi canlı kalır; AR yön geçişi için kullanıcıya ertelenebilir, açık restart önerisi ve taslak koruması sunulur; zorunlu logout/root-remount yapılmaz. “AR anında her native dialog'u çevirir” sözü verilmez.

Her yeni locale key parity, plural/format, uzun çeviri, iki tema, büyük yazı ve ana dili konuşan incelemeden geçer. Hukuki çeviri ayrı uzman onayı ve documentVersion/locale/reviewStatus taşır. İncelenmemiş dilde onaylı hukuki içerik varmış gibi gösterilmez; ilgili pazarda onboarding/release açılmaz.

## 9. Gizlilik, export, silme ve açık riskler

Mevcut KVKK/gizlilik taslakları yalnız mevcut veri akışını anlatır; Phase 6 tasarımları kodlanmadan mevcut kullanıcı metnine olmuş gibi eklenmez. Finans → tutar/gelir; araç → plaka/km/doküman; medya → fotoğraf/fiş, olası üçüncü kişi/EXIF verisi; scanner/storage/export → yeni işleyen ve aktarım faaliyetleri getirir. Kategori bazında amaç, hukuki sebep, alıcı, ülke, erişim, saklama ve silme sahibi tekrar envanterlenmelidir. Genel zorunlu rıza kutusu kullanılmaz; gerekli bağımsız opsiyonel işlem varsa ayrı, geri alınabilir tercih tasarlanır. [KVKK aydınlatma](https://www.kvkk.gov.tr/Icerik/2033/Aydinlatma-Yukumlulugu-), [ayrı gizlilik/aydınlatma uyarısı](https://www.kvkk.gov.tr/Icerik/6765/AYDINLATMA-YUKUMLULUGUNUN-YERINE-GETIRILMESI-HAKKINDA-KAMUOYU-DUYURUSU).

| Süreç | Önerilen güvenli davranış | Onay bekleyen |
| --- | --- | --- |
| Kullanıcı silme | Yeniden auth, tüm oturumları revoke, kişisel kaynakları silme işi; son Owner önce sahiplik devri/hane kapatma kararı; ortak veride diğer üyelerin hakları ayrılır | Ortak mali audit/geçmişte silme/anonimleştirme ve FK Restrict planı; hesabı cascade ile körlemesine silmek yasak |
| Veri dışa aktarma | `/api/me/data-exports` job; kişisel ve yetkili ortak kapsam ayrı; hashed tokenlar/secret/audit güvenlik içeriği hariç; rate limit, yeniden auth; her download'da güncel yetki | Ortak kayıtların ve üçüncü kişi verilerinin hangi alanları verilebilir; format/retention |
| Üyelik sonlanması | Yeni API/report/file/export erişimini reddet; cache, aktif scope ve geç callback temizliği | İn-flight indirme/daha önceki kopya geri alınamaz; bu sınır kullanıcıya açık |
| Retention | Category bazlı policy version, DeleteAfterUtc, hold reason, outbox purge ve kanıt; dosya/orijinal/thumb/version/yedek kapsamı | Gerçek süreler ve hukuki dayanaklar **TODO**, mali belge için otomatik “10 yıl” varsayımı yok |
| Güvenlik audit | actor, scope/resource ID, action, result, timestamp; erişim kısıtlı; token/signed URL/tutar/not/dosya içeriği genel loga girmez | Audit saklama, olay inceleme sahibi, restore sonrası silme manifestinin yeniden uygulanması |

Unbound staging için 24 saat ve export için 24 saat gibi kısa teknik TTL'ler **öneri** olarak değerlendirilebilir; hukuki saklama süresi veya hazır uygulama davranışı değildir. Hukuki hold süresiz saklama bahanesi olamaz. Hukuk ve operasyon onayı olmadan süre sabitlenmez. [KVKK silme/imha yönetmeliği](https://www.kvkk.gov.tr/Icerik/5441/KISISEL-VERILERIN-SILINMESI-YOK-EDILMESI-VEYA-ANONIM-HALE-GETIRILMESI-HAKKINDA-YONETMELIK), [yurt dışı aktarım standart sözleşme duyurusu](https://www.kvkk.gov.tr/Icerik/8170/Yurt-Disina-Kisisel-Veri-Aktariminda-Kullanilacak-Standart-Sozlesmelerde-Dikkat-Edilmesi-Gereken-Hususlara-Iliskin-Kamuoyu-Duyurusu) incelemenin başlangıç kaynaklarıdır; sağlayıcı seçimi tek başına hukuki onay değildir.

Açık kalanlar: son kaydedilmiş npm audit **21 moderate, 0 high/critical** (all ve omit-dev); doğrudan kaynaklar glob/minimatch/terser, geliştirme araç ataları dahil. Bu aşamada yeni audit koşusu yapılmadı, bulgular kapatılmadı. Önceki cross-spawn 7.1.2 düzeltmesi korunur. Production SMTP `UnavailableResetDelivery`; gerçek parola reset e-postası yok. TLS/secrets/SQL en az yetki, üretim DB lisansı ve backup restore, hukuki kimlik/iletişim ve iki fiziksel Android kabulü hâlâ açık.

## 10. Yeni ekran haritası — öneri

| Ana sekme | Ekranlar / derin yollar |
| --- | --- |
| Bugün | Mevcut görev/alışveriş özeti korunur; sonradan ayrı hata sınırlarıyla yaklaşan ödeme/araç hatırlatma kartı, seçilen scope açıkça etiketli |
| Alışveriş | Mevcut liste/detay; finans yaratmayan akış aynen korunur |
| Görevler | Mevcut liste/oluştur/detay/geçmiş; finans reminder'ı task'a sessiz dönüştürülmez |
| Finans | Kişisel / aktif hane scope seçici, özet, gider/gelir, kategori, bütçe, tekrar/ödeme, rapor ve detay/fiş |
| Diğer | Araçlar → detay/yakıt/bakım/belgeler; Belgeler → yetkili kaynak filtreleri; Hane → mevcut yönetim; Ayarlar → profil/dil/tema/rehber/yasal |

Mevcut dört tab Phase 6A'da değişmedi. Beşli düzen Phase 6C'de ayrı route kabulüyle; `/settings` gibi eski bağlantılar auth effect'iyle değil, kontrollü route uyumluluğuyla korunmalı. Disabled modül boş/gerçekmiş gibi sekme olarak açılmaz. Tablet/küçük Android, büyük yazı, back stack, legal public route ve davet deep-link birlikte test edilmelidir.

## 11. Kapasite ve yaklaşık maliyet kalemleri

Planlama senaryosu, ölçülmüş kullanım değildir: 100 hane, toplam 10 bin belge; ortalama 2 MiB orijinal + 0.2 MiB thumbnail ≈ **21.5 GiB**. Staging/versiyon payıyla 30 GiB canlı + ayrı backup; ayda 100 GiB görüntüleme trafiği, 100 bin metadata/read ve 10 bin upload varsayımı. Worker/scanner CPU ve API proxy çıkış trafiği de faturalandırılır.

| Kalem | Pilot için ekip bütçe varsayımı, USD/ay | Hesaplanacak gerçek parametre |
| --- | --- | --- |
| API compute / private upload proxy | 15–50 | Instance/RAM/CPU, request ve outbound GB |
| Üretime uygun SQL | 50–200 | Lisans/managed tier, disk/IO, backup/PITR, bölge |
| Object storage + işlemler | 1–10 | Canlı/staging/versions GB-month, PUT/GET, retrieval |
| Scanner/thumbnail worker | 10–40 | Dosya boyutu/sayısı, decode CPU, ücretli tarama servisi varsa |
| Transfer | 0–30 | Storage → API ve API → cihaz; çift ücret/egress olasılığı |
| SMTP + güvenli log/monitor + backup + domain | 6–45 | E-posta hacmi, retention, alarm, bağımsız backup ve alan adı |
| Toplam planlama zarfı | **82–375** | Vergi, kur, HA, hukuk/çeviri/emek ve beklenmeyen aşım hariç |

Bunlar güncel sağlayıcı teklifleri değil, rezerv bütçe varsayımlarıdır. Gerçek toplam bölge/lisans/SLA/retention seçilmeden hesaplanamaz. R2 Standard resmi fiyat örneği 0.015 USD/GB-month; 30 GB için ücretsiz kota hariç ham storage 0.45 USD/aydır, işlem/diğer kalemler hariç. Bu küçük rakam bütün platform maliyeti değildir; ücretli işlemler yuvarlanabilir. [R2 fiyatları](https://developers.cloudflare.com/r2/pricing/), [S3 maliyet kalemleri](https://aws.amazon.com/s3/pricing/) yeniden kontrol edilmelidir. Azure bölgesel fiyat sayfası bu incelemede okunamadığından Azure için doğrulanmış birim fiyat verilmedi.

Mevcut Compose `MSSQL_PID=Developer` yalnız geliştirme/test içindir; üretim için ücret/lisans kararı zorunludur. [Microsoft SQL edition koşulları](https://learn.microsoft.com/en-us/sql/sql-server/editions-and-components-of-sql-server-2022?view=sql-server-ver17). Maliyet azaltmak için public belge URL'si, taramasız upload veya yedeksiz veri önerilmez. Her scope için kota, bütçe alarmı ve scanner kuyruğu sınırı gerekir.

## 12. Karar ve sonraki adım

Phase 6A analizi tamamlandı. **Phase 6B için yalnız izole, üretim dışı backend geliştirmesine koşullu GO önerilir**: scope/para/tarih/yetki ADR'leri kabul edilmeli, yeniden auth+mevcut modül baseline'ı alınmalı, migration izole EVORA test DB'sinde gözden geçirilmelidir. Bu önkoşullar henüz uygulanmış sayılmaz. Mevcut iki fiziksel Android kabulünün NO-GO/release gate'i kapanmadı; entegre mobil pilot ve production için **NO-GO** sürer. Hukuki inceleme/gerçek bilgiler, SMTP, güvenlik ve dosya güvenliği kapıları release öncesi zorunludur. Hiçbir koşullu GO yeni özellik kodlama yetkisi olarak uygulanmadı; iş paketleri ve kabul kapıları [yol haritasındadır](PHASE_6_ROADMAP.md).
