# Phase 4A — Shopping List Backend

Tarih: 27 Kasım 2026. Kapsam yalnız backend alışveriş listesi ve ürünleri. Kullanıcının
bildirdiği Phase 3C Android kabulü 8/8 PASS olarak girdi kabul edildi; bu aşamada
fiziksel cihaz testi tekrarlanmadı. Mobil ekranlar ve DEMO verileri değiştirilmedi.
SignalR, görev, ödeme ve bildirim geliştirilmedi. Yeni NuGet/npm bağımlılığı yok.

## Tasarım ve veritabanı

Clean Architecture bağımlılık yönü korundu: Domain modelleri; Application DTO,
doğrulama, servis ve store sözleşmesi; Infrastructure EF/SQL implementasyonu;
API JWT korumalı endpoint'ler. Mevcut auth/household sözleşmeleri değiştirilmedi.

`ShoppingList`: Id, HouseholdId, Name, nullable Description, CreatedByUserId,
CreatedAtUtc, UpdatedAtUtc, IsArchived, SQL rowversion `Version`.
`ShoppingItem`: Id, ShoppingListId, Name, decimal Quantity, nullable Unit/Note,
IsCompleted, nullable CompletedByUserId/CompletedAtUtc, CreatedByUserId,
CreatedAtUtc, UpdatedAtUtc, SQL rowversion `Version`.
DTO'larda Version, Base64 `concurrencyToken` olarak sunulur; entity doğrudan dönülmez.
Tarihler UTC DateTimeOffset'tir. Miktar ve birim ayrı alanlardır.

Migration: **20261127134729_ShoppingLists**. Up yalnız yeni ShoppingLists ve
ShoppingItems tablolarını, FK, check constraint ve indeksleri oluşturur; mevcut
auth/hane tablolarında veri dönüşümü veya silme yoktur. Snapshot güncellendi.
Domain Id PK'leri unique'tir; aynı isimli ürün/listeye özel unique kısıtı yoktur.

- Liste indeksi: HouseholdId, IsArchived, CreatedAtUtc, Id.
- Ürün indeksi: ShoppingListId, CreatedAtUtc, Id. FK kullanıcı indekslerini EF oluşturur.
- Hane → liste → ürün silme cascade; creator/completer kullanıcı FK'leri restrict.
  Gelecekte hesap silme tasarımında bu tarihçe referansları ayrıca ele alınmalıdır.
- SQL name uzunluğu, pozitif miktar ve completion alanlarının birlikte null/dolu
  olması check constraint ile de korunur; Quantity decimal(12,3).

Migration öncesi hem connection string allowlist'i hem gerçek `DB_NAME()` doğrulandı:
yalnız yerel 127.0.0.1:14333, **Evora**. İncelenen SQL yalnız iki yeni tablo oluşturur.
Migration uygulandı; mevcut auth/hane/davet satır sayıları uygulama öncesi/sonrası
aynı kaldı. InitialAuth, HouseholdManagement, ShoppingLists uygulanmış; pending=0,
model/snapshot tutarlı. Başka veritabanı/container değiştirilmedi. Down çalıştırılmadı.
API açılışında otomatik migration yoktur. Database aracının açık migration allowlist'i
güncellendi; tanınmayan migration veya izinsiz hedef tablo varsa fail-fast korunur.

## API sözleşmesi

Taban yol: `/api/households/{householdId}/shopping-lists` (aşağıda `S`).
Tüm işlemler JWT ve ilgili haneye güncel üyelik gerektirir. JSON camelCase'tir.

| Yöntem/yol | Gövde / davranış | Başarı |
|---|---|---|
| GET S | page=1, pageSize=50, includeArchived=false | 200 sayfa |
| POST S | name, description? | 201 liste |
| GET S/{listId} | Yalnız liste metadata; ürünler ayrı sayfalanır | 200 liste |
| PUT S/{listId} | name, description?, concurrencyToken | 200 liste |
| DELETE S/{listId} | If-Match başlığında güncel liste ETag'i | 204 |
| PATCH S/{listId}/archive | isArchived, concurrencyToken | 200 liste |
| GET S/{listId}/items | page=1, pageSize=50 | 200 sayfa |
| POST S/{listId}/items | name, quantity, unit?, note? | 201 ürün |
| PUT S/{listId}/items/{itemId} | name, quantity, unit?, note?, concurrencyToken | 200 ürün |
| DELETE S/{listId}/items/{itemId} | If-Match başlığında güncel ürün ETag'i | 204 |
| PATCH S/{listId}/items/{itemId}/completion | isCompleted, concurrencyToken | 200 ürün |

