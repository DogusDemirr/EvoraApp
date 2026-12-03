# Phase 5A — Household Task Management Backend

Tarih: 30 Kasım 2026. Kapsam yalnız backend görev yönetimidir. Mobil kaynaklar,
auth sözleşmeleri, CI ve mevcut alışveriş API'si değiştirilmedi. Yeni NuGet/npm
bağımlılığı eklenmedi. Phase 4D'nin iki fiziksel Android cihaz kabulü beklemektedir;
bu çalışma o kabulü tamamlanmış saymaz. P0 login olayı **izleniyor**, kapatılmadı.

## Mimari ve modeller

Domain → Application → Infrastructure bağımlılık yönü korunur. API yalnız DTO ve
Application servisini kullanır. `HouseholdTask`, istenen alanlara ek olarak
`RecurrenceAnchorUtc`, `RecurrenceStep`, `OccurrenceNumber`, `ClientRequestId`,
`CreateFingerprint` ve `IsDeleted` içerir. SQL `Version` rowversion'ı DTO'da Base64
`concurrencyToken` olarak döner; entity/fingerprint/tombstone doğrudan sunulmaz.

`TaskCompletionHistory`: Id, TaskId, JWT'den CompletedByUserId, CompletedAtUtc,
OccurrenceDueAtUtc, OccurrenceNumber; geri alma için nullable RevertedAtUtc ve
RevertedByUserId. Geçmiş tamamlanma anındaki son tarihi saklar. Yanıtlar UTC
DateTimeOffset'tir. Aktif görev `status`, `priority`, `recurrenceType` değerleri
isim olarak döner; sayısal veya bilinmeyen enum girişleri reddedilir.

## Tekrar, UTC ve geri alma

- Bu sürüm **UTC takvimine bağlı** tekrar sunar; timezone ID veya kullanıcının
  yerel duvar saatini sabitleyen bir takvim sunmaz. Daily UTC'de gün, Weekly
  interval × 7 gün, Monthly takvim ayı ekler. İstemci UTC'ye dönüştürülmüş tarih
  (`Z` / `+00:00`) göndermeli; sıfır dışı offset 400 alır. Görüntüleme yerel saate
  çevrilebilir; bu, yerel saatte tekrar garantisi değildir.
- Örnek: New York'ta 7 Mart 2026 14:00Z = 09:00; ertesi gün 14:00Z = 10:00.
  İlkbahar ve sonbahar DST farkları testlidir. Yerel her gün 09:00 istenirse ileride
  ayrı timezone/DST sözleşmesi gerekir; mevcut UTC davranışı sessizce değiştirilemez.
- İlk anchor ve artan step kullanılır: 31 Ocak → 28 Şubat → 31 Mart; artık yılda
  29 Şubat. 29/30/31 testlidir. Aralık 1–366; None için yalnız 1. Tekrarda due
  zorunlu, tek seferlikte nullable. Tarih aralığı 2000–9998; taşan sonraki tarih
  409 üretir, görev/geçmiş değişmez.
- Tamamlama geçmiş ekler ve sonraki occurrence'ı **aynı transaction** içinde
  ilerletir. Tekrarlayan görev Pending kalır; CompletedAt/By null olur; son tamamlayan
  geçmişten okunur. OccurrenceNumber artar. Kaçırılan occurrence'lar atlanmaz;
  sonraki tarih hâlâ geçmiş olabilir. Otomatik scheduler veya arka plan işi yoktur.
- Güncel token bile olsa tamamlanmış tek seferlik görev yeniden tamamlanamaz (409).
  `isCompleted:false`, yalnız Completed tek seferlik görevi Pending yapar; geçmişi
  silmez, geri alan JWT kullanıcısını ve zamanı kaydeder; occurrence numarası artar.
  Pending görevde geri alma ve tekrarlayan görevde geri alma 409'dur.
- Completed tek seferlik görev düzenlenemez; önce geri alınmalıdır. Silme yetkisi
  varsa silinebilir. Pending görevde due/recurrence/interval değişikliği anchor ve
  step'i sıfırlar, occurrence numarasını ve eski geçmişi korur.

## API sözleşmesi

Kök: `/api/households/{householdId}/tasks`. Tüm endpoint'ler JWT gerektirir.

