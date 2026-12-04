# Finans Dashboard Kabulü — Güvenli Temizlik

4 Aralık 2026. Kullanıcı Android kabul testlerinin tamamını PASS olarak bildirdi ve yalnız bu kabul için oluşturulan geçici kayıtların temizlenmesini açıkça istedi. **Temizlik tamamlandı.**

## Önce doğrulanan kapsam

Manifest: `.artifacts/finance-dashboard-acceptance/owned.json`, fixture etiketi `c35d206b550f47e58bd319cb0d3259de`.

| Sahiplik | Yalnız bu kabule ait kimlik |
| --- | --- |
| TEST owner | `cd81cb3b-30b9-4e67-9165-7c08d45ab7c9` |
| TEST member | `a9c5962c-3c6b-47e5-993c-80cd12026f28` |
| TEST outsider | `36521492-268e-458a-993a-10eda982d13e` |
| TEST hane | `f1e6cbce-d3bc-467a-967e-243b89dd08d2` |
| Owner kişisel FinanceSpace | `0a262b5b-6f59-4099-83fd-e240f512008b` |
| TEST hane ortak FinanceSpace | `0a8835cd-7e06-40cd-9b62-fc54954e7994` |

Bu kimlikler sentetik kabul kayıtlarıdır; gerçek kullanıcı verisi veya giriş sırrı değildir. Önce salt okunur transaction/rollback önizlemesi çalıştırıldı. Sonra silme transaction'ında aynı kontroller tekrarlandı:

- Üç hesabın tam Id/e-posta/TEST adı, hane oluşturucusu, alanların kişisel/ortak sahipliği eşleşti.
- Gider, bütçe, plan ve reminder kimlik/kapsam çiftleri ilk manifest ile birebir eşleşti. Sonradan eklenmiş veya başka kabule ait kayıt yoktu.
- 16 kategorinin bu TEST alanlarında varsayılan kodlardan üretildiği ve oluşturucularının TEST kullanıcıları olduğu doğrulandı.
- TEST hanesinde gerçek/başka kullanıcı, TEST hesaplarında başka hane veya ek FinanceSpace yoktu. TEST hanesinde alışveriş/görev kaydı bulunmadı.
- Veritabanındaki **Users'a bağlı tüm FK kolonları** incelendi; bu hesaplara işaret eden kapsam dışı gerçek veya başka test kaydı yoktu. FinanceChanges içinde farklı aktör bulunmadı.
- Diğer yerel owned/manifest JSON dosyalarında owner kimliğine referans bulunmadı. Veritabanı ilişkileriyle birlikte değerlendirilerek başka testlerde ortak kullanılan hesap/alan olmadığı doğrulandı.

Hedef yalnız `evora-dev-sqlserver-1`, SQL Server 2022 CU28 Developer Edition / **Evora**. Başka container, PayAhead veya başka veritabanına işlem yapılmadı.

## Gerçekte silinen kayıtlar

SERIALIZABLE transaction, XACT_ABORT ve sahiplik guard'larıyla yalnız tam manifest kapsamı temizlendi. Beklenmeyen ilişki veya manifest farkında işlem reddedilecek şekilde çalıştırıldı.

| Tablo | Silinen |
| --- | ---: |
| Users | 3 |
| Households | 1 |
| HouseholdMembers | 2 |
| HouseholdInvitations | 1 |
| FinanceSpaces | 2 |
| ExpenseCategories | 16 |
| Expenses | 18 |
| Incomes | 0 |
| Budgets | 4 |
| RecurringExpenses | 2 |
| PaymentReminders | 2 |
| FinanceChanges | 52 |
| RefreshTokenSessions | 10 |
| PasswordResetTokens | 1 |
| AuthAuditEvents — TEST hesapları/ilk kabul request'leri | 20 |

Önizlemede 9 oturum / 19 audit vardı; silmeden önce yalnız TEST kimliğini doğrulamak ve silme sonrası eski token reddini test edebilmek için bir login daha yapıldı. Bu login'in oluşturduğu ek oturum/audit de temizlendi; gerçek silme sayıları yukarıda gösterilir.

