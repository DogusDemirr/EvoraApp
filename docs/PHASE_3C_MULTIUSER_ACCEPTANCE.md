# Phase 3C — Multi-user Household Acceptance & Stabilization

27 Kasım 2026. Yalnız mevcut Phase 3 hane/auth kapsamı test edildi ve kanıtlanan sıcak davet ekranı
hatası düzeltildi. Yeni ürün modülü, API sözleşmesi, migration veya bağımlılık eklenmedi.

## Durumların anlamı

- **PASS:** belirtilen ortamda komut/test veya kullanıcı doğrulamasıyla kanıtlandı.
- **FAIL:** kontrol başarısız; giderilmemişse ilerlemeyi engeller.
- **NOT TESTED:** ilgili ortamda denenmedi; birim/API testi fiziksel Android sonucu sayılmaz.

Otomatik son koşularda başarısız/atlanan test yoktur. Android çok kullanıcılı kabulünün henüz
tamamlanmamış olması ayrı bir engeldir. Önceki fazda kullanıcının tek Android cihazda login ve hane
oluşturma doğrulaması korunur; bu, iki hesaplı paylaşım/rol/state kabulünün yerine geçmez.

## Ortam ve veri koruması

Başlangıçta tek EVORA API PID39684, bu workspace'in Debug executable'ı olarak doğrulandı;
LAN `http://192.168.1.155:5080/health/ready` 200 idi. `evora-dev-sqlserver-1` healthy ve yalnız
`127.0.0.1:14333` üzerinden erişilebilirdi. API/container yeniden başlatılmadı; PayAhead'a dokunulmadı.
PID geçici bilgidir; gelecekte bu PID'ye otomatik stop uygulanmamalıdır.

Canlı kabul için üç bağımsız, rastgele test hesabı A/B/C oluşturuldu. İki test hanesi ve beş test daveti
oluşturuldu. Kimlik/parola/token/link stdout'a yazılmadı. Temizlik tam bu koşunun rastgele hesaplarını ve
onların oluşturduğu haneleri hedefledi; kullanıcıların gerçek hesaplarına ve telefonda oluşturduğu
hanelere dokunulmadı. Temizlik sonrası bu üç test hesabından kalan kullanıcı **0**.

## Backend ve gerçek LAN/SQL kabulü

Canlı test, gerçek mobil TypeScript auth/household API factory'lerini Axios HTTP adapter ile LAN'a
bağladı. Token storage yalnız bu PC koşusunda bellek double'ıydı; native SecureStore testi değildir.

| Kritik senaryo | Durum | Kanıt / ortam |
| --- | --- | --- |
| Üç ayrı test hesabı/register/login/me | PASS | Canlı LAN API, üç bağımsız oturum |
| A oluşturur, B davetle katılır; aynı householdId | PASS | A/B list ve detail yanıtları |
| A/B aynı üye kayıtlarını ve Owner/Member rollerini görür | PASS | Canlı members yanıtlarının karşılaştırılması |
| Üçüncü hesabın hane/üye erişimi | PASS | Canlı 404; boş kendi hane listesi SQL testinde |
| Token DB'de yalnız hash | PASS | SQL şeması ve beş satır: yalnız TokenHash; 64 hex karakter; SQL testinde SHA-256 eşitliği |
| Aynı üyenin aktif daveti tekrarı | PASS | Canlı idempotent kabul; SQL'de yeni üyelik/slot tüketmeme |
| Hak bitmiş davete farklı kullanıcı | PASS | Canlı 404; DB counter sınırı |
| İptal edilmiş / bilinmeyen davet | PASS | Canlı 404 |
| Süresi dolmuş davet | PASS | Gerçek SQL + izole TestClock ile 48 saat expiry; normal LAN API saati değiştirilmedi |
| Aynı davet için eşzamanlı kabul, MaxUses=1 | PASS | Canlı B/C yarışında tek başarı; diğer 404 |
| İki bağımsız API host'unda aynı kullanım sınırı | PASS | Yeni SQL entegrasyon testi; DB kilidi process belleğine bağlı değil |
| Owner hane düzenler/davet oluşturur/iptal eder | PASS | Doğrudan canlı API |
| Member owner update/invite/remove/transfer denemeleri | PASS | Doğrudan canlı API 403; revoke403 mevcut SQL testi |
| Owner üye çıkarır; erişim sonlanır | PASS | Canlı 204 ardından 404 |
| Çıkarılan üye tüketilmiş eski davetle dönemez | PASS | Yeni SQL iş akışı testi; yeni davetle tekrar katılabilir |
| Member kendi üyeliğinden ayrılır | PASS | Canlı ayrılma ve ardından erişim404 |
| Tek Owner kendisini çıkaramaz / ayrılamaz | PASS | Canlı iki işlem de 409 |
| Atomik devir, eski Owner'ın yetki kaybı | PASS | Canlı yeni Owner, eski Owner403; SQL rollback/race testleri |
| Yeni Owner eski Owner'ı çıkarabilir; son Owner korunur | PASS | Yeni SQL uçtan uca iş akışı testi |
| Bir kullanıcının çoklu haneleri ve özel hanenin diğer üyeye sızmaması | PASS | Canlı çoklu hane + yeni SQL A/B/C izolasyon testi |
| Oturumları ayrı logout | PASS | Canlı üç oturumun çıkışı |
| Migration/model tutarlılığı | PASS | InitialAuth + HouseholdManagement; pending0; değişiklik yok |

