# EVORA — Phase 1 Premium UI/UX ve Tasarım Sistemi

Tarih: **18 Kasım 2026**. Kapsam: yalnız mobil arayüz ve bu belge.
Backend, veritabanı, authentication API, gerçek bildirim ve kalıcı veri entegrasyonu eklenmedi.
Yeni bağımlılık veya sürüm güncellemesi yok; `package.json` ve `package-lock.json` başlangıç
SHA256 değerleriyle aynı. Mevcut kullanıcı dosyaları önce incelendi; düzenlenen mobil dosyaların
başlangıç kopyaları `.artifacts/phase-1/` altında, kaynak kontrolü dışında tutuldu.

## Deneyimin sınırı: açıkça DEMO

Her ekranda **DEMO · Yalnızca bu oturum** işareti ve verilerin sunucuya gönderilmediği açıklaması var.
`mobile/src/demo/types.ts` içindeki model tipleri `source: 'DEMO'` taşır. Kurgusal veri kaynağı
`fixtures.ts`, oturum içi etkileşimler `store.ts` içindedir. Zustand store'unda persist middleware,
AsyncStorage, HTTP, kimlik veya notification side effect'i yoktur. Demo işlemleri “kaydedildi”
yerine “DEMO / oturum belleğinde” mesajıyla açıklanır. Örnek tarihler 18–20 Kasım 2026'dır;
cihazın gerçek bugünü veya gerçek hatırlatması olarak sunulmaz.

Giriş/kayıt tasarımlarında gerçek e-posta/şifre kullanılmaması istenir. RHF/Zod biçim doğrulaması ve
300 ms'lik açıkça demo yüklenme durumu vardır; token, hesap veya oturum üretilmez. Form kapatılırsa
bekleyen demo geçişi iptal edilir. Profile ait isim ve `.test` e-posta örnek içeriktir.

## Ekranlar ve amaçları

| Ekran | Route | Amaç / etkileşim |
| --- | --- | --- |
| Karşılama / onboarding | `/` | Ortak liste ve iş paylaşımını anlatan yerel çizim, üç değer önerisi, demo ve giriş tasarımına geçiş |
| Giriş | `/sign-in` | E-posta/şifre doğrulama, alan hataları, meşgul ve devre dışı buton durumu; gerçek oturum yok |
| Kayıt | `/sign-up` | Ad, e-posta, şifre ve tekrar doğrulaması; gerçek hesap yok |
| Hane oluştur / davetle katıl | `/household-setup` | Varsayılan tek kişilik hane; davet zorunlu değil. Yalnız `EVORA-DEMO` örnek daveti kabul edilir |
| Bugün / dashboard | `/today` | Demo gün özeti, alışveriş/görev sayıları, sorumlu/tarih/durum kartları ve hızlı ürün ekleme bağlantısı |
| Alışveriş listeleri | `/shopping` | Tamamlanma göstergesi, kalan ürün sayısı, modal ile yeni demo liste |
| Liste detayı | `/list/[id]` | Ürün ve isteğe bağlı miktar alanı, ekleme/işaretleme; onaylı liste silme, eksik ID hata durumu |
| Görevler | `/tasks` | Tümü / yapılacak / tamamlandı filtreleri; açıklamalı boş durum ve oluşturma eylemi |
| Görev oluştur / düzenle | `/task/edit`, `?id=...` | Başlık, sorumlu, geçerli tarih ve durum; düzenleme ve onaylı silme |
| Hane ve üyeler | `/household` | Kurucu/üye rolleri, avatarlar, yalnız tasarım amaçlı davet modalı |
| Bildirim ayarları | `/notifications` | Oturum içi demo anahtarları, sessiz saat örneği; işletim sistemi izni istenmez |
| Profil ve uygulama | `/settings` | Örnek profil, hane/bildirim bağlantıları, sistem/açık/koyu tema, Türkçe dil bilgisi ve onaylı demo sıfırlama |