| Metot/yol | İstek ve sonuç |
| --- | --- |
| GET kök | `page=1&pageSize=50`, optional `status=Pending\|Completed`, `assignedToUserId`, `dueBeforeUtc`; TaskPage<TaskView> |
| POST kök | CreateTask; 201 + Location + ETag, TaskView |
| GET `/{taskId}` | TaskView + ETag |
| PUT `/{taskId}` | Tam düzenleme alanları + concurrencyToken; TaskView + ETag |
| DELETE `/{taskId}` | `If-Match: "<Base64 token>"`; 204 |
| PATCH `/{taskId}/completion` | `isCompleted: true/false`, concurrencyToken; TaskView + ETag |
| GET `/{taskId}/history` | page/pageSize; TaskPage<TaskHistoryView>, occurrence numarası azalan |

Create gövdesi örneği (örnek kimlikler secret değildir; gerçek hane üye kimliği gerekir):

```json
{
  "clientRequestId": "791edcbd-0998-48f4-800d-05b16414665f",
  "title": "Bitkileri sula",
  "description": "Salon",
  "assignedToUserId": null,
  "dueAtUtc": "2026-12-01T08:00:00Z",
  "priority": "Normal",
  "recurrenceType": "Weekly",
  "recurrenceInterval": 1
}
```

Create'de priority/recurrenceType/interval varsayılanı Normal/None/1; clientRequestId
boş olmayan Guid olmalıdır. PUT bütün düzenlenebilir alanları ister; ClientRequestId,
creator, completedBy, status veya householdId istemci girdisinden değiştirilmez.
Başlık trim sonrası 1–150 karakter, kontrol karakteri yok; açıklama ≤2000 karakter,
satır sonu/tab hariç kontrol karakteri yok. Sayfalama 1–10000, pageSize 1–100.
Sıralama: son tarihi olanlar önce, due/created/id; history sınırlandırılmış sayfalıdır.

400: geçersiz giriş/token/atama; 401: JWT yok/geçersiz; 403: aynı hanede yetkisiz
edit/delete; 404: üye değil, yanlış hane, bulunamayan/silinmiş görev; 409: stale token,
durum/takvim çatışması, kapasite veya istek kimliği uyuşmazlığı. ProblemDetails ve
X-Request-ID döner; hane middleware'i no-store uygular. Silmede yalnız tek güçlü
tırnaklı ETag kabul edilir; wildcard/weak/multiple/missing token reddedilir.

## Yetki ve üyelik matrisi

| İşlem | Owner | Görevi oluşturan aktif Member | Diğer aktif Member | Üye olmayan/çıkarılmış |
| --- | --- | --- | --- | --- |
| Liste/detail/history | Evet | Evet | Evet | 404 |
| Oluştur/kendine veya aktif üyeye ata | Evet | Evet | Evet | 404 |
| Düzenle/sil | Evet | Evet | 403 | 404 |
| Tamamla/izin verilen geri alma | Evet | Evet | Evet | 404 |

Atanan kişi aynı hanenin aktif üyesi olmalıdır; farklı/çıkarılmış/rastgele kullanıcı
400 alır. Mevcut Creator/Owner edit yetkisi olmadan atama değiştirilemez. JWT `sub`
creator, completer ve reverter kaynağıdır; istemciden gönderilen kullanıcı alanları
yetki kazandırmaz. Görev kimliği başka hane URL'sine taşınarak erişilemez.

Üye çıkışı/çıkarma sırasında SqlHouseholdStore mevcut transaction içinde o hanedeki
atamaları null yapar ve UpdatedAtUtc/rowversion değiştirir. Bu, görev kapsamının
zorunlu tutarlılık bağlantısıdır; household HTTP sözleşmesi değişmedi. Önceki
tamamlayan/oluşturan kimlikleri geçmiş olarak kalır. Yeniden katılma eski atamayı
geri getirmez. Kullanıcı hard-delete FK Restrict ile engellenir; hesap silme/GDPR
politikasına bu aşamada yeni davranış eklenmedi.

## Concurrency ve retry

Task store, household/shopping ile aynı `Evora.Household.{id}` transaction applock
kaynağını kullanır: read Shared, write Exclusive, 4 sn timeout. Yetki kontrolü ve
yazma arasında üyelik değişemez. Buna ek olarak SQL rowversion ve EF concurrency
kontrolü vardır. Stale veya paralel ikinci tamamlama 409; otomatik overwrite/retry
yoktur. İstemci taslağını koruyup GET ile güncel kaydı almalı ve kullanıcıya yeniden
inceletmelidir; yeni token ile sessiz tekrar yapmamalıdır.

`(TaskId, OccurrenceNumber)` unique indeksi aynı occurrence için ikinci geçmişi
DB düzeyinde engeller. Geçmiş ve görev tek SaveChanges + transaction commit'idir.
Hata/overflow sırasında commit edilmez. Üyelikten ayrılma da aynı kilidi kullanır.
Household düzeyinde seri yazma mevcut mimariyle uyumludur; büyük hane yükleri için
ayrı performans kabulü gerekir.

