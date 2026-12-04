# Phase 6E öncesi Git, kanıt ve karar durumu

4 Aralık 2026. Bu çalışma yalnız durum doğrulaması, secret incelemesi ve commit/push hazırlığıdır. Yeni özellik, migration, paket güncellemesi veya veritabanı temizliği yapılmadı. Önceden mevcut kullanıcı değişiklikleri korundu.

## GitHub ve yerel Git

- Repository: **DogusDemirr/EvoraApp** — https://github.com/DogusDemirr/EvoraApp
- origin fetch/push: `https://github.com/DogusDemirr/EvoraApp.git`.
- Mevcut güvenli branch: **`fix/p0-auth-incident-3`**. Local upstream henüz yok.
- HEAD ve son commit: **`00cc9d44bf54ca75898ce6c0d4ebe914c76ece1a`**, `EVORA Phase 6D - Mevcut geliştirmeler ve P0 öncesi yedek`.
- `git ls-remote --heads origin` gerçek remote'da yalnız **`backup/phase-6d-p0-auth-investigation`** branch'ini, aynı commit hash'iyle döndürdü. Remote üzerinde fix branch henüz yok. Yerel ve remote backup ucu aynı; mevcut geçmişte tek commit bulunuyor.
- İlk backup push mevcut. Sonraki düzeltmeler **commit edilmemiş, dolayısıyla GitHub'a push edilmemiş**. HEAD, remote geçmişi, backup branch veya başka ekip branch'i değiştirilmedi.

Henüz commit edilmemiş kapsam: P0 offline mutation düzeltmesi ve tanı olayları, auth regresyonları; beş sekmeli Bugün/Alışveriş/Görevler/Finans/Diğer yapısı; eski route uyumluluğu; native takvim filtreleri ve aynı aralıkla rapor yenileme; en altta renkli halka grafik; rehber/legal/logout'ın Diğer'de toplanması; kabul araçları ve raporlar. Yeni SVG dependency'si ve lock dosyası da bu değişikliklerin parçası. Eski `(tabs)/settings.tsx` silinmesi root `settings.tsx`'e taşınmanın parçasıdır; ekran implementasyonu kaybolmadı.

Bu aşamanın yetkisi **commit/push için hazırlık** olduğundan commit veya push yapılmadı. Mevcut branch üzerinde gözden geçirilmiş değişiklikler staging için hazırlanır; yayın/stable etiketi verilmez. Önerilen commit açıklaması ve exact aday listesi ignored `.artifacts/pre-phase-6e/` altında tutulur. Staged içerik ayrıca taranır. Sonraki açık commit/push talimatında upstream yeni fix branch için kurulur; normal fast-forward push kullanılır, `--force` kullanılmaz. Remote o zamana kadar değişmişse yeniden incelenir.

## Secret incelemesi

- Git'in izlediği ve commit adayı yeni dosyalar; yerel ignored `.env` / User Secrets içindeki bilinen secret değerleriyle içerik eşleşmesi açısından tarandı. Secret değerleri çıktılanmadı.
- JWT literal, private key, yaygın sağlayıcı tokenları, hassas config/build/backup yolu ve literal parola/connection-string adayları kontrol edildi.
- İlk commit'in 345 blob'u ayrıca HEAD üzerinden okundu; engelleyici bulgu **0**. Bu bir Git geçmişini yeniden yazma işlemi değildir.
- Güncel aday taramasında engelleyici bulgu **0**. 62 review işareti önceki 52 test/config örneği ve 10 yeni sentetik test/parola değişkeni referansı olarak incelendi. Sekiz metadata işareti package-lock'taki glob deprecation metninin kamuya açık iletişim adresidir; kullanıcı verisi değildir. Dosyalar topluca taramadan dışlanmadı.
- `.env`, `.env.local`, development yerel config, User Secrets, `.artifacts`, test credential/manifest/API çıktıları, SQL backup'ları, sertifika/private key/keystore, node_modules/bin/obj/.expo ve diğer build çıktıları commit adayları arasında yok. Yalnız boş/güvenli config örnekleri izleniyor.
- Kabul dokümanlarındaki UUID/adresler sentetik ve silinmiş TEST kayıtlarına aittir; parola, token veya gerçek kullanıcı verisi içermez. Yerel TEST credential dosyası önceki temizlikte zaten kaldırılmıştır.

