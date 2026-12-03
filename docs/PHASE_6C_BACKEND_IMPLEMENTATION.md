# Phase 6C — Finance Extension Backend

Tarih: **2 Aralık 2026**. Durum: **yalnız izole, üretim dışı backend kapsamı tamamlandı**. Bu, mobil finans entegrasyonunun veya production kabulünün tamamlandığı anlamına gelmez.

## 1. Kapsam ve baseline

[6A mimarisi](PHASE_6A_PLATFORM_ARCHITECTURE.md), [yol haritası](PHASE_6_ROADMAP.md) ve [6B raporu](PHASE_6B_BACKEND_IMPLEMENTATION.md) incelendi. Son kullanıcı isteğinin açık backend sınırıyla **6C-01/02** uygulandı: RecurringExpense, PaymentReminder, takvim önizleme/üretim, manuel ödeme onayı, yaklaşanlar ve ödeme geçmişi. Yol haritasındaki 6C-03/04/05 mobil işleri uygulanmadı. Recurring income onaylı model olmadığından eklenmedi. Scheduler opsiyoneldir; bu uygulamada worker, outbox, otomatik catch-up, push veya e-posta yoktur. Mevcut TaskRules değiştirilmedi.

Başlangıç kanıtı `.artifacts/phase-6c/` altında:

- Release build: exit 0, 0 uyarı/0 hata (`baseline-build.log`).
- Backend: **299/299**, 0 fail/skip, exit 0 (`backend-before.log`).
- Kritik mobil auth: **99/99**, 10 suite, exit 0 (`auth-before.log`).
- Gerçek SQL: beş applied, pending 0, model/snapshot tutarlı (`baseline-inspect.log`).
- Kaynak SHA-256 envanteri: `source-before.json`. Git HEAD yok ve bütün proje untracked; mevcut kullanıcı değişiklikleri commit/reset ile değiştirilmedi.

Yeni geliştirmeye bu kontroller geçtikten sonra başlandı. Auth, router, SecureStore, mobil UI, task/shopping davranışları ve mevcut beş migration korunmuştur. Yeni bağımlılık yoktur.

## 2. Yeni tablolar ve ilişkiler

Migration: **`20261202145157_FinanceSchedules`**. Up yalnız iki tablo ve bunların constraint/indexlerini ekler; eski tabloları güncellemez, otomatik geçmiş gider veya kullanıcı verisi seed etmez.

| Tablo | Sorumluluk | Bütünlük |
| --- | --- | --- |
| `RecurringExpenses` | Space/category, decimal tutar ve currency taslağı, açıklama, ankraj, Daily/Weekly/Monthly, interval, inclusive EndDate, IANA TimeZone, ActiveFrom, Active/Paused/Cancelled, creator, UTC metadata, revision/version ve create idempotency | Space/currency ve Space/category composite FK; `(SpaceId,CreatedByUserId,ClientRequestId)` unique; rowversion; money/date/interval/state CHECK |
| `PaymentReminders` | Plan occurrence'ının kategori/tutar/açıklama snapshot'ı; OccurrenceDate=DueOn; Pending/Paid/Cancelled; nullable SettledExpenseId/PaidBy/PaidOn/PaidAtUtc; ödeme replay fingerprint/sürümü; revision/version | `(ScheduleId,OccurrenceDate)` unique; non-null SettledExpenseId unique; schedule/category/currency/expense aynı Space composite FK; ödeme alanları ile status uyumu CHECK; rowversion |

Creator ve payer mevcut Users'a bağlıdır; bütün yeni FK'ler **Restrict/NO ACTION** kullanır. Üye çıkarılması veya plan iptali gerçek gideri cascade ile silmez. Payment history ayrı, ikinci bir parasal ledger değildir: Paid reminder + mevcut canonical Expense ve FinanceChange üzerinden okunur.

Eski altı FinanceCore tablo aynı kalır: FinanceSpaces, ExpenseCategories, Expenses, Incomes, Budgets, FinanceChanges. Yeni entity geçmişleri mevcut FinanceChanges'a eklenir. Bu audit API'den değiştirilemez; DBA'ya karşı immutable ledger garantisi değildir.

## 3. API sözleşmesi

Her yol iki protected kökte de vardır:

- `/api/me/finance`
- `/api/households/{householdId}/finance`