Canlı kabul **15 adlandırılmış kontrol** içerir; tablodaki daha ayrıntılı satırlar ayrıca SQL suite
kanıtlarını da birleştirir. Bunlar birbirinden bağımsız 15 güvenlik açığı/tüm native UI testleri değildir.
SQL doğrulaması hash veya gerçek kimlikleri yazdırmadan şu sonuçları verdi:
HashOnlySchema=true, StoredHashesValid=true, UseCountersValid=true, InvitationRowsVerified=5,
TestUsersRemoved=3, OwnedHouseholdsRemoved=2, RemainingOwnedUsers=0.

## Mobil/state otomatik kabulü

| Kritik senaryo | Durum | Kanıt / sınır |
| --- | --- | --- |
| Oturum açık B'nin davet kabulü ve gerçek üyeler | PASS | Yeni RNTL/Router testi; Member butonları/aktif hane doğrulandı |
| Anonim B → login → açık onayla davet kabulü | PASS | Korunan mevcut Router testi |
| Share çağrısı ve kontrollü seçerek kopyalama | PASS | Native Share mock'u ve selectable Text; OS menüsü NOT TESTED |
| Geçersiz/iptal/expired/full için Türkçe hata | PASS | Aynı backend404'ün ortak güvenli mesajı; gerekçe uydurulmaz |
| Kabul sonrası liste/üyeler güncellenir | PASS | API/Router testleri; diğer cihaz için yenileme/foreground gerekir |
| Aynı açık /invite route'una yeni sıcak davet | PASS | Önce FAIL olan regresyon düzeltildi |
| Eski kabulün geç başarı veya hatası yeni daveti bozmaz | PASS | Yeni iki gecikmiş sonuç testi |
| Yeni davet eski hatayı temizler, otomatik kabul etmez | PASS | Yeni Router testi |
| Token aboneliği yalnız revision metadata sunar | PASS | Yeni test; token Zustand/Query cache'e taşınmadı |
| Logout/başka hesapta önceki hane cache'inin temizliği | PASS | Mevcut Router/session testleri |
| Hane değişiminde eski üye/form/rolün görünmemesi | PASS | Mevcut izolasyon/late response testleri |
| Aktif üyelik kaybında boş veya başka geçerli haneye geçiş | PASS | Mevcut boş durum + yeni ikinci haneye fallback testi |
| Yeniden başlatma/session restore | PASS | Oturum ve Router testleri; native process kill/reopen aşağıda NOT TESTED |
| Offline → retry, household hatasında auth korunması | PASS | Mevcut timeout/500 ve retry regresyonları |
| Protected route/back/redirect döngüsü | PASS | Router testleri; fiziksel Android tuşu aşağıda NOT TESTED |
| Light/dark, uzun ad/small layout temelleri | PASS | Mevcut tema/metin/ekran testleri; native görsel QA aşağıda NOT TESTED |

Gerçek zamanlı push/polling eklenmedi. A cihazı açık kalırken B'nin üyeliği anında A'ya push edilmez;
A “Haneleri yenile” kullanmalı veya foreground'a dönmelidir. Bu, bu fazın kabul planında açıkça uygulanır.

