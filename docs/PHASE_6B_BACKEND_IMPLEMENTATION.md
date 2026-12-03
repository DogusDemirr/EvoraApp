# Phase 6B — FinanceCore backend uygulaması ve son doğrulama

Tarih: **2 Aralık 2026**. Durum: **kontrollü geliştirme backend'i tamamlandı; üretim onayı değildir**. Son devam çalışması yalnız mevcut geliştirmeyi inceleme, test/SQL doğrulaması ve bu raporu tamamlama kapsamındadır. Mevcut migration yeniden oluşturulmadı veya yeniden uygulanmadı; domain/API/mobil kaynaklar yeniden tasarlanmadı.

## 1. Gerçek kapsam ve alınan kararlar

Kaynak: [Phase 6A mimarisi](PHASE_6A_PLATFORM_ARCHITECTURE.md), [Phase 6 yol haritası, 6B iş paketleri](PHASE_6_ROADMAP.md). Yeni istekteki hane zorunluluğu ile kişisel alan tasarımı arasındaki fark kullanıcıya soruldu; **kişisel + ortak FinanceSpace**, hane zorunluluğu yalnız ortak kayıtlar için açıkça seçildi.

Uygulanan: FinanceSpace, ExpenseCategory, Expense, Income, Budget ve FinanceChange; kişisel/ortak CRUD, doğrulama, yetkilendirme, idempotency, rowversion ve değişiklik geçmişi. Mevcut Clean Architecture projeleri kullanıldı; yeni backend projesi veya paket eklenmedi.

Uygulanmayan: RecurringExpense/PaymentReminder (6C), analytics/dashboard rapor API'leri (6D), upload/object storage (6E), araç yönetimi (6F), yeni mobil ekranlar, SignalR, push, ödeme, banka/FX entegrasyonu veya production deployment. ShoppingItem tamamlanması bir Expense oluşturmaz. Income, ödeme/transfer veya banka bakiyesi olarak modellenmedi.

Git ağacı untracked ve HEAD yok; kullanıcı değişiklikleri silinmedi, stage/commit/push/reset yapılmadı. Kullanıcının önceki “26 dosya” sayısı Git diff ile bağımsız doğrulanamıyor. Bu devamın başlangıcında mevcut **312 dosya için SHA-256 envanteri** alındı; son karşılaştırma mevcut dosyaların korunmasını kontrol eder. Devam sırasında yalnız bu yeni rapor ve ignore kapsamındaki doğrulama artifact'ları yazıldı.

## 2. Altı tablo ve ilişkiler

Migration: **`20261202120143_FinanceCore`**.

| Tablo | Sorumluluk / ilişki | Temel bütünlük |
| --- | --- | --- |
| `FinanceSpaces` | Kişisel alan `UserId` ile Users'a; ortak alan `HouseholdId` ile Households'a bağlıdır. CreatedByUserId ayrı User FK'sidir | UserId/HouseholdId'den **tam biri** dolu; filtered unique index ile kullanıcı/hane başına tek alan; CurrencyCode ve ReportTimeZone; rowversion/revision |
| `ExpenseCategories` | SpaceId → FinanceSpaces; CreatedByUserId → Users | `(SpaceId, Code)` unique; `(SpaceId, Id)` alternate key; archive, rowversion/revision |
| `Expenses` | `(SpaceId,CurrencyCode)` → FinanceSpaces; `(SpaceId,CategoryId)` → ExpenseCategories; refund için `(SpaceId,RefundOfExpenseId)` → aynı tablonun asıl kaydı; creator → Users | Decimal/check'ler, Purchase/Refund, Draft/Posted/Voided, create request unique, rowversion; başka scope kategorisi/asıl gider bağlanamaz |
| `Incomes` | Space/currency composite FK ve creator User FK | Giderden ayrı gerçek gelir kaydı; decimal/check'ler, state, idempotency ve rowversion |
| `Budgets` | Space/currency FK; optional category aynı scope'ta; creator User FK | Aylık `[PeriodStart,PeriodEndExclusive)`; aktif genel bütçe ve aktif kategori bütçesi için ayrı filtered unique index; sıfır limit mümkün; rowversion |
| `FinanceChanges` | SpaceId → FinanceSpaces; ActorUserId → Users; EntityType/EntityId kaynak referansı | `(SpaceId,EntityType,EntityId,Revision)` unique; UTC zaman, correlation ID, before/after JSON; JSON CHECK; API'den değiştirilemeyen geçmiş |