| Yol | Metot | İşlev |
| --- | --- | --- |
| `/recurring-expenses` | GET | Sayfalı planlar; `page`, `pageSize`, optional `state` |
| `/recurring-expenses` | POST | Açık/idempotent plan oluşturma |
| `/recurring-expenses/{id}` | GET | Yetkili detay |
| `/recurring-expenses/{id}` | PUT | Yalnız kategori, tutar, currency, açıklama taslağını düzenle |
| `/recurring-expenses/{id}/state` | POST | Paused / Active + ResumeFrom / Cancelled geçişi |
| `/recurring-expenses/{id}/history` | GET | Sayfalı audit |
| `/recurring-expenses/{id}/preview` | GET | Zorunlu `fromDate`, `toDateExclusive`; occurrence tarihleri, previewToken ve concurrencyToken |
| `/recurring-expenses/{id}/generate` | POST | Önizlemedeki aralık/token ve If-Match ile reminder üret; mevcut occurrence'ı yeniden kullan |
| `/payment-reminders` | GET | Sayfalı kayıtlar; `scheduleId`, `status`, `fromDate`, `toDateExclusive`; DueOn/Id sırası |
| `/payment-reminders/{id}` | GET | Yetkili reminder detayı |
| `/payment-reminders/{id}/history` | GET | Reminder audit geçmişi |
| `/payment-reminders/{id}/pay` | POST | Açık PaidOn onayıyla tek Posted Purchase Expense oluştur ve bağla |

**12 yeni işlem/kök, toplam 24**; önceki 54 FinanceCore işlemiyle **78 finance method/path işlemi**. OpenAPI iki scope ve decimal string alanları için doğrulandı. Analytics `/reports`, recurring income, bağımsız reminder oluşturma veya fiziksel delete endpoint'i yoktur.

Girdi sözleşmeleri:

- POST plan: `categoryId`, string `amount`, `currencyCode`, nullable `description`, `anchorDate`, `frequency`, `interval`, nullable `endDate`, `timeZone`, non-empty UUID `clientRequestId`.
- PUT plan: `categoryId`, string `amount`, `currencyCode`, nullable `description`. Ankraj/frequency/interval/end/timezone bu sürümde değişmez; farklı takvim için açık yeni plan gerekir. Mevcut occurrence kimliğini yeniden yorumlama yoktur.
- State: `state`, yalnız resume için `resumeFrom`. Generate: `fromDate`, `toDateExclusive`, `previewToken`. Pay: `paidOn`.
- PUT/state/generate/pay güçlü **`If-Match: "<concurrencyToken>"`** gerektirir. Eksik/bozuk/weak/wildcard sürüm 400, eski sürüm 409. Resource yanıtı ETag taşır. POST plan 201 ve Location; diğerleri 200.
- Bilinmeyen JSON alanları reddedilir; actor/user/space/household body'den seçilemez. Yetkisiz 401; erişilemeyen scope/resource 404; güncel üyenin rol yetersizliği 403; validation 400; concurrency/business çatışması 409. Mevcut `finance.*` kodlarına ek `finance.preview_stale`, `finance.pending_limit` vardır.
- Paid replay istisnası: aynı PaidOn ve ilk başarılı isteğin geçerli ETag'i veya güncel ETag'i tekrar gelirse aynı bağlantı/current Expense döner. Farklı PaidOn veya ilgisiz sürüm 409; replay ikinci ödeme değildir.
- Page size en fazla 100; sayfa en fazla 100000. Tarih filtreleri half-open, enumlar tam adlarıyla case-sensitive'dir. Request body sınırı, JWT, production HTTPS ve no-store middleware korunmuştur.

## 4. Yetki ve izolasyon

| İşlem | Personal | Household |
| --- | --- | --- |
| Plan/reminder/liste/geçmiş/önizleme | Yalnız sahibi | İlgili hanenin güncel üyeleri |
| Plan create/edit/pause/resume/cancel | Sahibi | Güncel Owner |
| Açık reminder üretimi | Sahibi | Güncel Owner |
| Bekleyen reminder'ı ödendi onaylama | Sahibi | Güncel Owner veya Member; Expense oluşturma yetkisiyle tutarlı |
| Canonical gideri sonraki düzenleme/void | Eski 6B kuralı | Hâlen üye olan gider creator veya Owner; 6B sözleşmesi korunur |

Household Owner başka kişinin Personal alanına erişemez. Hane değişimi kişisel alanı taşımaz. Her işlem güncel üyeliği ve server'ın seçtiği SpaceId'yi kontrol eder; GUID bilmek erişim sağlamaz. Üyelik iptalinde ortak read/write/history/pay reddedilir, kişinin Personal alanı ve auth `/me` çalışmaya devam eder. Hane işlemleri üyelik değişimleriyle aynı `Evora.Household.*` transaction app-lock'ını kullanır; kişisel işlemler kullanıcıya özgü finance lock kullanır.