Son doğrulama sırasında geçersiz refresh denemesi bir anonim audit kaydı oluşturdu. Yalnız bu doğrulama isteğinin sunucudan alınan exact requestId'siyle eşleşen **1 ek audit** de ayrı kontrollü işlemle temizlendi. Sahipliği belirlenemeyen eski anonim audit satırlarına dokunulmadı.

Yalnız bu üç TEST hesaba ait olduğu XML metadata'sından doğrulanan yerel DPAPI `credentials.xml` dosyası da kaldırıldı. Parolalar/tokenlar raporlanmadı. Kayıt manifest'i ve hassas olmayan tanı kanıtları audit için tutuldu; klasör veya kaynak kod topluca silinmedi.

## Veri koruma ve bütünlük sonuçları

| Kontrol | Sonuç |
| --- | --- |
| Kapsam dışı 19 tablo: güncel işlem öncesi / sonrası satır sayısı + SHA-256 digest | **PASS — birebir aynı** |
| TEST kullanıcı/hane/alan ve ilişkili finans/auth artık sorguları | **PASS — tamamında 0** |
| DBCC CHECKCONSTRAINTS, tüm constraint'ler | **PASS — 0 ihlal** |
| Disabled/untrusted FK/check constraint | **0** |
| Başlangıçtaki kaynak/test/script/package dosyaları hash kontrolü | **293 dosya, 0 değişiklik** |
| Gerçek kullanıcı/hane/alışveriş/görev/finans kayıtları | Kapsam dışında bırakıldı; digest'leri korundu |

Karşılaştırma seed günündeki eski snapshot ile değil, **bu temizleme işleminin hemen öncesindeki güncel verilerle** yapıldı. Kullanıcının arada yaptığı gerçek değişiklikler korunur. Hash hesapları SQL içinde gerçekleşti; satır içerikleri veya secret değerleri çıktılanmadı.

## API ve migration doğrulaması

Mevcut API üzerinden **12/12 kontrol PASS**: başlangıç readiness, exact TEST login kimliği ve `/me`; sonrasında `/health`, `/health/live`, `/health/ready` 200; silinen hesaba ait halen süre olarak geçerli eski access token ile `/api/auth/me`, kişisel rapor ve TEST hane raporu **401**; silinen refresh token **401**; anonim rapor **401**; kapsam dışı veri koruma karşılaştırması PASS.

Gerçek LAN üzerinden de `http://192.168.1.155:5080/health`, `/health/live`, `/health/ready` **200** doğrulandı. `/ready` projede tanımlı olmadığı için 404; doğru readiness `/health/ready`.

Mevcut inspect aracı yalnız okuma modunda çalıştırıldı: gerçek SQL bağlantısı başarılı; model/snapshot tutarlı; **pending migration 0**. Aynı altı migration uygulanmış durumda:

1. `20261118131107_InitialAuth`
2. `20261127112751_HouseholdManagement`
3. `20261127134729_ShoppingLists`
4. `20261130063735_HouseholdTasks`
5. `20261202120143_FinanceCore`
6. `20261202145157_FinanceSchedules`

Migration oluşturulmadı/uygulanmadı; kaynak kod, auth davranışı, bağımlılıklar veya mevcut migration dosyaları değiştirilmedi. Bu veri temizliği için build/birim testleri tekrar çalıştırılmadı; onların yerine gerçek SQL ilişki/bütünlük, API ve dosya hash kontrolleri çalıştırıldı. Kontrollerde başarısızlık yok.

## Kanıt ve kullanım sonrası durum

Operasyon betikleri ve güvenli çıktılar Git ignored `.artifacts/finance-dashboard-cleanup/` altında: `preview.log`, `execute.log`, `outside-before.log`, `all-after.log`, `integrity.log`, `migration-after.log`, `api-results.json`, `result.json`, `final-result.json`. Temizlik planı kaynak ağacına veya migration'a eklenmedi.

Android kabulü kullanıcı bildirimiyle **PASS**, temizlik **PASS**. `test@evora.test` ve diğer iki geçici hesap artık mevcut değildir; yerel giriş yardımcısının credential dosyası da kaldırıldı. Telefon eski TEST oturumunu tutuyorsa sonraki API çağrısı reddedilir; normal gerçek hesabınızla giriş yapabilirsiniz. Eski seed/cleanup betikleri yeniden çalıştırılmamalı; retained manifest ve bu rapor tarihsel kanıttır.