Yeni finans FK'leri `Restrict/NO ACTION` kullanır. Hane üyeliğinin kaldırılması finans geçmişini cascade ile silmez. Scope türü ayrı bir güvenilmeyen client alanından alınmaz; UserId/HouseholdId ilişkisiyle belirlenir. FinanceChange'in kaynak referansı polymorphic metadata'dır; scope ve actor FK'leri vardır, her EntityId için ayrı DB FK'si yoktur. Geçmiş okuma öncesi asıl kaynak aynı scope içinde doğrulanır.

Alan ilk **açık POST /space** isteğinde oluşturulur; GET yan etkili kurulum yapmaz. Mevcut gerçek hesaplara/hanelere finans kaydı backfill edilmedi. İlk kurulum sekiz sabit kategori kodu yaratır: BILLS, GROCERIES, RENT, DUES, INTERNET, TRANSPORT, FUEL, OTHER. Kullanıcı kategori adı otomatik çevrilmez; kodlar sonraki mobil entegrasyonda çevrilebilir.

## 3. Endpoint listesi ve sözleşme

İki ayrı kök:

- **Kişisel:** `/api/me/finance`
- **Ortak:** `/api/households/{householdId}/finance`

Aşağıdaki yollar **her iki kökte** bulunur; her kökte 27, toplam **54 HTTP method/path işlemi** vardır. Hepsi authentication gerektirir.

| Yol | Metotlar | Davranış |
| --- | --- | --- |
| `/space` | GET, POST, PUT | Alanı oku, açık/idempotent kurulum, sürümlü ayar değişikliği |
| `/categories` | GET, POST | Sayfalı kategoriler; kategori oluştur |
| `/categories/{id}` | GET, PUT, DELETE | Oku, güncelle, arşivle |
| `/categories/{id}/history` | GET | Yetkili değişiklik geçmişi |
| `/expenses` | GET, POST | Sayfalı giderler; purchase/refund oluştur |
| `/expenses/{id}` | GET, PUT, DELETE | Oku, sürümlü düzenle, soft-void |
| `/expenses/{id}/history` | GET | Gider revision geçmişi |
| `/incomes` | GET, POST | Sayfalı gelirler; gelir oluştur |
| `/incomes/{id}` | GET, PUT, DELETE | Oku, sürümlü düzenle, soft-void |
| `/incomes/{id}/history` | GET | Gelir revision geçmişi |
| `/budgets` | GET, POST | Sayfalı bütçeler; bütçe oluştur |
| `/budgets/{id}` | GET, PUT, DELETE | Oku, sürümlü düzenle, pasifleştir |
| `/budgets/{id}/history` | GET | Bütçe revision geçmişi |

Liste parametreleri: `page=1`, `pageSize=20` (en fazla 100), `fromDate`, `toDateExclusive`, `status`, `categoryId`, `includeInactive`. Filtrelerin kaynağa uygunluğu kontrol edilir: Expense tarih/status/kategori; Income tarih/status; Budget dönem başlangıcı/kategori/aktiflik; kategoriler archive seçimi. Kategoriye tarih/status veya Income'a kategori gibi geçersiz filtre kombinasyonları 400'dür. History `page/pageSize` kullanır. Yanıt `items/page/pageSize/totalCount`; totalCount sayfadaki satır sayısı değildir. Varsayılan listeler void/arşiv/pasif kayıtları gizler; yetkili detay/geçmiş okunabilir.

Yazma sözleşmeleri:

- Space: `currencyCode`, `reportTimeZone`. Kategori: `code`, `name`, `isArchived`.
- Expense: `categoryId`, **string** `amount`, `currencyCode`, DateOnly `occurredOn`, `kind` (Purchase/Refund), nullable `refundOfExpenseId`, `status` (Draft/Posted), nullable `description`.
- Income: string `amount`, `currencyCode`, DateOnly `receivedOn`, `status`, nullable `sourceLabel`.
- Budget: nullable `categoryId`, string `amount`, `currencyCode`, `periodStart`, `periodEndExclusive`, `isActive`.
- Expense/Income/Budget **POST** ayrıca non-empty UUID `clientRequestId` ister. PUT'ta bu alan taşınmaz. Server actor/scope/creator bilgisi istemci gövdesinden alınmaz; bilinmeyen JSON alanları reddedilir.
- PUT/DELETE, son okunan `concurrencyToken` değerini **tek güçlü `If-Match: "<base64>"`** olarak ister. Weak, wildcard, çoklu, eksik veya bozuk sürüm 400; geçerli fakat eski sürüm 409. Başarılı resource yanıtı ETag içerir.
- POST başarı 201 ve Location, normal okuma/düzenleme 200, DELETE 204. Aynı idempotent POST tekrarının 201 dönmesi yeni kayıt yaratıldığı anlamına gelmez; aynı canonical ID döner.
- 401: authentication yok/geçersiz. 404: scope/kaynak erişimi yok veya alan kurulmamış. 403: mevcut üyenin yetkisi yetersiz. 400: doğrulama. 409: sürüm/unique/business çatışması. ProblemDetails `code` alanı çeviri için kullanılabilir; teknik SQL mesajı UI sözleşmesi değildir.

Mevcut kodlar: `finance.invalidinput`, `finance.notfound`, `finance.forbidden`, `finance.conflict`; özel durumlar `finance.space_not_configured`, `finance.currency_locked`, `finance.category_invalid`, `finance.request_reused`, `finance.invalid_request`.

## 4. Yetki matrisi ve scope izolasyonu

| İşlem | Personal | Household |
| --- | --- | --- |
| Alan/kayıt/liste/geçmiş okuma | Yalnız JWT'deki kullanıcı | Yalnız o hanenin güncel üyeleri |
| Space kurulum/ayar | Sahibi | Güncel Owner |
| Expense/Income oluşturma | Sahibi | Güncel Owner veya Member |
| Expense/Income düzenleme/void | Sahibi | Hâlen üye olan creator veya güncel Owner |
| Category/Budget yönetimi | Sahibi | Yalnız güncel Owner |
| Refund | Sahibi | Asıl gider üzerinde de creator/Owner kontrolü; diğer üyenin giderine Member iade yazamaz |
| Üyelik sona ermesi | Kişisel alan bağımsız kalır | Ortak veriye yeni okuma/yazma reddedilir; `/api/auth/me` çalışmaya devam edebilir |

**Household Owner başka kullanıcının Personal alanının sahibi değildir.** `/api/me/finance` actor'u JWT `sub` alanından seçer; UserId veya SpaceId body/query üzerinden değiştirilmez. SQL Find/List/History işlemleri kaynak kimliğine ek olarak server'ın seçtiği SpaceId'yi filtreler. Cross-scope category ve refund bağlantıları composite FK'lerle de sınırlandırılmıştır.

Ortak işlemler mevcut üyelik yazmalarıyla aynı `Evora.Household.{id}` transaction app-lock kaynağını kullanır; yetki kontrolü ile kayıt kullanımı arasındaki üyelik yarışı korunur. Kişisel işlemler kullanıcıya özgü finance lock kullanır. Role bilgisi eski client state'inden alınmaz. Tüm finance endpointleri protected group içindedir; UI'da buton gizlemek güvenlik mekanizması değildir.

### Threat Model v1 — doğrulanan sınırlar

