# Phase 5B.1 — UI/UX, localization ve hukuki hazırlık

Tarih: 2 Aralık 2026. Kapsam: mevcut mobil arayüz, yerelleştirme, hukuki **taslaklar** ve regresyon doğrulaması. Yeni backend modülü, migration, SignalR, ödeme veya Premium eklenmedi. Fiziksel Android kabulü bu çalışma sırasında yapılmadı.

## Baseline ve kapsam güvenliği

- Başlangıçta `git status`, proje talimatları, gerçek görev API sözleşmesi ve Phase 5B kaynakları incelendi. Repository'de HEAD/commit bulunmuyor; dosyalar untracked. Commit, push veya staging yapılmadı.
- Çalışan kaynakların kopyası ve SHA-256 envanteri, ignore kapsamındaki `.artifacts/phase-5b-1/baseline/` ve `baseline.json` altında alındı. Bu envanter Git checkpoint'i değildir; secret dosyaları kopyalanmadı.
- Mevcut 436 mobil test vakası korundu; yeni davranışlara göre native picker ve artık çalışmayan demo bildirim beklentileri güncellendi. Önceki 222 backend testi korundu.
- Backend ve CI kaynaklarında hash değişikliği yok. Authentication session, HTTP retry/refresh, SecureStore auth depolaması, timeout, auth store/system/hooks ve hane/shopping/task cache izolasyon algoritmaları değiştirilmedi. Auth ekran metinleri yerelleştirildi, navigator'a yalnızca herkese açık iki yasal rota ve dil aboneliği eklendi.
- Gerçek kullanıcı/hane kayıtları değiştirilmedi. SQL doğrulaması yalnızca rastgele kimlikli geçici test kayıtlarıyla ve sahiplik kontrolleriyle yapıldı. PayAhead veya diğer containerlara müdahale edilmedi.

## Tarih ve saat seçici

Yeni `EvoraDateTimePicker`, görev oluşturma/düzenleme formundaki elle yazılan tarih-saat alanlarının yerini aldı. Eski `EvoraDateField` yalnızca önceki bileşen kataloğu/test kullanımları için bırakıldı; gerçek görev formu onu kullanmıyor.

| Paket | Kesin kurulu sürüm | Kullanım |
| --- | --- | --- |
| `@react-native-community/datetimepicker` | 9.2.1 | Android native takvim/saat, iOS spinner |
| `expo-localization` | 58.0.5 | Cihaz dili, TR/EN native locale bildirimi |
| `rtl-detect` | 1.1.2 | Localization'ın yeni geçişli bağımlılığı |
| `cross-spawn` | 7.1.2 (önce 7.0.6) | Dar kapsamlı güvenlik güncellemesi |

Native paketler `npx.cmd expo install` ile mevcut SDK 58 resolver'ından kuruldu. Expo 58.1.0, React Native 0.88.1, React 19.3.0 ve TypeScript 6.0.3 değişmedi. `app.json` config plugin'leri kullanıldı; elle `android/` veya `ios/` oluşturulmadı.