## Kanıtlanan hata ve sınırlı düzeltme

**Önce:** davet tokenı private modül belleğine yazılıyor fakat React aboneliği yoktu. `/invite` ekranı
önceki işlemin `done=true` başarı görünümünde kalırken ikinci sıcak link aynı route'a yöneldiğinde
kabul formu yeniden açılmıyordu. Yeni test düzeltme öncesi **1 FAIL / 1 PASS** verdi.

**Sonra:** private token deposu `useSyncExternalStore` ile yalnız immutable `{revision,intent}` metadata'sı
yayınlar. Ham token/link snapshot'a, Zustand'a veya Query cache'e girmez. Yeni intent form/başarı/hata
durumunu sıfırlar. Başarılı kabulün token temizlemesi yeni intent sayılmaz; başarı görünümünü bozmaz.

Yeni link eski kabul isteği sürerken gelirse eski sunucu işlemi tamamlanabilir; üyelik listesi yenilenir,
fakat eski cevap yeni tokenı silemez, yeni link adına başarı/hata gösteremez veya yeni linki otomatik
kabul edemez. Yeni kabul yine kullanıcı onayı ister. Auth epoch koruması aynen sürer.

Değişen üretim dosyaları: `mobile/src/households/invitation.ts`, `hooks.ts`,
`mobile/src/screens/InvitationScreen.tsx`. Yeni mobile çok kullanıcılı test dosyası ve mevcut backend
HouseholdFlowsTests'e üç test eklendi. Backend ürün kodu, şema ve yetki kuralları değiştirilmedi.

## Komutlar ve son sayılar

| Kontrol | Durum | Sonuç |
| --- | --- | --- |
| `npm.cmd run typecheck` | PASS | Hata yok |
| `npm.cmd run lint` | PASS | Hata yok |
| `npm.cmd test -- --ci` | PASS | **275/275**, 0 atlanan; önceki268 + 7 yeni |
| Backend Release build | PASS | 0 uyarı / 0 hata |
| `dotnet test --solution backend/Evora.slnx -c Release` | PASS | **102/102**, 0 atlanan; önceki99 + 3 yeni |
| Expo Doctor | PASS | **20/20** |
| Android Hermes export | PASS | `.hbc` üretildi |
| Gerçek LAN API + SQL + scoped cleanup | PASS | 15 kontrol, 3 hesap/2 hane temizliği |
| GitHub Actions/cloud build | NOT TESTED | Bu fazda dış servis çalıştırılmadı |

SQL testleri DB bağlantısı yoksa sessiz skip etmez. İki bağımsız host testinin tüm hesapları tek fixture'a
aittir; ikinci host yalnız doğrulanmış JWT ile çağrı yapar. Cleanup sadece fixture'ın tam test kimliklerini
temizler. Canlı testin ayrı cleanup aracı yalnız yerel Evora hedefini ve üç tam rastgele test hesabını
kabul eder; başka haneye beklenmedik üyelik varsa silmek yerine durur. DB/drop/genel tablo temizliği yoktur.
Kanıtlar gitignored `.artifacts/phase-3c/` altında; raw token/link/parola ve gerçek kişisel veri raporlanmaz.

## Fiziksel Android kabulü — numaralı plan

Bu bölümdeki tüm yeni Phase 3C cihaz kontrolleri **NOT TESTED**. Önceki Phase 3B.2'de tek hesapla
login/oluşturma kullanıcı tarafından PASS bildirildi; yeni çok kullanıcılı kabul sayılmaz.

**Hazırlık:** iki ayrı **test** hesabı A/B ve mümkünse üçüncü test hesabı C kullanın. İdeal düzen cihaz1=A,
cihaz2=B. Tek cihaz varsa logout/login ile sırayla ilerleyin; eşzamanlılık testini tek cihazda yapılmış
saymayın. Gerçek aile hanenizi test hedefi yapmayın. E-posta/parola/link/token/üyelerin kişisel
bilgilerini log veya ekran görüntüsüyle paylaşmayın. Sonuçları yalnız `D01 PASS` gibi bildirebilirsiniz.