## 5. Tekrar, tarih ve durum kuralları

- **Finans takvim günü DateOnly'dir.** Daily=N gün, Weekly=7×N gün, Monthly=N takvim ayı; interval 1–1200. Desteklenen tarihler 2000–9998. EndDate inclusive; sorgu/üretim aralığı `[fromDate,toDateExclusive)`.
- Her occurrence orijinal ankrajdan hesaplanır. 31 Ocak 2024 → 29 Şubat → 31 Mart; yıllık 29 Şubat ankrajı 2028'de tekrar 29 Şubat'a döner. Önceki clamp edilmiş tarihe AddMonths yapıp drift oluşturulmaz.
- Planın IANA TimeZone/UTC değeri create'te doğrulanır ve sabittir. DueOn için saat/dakika veya UTC'ye çevrilmiş gece yarısı tutulmaz; DST'nin olmayan/çift duvar saati problemi bu sözleşmede yoktur. UTC yalnız create/update/pay/audit anları içindir. İleride saatli bildirim ayrı DST politikası gerektirir.
- `nextPaymentDate`, plan timezone'unda bugünden ve ActiveFrom'dan itibaren **nominal sonraki takvim vadesidir**; paid/overdue hesap özeti değildir ve plan bir tahsilat servisi değildir. Gerçek bekleyen vade listesi `payment-reminders?status=Pending` ile DueOn sırasından okunur; geçmiş `status=Paid` ile okunur. Alan timezone değişse bile eski planın timezone'u ve mali günleri taşınmaz.
- GET veya uygulama başlatılması veri üretmez. Kullanıcı önce GET preview, sonra aynı aralık/previewToken ve If-Match ile POST generate yapar. Preview hash plan ID/revision/aralık/tarihleri bağlar; değişen planın eski preview'u reddedilir. Bu token auth secret veya kullanıcı onayının kriptografik kanıtı değildir; authenticated açık POST onay sınırıdır.
- Bir üretim aralığı en fazla **366 gün ve 100 occurrence**. Aşım sessiz truncate edilmez, 400 olur. Plan başına en fazla **1000 Pending**; aşım 409. Geçmiş aralık ancak açık preview/generate ile üretilebilir ve sadece reminder yaratır; otomatik geçmiş Expense yoktur.
- Pause yeni preview/generate'i engeller; mevcut Pending kayıtlar açıkça ödenebilir. Resume, ileriye giden explicit ResumeFrom ister (`>= ActiveFrom`, varsa `<= EndDate`); eski reminder'lar korunur, sonraki preview yalnız bu tarihten itibaren occurrence verir. Atlanan dönemler kendiliğinden doldurulmaz. Resume tek başına yeni kayıt üretmez; generation ayrıca önizleme/onay ister.
- Cancel terminaldir. Pending reminder'lar aynı transaction'da Cancelled olur; Paid ve bağlı Expense korunur. Paused/Cancelled için nominal nextPaymentDate null'dır. Aynı duruma veya Cancelled'dan yeniden Active'e geçiş 409.
- Plan düzenleme yalnız **henüz üretilmemiş** reminder snapshot'larını etkiler. Üretilmiş tutar/kategori/tarih sessizce yeniden yazılmaz. Arşiv kategoride yeni üretim/ödeme reddedilir; yetkili Owner kategoriyi tekrar açabilir. Geçmiş kaybolmaz.

## 6. Para, idempotency ve atomiklik

Mevcut decimal(19,4), pozitif tutar/iş limiti, dokuz currency alt kümesi/minor-unit kontrolü ve JSON invariant decimal string korunur. Schedule/reminder gerçek gider değildir ve Expense toplamına eklenmez. Currency farklı scope'lar arasında birleştirilmez. İlk plan oluşunca da Space currency değişimi kilitlenir; plan taslağına yeni currency etiketi takılmaz.

Plan POST aynı actor/request ID ve normalize edilmiş aynı içerikle aynı kaydı döner; farklı içerik 409. Generation `(ScheduleId,OccurrenceDate)` unique ve scope transaction kilidiyle idempotenttir; eşzamanlı tekrar aynı reminder ID'lerini döner. Generate planın revision'ını değiştirmez; yalnız yeni reminder'ların audit'ini yazar.