| Tehdit / varlık | Mevcut kontrol | Kalan sınır |
| --- | --- | --- |
| Başka kullanıcının kişisel finansına veya başka haneye IDOR | JWT actor, güncel üyelik, scoped SQL ve composite FK; negatif API/SQL testleri | DBA/SA erişimini bu API kontrolleri sınırlamaz; production least privilege gerekli |
| Replay, çift tap, stale overwrite, eşzamanlı fazla iade | Idempotency/fingerprint, unique index, rowversion, transaction/app-lock ve audit atomikliği | Ağda kaybolan yanıtın sonucu belirsiz olabilir; client aynı request ile kontrollü retry yapmalı |
| Audit veya hata yoluyla finans içeriği sızması | Kaynak yetkili history, machine code, redakte SQL parametreleri; private description log testi | Genel retention, erişim operasyonu ve DBA'ya karşı değiştirilemezlik tamamlanmış değil |
| Body üzerinden actor/scope yetkisi yükseltme veya güvensiz HTTP | Actor server JWT'den; bilinmeyen JSON alanı reddi; personal path de production HTTPS/no-store kapsamında | Gerçek TLS/proxy/deployment ve iki cihaz kabulü ayrı kapıdır |

## 5. Para, tarih, concurrency ve audit doğruluğu

- C#/SQL para alanları **decimal / decimal(19,4)**; parasal runtime hesapta float/double kullanılmaz. İstemci/sunucu JSON Amount'ları invariant decimal string'dir. Numeric JSON, virgül, exponent, negatif gider/gelir, aşırı değer veya uygunsuz minor-unit reddedilir. Gider/gelir pozitif, bütçe sıfır olabilir. İş limiti 999999999999.9999; currency hassasiyeti ayrıca uygulanır.
- Desteklenen **ISO 4217 alt kümesi**: TRY/EUR/USD/GBP/CHF (2), JPY (0), KWD/BHD (3), CLF (4). Tüm dünya para birimlerinin desteklendiği iddia edilmez. Kaynak önceki uygulamada resmi SIX List One üzerinden doğrulanmıştır; metadata kod içindedir, kur servisi değildir.
- Bir Space tek currency kullanır; farklı currency kayıt 400 ve DB composite FK/check korumasıyla engellenir. Currency yalnız hiçbir Expense/Income/Budget yokken değişebilir. Bu, taslak/void kayıtları da yeniden etiketlememek için ilk posted kayıttan daha muhafazakâr bir kilittir. FX dönüşümü veya currency'ler arası tek toplam yoktur.
- Mali gün DateOnly, create/update/audit anları UTC'dir. Filtreler `[fromDate,toDateExclusive)`; timezone ayarı değişince eski işlem günü değişmez. Bütçe tam bir takvim ayıdır. ReportTimeZone açık IANA ID/UTC doğrulamasından geçer.
- Expense.Kind Purchase veya Refund; Draft/Posted/Voided ayrı state'tir. Refund asıl Posted Purchase ile aynı scope/kategoride kalır. Draft dahil void olmayan iadeler tutar rezervasyonuna dahildir; eşzamanlı fazla iade engellenir. Aktif iadesi olan asıl giderin silinmesi, taslağa alınması veya tutarının iade toplamı altına indirilmesi reddedilir. İade void edilince rezervasyon serbest kalır.
- `(SpaceId,CreatedByUserId,ClientRequestId)` her Expense/Income/Budget tablosunda unique'dir. Canonical fingerprint aynı kimlik/farklı içerikte 409 verir. Soft-void idempotency kimliğini korur; aynı POST retry'si yeni gider üretmez, mevcut Voided kaydı da dönebilir. Aynı tutarlı iki farklı mantıksal gider iki ayrı kayıttır.
- Rowversion, güçlü ETag ve revision stale update'i engeller. Eşzamanlı iki aynı-version update'in biri başarılı, diğeri 409 olur. Yeni token otomatik alınıp kullanıcının değişikliği sessizce yeniden yazılmaz.
- Değişiklik ve before/after FinanceChange aynı SQL transaction'ındadır; audit insert başarısızsa daha önce yapılan Expense insert'i de rollback edilir. API'de audit değiştirme/silme endpoint'i yoktur. Bu, SA/DB yöneticisine karşı değiştirilemez ledger garantisi değildir; production DB izinleri ve audit saklama politikası hâlâ gereklidir.
- Default gider listesi void kayıtları içermez; silme fiziksel veri imhası değildir. Category archive geçmiş tutarını değiştirmez. Arşiv kategori yeni purchase için kullanılamaz; aynı asıl gidere refund mümkündür. Income/Budget tutarları gider toplamına katılmaz. Analytics API bu fazda yoktur; canonical kayıt ve currency grupları SQL kabulünde kontrol edildi.

