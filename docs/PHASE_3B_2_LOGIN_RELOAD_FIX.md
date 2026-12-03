# Phase 3B.2 — Login reload / auth–household navigation

27 Kasım 2026. Yalnız login sonrası navigasyon, restore yaşam döngüsü, güvenli development tanısı
ve ilgili regresyonlar ele alındı. Backend auth/household sözleşmeleri, JWT/refresh güvenliği, gerçek
hesaplar/haneler ve DEMO görev/alışveriş verileri korundu. Yeni paket veya migration yok.

## Sonuç ve cihaz kabulü

Kullanıcı düzeltmeler sonrasında kendi Android telefonunda **giriş yaptığını ve hane oluşturduğunu**
bildirdi: “Şuan düzeldi giriş sağladım hane oluşturdum”. Bu iki temel akış kullanıcı tarafından doğrulandı.
Biz fiziksel cihazı uzaktan işletmedik; tüm Android/erişilebilirlik/deep-link kabulü yapılmış sayılmaz.

## Kanıtlanan nedenler ve kanıt sınırı

1. **Hane yüklemesi tab navigator'ını kaldırıyordu.** `(tabs)/_layout.tsx`, Tabs'i HouseholdBoundary
   ile sarıyordu. Liste pending/error olduğunda layout navigator yerine Page/loading/error döndürüyordu.
   Auth guard login ekranını kaldırıp Today'ye geçerken native tab navigator henüz bağlanmamış olabiliyordu;
   sonraki hane durumu değişiminde navigator tekrar kuruluyordu. İlk regresyon testi, bekleyen hane
   sorgusunda navigator'ın bulunmasını bekledi ve düzeltme öncesinde başarısız oldu.
2. **Gecikmiş restore aktif login'i yeniden tüketebiliyordu.** İlk restore başlamadan explicit login
   tamamlanırsa sonraki provider restore'u yeni kaydedilen refresh tokenı tekrar okuyup gereksiz rotation
   yapıyordu. Başarılı login → geç restore için “refresh çağrılmamalı” testi önce başarısız oldu.
   Bu yarış artık mevcut başarılı/giriş devam eden oturumu tekrar restore etmez; normal cold restore korunur.
3. **Çalışma başında API kapalıydı.** Süreç kontrolünde çalışan Evora.API bulunmadı ve LAN bağlantısı
   kurulamadı. Mevcut güvenli LAN script'iyle güncel API başlatıldı. Gerçek kabulün bir denemesinde de
   servis kapalı gözlendi; izlenen açık terminal oturumunda yeniden başlatılıp kontrol tekrar başarılı yapıldı.
   Bu, kodda auth bypass/cache clear ile gizlenmedi.

Telefondaki önceki olayın exception stack'i veya tanı kaydı alınmadı. Bu yüzden tek bir native exception
tipini kesin neden diye sunmuyoruz. Yukarıdaki iki kaynak kod kusuru önce başarısız testlerle kanıtlandı;
düzeltmeler ve erişilebilir API sonrasında kullanıcı temel cihaz akışının düzeldiğini doğruladı.

## Önce / sonra

**Önce:** login → /me → storage → authenticated → tab layout'a giriş → hane isteği sırasında
Tabs yerine Page → liste sonucuna göre navigator mount veya layout seviyesinde redirect.

**Sonra:** root Stack ve tab layout kendi navigator'larını sürekli döndürür. Hane loading/error/empty
sınırı dört tab **ekranında** çalışır. Böylece önce navigator kaydolur, ardından ekran gerektiğinde
setup'a yönlenir. HouseholdSetupRedirect mevcut path zaten `/household-setup` ise tekrar redirect etmez.

Auth akışındaki mevcut güvenli sıra korundu: POST login → token yanıt şeması → GET /me doğrulaması →
refresh'in SecureStore'a yazılması → authenticated → household list. Profil doğrulanmadan kalıcı oturum
kabul edilmez. Access token bellekte kalır. Başarısız /me veya storage yazımı authenticated üretmez.

- 200[] → setup; tek hane → Today; çoklu hane → geçerli seçim / belgelenmiş ilk hane ve seçim kartı.
- Household404 boş liste sayılmaz; household500/timeout retry ekranında kalır ve doğrudan logout yapmaz.
- 401 mevcut single-flight refresh/tek retry mekanizmasını kullanır; public login ve /me doğrulaması
  otomatik refresh döngüsü başlatmaz. Auth güvenlik sınırları gevşetilmedi.