Pay işlemi aynı scope transaction'ında **Expense + Expense audit + reminder Paid/link + reminder audit** yazar. Reminder snapshot tutarı/currency/kategori kullanılır; client tutar/actor gönderemez. Farklı paid tarihli yarışta tek winner vardır. Audit son insert'i başarısız olsa bile daha önce yazılmış Expense rollback edilir. Tek Expense bağı farklı reminder'a tekrar bağlanamaz. Bu yaklaşım EF'nin [explicit transaction](https://learn.microsoft.com/en-us/ef/core/saving/transactions) ve [rowversion concurrency](https://learn.microsoft.com/en-us/ef/core/saving/concurrency) mekanizmalarını kullanır.

Mevcut Expense API'si sonradan bu gideri değiştirebilir/refund/void yapabilir; 6B yetkileri değişmedi. Reminder, orijinal ödeme onayı olayını ve bağlantıyı korur; **Paid, Expense hâlâ Posted demek değildir**. Pay replay mevcut Expense'in güncel status/tutarını döner. Expense void edilince reminder otomatik açılmaz ve ikinci gider üretilmez. İleride raporlar canonical Expense/status üzerinden saymalı; Reminder.Amount ikinci toplam kaynağı değildir.

## 7. Migration, yedek ve veri koruması

Eski zincir aynen korundu: InitialAuth → HouseholdManagement → ShoppingLists → HouseholdTasks → `20261202120143_FinanceCore`. Yalnız yeni FinanceSchedules migrationı ve güncel snapshot eklendi. Evora.Database reviewed allowlist altılı zincire genişletildi; untracked target-table guard ve mevcut FinanceCore dahil **17 tablo** sayı koruması eklendi. Target guard gevşetilmedi: yalnız **127.0.0.1/localhost,14333 / Evora**.

Kanıtlar:

1. Gerçek EVORA COPY_ONLY/CHECKSUM yedeği ve RESTORE VERIFYONLY başarılı (`backup-restore-final.log`). Yedek gerçek EVORA'nın özel SQL volume'unda; repoya/host dosyasına kopyalanmadı.
2. Yedek doğrudan containerlar arası binary stream ile bu çalışma için oluşturulmuş **network none / host ports yok** validation containerına taşındı ve gerçekten restore edildi. Gerçek geliştirme DB'si restore edilmedi.
3. Restore kopyasında **5→6 yükseltme**, eski 17 tablonun satır sayıları ve boş olmayan tablolardaki sıralı satır JSON SHA-256 karşılaştırması geçti (`isolated-upgrade-pass.log`); boş tabloların COUNT=0/NULL digest durumu ayrıca karşılaştırıldı. Seed yok.
4. Ayrı yeni portsuz containerda **boş Evora → altı migration / 19 uygulama tablosu** geçti (`isolated-empty.log`).
5. Gerçek geliştirme EVORA'sında tekrar taze checksum yedeği alındı, target/model doğrulandı, reviewed migration uygulandı; eski 17 tablonun sayıları korundu (`migration-apply.log`). Backup `evora-pre-schedules-apply-62d8326a0fed43dda004392d29a70f43.bak` özel EVORA SQL volume'unda tutulur; erişim/retention operasyon sahibine aittir.
6. Tüm testler sonunda gerçek DB **6 applied / 0 pending / snapshot tutarlı** (`database-final.log`). Başlangıç/son 17 eski tablonun satır/içerik hash karşılaştırması da aynı çıktı (`actual-fingerprints-final.log`, `actual-fingerprints-after.log`).
7. Test-owned cleanup sonrası RecurringExpenses ve PaymentReminders sayıları **0/0** (`test-cleanup.log`). Yalnız SqlAuthApp'in ürettiği test user/household scope'ları temizlendi; gerçek kullanıcı kayıtları silinmedi. Yeni FK sırası için cleanup'a reminder → schedule adımları eklendi.

İki yeni geçici container kimlik doğrulamasıyla kaldırıldı; içlerindeki restore kopyaları ve geçici yedekler kaldırılmış oldu. Gerçek `evora-dev-sqlserver-1` sağlıklı ve loopback14333'te kaldı; önceki validation containerı/PayAhead/başka projeler değiştirilmedi. Startup otomatik Migrate/EnsureCreated yoktur. Veri oluşmuşken Down migration ile tablo silme önerilmez; forward düzeltme veya doğrulanmış kontrollü restore tercih edilir.

## 8. Testler ve son doğrulama

| Kontrol | Sonuç | Artifact |
| --- | --- | --- |
| Tam backend | **344/344**, 0 fail/skip, exit 0 | `backend-final.log`, 3m21s |
| Birim | **129/129**; 105 eski + 24 takvim vakası | Tam backend; `unit-first.log` |
| API sözleşme | **8/8**; 7 eski + 1 yeni | Tam backend; `contracts.log` |
| Gerçek SQL entegrasyon | **207/207**; 187 eski + 20 schedule/payment vakası | Tam backend, gerçek SQL provider |
| Mobil tam paket | **490/490**, 37 suite, exit 0 | `mobile-all.log` |
| Kritik auth önce/sonra | **99/99 + 99/99**, 10 suite; 490'ın alt kümesi | `auth-before.log`, `auth-after.log` |
| TypeScript / ESLint | **PASS**, exit 0 / 0 | `typecheck.log`, `lint.log` |
| Release build | **PASS**, 0 uyarı/0 hata | `build-final.log` |
| Migration/snapshot/pending | **PASS**, 6 applied / 0 pending | `database-final.log` |
| Gerçek standalone Release HTTP | **PASS**, health/live/ready 200 | `health.json`, `api-server.log` |
| NuGet transitive güvenlik | **PASS**, 8 projede bildirilen vulnerable kayıt yok, exit 0 | `nuget.json` |
| Expo Doctor | **20/20 PASS** | `doctor.log` |
| Android Hermes | **PASS**, `.hbc` export, exit 0 | `hermes-final.log` |
| npm audit all / omit-dev | **21 moderate / 21 moderate**, high/critical0; audit exit1, risk açık | `npm-audit-all.json`, `npm-audit-prod.json` |
| Fiziksel Android / iki cihaz | **NOT TESTED** | Önceki G0 gate'i açık |

Eski **299 backend** testi korunur; artış **24 unit + 1 contract + 20 SQL = 45**. 207 SQL vakası mevcut auth/household/shopping/task/FinanceCore regresyonlarını da içerir; bu sayılar 344'e ayrıca eklenmez. HTTP integration kısmı WebApplicationFactory/TestServer, persistence gerçek SQL Server'dır. Ayrı health kontrolü gerçek loopback HTTP sunucusuyla yapılmıştır. Kontrol için başlatılan geçici Release API kapatıldı; LAN/telefon testi iddia edilmez.

Yeni kabul kapsamı: günlük/haftalık/aylık, ankraj/ay sonu/leap/DST takvim günleri, sınır/aralık ve overflow; explicit üretim, idempotent create/generate, concurrent generate/pay/state, 409/stale preview, payment history/upcoming, pause/resume/cancel, snapshot korunması, void sonrası replay; Personal/Household/non-member/başka hane/çıkarılmış üye; JPY/KWD/CLF roundtrip, decimal/currency ve doğrudan SQL constraint bypass; anonim erişim, bilinmeyen actor alanı; audit insert hatasında Expense+payment rollback.

### İlk başarısız denemeler ve düzeltmeleri

- EF migration add'in build adımı genel build hatası verdi; bağımsız Release build geçti ve migration derlenmiş modelden `--no-build` ile üretildi. Migration iki kez oluşturulmadı; eski migration değiştirilmedi.
- Backup helper'da Windows PowerShell/.NET Framework statik RNG API farkı görüldü; instance CSPRNG ile düzeltildi. Secret yazdırılmadı. Yeniden backup/restore başarılı.
- İlk izole veri koruma kontrolü boş tablo hash'lerinin NULL eşitliği nedeniyle yanlış fark verdi. Salt okunur gerçek/kopya karşılaştırması aynı veriyi doğruladı; helper NULL/COUNT=0 kontrolüyle düzeltildi ve izole yükseltme provası tekrar PASS verdi. Kontrol sorgusunun ayrılmış RowCount alias'ı da `[RowCount]` yapıldı. Gerçek DB bu teşhis sırasında değiştirilmedi.
- İlk odak SQL paketi **18/19 PASS, 1 FAIL**: raw SQL decimal parametresinin iki basamakla fixture'ı yuvarlaması. Test açık decimal(19,4) ile düzeltildi; constraint gevşetilmedi. Ek concurrency vakasıyla son tam pakette yeni **20/20 SQL** geçti.
- İlk Hermes sandbox koşusunda compiler permission denied; gerekli yetkiyle yeniden koşu exit0 verdi. İlk hata logu saklandı; sahte PASS veya audit suppression yok.

## 9. Dosyalar ve tekrar çalıştırma

Yeni kaynaklar: Domain `FinanceSchedules.cs`; Application `ScheduleContracts.cs`, `ScheduleRules.cs`, `FinanceScheduleService.cs`; Infrastructure `FinanceScheduleConfiguration.cs`; API `FinanceScheduleEndpoints.cs`; migration ve designer; üç yeni unit/contract/SQL test dosyası; bu rapor.

Mevcut dosyalardaki sınırlı değişiklikler: FinanceService partial/view uzantısı, IFinanceStore portları, SqlFinanceStore sorguları/currency kilidi, DbContext kayıtları, ortak money CHECK sabitinin mapping içinde kullanımı, FinanceEndpoints registration/ETag, current model snapshot, Evora.Database reviewed-chain/data guard, SqlAuthApp scoped cleanup ve FinanceContractTests'in sonraki faz route kontrolü. Önceki FinanceCore endpoint assertion'ları korunmuştur.

Repository kökünden, yalnız process kapsamındaki mevcut development environment ile:

```powershell
. ./backend/scripts/Set-DevelopmentEnvironment.ps1
$env:DOTNET_ROOT = Join-Path (Get-Location) '.tools/dotnet'
$env:PATH = $env:DOTNET_ROOT + ';' + $env:PATH
./.tools/dotnet/dotnet.exe build backend/Evora.slnx -c Release --no-restore
./.tools/dotnet/dotnet.exe test --solution backend/Evora.slnx -c Release --no-restore
./.tools/dotnet/dotnet.exe run --project backend/tools/Evora.Database -c Release --no-build -- inspect
```

Migration zaten uygulandı; tekrar add/update/apply gerekmez. Paket yükseltmesi, mobile source/config/lock değişikliği veya production deployment yapılmadı. Hash karşılaştırmasında eski beş migration ve mobil kaynaklar aynı, silinen kaynak dosyası yoktur. Git geçmişi olmadığı için varsayımsal git diff/commit sayısı kullanılmadı; detay `source-preservation.json` artifact'ındadır.

Son envanter: **313 başlangıç dosyası; 10 mevcut dosyada değişiklik, 12 yeni dosya, 0 silinen dosya**. Mobilde değişen dosya **0**, eski migrationlarda değişen dosya **0**; güncel snapshot değişikliği kasıtlıdır. Doğrulama API'si kapandıktan sonra 5080'de listener bulunmadığı da kontrol edildi.

## 10. Açık riskler ve sonraki aşama kararı

- **G0 açık:** iki fiziksel Android, native SecureStore, P0/login saha kabulü ve yeni finans mobil akışları NOT TESTED. Backend testleri bunları kapatmaz.
- **npm 21 moderate açık:** glob/minimatch/terser ve araç zinciri ataları; all ve omit-dev aynı bildirimi veriyor. Sayılar 21 bağımsız exploit kanıtı değildir; çalışma ortamı değerlendirmesi/uyumlu çözüm ayrı iş. Audit kapatılmadı, force fix uygulanmadı.
- **Production SMTP yok:** mevcut UnavailableResetDelivery devam ediyor; gerçek reset e-postası teslimatı blokajdır.
- **KVKK/gizlilik/retention onayı yok:** gerçek finans verisi pilotundan önce amaç/erişim/işleyen/silme envanteri ve hukuki inceleme gerekir. Soft void/cancel fiziksel imha değildir; mali geçmiş/backup retention tamamlanmış değildir.
- **Production operasyonları açık:** TLS, least privilege SQL/Developer edition lisansı, backup erişim/retention, alarm/audit ve yük/performance kabulü. Development SA/TrustServerCertificate/LAN HTTP production ayarı değildir.
- Scheduler/push/ödeme/banka/FX yoktur. Pending/upcoming yalnız açık üretim yapılmış reminder'ları listeler; sunucu açılması otomatik işlem üretmez. 1000 pending üst sınırının yük testi veya production kapasite garantisi verilmez.

**İzole Phase 6C backend teslimatı için GO.** 6A yol haritasına uygun sonraki izole backend işine ancak kapsamı ayrıca onaylanarak geçilebilir; bu çalışma yeni faz başlatmaz. **Entegre mobil finans pilotu ve production için NO-GO**: G0/G4, güvenlik/SMTP/hukuk/operasyon kapıları açık. Bu rapor yol haritasındaki bütün 6C mobil teslimatlarının tamamlandığı anlamına gelmez.