## 6. Migration ve veri koruma kanıtı

Uygulanmış zincir:

1. `20261118131107_InitialAuth`
2. `20261127112751_HouseholdManagement`
3. `20261127134729_ShoppingLists`
4. `20261130063735_HouseholdTasks`
5. **`20261202120143_FinanceCore`**

Önceki uygulama aşamasının saklanan kanıtları (`.artifacts/phase-6b/`):

- `isolation-final.log`: portsuz, ayrı doğrulama SQL'inde legacy kurulum ve **gerçek backup/restore**.
- `isolated-upgrade-final.log`: sentetik legacy kayıtlarla 4→5 upgrade; mevcut **11 tablonun hash'leri aynı**.
- `isolated-empty.log`: beş migrationın boş DB'ye kurulumu başarılı.
- `migration-apply.log`: yalnız **127.0.0.1:14333 / Evora** guard'ı; özel EVORA SQL volume'unda COPY_ONLY/CHECKSUM backup; migration sonrası auth/household/shopping/task kayıt sayıları korunmuş, pending 0.
- FinanceCore Up yalnız altı yeni tablo/ilişki/indeks ekler; eski kullanıcı/hane/alışveriş/görev satırlarını güncellemez veya silmez. Gerçek geliştirme DB'sinde hash karşılaştırması yapıldığı iddia edilmez: orada kayıt sayısı; hash kanıtı sentetik izole yükseltmededir.

**Bu devamda yeniden yapılan salt okunur kontrol:** gerçek SQL bağlantısı ve `DB_NAME()=Evora`, beş applied migration, **pending 0**, **model/snapshot farkı yok**. `Evora.Database inspect` bu kontroller başarısızsa nonzero döner. `apply`, migration add/remove/update veya schema yeniden oluşturma çalıştırılmadı; eski backup kanıtları yeni restore yapılmış gibi sunulmadı.

## 7. Yeniden çalıştırılan doğrulamalar

Son devam artifact dizini: **`.artifacts/phase-6b-resume/`**. Dosyalar ignore kapsamındadır; token/parola/connection string rapora yazılmaz.

| Kontrol | Sonuç | Kanıt |
| --- | --- | --- |
| Backend Release build | **PASS**, exit 0; 0 uyarı / 0 hata | `build.log` |
| Bütün backend testleri | **299/299 PASS**, 0 fail / 0 skip, exit 0 | `backend-all.log`; 2m 21s |
| Mobil tam paket | **490/490 PASS**, 37 suite, exit 0 | `mobile-all.log`; `--detectOpenHandles`, kapanış uyarısı yok |
| Kritik mobil auth | **99/99 PASS**, 10 suite, exit 0 | `auth.log`; tam mobil paketin alt kümesi, 490'a eklenmez |
| Mobil TypeScript | **PASS**, exit 0 | `typecheck.log` |
| Mobil ESLint | **PASS**, exit 0 | `lint.log` |
| Migration/model/gerçek SQL hedefi | **PASS**, 5 applied / 0 pending, snapshot tutarlı | `database-inspect.log` |
| NuGet, transitive dahil | **PASS**, exit 0; 8 projede bildirilen vulnerable paket yok | `nuget.json` |
| Gerçek standalone Release HTTP | **PASS**: `/health`, `/health/live`, `/health/ready` → **200** | `health.json`, `api-server.log` |
| Test sonrası altı finance tablo sayımı | **PASS**, tamamı 0; herhangi bir toplu veri silme komutu çalıştırılmadı | `finance-table-counts-final.log` |
| Fiziksel Android / iki cihaz | **NOT TESTED** | Bu devam cihaz kabulü değildir |
| Expo Doctor / Hermes | Bu devamda **yeniden çalıştırılmadı** | Mobil/native kaynak ve bağımlılık değişmedi; önceki 20/20 ve Hermes sonucu yeni koşu sayılmaz |

