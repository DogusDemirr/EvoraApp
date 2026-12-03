# Phase 2C.3 — Dynamic Greeting & Real User Profile

25 Kasım 2026. Yalnız Bugün ekranının kişiselleştirilmiş karşılaması, avatarı, saat güncellemesi ve testleri değişti.
Backend, migration, auth/token protokolü ve hane/alışveriş/görev DEMO verileri değiştirilmedi.

## Gerçek isim kaynağı

Backend sözleşmesi kaynak kodundan doğrulandı:

- Register request: `displayName`.
- `User.DisplayName` kayıt sırasında trim edilerek kalıcı saklanır.
- `UserProfile(Guid Id, string Email, string DisplayName)` hem login/refresh profilinde hem
  `GET /api/auth/me` sonucunda vardır; web JSON alanı **`displayName`**'dir.
- Mevcut `AuthSession.accept()` profili `/me` üzerinden doğrulayıp Zustand auth state'ine koyar.

Dashboard artık bu mevcut, doğrulanmış auth state'ini kullanır. Yeni profil isteği, tahmini `name`/
`firstName` alanı, backend değişikliği, migration veya mevcut kullanıcılara sahte ad atama yoktur.
Profil yalnız `status === authenticated` iken kullanılır. Logout'ta user/status temizlenince başlık
eski adı kullanmaz; restore sırasında mevcut session loading guard'ı sahte isim göstermeyi önler.

Dashboard'ın sabit `Defne` avatarı ve `Günaydın, Defne.` çeviri sabiti kaldırıldı. DEMO üye fixture'ındaki
Defne ve ona atanmış örnek görevler **bilinçli olarak korundu**: onlar oturum açan kullanıcı profili değildir.

## İsim normalizasyonu ve sunum

`getGreetingName()` yalnız `displayName` kullanır:

- Unicode NFC normalizasyonu; Türkçe harfler ve kullanıcının yazdığı büyük/küçük harfler korunur.
- Görünmez format/control karakterleri temizlenir; gereksiz whitespace ayıklanır.
- İlk whitespace ile ayrılan ad seçilir: `  Doğuş   Yılmaz ` → `Doğuş`.
- Boş/eksik ad → **Merhaba!**; e-posta, “Kullanıcı” veya DEMO isim fallback'i yoktur.
- Formatlama plain text'tir; ad içindeki `$&` gibi replacement ifadeleri şablon olarak çalıştırılmaz.

Avatar yalnız gerçek ad varsa görünür. İlk harfi Türkçe büyük harfe çevrilir; adın kendisi değiştirilmez.
Başlık iki satır/tail ellipsis ile sınırlandırılır, tam karşılama `accessibilityLabel` içinde kalır.
Dinamik font ölçekleme kapatılmadı. Light/dark tokenlar ve mevcut premium header/avatar tasarımı korundu;
yeni emoji veya görsel bağımlılık eklenmedi.

## Cihazın yerel saat mantığı

`getGreetingPeriod(Date)` saf bir fonksiyondur; **`getHours()`** kullanır. UTC saati, sabit UTC+3,
sunucu saati veya sabit Türkiye timezone'u kullanılmaz.

| Yerel saat | Ad varsa örnek |
| --- | --- |
| 05:00–10:59 | Günaydın, Doğuş! |
| 11:00–17:59 | İyi günler, Doğuş! |
| 18:00–21:59 | İyi akşamlar, Doğuş! |
| 22:00–04:59 | İyi geceler, Doğuş! |

23:59 → 00:00 gece döneminde kalır. İsim yoksa saatten bağımsız nötr mesaj gösterilir.
Yeni metinler mevcut Türkçe i18n sözlüğünde; named greeting şablonu başka dil sözlüğüne uyarlanabilir.

`useGreetingPeriod()` yalnız Bugün rotası odaktayken çalışır:

1. Focus ve AppState active dönüşünde cihaz saati yeniden okunur.
2. Tek `setTimeout` bir sonraki dönem sınırına veya en fazla 60 saniye sonrasına kurulur.
3. Dakika üst sınırı, foreground'da manuel saat/timezone değişikliğini en geç sonraki kontrolde yakalar.
4. Dönem değişmediyse state setter çağrılmaz; her dakika gereksiz render yapılmaz.
5. Background/inactive, blur ve unmount'ta timer temizlenir; AppState subscription kaldırılır.

Her saniye çalışan interval, kullanıcı adına bağlı yeni timer veya yeni native localization paketi yoktur.
Yerel boundary hesabı `Date.setHours/setDate` ile yapılır; timezone/DST davranışı cihazın Date uygulamasına aittir.
Gerçek cihazın saat/timezone değişimi için manuel kabul aşağıdadır.