Sayfa: `{ items: [...], page, pageSize, totalCount }`. `includeArchived=true` aktif
ve arşivli listeleri birlikte getirir. Arşivli liste doğrudan GET ile okunabilir.
Liste ve ürün DTO alanları yukarıdaki domain alanlarına karşılık gelir; ham Version
yerine concurrencyToken vardır. Liste/ürün tekil yanıtları quoted strong ETag içerir.
Liste oluşturma Location'ı detay yoludur; ürün oluşturma Location'ı taslaktaki ürün
koleksiyonu okuma yoludur (ayrı GET item-by-id endpoint'i eklenmedi).

PUT/PATCH token'ı **gövde alanıdır**; DELETE `If-Match: "Base64Version"` ister.
Tek strong quoted ETag kabul edilir; eksik, wildcard, weak veya çoklu ETag 400'dür.
isCompleted/isArchived bool alanları zorunludur; eksik değer false varsayılmaz.
İstemci creator/completer/userId veya başka householdId göndererek yetki kazanamaz;
JWT sub ve URL'deki kaynakların DB ilişkisi kullanılır. Ürün PUT completion'ı değiştirmez.

| Durum | Yanıt |
|---|---|
| Eksik/geçersiz JWT | 401 |
| Üye değil, üyelik kaldırılmış, yanlış hane/liste/ürün ilişkisi veya bulunamayan kaynak | 404 |
| Geçersiz alan, sayfalama, token biçimi, malformed JSON/query | 400 |
| Stale token, arşivli listeye yazma, kapasite veya hane kilidi çakışması | 409 |
| Kestrel 16 KiB body sınırı aşıldı | 413 |

Bu modülde Owner/Member eşit izinlidir; owner-only alışveriş işlemi olmadığı için
403 iş kuralı yoktur. Production HTTP reddi ve auth politikası korunur. Hata yanıtları
ProblemDetails kullanır, SQL/stack/token ayrıntısı içermez. Cache-Control no-store,
Pragma no-cache ve rastgele X-Request-ID korunur. Hatalı JSON regresyonu başlangıçta
Development binding exception'ının 500 olmasını yakaladı; yalnız Shopping metadata'lı
endpoint'lerde BadHttpRequestException doğru 400/413'e çevrildi. Auth binding
davranışına genel bir değişiklik yapılmadı. Hassas body veya SQL parametresi loglanmaz.

## İş kuralları, sınırlar ve concurrency

Name trim sonrası 1–100, Description/Note en fazla 500, Unit en fazla 20 karakter.
Name ve Unit kontrol karakteri kabul etmez; çok satırlı açıklamada CR/LF/tab mümkündür.
Boş opsiyonel metin null olur; Türkçe korunur. Quantity **0.001–999999999.999**,
en fazla üç ondalık basamak: sessiz SQL yuvarlaması yapılmaz. Aynı isimli ürünler
ayrı kimliklerle tutulur, otomatik birleştirme yoktur.

page 1–10000, pageSize 1–100 (varsayılan 50); hane başına arşivler dahil en fazla
200 liste, liste başına en fazla 500 ürün. Sabit sıralama CreatedAtUtc ardından Id.
Koleksiyonlar Count + sınırlı Take sorgusudur; her ürün için ayrı sorgu yapılmaz.
EF ve sp_getapplock parametreli kullanılır; kullanıcı girdisi SQL metnine eklenmez.

Arşivli liste okunabilir; metadata düzenleme, liste silme ve tüm ürün mutasyonları
409 verir. Önce açıkça arşivden çıkarılır. Arşivleme/geri alma tek bool endpoint'idir.
Liste silinince yalnız o listenin ürünleri cascade silinir; başka liste etkilenmez.

Güncel SQL rowversion ile karşılaştırma ve EF optimistic concurrency birlikte
kullanılır. Stale token 409; otomatik overwrite yoktur. Her ürün mutasyonu üst
listenin UpdatedAtUtc ve rowversion'ını da yeniler. Farklı ürünleri düzenlemek için
üst liste token'ı gerekmez; liste silme/düzenleme/arşivleme en son liste token'ını ister.

Completion bir toggle değildir: isCompleted hedef değerdir. false→true JWT aktörü ve
UTC zamanı kaydeder; true→false ikisini de temizler. **Güncel token + zaten aynı durum**
200 no-op'tur; ilk tamamlayan/zaman/token korunur. **Eski token ile aynı isteği tekrar**
etmek 409'dur; önce yeniden oku. Arşiv endpoint'i de aynı güncel-token/no-op kuralını izler.
POST için genel idempotency anahtarı yoktur; ağ hatasında kör POST tekrarı mükerrer ürün
oluşturabilir. Mobil bu durumda listeyi yeniden okuyup kullanıcıya durumu göstermelidir.

Üyelik kontrolü ve kaynak kullanımı aynı SQL transaction içindedir. Mevcut household
üyelik mutasyonlarıyla **aynı** `Evora.Household.{id:N}` transaction-owned applock
kullanılır: okuma Shared, yazma Exclusive. Üye çıkarma ile yarışta önce lock'u alan
işlem tamamlanır; çıkarılma tamamlandıktan sonraki işlem 404 alır. Kontrol/yazma arası
yetki boşluğu yoktur. SQL rowversion, bu store dışındaki stale EF yazılarını da engeller.
4 saniyelik lock timeout 409'dur; aynı hanede yazılar sıralanır. Bu tercih mevcut
ölçekte güvenlik ve tutarlılık içindir; yüksek trafik için ölçüm ve lock kapsamı
incelemesi gerekir, sınırsız throughput iddiası değildir.

## Doğrulama — 27 Kasım 2026

| Kontrol | Sonuç |
|---|---|
| Release build | PASS; 0 uyarı, 0 hata |
| Mevcut backend testleri | 102 korundu |
| Yeni testler | 48: 7 validation unit + 41 gerçek SQL HTTP entegrasyon |
| Toplam | 150/150 PASS, 0 FAIL, 0 SKIP |
| Gerçek SQL | Microsoft.EntityFrameworkCore.SqlServer; SELECT 1; migration pending=0 |
| Migration/veri koruma | PASS; model/snapshot tutarlı, mevcut satır sayıları korundu |
| Ayrı Kestrel Release API (geçici 5087) | /health/live, /health/ready, /health: 200 |
| OpenAPI / anonim erişim | 11 Shopping işlemi; anonim korumalı erişim 401 |
| Normal Development LAN API | 127.0.0.1:5080 ve 192.168.1.155:5080 üzerinde başlatıldı; readiness 200, 11 Shopping işlemi |
| NuGet transitive vulnerability taraması | 8 proje; bildirilen vulnerable paket 0 |
| Mobil / fiziksel cihaz / GitHub Actions | Bu backend aşamasında çalıştırılmadı |

İlk koşu 149/150 idi: malformed JSON 500 hatası düzeltildi. Son kontrol hatalı yanıtın
cache/request-id başlıklarını ve iç exception ayrıntısı sızdırmamasını da doğrular.
SQL testleri InMemory/SQLite kullanmaz; SQL erişilemezse skip ederek geçmez.
Testler kendi rastgele kimlikli kullanıcı/hanelerini oluşturur, yalnız sahip oldukları
kimlik ve request-id kayıtlarını temizler; mevcut kullanıcı/hane silinmez.

Kapsam: Owner+Member ortak liste/ürün, JWT creator, UTC/Türkçe, duplicate ürün,
CRUD, quantity/metin sınırları, tamamlayan ve no-op, arşiv ve tüm yazma engelleri,
sayfalama/kapasite, conditional delete/cascade, 11 işlemin 401 kontrolü, IDOR ve
üyelik kaldırma, edit/completion ve edit/archive eşzamanlı çakışmaları, doğrudan
iki DbContext rowversion testi, üyelik çıkarma ile eşzamanlı yazma, production
HTTP reddi. Auth ve Household testleri aynı tam koşuda korunur.

Tekrarlama (proje kökünde; yerel SDK yoksa desteklenen sistem dotnet kullanın):

```powershell
.\.tools\dotnet\dotnet.exe build backend/Evora.slnx -c Release --no-restore
powershell -NoProfile -ExecutionPolicy Bypass -File backend/scripts/Test-Authentication.ps1
.\.tools\dotnet\dotnet.exe package list --project backend/Evora.slnx --vulnerable --include-transitive --format json --no-restore
```

Migration inspect/apply öncesinde mevcut `Set-DevelopmentEnvironment.ps1` ile ignored
development ortamını yükleyin; parolayı komut satırına yazmayın. Ardından:

```powershell
.\.tools\dotnet\dotnet.exe run --project backend/tools/Evora.Database -c Release --no-build -- inspect
# Yalnız incelenmiş, bekleyen migration varsa:
.\.tools\dotnet\dotnet.exe run --project backend/tools/Evora.Database -c Release --no-build -- apply
```

## Phase 4B entegrasyon notları

Mevcut auth API client ve single-flight refresh kullanılmalı. Query key'ler kullanıcı
ve aktif householdId kapsamlı olmalı; hesap/hane değişiminde eski sonuç gösterilmemeli.
Liste metadata ve ürün sayfası ayrı okunur. DTO concurrencyToken opak string'tir;
çözümlenip tarih/sayı olarak yorumlanmaz. DELETE'te ETag tırnakları zorunludur.
409'da güncel liste/ürünü yeniden okuyup kullanıcıya çakışma gösterin; eski isteği
otomatik overwrite ederek tekrarlamayın. Ürün değişiminden sonra parent metadata'yı
da invalidate edin. isCompleted açık bool gönderilir. Miktar JSON number, birim ayrı
string gönderilir. 404 üyelik iptali/yanlış kaynak olabilir; auth oturumunu gereksiz
silmek yerine mevcut hane sorgusunu yenileyin. Realtime yok; uygun invalidate/refetch gerekir.

## Dosyalar ve açık riskler

- Domain/Shopping/ShoppingList.cs
- Application/Shopping/Contracts.cs, ShoppingValidation.cs, ShoppingService.cs
- Infrastructure/Persistence/ShoppingConfiguration.cs, SqlShoppingStore.cs,
  EvoraDbContext.cs, Migrations/20261127134729_ShoppingLists.cs (+Designer/snapshot)
- Infrastructure/DependencyInjection.cs ve API/Program.cs, API/Shopping/ShoppingEndpoints.cs
- tests/Evora.Auth.UnitTests/ShoppingValidationTests.cs,
  tests/Evora.Auth.IntegrationTests/ShoppingFlowsTests.cs
- tools/Evora.Database/Program.cs; bu doküman ve README migration/doküman bağlantısı

Tüm yollar backend/src altında aksi belirtilmedikçedir. Mobile kaynakları ve lock
dosyaları değiştirilmedi. Repo başlangıçta tümüyle untracked olduğu için git diff
tek başına bu aşamanın farkını göstermez; kullanıcı dosyaları silinmedi.

Mobil npm güvenlik bulguları kapatılmadı/bastırılmadı. Phase 3C son kaydı: all 22
moderate, omit-dev 20 moderate, high/critical 0; glob/minimatch advisory kökleri
GHSA-3g3m-2fjr-6pw4 ve GHSA-g3hv-75wg-m249. Bunlar bağımlılık grafiği sayılarıdır;
22 bağımsız CVE veya 20 doğrulanmış Android runtime exploit demek değildir. Bu aşamada
npm audit tekrar çalıştırılmadı; güncel çözüm durumu yeniden değerlendirilmelidir.
Production SMTP/reset delivery halen eksik; production forgot-password güvenli
delivery yapılandırılmadan kullanıma hazır değildir. Development SQL erişimi/HTTP
production dağıtım ayarı değildir. Secret/JWT/SQL parolası repoya eklenmedi.

**Phase 4B geliştirmesi: GO. Production yayını: NO-GO.** Mobil alışveriş entegrasyonu
ve gerçek cihazda çok kullanıcılı alışveriş kabulü henüz yapılmadı; Phase 4B kapsamıdır.

Resmî teknik dayanaklar:
[EF Core concurrency](https://learn.microsoft.com/en-us/ef/core/saving/concurrency),
[SQL sp_getapplock](https://learn.microsoft.com/en-us/sql/relational-databases/system-stored-procedures/sp-getapplock-transact-sql?view=sql-server-ver16),
[ASP.NET Core parameter binding](https://learn.microsoft.com/en-us/aspnet/core/fundamentals/minimal-apis/parameter-binding?view=aspnetcore-10.0).