Backend test dağılımı: **105 birim + 7 API sözleşme + 187 SQL entegrasyon = 299**. SQL paketinde mevcut auth/household/shopping/task senaryolarına ek olarak **38 FinanceFlows** vakası vardır. Önceki 222 backend vakası korunmuştur; FinanceCore toplam 77 vaka ekler: 38 unit + 1 contract + 38 SQL. Önceki odak loglarında da 105/105, 7/7 ve 38/38 vardır; bu devam tüm paketleri filtresiz yeniden çalıştırmıştır.

SQL entegrasyonları `SqlAuthApp` / gerçek EF SQL Server provider'ı ve korumalı EVORA bağlantısı kullanır. HTTP tarafı WebApplicationFactory/TestServer'dır; emulator veya gerçek telefon/LAN testi değildir. Ayrı standalone health kontrolü ise gerçekten başlatılmış Release API'ye HTTP isteğidir. NuGet'in bulgu bildirmemesi güvenlik incelemesinin tamamlandığı anlamına gelmez.

### Kritik güvenlik / doğruluk senaryoları

| Senaryo | Sonuç / kanıtlanan davranış |
| --- | --- |
| Personal alanın başka hesaba ve hane Owner'ına kapalılığı | **PASS** — başka account/household yoluyla read/history/delete 404; kendi listesinde başka hesabın verisi yok |
| Haneler arası erişim / üçüncü non-member | **PASS** — scope filtreleri ve read/write engeli; kaynak GUID'sini bilmek yeterli değil |
| Üyelik sonlandırma | **PASS** — ortak finans read/create reddedilir; auth `/me` oturumu gereksiz kapanmaz |
| Owner/Member yetkileri | **PASS** — Member kendi giderini oluşturup düzenleyebilir; diğer creator kaydı ve Owner-only space/category/budget işlemleri korunur |
| Decimal/minor unit | **PASS** — JPY/KWD/CLF gerçek SQL roundtrip; 0.1+0.2 exact decimal; negatif, exponent, numeric JSON ve fazla precision reddi |
| Currency / kategori FK bypass | **PASS** — farklı scope kategori, farklı Space currency ve SQL minor-unit bypass doğrudan DB constraint'lerinde de reddedilir |
| Tarih / sayfalama | **PASS** — DateOnly, half-open ay sınırı, page totalCount, UTC metadata, timezone değişiminde günün korunması |
| Stale / concurrent rowversion | **PASS** — tek winner, bir 409; audit revision tutarlı |
| Idempotency / tekrar sayım | **PASS** — concurrent aynı request tek Expense/audit; farklı body 409; soft-void sonrası retry yeni gider yaratmaz; aynı tutarlı farklı giderler ayrı sayılır |
| Refund limiti | **PASS** — eşzamanlı fazla iade engeli, orijinal kaydı bozma engeli, iade void sonrası rezervasyon serbestliği |
| Silme / audit atomikliği | **PASS** — soft-void geçmişi korunur; audit interceptor hatasında Expense de rollback edilir |
| Shopping / Income ayrımı | **PASS** — shopping completion gider yaratmaz; gelir gider tablosuna yazılmaz; farklı currency SQL grupları birleştirilmez |
| Authentication / Production HTTP | **PASS** — tüm finance koleksiyonları anonim istekte 401; personal finance Production HTTP reddi, no-store ve request ID |
| Actor spoof / teknik log | **PASS** — bilinmeyen actor alanı reddi; özel description'ın loga sızmadığı kontrolü; body/SQL hata ayrıntıları sözleşme değildir |

## 8. Test verileri ve çalışma alanının korunması

Test factory'si yalnız kendi ürettiği benzersiz email/user/request kimliklerini ve bu kullanıcılara ait test hanelerini izler. Cleanup, bu kimliklerin kişisel alanları/owned test hanelerine bağlı finance alanlarını seçer; audit, refund, expense, income, budget, category ve space kayıtlarını FK sırasıyla temizler. Ardından yalnız ilgili test hane/auth kayıtları kaldırılır. Genel `DELETE FROM Users` / gerçek kullanıcı silme / database drop yoktur. Devam sırasında hiçbir container başlatılmadı, durdurulmadı veya silinmedi; önceki izole test containerı üzerinde restore/DDL tekrarlanmadı. PayAhead kaynaklarına müdahale edilmedi.