- Formun synchronous submit kilidi ve loading'i korundu. Dış submit/resolver hatası da güvenli kullanıcı
  mesajına çevrilir; raw hata/response veya kişisel veri gösterilmez.
- Root React ErrorBoundary, ham exception yerine Türkçe bir hata ve kontrollü retry verir; retry event'i
  tanıya yazılır. Global native crash handler veya exception yutan bir otomatik reload eklenmedi.

## Development tanısı

`src/diagnostics/flow.ts` yalnız development'ta `[EVORA flow]` JSON olayları üretir. Production'da
logger ve kayıt tutma kapalıdır. En fazla 120 kayıt yalnız bellekte tutulur; sunucuya/analytics'e gönderilmez.

Her tanı modülü kurulumu için `run`, her login/restore işlemi için `attempt` kimliği vardır. Bunlar zaman/sayaç ve
rastgele non-secret tanı değerlerinden oluşur; auth veya davet tokenı değildir. Kopyalanan alanlar whitelist
ile sınırlandırılır: event, HTTP status, sonuç sayısı, sabit auth state, sabit route hedefi ve outcome.
Bilinmeyen/dinamik path `other` olur. Body, e-posta, parola, kullanıcı/hane ID'si, JWT, refresh veya davet
tokenı, ham Axios/Zod/exception nesnesi yazılmaz. Production ve redaksiyon/bellek sınırı test edildi.

Olaylar: login mount/unmount, submit/start, login HTTP/response/failure; /me HTTP/response; storage read/write;
restore start/skip; refresh HTTP/response; auth.state; households HTTP/result/selection; navigation target/path;
root mount/unmount; runtime error/retry. Submit API'ye ulaşmazsa form doğrulaması ekranda görünür;
geçerli login için submit/start aynı attempt altında oluşur.

`run` değişmesi tanı modülünün de yeniden yüklendiğini gösterir; aynı run'da mount/unmount/path değişmesi
component/navigasyon yaşam döngüsünü incelemeyi sağlar. Fast Refresh modülleri yeniden değerlendirebilir;
run değişimi tek başına tam JS/native restart kanıtı değildir. Metro reload bilgisiyle birlikte okunmalıdır.
Bu fazda kullanıcının hassas logu alınmadı.

## Testler ve gerçek ortam

| Kontrol | Sonuç |
| --- | --- |
| Önceki mobil senaryolar | 250 korundu |
| Yeni regresyon / tanı senaryoları | 18 |
| Son mobil toplam | **268/268**, 0 başarısız / 0 atlanan |
| TypeScript / ESLint | Başarılı |
| Backend Release build | Başarılı, 0 uyarı / 0 hata |
| Backend regresyon | **99/99**, 0 atlanan; gerçek SQL |
| Expo Doctor | **20/20** |
| Android Hermes export | Başarılı .hbc çıktısı |
| Gerçek LAN mobile API factory + SQL | **13 kabul kontrolü** |
| Localhost/LAN readiness, OpenAPI | 200; 11 household işlemi |
| Migration durumu | Mevcut iki migration uygulanmış, pending0/model tutarlı |
| Fiziksel Android temel akış | Kullanıcı login ve hane oluşturmayı doğruladı |

Yeni testler: navigator'ın geciken sorguda bağlı kalması; geç/pending restore ve explicit login yarışı;
geciken hane listesiyle 0/1/çoklu hane; login401/429/500; /me401; household404/500 retry ve auth korunması;
storage yazma hatası; çift submit; unhandled rejection olmaması; güvenli runtime fallback/retry;
development tanı redaksiyonu/120 kayıt sınırı; production tanı kapalı olması. Eski logout, user switch,
deep-link/back ve single-flight testleri de geçti.

İlk geniş yeni test koşusu 266/268 geçti: test yardımcılarından biri Expo Router'ın fake timer'ını bekliyordu,
diğeri standalone render yerine Router screen referansını kullanıyordu. Bu iki test düzeltildi; son tam
koşu 268/268 geçti. İlk iki kaynak kusurunun başarısız-önce kanıtları ayrıca saklandı.