Tarama pratik bir secret incelemesidir; her tür bilinmeyen sırrı matematiksel olarak dışlayan garanti değildir. Audit zafiyetleriyle secret taraması ayrı kontrollerdir; secret taramasının PASS olması npm risklerini kapatmaz.

## Test kanıtları — bu görevde yeniden koşturulmadı

| Kanıt | Son kaydedilmiş sonuç | Güncellik sınırı |
| --- | --- | --- |
| Tüm backend | **374/374**, 0 fail/skip; 146 unit + 9 contract + 219 gerçek SQL entegrasyon | `.artifacts/p0-auth-incident-3/backend.log`; bugünkü bu incelemede yeniden çalıştırılmadı |
| Tüm mobil | **559/559**, 43 suite | `donut-all-final.log`; halka grafik sonrası, son logout taşımasından önceki tam koşu |
| Kritik auth suite | **105/105**, 11 suite; P0 sırasında üç ardışık 105 koşusu da mevcut | `.artifacts/phase-6d-2/auth-final.log` ve P0 final koşuları; son logout taşıması sonrası tam auth paketi yeniden koşturulmadı |
| Son logout/menü değişikliği sonrası ilgili regresyon | **38/38**, 4 suite | auth-navigation, auth-redirect-regression, greeting-profile, bottom-tabs; `logout-more-tests.log` |
| Gerçek finans API/SQL kabul | **40/40** | Sentetik personal/shared veri ile; test verileri artık silinmiş durumda |
| Gerçek API DTO'larıyla light/dark halka render | **8/8** | `donut-real-render.log`; fiziksel cihaz yerine geçmez |
| Kullanıcının Android finans dashboard kabulü | **PASS — kullanıcı bildirimi** | İki fiziksel cihaz kabulü olarak genellenemez |
| Kabul verisi temizliği sonrası API | **12/12** | Temizlik raporundaki gerçek endpoint/retained-token kontrolleri; test suite toplamına eklenmez |
| Son TS / lint | **PASS / PASS** | Logout taşımasından sonraki loglar; bu görevde yeniden koşturulmadı |
| Son Android Hermes | **PASS** | Halka grafik bundle'ı; son logout taşıması sonrasında tekrar export yapılmadı |
| Son Expo Doctor | **19/20**, exit 1 | Expo 58.1.0 → önerilen ~58.1.1, Router 58.0.33 → ~58.0.34 farkları açık |

Bu rakamlar birbirine eklenmez; alt paketler ve kabul kontrolleri örtüşür. Güncel bütün çalışma ağacının 559/105/374 ile yeniden sınandığı iddia edilmiyor. Commit/push bir test sonucu üretmez. 6E'ye başlamadan önce son staged HEAD üzerinde tam backend/mobil ve auth suite iki koşu, Release build, TS/lint, Doctor/Hermes ve ilgili SQL/native kabul yeniden doğrulanmalı.

Temizlikte altı migration, pending 0 ve model/snapshot tutarlılığı doğrulanmıştı; 19 kapsam dışı tablonun digest'i korundu, constraint ihlali 0 idi. Bu görevde veritabanına tekrar bağlanılmadı veya temizleme/migration yapılmadı.

## Phase 6E'nin kesin kapsamı

Kaynak: [PHASE_6_ROADMAP.md, bölüm 7](PHASE_6_ROADMAP.md). Yol haritası 2 Aralık'taki plan belgesidir; girişindeki “6B–6G uygulanmadı”, eski test sayıları ve “HEAD yok” ifadeleri tarihsel baseline'dır. Bugünkü 6B–6D/Git durumunu temsil etmez. Bu inceleme yol haritasını veya kapsamını sessizce yeniden yazmadı.

**6E = Private medya altyapısı**, beş iş paketi:

1. **Domain/state machine:** Attachment, tipli hedef FK'leri, kota rezervasyonu; UploadPending → Quarantined → Processing → Ready/Rejected → DeletePending → Purged geçişleri. Ready öncesi indirme kapalı.
2. **Infrastructure:** tek private storage adapter; staging/clean ayrımı; fail-closed scanner/decoder; EXIF temizliği ve thumbnail; outbox, lease ve orphan reconciliation; SQL/blob crash/retry tutarlılığı.
3. **API:** yetkili reservation → sınırlı upload → finalize/bind → yetkili metadata/thumbnail/content → delete. Global 16 KiB sınırı yalnız upload için dar kapsamda ele alınır; auth limiti büyütülmez. Üyelik her yeni indirmede yeniden doğrulanır; binary log veya tokenlı public URL yok.
4. **Mobil:** profil/hane görseli ve Expense fiş/PDF; durum gösterimi; SDK58 ImagePicker/DocumentPicker adayları, gerekirse ayrıca Camera. Permission deny/cancel, bozuk/büyük dosya, yüklerken logout/üyelik iptali, restart ve pending. İlk sürümde kalıcı disk upload kuyruğu yok.
5. **Kabul:** gerçek storage/scanner entegrasyonu ile emulator sonuçları ayrı; anonim erişim, URL/upload bypass, MIME spoof, EXIF, decompression bomb ve aktif PDF testleri. Gerçek servis doğrulanmadan PASS yok.

Çıkış kriteri: private dosyaya anonim/public URL erişimi olmaması; profil orijinali ile hane avatar türevinin ayrılması; purge'ün orijinal/türev/version'ları kapsaması ve başarısızlık alarmı. Yol haritası tahmini 3–4 hafta; sağlayıcı/hukuk bekleme süresi hariç. Bu bir teslim tarihi taahhüdü değildir.

### Önkoşullar ve henüz bulunmayan kanıt

- Onaylı **storage sağlayıcısı, bölge, veri işleyen ve veri transferi** kararı.
- **Dosya politikası, kota, scanner seçimi** ve bunların fail-closed kabul planı.
- Profil/hane/Expense kaynaklarının hedef yetki sözleşmeleri ve tipli binding kararı.
- Gerçek servislerin güvenli test ortamı ve operasyon/purge/restore planı; teknik sağlayıcı seçimi hukuki onayın yerine geçmez.
- G2: yeni migration öncesinde hedef/backup-restore/review ve son regresyonlar. G3: native SDK/peer/lisans/audit ve cihaz izin/performance/a11y kabulü. G0/G4 açıkken gerçek veri entegre pilot/production açılmaz.

Depoda bu 6E önkoşullarının tamamını kapatan onay/kabul kanıtı saptanmadı. Önceki finans kabulü storage/scanner veya medya transfer onayı yerine geçmez. Bu görevde provider hesabı/kaynak/paket oluşturulmadı.

## Production blokajları ve karar

| Blokaj | Son kanıt / durum |
| --- | --- |
| npm audit | SVG kurulum çıktısında **21 moderate** sürüyor; önceki all/prod 21 raporu da açık. Bu görevde audit yeniden çalıştırılmadı; yeni prod sonucu iddia edilmiyor. Bastırma/force fix yok. |
| Production SMTP | Güvenli gerçek reset teslimi/SMTP ve teslimat kabulü yok; development inbox production çözümü değil. |
| Hukuki inceleme | Veri sorumlusu/iletişim, retention, işleyen/transfer/bölge ve hukuki metin onayları açık. Medya kişisel veri/EXIF/PDF riskleri için özellikle gerekli. |
| İki fiziksel Android | Finans dashboard kabulü kullanıcı tarafından PASS; ikinci cihaz/model/OS ile ortak auth-hane-shopping-task senkronizasyon ve native medya kabul kanıtı yok. G0 kapanmadı. |
| Ek teknik kapılar | Doctor patch uyumu, son staged içerikle tam regresyonlar ve mevcut P0 kaydındaki native kapanış matrisi; storage/scanner/purge/restore kabulü açık. |

**GO:** güvenli Git hazırlığı ve 6E'nin sağlayıcı/politika/yetki tasarım kararlarının netleştirilmesi.

**NO-GO:** şu an Phase 6E implementasyonuna başlama; açık medya önkoşulları tamamlanmadan gerçek dosya/veri aktarımı, entegre pilot veya production. Backup ve son düzeltmelerin GitHub'a gitmiş olması da bu kapıları kendiliğinden kapatmaz. Önce gözden geçirilmiş fix commit'i/yedeği ve güncel baseline, sonra 6E önkoşullarına dair açık karar gerekir.