Yeni sayımda `FinanceSpaces`, `ExpenseCategories`, `Expenses`, `Incomes`, `Budgets`, `FinanceChanges` ayrı ayrı **0** gözlendi. Bu bir veri silme işlemi değildir; test teardown'larının ardından salt okunur sayımdır. Kullanıcı/hane kişisel alanları otomatik oluşturulmadığından gerçek kullanıcı finans kaydı silindiği anlamına gelmez.

Tek geçici doğrulama hatası: ilk salt okunur sayım sorgusunda `RowCount` ayrılmış SQL alias'ı nedeniyle syntax error oluştu. `[RowCount]` ile düzeltildi, son sorgu exit 0 verdi. İlk başarısız çıktı saklandı; uygulama/migration kodu değiştirilmedi. Son istenen kontrollerde açık FAIL yoktur; cihaz/yeniden koşulmayan kontroller yukarıda ayrı gösterildi.

Health için yalnız loopback **127.0.0.1:5080** üzerinde geçici Development/Release API başlatıldı. Üç endpoint doğrulandıktan sonra yalnız bu doğrulama süreci kapatıldı; kalıcı host/firewall/production ayarı değiştirilmedi. LAN/Android erişiminin bu devamda test edildiği iddia edilmez.

## 9. Uygulama dosyaları ve devam değişikliği

Mevcut FinanceCore kaynakları:

- `backend/src/Evora.Domain/Finance/FinanceModels.cs`
- `backend/src/Evora.Application/Finance/{Contracts,FinanceRules,FinanceService}.cs`
- `backend/src/Evora.Infrastructure/Persistence/{FinanceConfiguration,SqlFinanceStore}.cs`; mevcut `EvoraDbContext.cs`, `DependencyInjection.cs` kayıtları
- `backend/src/Evora.API/Finance/FinanceEndpoints.cs`; mevcut `Program.cs` finance DI/routes ve personal path güvenlik kapsamı
- `backend/src/Evora.Infrastructure/Persistence/Migrations/20261202120143_FinanceCore.cs`, `.Designer.cs`, mevcut model snapshot
- `backend/tools/Evora.Database/Program.cs`: gözden geçirilmiş beşli allowlist, hedef/model kontrolü ve task dahil legacy sayı koruması
- `backend/tests/Evora.Auth.UnitTests/FinanceRulesTests.cs`, `backend/tests/Evora.API.Tests/FinanceContractTests.cs`, `backend/tests/Evora.Auth.IntegrationTests/FinanceFlowsTests.cs`; mevcut `SqlAuthApp.cs` test-owned finance cleanup'ı

**Bu devamda uygulama kodu, mobil kaynak, paket/lock, auth/router/provider veya mevcut migration değiştirilmedi.** Yeni bağımlılık: **yok**. Raporun sonundaki envanter kontrolü başlangıç dosyalarının hash/silinme karşılaştırmasına dayanır; Git geçmişi olmayan çalışma ağacında varsayımsal diff/commit sayısı üretilmez.

## 10. Tekrar çalıştırma ve sonraki mobil entegrasyon

Repository kökünde, mevcut geliştirme ortamını yükleyen PowerShell oturumunda (gerekirse yalnız o oturum için `powershell.exe -NoProfile -ExecutionPolicy Bypass`):

```powershell
. ./backend/scripts/Set-DevelopmentEnvironment.ps1
$env:DOTNET_ROOT = Join-Path (Get-Location) '.tools/dotnet'
$env:PATH = $env:DOTNET_ROOT + ';' + $env:PATH
./.tools/dotnet/dotnet.exe build backend/Evora.slnx -c Release --no-restore
./.tools/dotnet/dotnet.exe test --solution backend/Evora.slnx -c Release --no-restore
./.tools/dotnet/dotnet.exe run --project backend/tools/Evora.Database -c Release --no-build -- inspect
```