POST retry: istemci bir mantıksal oluşturma için bir UUID üretir ve ağ retry'larında
aynısını gönderir. Unique anahtar `(HouseholdId, CreatedByUserId, ClientRequestId)`;
normalize ilk gövdenin SHA256 fingerprint'i saklanır. Aynı kimlik ve aynı gövde aynı
görevi güncel haliyle döndürür (201); farklı gövde 409. Timeout sonrası yeni UUID
üretmek farklı görev demektir. Silme tombstone bırakır; eski POST onu diriltemez.
Hane başına tombstone dahil 2000 görev sınırı vardır. Tombstone/history retention
ve arşivleme sonraki kapasite politikasıdır; şu anda otomatik veri silme yoktur.

## Migration ve gerçek SQL

Migration: **20261130063735_HouseholdTasks**. Yalnız HouseholdTasks ve
TaskCompletionHistory, check constraint, FK ve indeksler eklendi; eski migration'lar
korundu. Hane → görev → history Cascade; kullanıcı referansları Restrict. Başlık,
durum, tekrar aralığı, occurrence ve UTC offset için DB constraint'leri var.

Evora.Database aracı incelenen zincire yalnız bu migration'ı ekledi. Hedef koruması
yalnız `127.0.0.1,14333`/`localhost,14333`, Database **Evora** kabul eder; gerçek
DB_NAME bağlantı kontrolü migration'dan önce çalıştı. SQL ilk kontrolde erişilemedi;
Docker sağlıklı olduktan sonra bağlantı doğrulandı. Başka container başlatılmadı/
durdurulmadı ve başka veritabanına migration uygulanmadı.

Uygulama sonucu: mevcut auth/hane/shopping kayıt sayıları öncesi/sonrası eşit;
model/snapshot tutarlı; dört migration uygulanmış, pending **0**. Testler yalnız
kendi CSPRNG hesaplarını ve exact-owned hanelerini mevcut fixture cleanup'ıyla
temizler. Kullanıcı hesap/hane/alışveriş verilerine toplu temizlik yapılmadı.

## Doğrulama

Final koşu **222/222 PASS**, 0 failure, 0 skip: mevcut 155 + 67 yeni kontrol.
İlk koşuda 221 testin
220'si geçti; OpenAPI testindeki 1 hata yeni CreateTask Guid varsayılanından
kaynaklandı. Opsiyonel Guid varsayılanı kaldırıldı ve tüm görev yollarının OpenAPI
şemasına girdiğini doğrulayan regresyon eklendi. Hata bastırılmadı.

| Kontrol | Sonuç |
| --- | --- |
| Backend Release build | PASS; 0 warning, 0 error |
| Tüm backend testleri | **222/222 PASS**, 0 failure, 0 skip; gerçek SQL integration dahil |
| Mobil kritik auth CI komutu | 99/99 PASS; kaynak/CI değiştirilmedi |
| Mobil TypeScript ve lint | PASS |
| NuGet vulnerable + transitive taraması | PASS; 8 proje, raporlanan açık paket 0, kaynak hatası 0 |
| Gerçek HTTP `/health/live`, `/health/ready` | 127.0.0.1:5091 üzerinde 200 Healthy |
| Gerçek HTTP development OpenAPI | 200 |
| Fiziksel Android | Bu backend aşamasında TEST EDİLMEDİ |

Mobil başlangıç envanterindeki **132 dosyanın hash'i değişmedi**. Önceki testler
değiştirilmedi; yalnız TaskRulesTests, TaskFlowsTests ve TaskContractTests eklendi.
99 kritik mobil test yeniden geçti; tüm 363 mobil test yeniden çalıştırılmadı.
Kabul için açılan 5091 portundaki geçici Release API örneği health kontrollerinden
sonra yalnız kendi executable yolu doğrulanarak kapatıldı. SQL servisi durdurulmadı.

Test kapsamı: JWT kimliğiyle oluşturma/atama; validation; filtre/paging;
creator/Owner/Member matrisi; IDOR ve tüm anonymous endpoint'ler; çıkarılma/ayrılma
ve tekrar katılma; tamamlama/geri alma/history; günlük/haftalık/aylık, leap-year ve
DST; paralel POST retry ve completion; stale update/delete; tarih taşmasında rollback;
bozuk JSON'da güvenli hata. Mevcut auth/household/shopping testleri silinmedi.

Windows PowerShell, proje kökünden (kurulu .NET 10 SDK ile):