PC/telefon aynı Wi-Fi'de olmalı. Telefon tarayıcısında `http://192.168.1.155:5080/health/ready` Healthy
olmalı; ağ değiştiyse mevcut LAN başlatıcısının fiziksel adaptör adresini ve gitignored mobil env değerini
doğrulayın. Metro gerekirse:

```powershell
cd mobile
npx.cmd expo start --clear --lan
```

**Destek sınırı:** Expo Go'da paylaşılmış `evora://` linkinin OS tarafından EVORA'ya açıldığı varsayılmaz;
linki/tokenı **Davetle katıl** alanına elle yapıştırın. Custom scheme yalnız scheme'i içeren özel
native/debug build'de OS testi ister. Production HTTPS App Links/domain doğrulaması eklenmedi ve PASS
sayılmadı. Doğrulanmamış HTTPS domain linki kabul edilmez.

Tanı anahtarı: **F** = yalnız `[EVORA flow]` satırları; `run/attempt`, `auth.state`,
`households.http/result/selection`, `navigation.target/path`, gerekirse `login.http/me.http/storage.write`.
**U** = Türkçe hata metni + adım kodu/HTTP kategorisi; **H** = telefon health sonucu. Link/body/header veya
ham backend/Metro hata nesnesi göndermeyin. Share işlemlerinin özel tokenı tanı olayında yoktur.

| Adım | Yapılacak / beklenen | Başarısızlıkta güvenli inceleme | Durum |
| --- | --- | --- | --- |
| D01 | A giriş yapar, davetsiz test hanesi oluşturur; gerçek hane/Owner görünür | H, F login/me/storage/auth → list/result/selection | NOT TESTED |
| D02 | A hane adını/açıklamayı düzenler, yenileyince yeni değer korunur | U; F list HTTP ve selection; formu tekrar gönderip çakışmayı gizlemeyin | NOT TESTED |
| D03 | A maxUses1 davet oluşturur; süre/hak görünür; kopyalama alanına uzun basarak kopyalar | U; OS seçme/kopyalama davranışını yalnız tarif edin; linki göndermeyin | NOT TESTED |
| D04 | A Android paylaşımı açar; B'ye güvenli kanaldan iletir; chooser açılması teslim kanıtı değildir | OS menüsü açıldı mı/iptal edildi mi + U; payload yok | NOT TESTED |
| D05 | Giriş yapmış B linki/tokenı Katıl alanına yapıştırıp açıkça kabul eder; aynı hane aktif olur | F auth/list/result/selection, U | NOT TESTED |
| D06 | A yeniler; A/B aynı hane ve iki gerçek üye görür; DEMO üyeler yok | F households.http/result, U; kimlik/ad paylaşmayın | NOT TESTED |
| D07 | B Owner edit/invite/remove/transfer butonlarını görmez; üyeleri görür | U + F auth/selection; doğrudan API403 otomatik kanıtı yukarıda | NOT TESTED |
| D08 | B aynı aktif daveti tekrarlar; mükerrer üyelik yok. C hak dolmuş daveti dener; ortak geçersiz açıklaması | U + F auth/list; token yok | NOT TESTED |
| D09 | A yeni daveti iptal eder; B/C iptal ve bozuk daveti dener; yanlış başarı yok | U + F auth/list | NOT TESTED |
| D10 | Süresi geçmiş ayrı test daveti reddedilir. Gerçek48 saat bekleyin; cihaz/PC saatini veya gerçek DB satırlarını değiştirmeyin | U; server expiry zaten SQL TestClock ile PASS; cihaz sonucu ayrıca bekler | NOT TESTED |
| D11 | Özel native build'de B logout; custom link cold açılır → login → davet onayı. Expo Go'da bu OS adımını PASS saymayın | F login/me/storage/auth/navigation; gerçek URL yok | NOT TESTED |
| D12 | Aynı açık davet ekranına ikinci link gelir; önceki başarı/hata kaybolur, yeni kabul onayı açılır | F navigation/auth; U; bağlantıları paylaşmayın | NOT TESTED |
| D13 | A, B'yi onayla çıkarır; B yenileyince erişim biter, başka hane veya setup görünür | F households HTTP/selection; U | NOT TESTED |
| D14 | A yeni davetle B'yi ekler; B onayla ayrılır; eski hane üyelik listesinde kalmaz | F households.result/selection, U | NOT TESTED |
| D15 | A, B'yi yeniden ekleyip sahipliği onayla devreder; B Owner, A Member; yeni Owner devretmeden ayrılamaz | F list/selection/auth, U; eski form409'da yeniden okuyun | NOT TESTED |
| D16 | A ve B'nin farklı özel haneleri de varken hesap değiştirin; diğer hesabın özel hanesi görünmez. Ortak hane doğal olarak ikisinde de görünür | F auth.state/list/result/selection; hane adlarını göndermeyin | NOT TESTED |
| D17 | Çoklu hanelerde seçim yapın; eski hanenin üye/form/rol/davet penceresi taşınmaz | F selection/navigation; U | NOT TESTED |
| D18 | Uygulamayı öldürüp açın; geçerli oturum + /me + haneler yüklenir; önceki kullanıcıya ait seçim gelmez | F restore/storage/me/auth/list | NOT TESTED |
| D19 | Wi-Fi kapatıp explicit yenilemede hata üretin; auth gereksiz kapanmaz. Ağı açıp Retry → loading → doğru hane | H + F households HTTP/auth; U; API'yi diğer projelerle birlikte durdurmayın | NOT TESTED |
| D20 | Android geri tuşu: login sonrası eski login'e dönmez, setup/davet/error geçişleri döngü üretmez | F navigation.target/path/root lifecycle | NOT TESTED |
| D21 | Light/dark, klavye açık create/edit/join, 100 karakter hane adı, küçük ekran/büyük yazı; alanlar/butonlar erişilebilir | U; hassas ad/link içeren screenshot yok | NOT TESTED |
| D22 | TalkBack: başlık, Owner/Member, üye aksiyonları, loading, hata/Retry ve onaylar okunur; dokunma alanları kullanılabilir | Okunmayan kontrolün sabit etiketi/adım kodu; kişisel değer yok | NOT TESTED |