API'yi geliştirme için başlatmak aynı kökten mevcut `Start-Development.ps1` veya fiziksel LAN gerekirse `Start-DevelopmentLan.ps1` yönergeleriyle yapılabilir; ilgili portta çalışan API varken ikinci örnek başlatılmaz. Bu rapor migration `apply` veya yeniden oluşturma talimatı vermez; mevcut FinanceCore zaten uygulanmıştır.

Mobil kontrol komutları `mobile` içinde:

```powershell
npm.cmd run test:auth-regression
npm.cmd run typecheck
npm.cmd run lint
npm.cmd test -- --ci --detectOpenHandles
```

6C için sözleşme ihtiyaçları: mevcut Axios/AuthSession ve tek QueryClient; user/epoch/scope içeren ayrı query anahtarları; açık personal/household seçimi; Amount string/locale parsing; varsayılan currency seçimi uydurmama; güçlü If-Match; aynı UUID/gövdeyle belirsiz retry; stale 409'da taslağı koruyup kullanıcı incelemesi; machine error code çevirisi; audit ve void durumlarını doğru sunma. Bu ihtiyaçlar burada kodlanmadı. Yeni finans verisi işlenmeden mevcut hukuki taslakların envanteri/onayı güncellenmelidir.

## 11. Açık riskler ve Phase 6C kararı

| Risk | Durum / etkisi |
| --- | --- |
| İki fiziksel Android cihaz kabulü, native SecureStore ve P0/login saha izlemesi | **AÇIK**; 490/99 otomatik test bunları PASS yapmaz; G0 kapanmadan entegre mobil pilot açılmaz |
| Production SMTP | **AÇIK**; `UnavailableResetDelivery`, gerçek production reset e-postası yok |
| npm audit | Son kayıt **21 moderate**, 0 high/critical; glob/minimatch/terser zincirleri. Bu devamda npm audit yeniden çalıştırılmadı; NuGet 0 sonucu npm riskini kapatmaz |
| Hukuki kimlik/iletişim, finans amaçları, retention/silme ve uzman incelemesi | **AÇIK**; mevcut KVKK/gizlilik hâlâ taslak; soft-void gerçek imha değildir |
| Production TLS, SQL en az yetki/lisans, backup/audit operasyonu | **AÇIK**; Developer edition/SA ve development HTTP üretim yapılandırması değildir |
| Finans limitleri | Dokuz currency alt kümesi, tek currency/space, manuel kayıt; FX/transfer/banka/gerçek ödeme yok. Analytics/recurrence ayrı fazlardır |
| Audit güvenliği | API seviyesinde append-only; DBA'ya karşı immutable ledger veya tamamlanmış retention/purge garantisi verilmez |

**Phase 6B kalan doğrulama ve dokümantasyon işleri tamamlandı.** Teknik sözleşme ve SQL kabulü açısından **6C'nin izole, üretim dışı geliştirmesine koşullu GO** önerilir. G0 iki cihaz kabulü ve gerekli hukuki/operasyonel kapılar açıkken **entegre mobil pilot ve production için NO-GO** sürer. Bu karar yeni fazın bu çalışma içinde başlatıldığı anlamına gelmez.

## 12. Devam sonu koruma kontrolü

Başlangıçtaki **312 mevcut dosyanın** SHA-256 karşılaştırması: **değişen 0, silinen 0**. Eklenen tek repository dosyası bu rapordur. Backend/mobil uygulama kaynakları, mevcut migration/snapshot, paket/lock dosyaları, auth ve kullanıcının açık HouseholdEndpoints dosyası korunmuştur. Git HEAD bulunmadığı ayrıca doğrulandı; geçmiş oluşturulmadı veya silinmedi. Doğrulama API'si kapandıktan sonra 5080 portunda listener kalmadığı kontrol edildi.

Envanter ve sonuç özeti ignore kapsamındaki `.artifacts/phase-6b-resume/source-inventory-before.json` ve `source-preservation.json` dosyalarına kaydedildi. Test/build araçlarının ürettiği ignore kapsamındaki log/cache/binary dosyaları bu kaynak envanterinin dışındadır.