```powershell
dotnet build backend/Evora.slnx -c Release --no-restore
dotnet test --solution backend/Evora.slnx -c Release --no-restore
dotnet package list --project backend/Evora.slnx --vulnerable --include-transitive

# Kök .env yalnız gitignore altında; değerleri yazdırmayın.
. ./backend/scripts/Set-DevelopmentEnvironment.ps1
dotnet run --project backend/tools/Evora.Database -c Release -- inspect
# Yalnız incelenmiş migration ve doğrulanmış hedefte gerektiğinde: ... -- apply
./backend/scripts/Start-Development.ps1
```

Bu bilgisayarda pinli SDK için `./.tools/dotnet/dotnet.exe` kullanıldı. Script execution
policy engelinde yalnız ilgili process çağrısına `powershell.exe -NoProfile
-ExecutionPolicy Bypass -File ...` verildi; makine/user execution policy değiştirilmedi.
Global dotnet SDK seçimi düzeltilmeden EF subprocess çalışmadı; EF için lokal dotnet
dizini yalnız process PATH/DOTNET_ROOT'una eklendi. İlk NuGet sandbox kaynak erişimi
başarısızdı; izinli ağ erişimiyle resmi kaynak taraması başarıyla tekrarlandı.

## Phase 5B entegrasyon notları ve açık riskler

- Mobil ekran/dependency/env/DEMO verisi değiştirilmedi. Phase 5B ileride DTO'daki
  string enumları, nullable assignment, UTC tarihleri ve TaskPage formatını kullanmalı.
  Auth/household QueryClient izolasyonu mevcut kalmalı; task cache anahtarı kullanıcı
  ve hane kimliğini içermeli. Bu aşamada mobil task bağlantısı eklenmedi.
- Current token PUT/PATCH gövdesinde, DELETE If-Match'te gönderilmeli. Completion
  tekrar eden görevde Pending + yeni DueAt döndürür; ayrı geçmiş görüntülenebilir.
  UTC tekrar kısıtı kullanıcıya açıkça anlatılmalı. Task idempotency UUID retry boyunca
  sabit tutulmalı; 409 otomatik kaydetme ile gizlenmemeli.
- Production SMTP hâlâ eksik/blokaj. P0 login izleniyor. Phase 4D iki fiziksel cihaz
  alışveriş kabulü bekliyor; mobil 363/363 önceki baseline'dır, bu aşamada yalnız
  kritik 99 test ve TS/lint yeniden çalıştırıldı.
- Son npm audit (Phase 4D): all **22 moderate**, omit-dev **20 moderate**; high/critical
  0. Bu aşamada npm audit yeniden taranmadı; bulgular kapatılmadı/bastırılmadı.
- Development SQL sertifika istisnası/LAN HTTP üretime taşınmamalı; üretim TLS,
  SMTP, key yönetimi, restore/backup ve cihaz kabulü ayrı release gereksinimleridir.
- **Phase 5B mobil entegrasyon geliştirmesi için GO:** backend sözleşmesi, migration
  ve testler hazır. Bu yalnız geliştirme kararıdır. **Production/release NO-GO:**
  yukarıdaki güvenlik/SMTP, P0 izleme ve fiziksel cihaz kabul koşulları sürer.
  İki cihaz kabulü tamamlandı varsayılmaz. Phase 5B uygulanmadı.

## Dosya kapsamı

Yeni dosyalar: Domain/Tasks/HouseholdTask.cs; Application/Tasks altında Contracts,
TaskRules, TaskService; Infrastructure/Persistence altında SqlTaskStore ve
TaskConfiguration; API/Tasks/TaskEndpoints; HouseholdTasks migration ve designer;
TaskRulesTests, TaskFlowsTests, TaskContractTests; bu doküman.

Mevcut dosyalardaki sınırlı bağlantılar: API/Program.cs endpoint/middleware;
Infrastructure/DependencyInjection.cs servis kaydı; EvoraDbContext DbSet'leri;
model snapshot; SqlHouseholdStore üyelik çıkışında atama temizliği;
Evora.Database/Program.cs incelenmiş migration zinciri ve koruma kontrolleri.
Auth, shopping, mobil, paket/lock dosyaları ve CI değiştirilmedi.

## Resmi teknik kaynaklar

- [EF Core concurrency / SQL rowversion](https://learn.microsoft.com/en-us/ef/core/saving/concurrency)
- [EF Core transactions](https://learn.microsoft.com/en-us/ef/core/saving/transactions)
- [DateTimeOffset.AddMonths](https://learn.microsoft.com/en-us/dotnet/api/system.datetimeoffset.addmonths?view=net-10.0)
- [.NET timezone arithmetic](https://learn.microsoft.com/en-us/dotnet/standard/datetime/use-time-zones-in-arithmetic)