Resmi bağlam: [Expo SDK58](https://docs.expo.dev/versions/v58.0.0/),
[Router focus hook](https://docs.expo.dev/versions/v58.0.0/sdk/router/#usefocuseffecteffect).

## Değiştirilen dosyalar

| Dosya | Değişiklik |
| --- | --- |
| `mobile/src/screens/DashboardScreen.tsx` | Gerçek auth displayName, dinamik greeting ve gerçek avatar |
| `mobile/src/greeting/greeting.ts` | Saf saat dönemi/isim/formatlama ve sonraki kontrol hesabı |
| `mobile/src/greeting/useGreetingPeriod.ts` | Focus/AppState ve tek zamanlayıcı yaşam döngüsü |
| `mobile/src/i18n/index.ts` | Sabit kişi yerine dönem metinleri, nötr mesaj ve şablon |
| `mobile/src/components/Page.tsx`, `ui.tsx` | Opsiyonel başlık satır sınırı ve açık accessibilityLabel |
| `greeting.test.ts`, `greeting-profile.test.tsx`, `greeting-clock.test.tsx` | Yeni regresyonlar |
| Mevcut dört navigation/theme test dosyası | Statik kişi assertion'ı yerine doğrulanmış test profili/saat beklentisi |
| README / bu belge | Güncel rapor bağlantısı ve kabul yönergeleri |

## Test ve build sonuçları

| Kontrol | Sonuç |
| --- | --- |
| TypeScript | Başarılı |
| ESLint | Başarılı |
| Mobil | **209/209**, 14 suite; 0 başarısız, 0 skip |
| Backend | **52/52**, 0 başarısız, 0 skip; mevcut gerçek SQL integration testleri dahil |
| Expo Doctor | **20/20** |
| Android Hermes export | Başarılı, `mobile/dist/phase-2c-3/`, yaklaşık 3.8 MB `.hbc` |
| Yeni/değişen bağımlılık | **Yok**; package-lock başlangıçla byte olarak aynı |

Mevcut **167** test korunur. Yeni **42** test:

- **31 saf yardımcı testi:** dört aralığın sınırları, 23:59/00:00, Türkçe/NFC, whitespace/boş ad,
  replacement karakterleri, UTC yerine yerel saat ve kontrol gecikmesi.
- **6 gerçek Router/profil testi:** login sonrası me displayName, logout/eski adın temizliği ve başka
  hesap, gerçek AuthSession restore, boş isim, light/dark uzun ad ve tam accessibility label.
- **5 saat hook testi:** kesin sınır geçişi, aynı dönemde render olmaması, background/foreground,
  saat atlaması, aynı epoch zaman çizgisinde simüle edilen yerel timezone değişimi, blur/focus ve cleanup.

İlk hook testlerinde Jest AppState başlangıcı ve mikrotask timer sayımı düzeltilerek aktif cihaz açıkça
modellendi. Ardından aynı state değeriyle React'in bir ek render yapabildiği yakalandı; hook dönem ref'i
ile aynı değerde state setter çağırmayacak şekilde düzeltildi. Nihai tüm kontroller yukarıdaki gibi başarılıdır.

Bu testler Android ekranının fiziksel ölçümü, TalkBack veya OS timezone bildirimi kabulü değildir.
Kullanıcının gerçek kayıt/girişin çalıştığına ilişkin mevcut durum bilgisi korundu; bu fazın görsel/saat
değişikliği için fiziksel cihaz kabulü ayrıca yapılmalıdır. Backend değişmediği için yeni migration/DDL gerekmedi.

Kanıtlar ignore edilen `.artifacts/phase-2c-3/` altında; isim/token/parola için ürün logu eklenmedi.

## Açık güvenlik ve kapsam sınırları

Güncel audit **all22 / prod20 moderate**, high/critical 0; audit exit1 korunur. Mevcut glob/minimatch
araç zinciri riskleri, ulaşılabilirlik değerlendirmesi ve production SMTP/reset teslim eksikliği açık.
Force/downgrade/override veya bulgu bastırma yapılmadı. Production HTTPS, auth, refresh ve SecureStore
kuralları değiştirilmedi. Hane/alışveriş/görev DEMO verileri aynıdır. Phase 3'e başlanmadı.

## Fiziksel Android kabul adımları — bekliyor

Mevcut SDK58 Expo Go/development bağlantısını kullanıp tam reload yapın; hesap bilgisi veya tokenı
log/screenshot olarak paylaşmadan şu kontrolleri gerçekleştirin:

- [ ] Kendi hesabıyla giriş → Bugün'de `/me` displayName'in ilk adı ve cihaz saatine uygun mesaj.
- [ ] Başlık/avatar artık DEMO Defne değil; görevlerde örnek üye Defne'nin kalması beklenir.
- [ ] Logout → tekrar giriş / başka hesap; eski isim hiçbir geçişte kalmıyor.
- [ ] Uygulamayı kapatıp aç → restore sırasında loading, sonra doğru isim; sahte profil yok.
- [ ] Saat aralığı geçişi açık ekranda; background'dan dönüşte anında güncel mesaj.
- [ ] Cihaz timezone/saat ayarını değiştirip geri dönün; gerekiyorsa foreground'da en fazla bir dakika bekleyin.
      Testten sonra cihazın normal otomatik saat/timezone ayarını geri açın.
- [ ] 23:59/00:00 gece mesajı; 05/11/18/22 dönem sınırları.
- [ ] Light/dark, küçük ekran ve büyük yazı; uzun ad iki satırda kalıyor, TalkBack tam karşılamayı okuyor.