Ana alt navigasyon: **Bugün · Alışveriş · Görevler · Ayarlar**. Expo Router Stack + JavaScript Tabs
kullanılır. Detaylar kök Stack'te açılır; geri eylemi geçmiş yoksa Bugün'e döner.
Ek olarak `/design-states`, Ayarlar'dan erişilen boş/yüklenme/hata bileşen galerisi;
`+not-found` ise yönlendiren hata görünümüdür. Bunlar yeni ürün entegrasyonu değildir.

## Temel kullanıcı akışları

1. Karşılama → Demoyu keşfet → hane adı → tek kişilik hane → Bugün. Üye daveti gerekmez.
2. İsteğe bağlı giriş/kayıt tasarımı → yerel doğrulama → hane önizlemesi. Gerçek hesap varsayılmaz.
3. Alışveriş → liste → ürün adı → Ekle. Açık detay ekranında miktar zorunlu değildir;
   ürün alanını doldurmak ve Ekle'ye dokunmak yeterlidir. Klavyeden done da ekleme yapar.
4. Görevler → oluştur veya karttaki düzenleme → sorumlu/tarih/durum → Demoda uygula.
   Geçersiz günler (örneğin 30 Şubat) reddedilir. Native takvim veya bildirim kurulmaz.
5. Liste/görev silme ve demo sıfırlama → açıklayıcı modal → Vazgeç veya açık silme onayı.
6. Ayarlar → tema seçimi anında yansır; bildirim anahtarları yalnız oturum tercihidir.
   Uygulama süreci yeniden başlatıldığında demo başlangıç verilerine döner. Fast Refresh bir süreç
   yeniden başlatması sayılmaz; deterministik başlangıç için Ayarlar → Demoyu sıfırla kullanılabilir.

## Tasarım sistemi

Kaynak: `mobile/src/theme/tokens.ts` ve `useAppTheme.ts`.

| Alan | Karar |
| --- | --- |
| Kimlik | Lacivert `#14283D`, dekoratif teal `#0D9488`, açık arka plan `#F3F7F6` |
| Semantik accent | Açık tema `#087369`; açık mint yüzeyde küçük metin için koyulaştırıldı. Koyu tema `#64D9C8`, üzerinde koyu metin |
| Yüzeyler | Açıkta beyaz kartlar, koyuda `#0D1926` arka plan / `#172A3B` yüzey; ayrı hero, muted, warning ve danger token'ları |
| Typography | Sistem fontu; display 40/48, title 28/36, heading 20/28, body 16/24, label 14/20, caption 12/18, eyebrow 11/18 |
| Spacing | 4, 8, 12, 16, 24, 32, 40 dp |
| Radius | 10, 16, 24, 32 dp ve pill |
| Shadows | Hafif native card shadow/elevation; koyu temada gölge yerine yüzey ve sınır ayrımı |
| Responsive | Kaydırılabilir ekran, 720 dp maksimum içerik genişliği; 380 dp altında 20 dp yatay boşluk; sığmayan özetler/chip'ler alt satıra geçer |
| Theme | Zustand `system/light/dark` tercihi + `useColorScheme`; sistem varsayılan, status bar ve navigasyon renkleri uyumlu |

Harici font, resim, ikon veya servis indirilmez. Karşılama illüstrasyonu ve ikonlar yerel React Native
View/Text çizimleridir. İşlevsiz dekoratif içerik ekran okuyucudan saklanır.

## Tekrar kullanılabilir bileşenler

`mobile/src/components/ui.tsx`:

- **EvoraButton:** primary/secondary/ghost/danger; loading/disabled ve busy anlamı.
- **EvoraTextInput:** etiket, focus, hint, doğrulama hatası ve native input ref'i.
- **EvoraCard:** surface/soft/hero yüzeyleri.
- **EvoraHeader:** başlık, açıklama, geri ve sağ aksesuar.
- **EvoraEmptyState:** açıklama + anlamlı eylem.
- **EvoraLoading:** erişilebilir meşgul göstergesi ve skeleton.
- **EvoraModal:** native modal, Android geriyle kapatma, kaydırma ve klavye uyarlaması.
- **EvoraBadge:** accent/muted/warning tonları.
- **EvoraAvatar:** örnek kişi adıyla erişilebilir avatar.
- **EvoraListItem:** ayar/üye satırı ve isteğe bağlı eylem.
- **EvoraCheckbox:** checked semantiği; metin/işaret, yalnız renge dayanmaz.
- **EvoraDateField:** etiketli metin tarihi ve örnek tarih kısayolları; native date picker değildir.
- **EvoraErrorState:** yeniden deneme/geri dönüş eylemiyle hata görünümü.

`mobile/src/components/domain.tsx`: **EvoraTaskCard**, **EvoraShoppingItem**.
Ek yardımcılar: EvoraText, Icon, Page, ChoiceChips ve HomeIllustration.

## Erişilebilirlik ve yerelleştirme

Butonlar en az 52 dp, checkbox ve seçim satırları en az 48 dp hedefler kullanır. Alanlar, anahtarlar,
kart düzenleme eylemleri ve sekmeler etiketlidir. Durumlar metin, checked/selected/busy semantiği ve
gerektiğinde live region ile aktarılır. Metin ölçekleme ürün metninde kapatılmaz; yalnız sabit boyutlu
dekoratif çizim/ikon ve adını ayrıca bildiren avatar baş harflerinde kapalıdır. Formlar kaydırılabilir;
modal içerik de büyük yazıda kaydırılabilir.

Her iki temada anlam taşıyan 10 metin/zemin çifti **en az 4.5:1**, input sınırı **en az 3:1** kontrast
testini geçti. İlk açık tema accent/soft çifti 4.34:1 çıktığı için accent koyulaştırıldı.
Dinamik yazıda piksel taşması ve TalkBack odak sırası cihazda ayrıca doğrulanmalıdır.

Arayüz metinleri `src/i18n/index.ts` içinde tipli anahtarlarla ayrıldı. `Messages` ve `Locale` yapısı
aynı anahtarlara sahip İngilizce sözlüğe genişletilebilir. Şu anda yalnız Türkçe vardır;
işlevsiz İngilizce seçeneği sunulmaz. Yeni dilde sözlük seçiminin bileşenlere bağlanması,
çoğul ifadeler ve locale tabanlı tarih biçimi ayrıca uygulanmalıdır. Demo veri içerikleri ayrı tutulur.

## Doğrulamalar

| Komut / kontrol | Son sonuç |
| --- | --- |
| `npm.cmd run typecheck` | Başarılı |
| `npm.cmd run lint` | Başarılı; 0 hata / uyarı |
| `npm.cmd test -- --ci --coverage` | **4 suite, 50/50 test başarılı, 0 başarısız**, exit 0 |
| Kapsam | Statement %81.52, branch %85.15, line %89.74 |
| `npx.cmd expo-doctor` | **20/20 başarılı** |
| `npx.cmd expo install --check` | Dependencies are up to date |
| Android Hermes export + source maps | **Başarılı**, 1307 modül, yaklaşık 2.9 MB bytecode |
| Paket manifesti ve lock hash karşılaştırması | Değişmedi; eklenen bağımlılık **yok** |

Testler: kritik bileşenlerin semantiği, yüklenen butonun tekrar basılamaması, modal iptali,
karşılama→tek kişilik hane→dört sekme, davet doğrulaması, ürün/liste etkileşimleri, görev formu ve
geçersiz tarih, düzenleme/onaylı silme, kayıt hatası, tema ve demo sıfırlama, bildirim önizlemesi,
eksik ID ve boş durum yönlendirmeleri. On iki ekran hem açık hem koyu temada açılır.
320 dp / 2× yazı ve 412 dp / normal yazı ayarlarında ana görünüm render testleri vardır;
RNTL native piksel yerleşimini ölçmez. Snapshot alınarak görsel doğrulama yapıldığı iddia edilmez.