Gerçek test mobile TypeScript auth ve household API factory'lerini HTTP adapter ile **LAN**
`http://192.168.1.155:5080` adresine bağladı. Register/login/me, yeni kullanıcıda 200[], create201 sonrası
list200/detail200, davet/ikinci hesap, idempotent kabul, rol/erişim sınırları, conflict/transfer/logout
doğrulandı. SecureStore bu PC testinde bellek double'ıydı; Android SecureStore'un tüm hata durumlarının
cihazda test edildiği iddia edilmez. Yalnız bu koşunun iki test kullanıcısı ve bir test hanesi temizlendi.
Kullanıcının telefonda oluşturduğu gerçek hane ve hesabına dokunulmadı.

Kontrol anında tek API PID **39684**, executable bu workspace'in
`backend/src/Evora.API/bin/Debug/net10.0/Evora.API.exe` dosyasıydı. PID geçicidir; ileride otomatik bu PID'yi
durdurmayın. Mevcut development API terminal oturumunda açık bırakıldı. Debug yeniden build öncesi
önceki Phase 3B.1 kontrollü stop/start yönergeleri geçerlidir. Başka proje/container durdurulmadı.

Mevcut `mobile/.env.development.local` EXPO_PUBLIC_API_URL aynı fiziksel LAN/5080 adresidir. Production
HTTPS, development LAN HTTP doğrulaması ve firewall ayarları değiştirilmedi. Kanıtlar gitignored
`.artifacts/phase-3b-2/` altındadır. Kullanıcı bilgileri/token çıktısı rapora alınmadı.

## Değiştirilen dosyalar

- `src/app/(tabs)/_layout.tsx` ve dört tab route'u: sabit navigator, ekran seviyesinde household sınırı.
- `src/auth/session.ts`, `system.ts`: geç restore koruması, güvenli parse ve aşama olayları.
- `src/auth/AuthNavigator.tsx`, `src/screens/AuthScreen.tsx`: route/lifecycle tanısı ve güvenli submit hata yolu.
- `src/app/_layout.tsx`, `src/auth/copy.ts`: root lifecycle/fallback ve Türkçe hata metni.
- `src/households/{api,hooks,components}.ts(x)` ve HouseholdPickerScreen: tanı, tekil setup redirect.
- Yeni `src/diagnostics/flow.ts`; iki yeni login test dosyası ve auth-session testleri.
- Bu rapor ve README. Backend kaynak kodu/sözleşmesi ve paket dosyaları değişmedi.

## Cihazda kalan kontroller

**Tamamlandı (kullanıcı beyanı):** doğru hesapla giriş ve gerçek hane oluşturma.

- [ ] Uygulamayı tamamen kapat/aç; restore sonrası hane ve isim doğru, yeniden login/reload döngüsü yok.
- [ ] Logout → tekrar login; başka hesapta önceki hane ve profil görünmüyor.
- [ ] Yanlış parola/429/ağ kesintisinde doğru mesaj ve biten loading; hızlı çift dokunma.
- [ ] Çoklu hane seçimi, geri tuşu ve korumalı deep link; hane API hata/retry.
- [ ] Light/dark, klavye, küçük ekran/büyük yazı, TalkBack.

Yeni bir sorun olursa Metro'yu `npx.cmd expo start --clear --lan` ile açıp tam reload yapın. Sadece
`[EVORA flow]` satırlarını paylaşın; başka request/response veya hesap bilgisi paylaşmayın. JS hata
fallback'inde retry kullanıcı eylemidir; otomatik auth bypass veya sahte kullanıcı oluşturma yoktur.

## Açık riskler / Phase 3C

Paketler değişmedi. Önceki audit **all22 / omit-dev20 moderate**, high/critical0 bulguları açık;
bu rakamlar bağımsız CVE veya doğrulanmış Android runtime açığı sayıları değildir. Bu faz yeni npm audit
koşusu/giderimi değildir. Production SMTP/reset teslimi ve production App Links/device kapsamı açık kalır.

Temel kullanıcı sorunu cihaz beyanıyla giderildi ve otomatik kontroller geçti: **Phase 3C kapalı
geliştirme için GO. Production yayın için NO-GO.** Phase 3C/4/5 bu çalışmada uygulanmadı.

Referanslar: [SDK 58](https://docs.expo.dev/versions/v58.0.0/),
[Expo Router authentication](https://docs.expo.dev/router/advanced/authentication/),
[Protected routes](https://docs.expo.dev/router/advanced/protected/).