Manuel test hesapları bu otomatik koşunun temizliğine dahil değildir. İsim/token veya tüm tabloyu silen
SQL kullanmayın. Bu fazda hane/hesap silme endpoint'i yoktur; manuel test kayıtlarının tamamının kaldırılması
gerekirse yalnız gerçekten testte yaratıldığı doğrulanmış tam kimliklerle ayrıca kontrollü temizlenmelidir.

## Açık riskler / Phase 4 kararı

Güncel npm audit tekrar çalıştırıldı: all **22 moderate**, `--omit=dev` **20 moderate**, high/critical0;
iki audit de bulgu nedeniyle exit1 döndürür. Bunlar bağımsız CVE veya kanıtlanmış Android runtime açık
sayısı değildir; transitif etki düğümleri ve Expo build araçları grafiğe dahildir. Glob/minimatch
riskleri giderilmedi; audit fix/force/override/exclude yoktur. Production SMTP/reset teslimi eksikliği sürer.

Ek sınırlar: geçmiş davetler mevcut API'de listelenemez; UI yalnız ekran oturumunda ürettiği daveti
iptal edebilir. Native Share/clipboard ve OS custom-link teslimi bu otomatik testlerde mock/handler
seviyesindedir. Production App Links ve native cihaz güvenlik değerlendirmesi kapanmış sayılmaz.

**Phase 4: NO-GO (kabul kapısı).** Otomatik/backend kabulü PASS olsa da özellikle A→B kabul/üyeler,
rol ve üyelik kaybı, hesap izolasyonu/restore, paylaşım-kopyalama ve back/retry akışlarının fiziksel
Android sonuçları henüz yoktur. D05–D07, D13–D20 ve kullanılan paylaşım/yapıştırma yönteminin cihaz
kabulü tamamlanıp yeni engelleyici FAIL kalmadığında karar yeniden değerlendirilebilir. Özel build yoksa
custom OS linki NOT TESTED kalır; Expo Go manuel yapıştırma kabulüyle karıştırılmaz. **Production NO-GO**
SMTP, güvenlik ve yayın kabulü eksikleri nedeniyle ayrıca sürer. Phase 4 alışveriş geliştirilmedi.

Teknik kaynaklar: [React useSyncExternalStore](https://react.dev/reference/react/useSyncExternalStore),
[SDK58](https://docs.expo.dev/versions/v58.0.0/),
[Expo native intent](https://docs.expo.dev/router/advanced/native-intent/).