İlk testlerde RNTL 14'ün async fireEvent ve yeni matcher API'lerine geçildi; navigasyon testleri
gerçek Expo Router kullanır. Export'taki NO_COLOR/FORCE_COLOR ortam uyarısı bundle'ı engellemedi.
Backend testleri bu aşamada yeniden çalıştırılmadı; backend değişmedi.

## Güvenlik ve Phase 0.5'in korunması

[Phase 0.5 raporu](phase-0.5-security-review.md) ve önceki NO-GO kararı değiştirilmedi.
`picomatch`, `minimatch`, `glob` advisory'leri açık; ignore/force/override veya audit kapatma yok.
Bu aşamada yeni audit all **72 high + 6 moderate = 78**, prod **61 high + 6 moderate = 67** döndü.
Önceki 79 kayıttan fark `@types/jest` üst paket kaydıdır. Aynı lock dosyasında bu tarama farkı
bir paket düzeltmesi veya riskin ortadan kalkması olarak yorumlanmadı. Üç temel advisory devam eder.

Docker/SQL çalıştırılmadı; veritabanı entegrasyonu test edilmiş değildir. Fiziksel Android, emulator,
native APK ve TalkBack testi yapılmadı; bu oturumda adb/emulator komutları bulunamadı.

## Fiziksel Android'de manuel kontrol

```powershell
cd mobile
npm.cmd ci
npm.cmd start -- --lan
```

SDK 58 uyumlu Expo Go ile aynı Wi-Fi ağındaki QR kodunu tarayın. Windows güvenlik duvarında Metro
erişimini yalnız özel ağınızda açın; public tunnel gerekmez. Expo Go uyumsuzsa
[uyumlu Android sürümünü](https://expo.dev/go) seçin. Backend veya Docker bu demo için gerekmez.

Kontrol sırası:

1. Karşılama → tek kişilik hane; davet göndermeden Bugün'e ulaşın.
2. Dört sekmeye geçin; ürün ekleyin, işaretleyin; silmeyi önce iptal, sonra onaylayın.
3. Görev ekleyin/düzenleyin; geçersiz tarih, sorumlu, durum ve onaylı silmeyi deneyin.
4. Giriş/kayıtta örnek `.test` e-posta ve demo şifresi kullanın; hata/yüklenme metinlerini kontrol edin.
5. Ayarlar'da açık/koyu/sistem temasını değiştirin; sistem seçiliyken Android temasını da değiştirin.
6. Android yazı boyutunu büyütün, klavyeyi açın, yatay/dar ekranda kaydırmayı ve modalı deneyin.
7. TalkBack ile etiket, checked/selected, hata duyurusu, sekme, modal odak ve Android geri davranışını kontrol edin.
8. Bildirim anahtarlarının sistem izni istemediğini doğrulayın; Ayarlar'dan demoyu sıfırlayın.

## Phase 2 önerisi: NO-GO

UI prototipi tasarım incelemesine hazırdır. Phase 2 entegrasyonuna geçmeden fiziksel cihazda görsel
onay, klavye/büyük yazı/TalkBack ve Android geri akışı tamamlanmalı. Phase 0.5'te kalan bağımlılık
riskleri için uyumlu düzeltme veya sorumlu kişinin kayıtlı risk kararı; gerçek SQL/Docker kontrolleri
ayrıca kapanmalıdır. İngilizce çeviri, native takvim ve gerçek servis davranışları bu teslimin dışında.

Resmi başvuru: [Expo SDK 58](https://docs.expo.dev/versions/v58.0.0/),
[Router navigasyon düzenleri](https://docs.expo.dev/router/basics/navigation-layouts),
[Router testleri](https://docs.expo.dev/router/reference/testing/),
[React Native erişilebilirlik](https://reactnative.dev/docs/accessibility).