Resmi kaynaklar: [SDK 58 DateTimePicker](https://docs.expo.dev/versions/v58.0.0/sdk/date-time-picker/), [SDK 58 Localization](https://docs.expo.dev/versions/v58.0.0/sdk/localization/), [DateTimePicker resmi Android API](https://github.com/react-native-datetimepicker/datetimepicker). Her iki modül SDK 58 Expo Go kapsamındadır. Eski bir development build yeni native modülleri içermez; yeniden build gerekir. Config plugin değişiklikleri de native yeniden build gerektirir.

Davranış:

- Takvim ve saat ayrı açılır. Tarih değişimi mevcut saati, saat değişimi mevcut tarihi korur. İkisi de boş bırakılabilir; son tarih seçilecekse tarih ve saat birlikte geçerli olmalıdır. “Temizle” her ikisini kaldırır; iptal/Android geri mevcut seçimi değiştirmez.
- Düzenlenen görevin mevcut yerel tarihi/saat değeri gösterilir. Yalnızca başlık değiştiğinde sunucudaki UTC saniye/kesir bilgisi aynen korunur. Eski kaydın DST'de belirsiz yerel saate denk gelen bilinen UTC anı da korunur.
- Yeni seçimler cihazın **yerel saat dilimiyle** ortak `tasks/dates.ts` üzerinden UTC'ye çevrilir. Sabit Türkiye offset'i yoktur. Geçersiz günler ve yeni DST boşluk/çakışma saatleri sessiz normalizasyon yerine hata verir.
- Görev formundaki yalnız oturum belleği kullanan draft/attempt sorguları açık `skipToken` kullanır; dev “No queryFn” uyarısı giderildi. Bu kayıtlar için ağ sorgusu yapılmaz; mevcut scope/key, kalıcılık ve logout temizliği değişmedi.
- Backend UTC recurrence ve ay sonu ankrajı değiştirilmedi. Ocak 31 → Şubat 28 → Mart 31 gerçek API testinde doğrulandı. DST değişiminde aynı yerel saati garanti etmiyoruz.
- Klavye kapatılır; dokunma alanları ortak button bileşenlerini kullanır. Geç callback, eski dialog dismissal ve unmount korumaları vardır. Dil değişimi açık native dialog'u kapatır, formu temizlemez.
- Uygulama tema tercihi native Appearance'a iletilir. Gerçek cihazdaki picker teması, küçük ekran ve TalkBack davranışı **NOT TESTED**.
- Android native ay/gün adları OS veya uygulamanın Android diline bağlıdır; bu kütüphanede Android için JS `locale` parametresi yoktur. EVORA kontrolleri ve seçili değerin biçimi TR/EN değişir. Expo Go'da telefon/Expo Go dili farklıysa native ay adları farklı kalabilir. Custom build'de TR/EN supportedLocales tanımlıdır; yalnızca EVORA içi seçimle tüm Android sistem dialoglarının dilinin değiştiği iddia edilmez. iOS picker'a locale verilir. Web native picker desteklenmediğini açıkça gösterir.

## DEMO temizliği ve Settings

Dashboard'daki sabit hatırlatma kartı kaldırıldı. Dashboard, Shopping, Tasks, Household, profil/Ayarlar ve Onboarding gerçek kullanımda DEMO etiketi veya demo notice göstermez. Gerçek sorgu hatalarında mock veriye dönüş eklenmedi. Testte demo store'a yerleştirilen sahte hane/görev/notice gerçek ekranlara sızmıyor.

Bildirim ekranı “Yakında / Coming soon” olarak salt okunurdur; sahte çalışan anahtar, izin isteme veya planlama yoktur. Ayarlar'daki demo reset ve design-state girişleri kaldırıldı. Development bileşen kataloğu ve test fixture'ları korunmuştur; bunlar gerçek API ekranı değildir.

Ayarlar: **Hesap** (gerçek profil, hane), **Uygulama** (dil, tema, bildirimin gerçek durumu), **Yardım** (isteğe bağlı rehber), **Yasal** (iki ayrı belge), çıkış. Doğrulanmış iletişim kanalı olmadığı için sahte iletişim bağlantısı eklenmedi.

## TR / EN mimarisi

- `src/i18n/tr.ts`, `en.ts`, `ux.ts`: merkezi, tipli metin kaynakları. Mevcut domain copy importları uyumlu catalog adaptörleri olarak korundu. Yeni dil eklenmesi aynı şema ve key-parity testini gerektirir.
- `runtime.ts`: mevcut tercih üzerinden catalog okuma, `useLocale`, tarih/saat/sayı biçimleri. Uygulamanın kendi eski hata mesajları `extra.ts` üzerinden eşlenir; API makine kodları mevcut domain error eşlemeleri üzerinden kullanıcı mesajlarına çevrilir. Ham sunucu hata metni yeni UI'ya taşınmadı.
- Menü, onboarding, auth/kayıt/şifre, hane/davet, alışveriş, görev, durum/modal, Settings, rehber ve hukuki ekranlar iki dilde sunulur. Greeting yerel saatte dört mevcut zaman aralığını TR/EN kullanır.
- Kullanıcı adı, hane/liste/görev başlığı, not, açıklama ve sunucudaki kullanıcı içeriği çevrilmez. Otomatik metin eşleme yalnızca uygulama tarafından üretilen hata/notice noktalarında kullanılır; genel kullanıcı metnine uygulanmaz.
- Ayrı SecureStore anahtarı `evora.preferences.language.v1` yalnızca `tr`/`en` tutar; token veya kişisel veri içermez. Dil cihaz tercihidir ve hesaplar arasında ortaktır. Logout dili sıfırlamaz. Auth token anahtarı/işlem kuyruğu değişmedi.
- Açık tercih yoksa desteklenen cihaz dili kullanılır; diğer diller TR'ye düşer. AppState dönüşünde cihaz dili tekrar okunur. Açık tercih yeniden başlatmada yüklenir. Geç okuma daha yeni kullanıcı seçimini ezmez. Depolama işlemi UI/auth restore'u bekletmez; süre aşımı/başarısızlıkta tercihin kalıcılığının doğrulanmadığı bildirilir.
- Dil için provider `key` değişimi, logout, router reset veya query-key değişimi yoktur. Açık görev formu taslağı, hane seçimi ve auth epoch korunur; ekstra domain API çağrısı oluşmaması test edildi.

## İsteğe bağlı kullanım rehberi

Ayarlar'dan açılan modal: 1. Hoş geldin, 2. Hane oluştur/katıl, 3. Üye davet et, 4. Alışveriş listesi, 5. Ürün ekle/tamamla, 6. Görev oluştur/ata, 7. Son tarih/tekrar, 8. Tamamlama/geçmiş.

İleri, geri, kapat, adım göstergesi, kaydırma, ekran okuyucu etiketleri ve Android `onRequestClose` bulunur. İlk açılışta zorunlu değildir. Dil değişimi açık rehberin metinlerini günceller, adımını ve oturumu korur. Gerçek Android geri tuşu/TalkBack manuel kabul bekler; otomatik test callback sözleşmesini doğrular.

## Ayrı hukuki taslaklar ve veri envanteri

`/legal/kvkk` ve `/legal/privacy` oturum açmadan erişilebilir. Kayıt formunda **alanlardan önce** okunabilir bağlantılar bulunur; gereksiz genel rıza kutusu eklenmedi. `legal/documents.ts` iki belgeyi TR/EN olarak ayrı tutar. Her ikisi **hukuki inceleme bekleyen geliştirme taslağıdır, üretime uygun/onaylı değildir**.

| Koddan doğrulanan faaliyet | Veri / mevcut teknik davranış | Açık iş |
| --- | --- | --- |
| Hesap ve güvenlik | E-posta, görünen ad, kullanıcı kimliği, Identity parola hash'i, kilitlenme; refresh/reset token hash'leri | Amaç bazlı hukuki sebep, retention ve production SMTP |
| Hane/davet | Hane adı/açıklama, üyelik/rol, davet hash'i, oluşturan kişi/kullanım/süre | Paylaşım ve yetkili alıcıların hukuki açıklaması |
| Alışveriş | Listeler, ürün, miktar/birim/not, işlemi yapan kullanıcı/zaman | Silme ve geçmiş saklama politikası |
| Görev | Atama, tarih/tekrar/öncelik, tamamlama/geri alma geçmişi | Soft-delete/geçmişin silme ve anonimleştirme tasarımı |
| Güvenlik audit/rate limit | Olay türü, request/user/session-family kimliği ve zaman; IP, API rate limiting partition'ında işlenir | Audit şemasında IP alanı yok; hosting/proxy logları ve üretim saklaması ayrıca envanterlenmeli |
| Cihaz | Access token bellekte; refresh SecureStore; dil kodu ayrı anahtarda; query/form/aktif hane oturum belleğinde | Hesaplar arası içerik izolasyonu mevcut; dil cihaz tercihi |
| Geliştirme/tedarikçiler | Yerel .NET, SQL Server/Docker, Expo araçları; Android paylaşımında kullanıcının seçtiği uygulama | Üretim hosting/SMTP/veri işleyenler ve ülkeler henüz doğrulanmadı |

Token geçerlilik süresi otomatik DB kaydı silme süresi değildir. Genel purge, kullanıcıya açık hesap silme veya doğrulanmış anonimleştirme süreci yoktur; FK/geçmiş kısıtları ayrıca ele alınmalıdır. Reklam, analytics, ödeme, AI veya gerçek bildirim entegrasyonu eklenmedi.

**Üretim öncesi TODO:** veri sorumlusunun gerçek unvanı ve adresi, temsilci gerekiyorsa kimliği, gerçek başvuru/iletişim kanalı, her amaç için hukuki sebep, gerçek hizmet sağlayıcılar/alıcılar, varsa yurt dışı aktarım mekanizması/ülkeleri, kategori bazında saklama/yedek/silme/anonimleştirme süreçleri ve süreleri. Hiçbiri uydurulmadı; UNBUILT TEAM adı doğrulanmış veri sorumlusu kimliği sayılmadı.

Aydınlatma açık rıza yerine geçmez; taslak olası hukuki şartları doğrulama bekleyen seçenekler olarak belirtir. Hukuki inceleme, bu teknik çalışmanın yerine geçmez. Başvurulan resmi kaynaklar: [KVKK aydınlatma yükümlülüğü](https://www.kvkk.gov.tr/Icerik/2033/Aydinlatma-Yukumlulugu-), [aydınlatma/rıza kamuoyu duyurusu](https://www.kvkk.gov.tr/Icerik/6765/AYDINLATMA-YUKUMLULUGUNUN-YERINE-GETIRILMESI-HAKKINDA-KAMUOYU-DUYURUSU), [aydınlatma usul/esasları tebliği](https://www.kvkk.gov.tr/Icerik/4132/aydinlatma-yukumlulugunun-yerine-getirilmesinde-uyulacak-usul-ve-esaslar-hakkinda-teblig).

## Değişen dosyalar

- Yeni: `mobile/src/components/EvoraDateTimePicker.tsx`, `UsageGuide.tsx`, `DesignStates.tsx`; `settings/SettingsScreen.tsx`; `legal/documents.ts`, `LegalScreen.tsx`; `app/legal/kvkk.tsx`, `privacy.tsx`; `i18n/{tr,en,ux,extra,runtime,types}.ts`.
- Güncellenen: `state/preferences.ts`; `app/_layout.tsx`, `auth/AuthNavigator.tsx`; `providers/AppProviders.tsx` (yalnızca aşağıda açıklanan unmount temizliği); `tasks/{dates,validation,forms,screens,components,DashboardTasks,copy}`; `shopping/{copy,forms,DashboardShopping,SyncStatus}`; `households/{copy,components,QueryFeedback}`; `auth/copy.ts`, `i18n/index.ts`.
- Yerelleştirilen UI: auth/şifre/onboarding/hane/davet/dashboard/shopping/settings ekranları, ortak `Page`, `ui`, `domain`, `ChoiceChips`, `HomeIllustration` ve metin okuyan route bileşenleri. Bunların dil abonelikleri render güncellemesi içindir; sağlayıcı remount'u eklemez.
- Testler: yeni picker/localization/legal-help-language/provider-cleanup testleri ve native-picker fixture; mevcut navigation, screens-and-theme, tasks-dates, router fixture, Jest setup güncellendi.
- Yapılandırma: yalnızca mobile `package.json`, `package-lock.json`, `app.json`. Backend kaynakları, API sözleşmesi ve veritabanı şeması değişmedi.

## Otomatik doğrulama

| Kontrol | Sonuç |
| --- | --- |
| Auth baseline `npm.cmd run test:auth-regression` | PASS — 99/99, 10 suite |
| Auth değişiklik sonrası aynı komut | PASS — 99/99; ayrıca ara çalıştırma 99/99 |
| `npm.cmd run typecheck` | PASS |
| `npm.cmd run lint` | PASS |
| `npm.cmd test -- --ci --detectOpenHandles` | PASS — 490/490, 37 suite, exit 0; açık handle uyarısı yok |
| Backend `dotnet test --solution backend/Evora.slnx -c Release --no-restore` | PASS — 222/222, 0 skip/0 fail |
| Backend `dotnet build backend/Evora.slnx -c Release --no-restore` | PASS — 0 uyarı / 0 hata |
| `npx.cmd expo-doctor` | PASS — 20/20 |
| `npx.cmd expo export --platform android --output-dir .artifacts/phase-5b-1-android-release-check --max-workers 2` | PASS — son Android Hermes `.hbc` üretildi |
| Gerçek LAN API / SQL | PASS — 14 güvenli kabul kontrolü |
| Mevcut migration ve snapshot | PASS — 4 migration applied, 0 pending; model/snapshot tutarlı |
| Fiziksel Android / iOS | NOT TESTED |

Mobil baseline 436'dan 490'a çıktı: **54 yeni test vakası**. Tarih/saat açma, seçme, iptal/clear/back callback, düzenleme, geç callback, boş değer, yerel↔UTC, ay sonu, DST boşluğu/çakışması, bilinen UTC anının korunması, TR/EN key parity, cihaz dili/tercih/geri yükleme, giriş hataları, demo sızıntısı, ayrı yasal taslaklar/kayıt öncesi erişim, rehber ve oturum/form izolasyonu kapsanır. Ayrıca provider unmount/Strict Mode timer regresyonları eklendi. Mevcut auth güvenlik regresyonları da çalıştırıldı.

İlk geniş UI denemesinde üç test, sekme olmayan sayfada Settings sekmesi aradığı için düzeltildi. İlk tüm-suite çalıştırmasındaki eski paylaşım başlığı beklentisi, TR'de mevcut “EVORA hane daveti” sözleşmesi korunarak ve EN karşılığı eklenerek düzeltildi. Hatalar gizlenmedi. Yeni Android geri callback testi event'i doğrudan Modal'a gönderir; event bubbling uyarısı bastırılmak yerine test düzeltildi.

İlk 488 assertion tamamlandıktan sonra hem standart hem `--detectOpenHandles` çalıştırmaları açık kaldı. Yalnız bu test süreçleri durduruldu; bunlara başarılı exit kodu atfedilmedi. Başta düşünülen proxy/terminal açıklaması doğrulanmadı. Sonraki timer trace, `Query.removeObserver → scheduleGc` üzerinden **300000 ms** GC timer'ları gösterdi: parent provider cache'i child observer unsubscribe işleminden önce temizliyordu; observer ve fetch cancellation finalizer daha sonra timer oluşturabiliyordu.

Sınırlı düzeltme: AppProviders son unmount temizliği cancellation tamamlandıktan ve observer'lar ayrıldıktan sonraki microtask'ta çalışır. Ownership generation, Strict Mode yeniden setup sonrası eski cleanup'ın canlı client'ı silmesini engeller. Logout/kimlik değişimindeki senkron cache temizliği, token yönetimi ve session restore değişmedi. İki yeni test gerçek beş dakikalık GC timer'ının kalmamasını ve Strict Mode'da canlı observer/cache'in korunmasını doğrular; yalnız sıfır gecikmeli işler flush edilir, beş dakikalık timer'lar testte çalıştırılarak gizlenmez. İlk test denemelerindeki fake microtask/React act kuyruğu beklentisi düzeltilerek iki test de geçti. Test atlama, `forceExit`, global timer temizleme veya audit bastırma eklenmedi.

Sonraki dosya bazlı trace kalan dört timer'ın `tasks-isolation.test.tsx` içindeki test client'larından geldiğini doğruladı. Bu dosyanın teardown'ı önce `await cleanup()` ile observer'ları ayırır, ardından kendi client'larını cancel/clear eder. Kimlik değişimi testinde cache'den daha önce kaldırılmış, fakat sonradan unsubscribe olan query nesneleri de test sahipliği altında izlenip `destroy()` edilir; yalnız mevcut cache'i temizlemek bu orphan timer'ları kapsamıyordu. Yalnız bu testin query kaynakları temizlenir. Üretim query GC süresi `Infinity` yapılarak sorun gizlenmedi; global timer'lar kapatılmadı. Bu test dosyası da değişen dosyalar envanterine dahildir.

Son normal npm/Jest komutu `--detectOpenHandles` açıkken 37 suite / 490 test ile **49.805 saniyede**, **exit 0** ile kapandı. Kapanış/handle uyarısı kalmadı. Geçici tanı hook/reporter'ları final komuta dahil edilmedi. Son TypeScript ve lint de exit 0; auth paketi son düzeltmeler sonrasında yeniden 99/99 ve exit 0 verdi. Ownership ref'ini cleanup'ta okuma hakkındaki ara lint uyarısı, canlı sahipliği okuyan açık accessor ile giderildi; lint kuralı kapatılmadı.

Gerçek kabul `192.168.1.155:5080` LAN API ve `127.0.0.1:14333/Evora` SQL üzerinde yapıldı. Yerel 31 Ocak 2027 09:45, mevcut task form dönüşümünü kullanan istemciyle gönderildi; API yanıtı, doğrudan SQL UTC kaydı ve yerel gösterime dönüşü doğrulandı. Ayrıca idempotent create, rol kontrolü, update, completion/history/undo, aylık ankraj, concurrent completion, çapraz hane izolasyonu ve çıkarılan üyenin erişimi doğrulandı. Yalnızca bu testin oluşturduğu **2 kullanıcı, 2 hane, 4 görev** temizlendi; kalan sahipli test kullanıcı sayısı **0**. Test hesapları, parolalar, tokenlar ve davet bağlantıları rapora/loglara yazılmadı. Bu, gerçek telefonda native picker tıklama testi değildir.

## Güvenlik takibi

| Audit kapsamı | İlk güncel tarama | Son tarama |
| --- | --- | --- |
| All | 21 moderate + 1 critical = 22 | 21 moderate; 0 high/critical |
| `--omit=dev` | 21 moderate + 1 critical = 22 | 21 moderate; 0 high/critical |

`cross-spawn` 7.0.6 → **7.1.2**, yalnızca uyumlu geçişli bağımlılık güncellemesiyle düzeltildi. [GHSA-ghv9-86vm-4v8m](https://github.com/advisories/GHSA-ghv9-86vm-4v8m) / CVE-2026-137199, Windows batch komutuna güvenilmeyen argüman iletilmesi bağlamındadır; ilk düzeltilen sürüm 7.1.0'dır. Expo CLI/Jest/ESLint araç zincirinde bulunması Android cihazda aynı exploit'in var olduğu anlamına gelmez.

Kalan doğrudan advisory kaynakları `glob`, `minimatch`, `terser`; diğer işaretli paketlerin çoğu bunların atalarıdır. Sayı bağımsız açık veya Android runtime exploit sayısı değildir. Expo CLI production dependency altında olduğundan `omit=dev` araç zincirini de içerir. Etkilenen kurulu örnekler: Jest altında `glob 10.5.0`, `minimatch 9.0.9 / 10.2.6`; fingerprint altında `minimatch 10.2.6`; `terser 5.51.2`. Kök `minimatch 11.0.9` ile eski nested kopyalar karıştırılmamalı. `glob 13.0.7` eski cancellation advisory eşiğini aşsa da nested minimatch nedeniyle audit zincirinde kalabilir. `glob`: [GHSA-3g3m-2fjr-6pw4](https://github.com/advisories/GHSA-3g3m-2fjr-6pw4), [GHSA-qxr8-q827-836c](https://github.com/advisories/GHSA-qxr8-q827-836c); `minimatch`: [GHSA-g3hv-75wg-m249](https://github.com/advisories/GHSA-g3hv-75wg-m249), [GHSA-c859-jr93-m5j4](https://github.com/advisories/GHSA-c859-jr93-m5j4); `terser`: [GHSA-6jpm-p5cq-9q44](https://github.com/advisories/GHSA-6jpm-p5cq-9q44). Araçlarda güvenilmeyen glob girdileri ve sourcemap yayını bağlamları takip edilmeli. Major/downgrade önerileri bu UI aşamasında uygulanmadı. Audit kapatılmadı, bulgular bastırılmadı, `--force` kullanılmadı; önceki güvenlik raporları kapatılmış sayılmaz.

Production SMTP eksikliği, önceki fiziksel cihaz P0/login kabulü ve iki cihaz senkronizasyon kabulü açık takiptedir. Bu değişiklikler bunları otomatik kapatmaz. Production TLS, hukuki TODO'lar ve gerçek native cihaz kabulü tamamlanmadan release önerilmez.

## Windows / fiziksel Android kabul planı

Otomatik kontroller cihaz testi değildir. Aşağıdaki her madde başlangıçta **NOT TESTED**. Sonuçları cihaz/Android sürümü, tema, dil ve PASS/FAIL olarak kaydedin. Hassas veri/log paylaşmayın.

1. API'yi mevcut güvenli geliştirme yönergesiyle başlatın; telefon ve PC aynı Wi-Fi'de olsun. Güncel LAN readiness URL'si `http://192.168.1.155:5080/health/ready`. IP değiştiyse gerçek Wi-Fi/Ethernet IP'sini ve ignore kapsamındaki mevcut `EXPO_PUBLIC_API_URL` ayarını güncelleyin. Telefonda localhost PC değildir. Firewall'u genel kapatmayın; önce readiness erişimini doğrulayın. Production HTTPS zorunluluğu değişmedi.
2. Proje kökünden `cd mobile`, ardından `npx.cmd expo start --clear --lan`. SDK 58 destekleyen Expo Go'da QR açın. Eski development build kullanıyorsanız uygun Android toolchain ile `npx.cmd expo run:android` kullanarak yeniden native build alın; cloud hesabı/kaynak bu çalışma için oluşturulmadı. Release/üretim için Expo Go kabulü yeterli değildir.
3. Hesap oluşturmadan kayıt ekranından KVKK ve gizlilik bağlantılarını ayrı ayrı açın. TR/EN taslak/TODO durumunu, kaydırmayı, geri ile formun korunmasını kontrol edin. Genel zorunlu rıza kutusu beklenmez.
4. Gerçek kendi test hesabınızla giriş/restore/logout/yeniden giriş yapın. Loading kilitlenmemeli, form remount olup metni kaybetmemeli, eski kullanıcının adı veya hanesi görünmemeli. Önceki P0 tekrar ederse yalnız ilgili `[EVORA flow]` olay adlarını inceleyin; e-posta/parola/token/davet bağlantısı içeren çıktıyı paylaşmayın.
5. Ayarlar'dan TR→EN→TR değiştirin. Uygulamayı kapatıp açın; tercih kalmalı. Hesap değişiminde dilin cihaz tercihi olarak kalması beklenir, içerik diğer hesaptan gelmemelidir. Desteklenmeyen cihaz dili + tercihsiz kurulumda TR beklenir; testi kendi gerçek verinizi silmeden ayrı test kurulumu/profilinde yapın.
6. Onboarding/auth, hane/davet, Today, shopping/list detail, task/detail/history ve Settings'i iki dilde dolaşın. Kendi yazdığınız Türkçe ad/notlar değişmemeli. Boş durum ve internet kesintisi/retry'da demo içeriği görünmemeli; auth oturumu gereksiz kapanmamalı.
7. Sadece size ait geçici bir görev oluşturun: boş tarih, takvim/saat seçimi, tarih değişince saat korunması, iptal, Android geri ve temizle. Kaydedip yeniden açın; yerel saat aynı anı göstermeli. Düzenlemede başlık değişimi tarihi değiştirmemeli. Test görevinizi yalnızca kendiniz oluşturduysanız silin.
8. Açık görev formunda metin yazıp dili değiştirin; metin ve oturum korunmalı. Native picker açıksa dil değişimi seçimi onaylamadan kapatmalıdır. Android sistem dialogu ay/gün adlarının OS/per-app diline bağlı olabileceğini ayrıca kaydedin; EVORA seçili değer ve kontrol etiketleri uygulama dilinde olmalıdır.
9. Light/dark/system, küçük ekran, büyük yazı ve açık klavye ile görev, Settings, yasal ekran ve rehberi kontrol edin. Tarih/saat native dialoglarının kontrastını gerçek cihazda gözleyin. Sistem tema değişimi ve geri dönüşü de deneyin.
10. Rehber ilk açılışta zorunlu açılmamalı. Ayarlar'dan açıp 8 adımı ileri/geri gezin, kapatın ve Android geriyle kapatın. Oturum, aktif hane ve arka ekran korunmalı. Dil değişiminde adım sabit kalıp metin değişmeli.
11. TalkBack ile tarih/saat seçme, clear/cancel, rehber adımı/kapat, form hataları ve yasal bağlantı etiketlerini dinleyin. Odak modal dışına kaçmamalı; büyük metinle aksiyonlar kaydırılarak erişilebilir olmalı. Gerçek cihaz doğrulaması olmadan PASS işaretlemeyin.
12. Bildirimler “Yakında / Coming soon” göstermeli; izin istememeli veya çalışıyor izlenimi vermemeli. Gerçek iki cihaz paylaşımı/senkronizasyon ve release build kabulü ayrı açık kalır.

## Phase 5C kararı

**Kontrollü geliştirme ve fiziksel kabul için koşullu GO; production/release için NO-GO.** Native picker, tema/TalkBack, dil yeniden başlatma ve önceki P0 giriş akışı gerçek Android üzerinde kabul edilmeli. Hukuki kimlik/iletişim/retention TODO'ları ve hukuk incelemesi, production SMTP/TLS ve açık güvenlik takibi tamamlanmadan hukuki veya operasyonel üretim hazır olduğu söylenemez.
