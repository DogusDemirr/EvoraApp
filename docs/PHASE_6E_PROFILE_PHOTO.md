# Phase 6E — Kullanıcı profil fotoğrafı

Doğrulama: **5 Aralık 2026**. Kapsam yalnız kullanıcının kendi profil fotoğrafıdır. Fiş, fatura, PDF, araç, cloud storage ve finans geliştirmesi yapılmadı.

## Git ve başlangıç

Önceki geliştirmeler korunarak `0fdfcbd1bcc78ef7f3b14809b6f52fe0a674a872` üzerinde `checkpoint/pre-phase-6e-profile` kontrol noktası oluşturuldu. Çalışma branch'i `feature/phase-6e-profile-photo`. Bu faz için commit/push yapılmadı. Devam oturumunda mevcut kod ve `UserProfileAvatar` migration'ı yeniden oluşturulmadı.

Başlangıç doğrulamaları: backend **374/374**, mobil **559/559**, kritik auth **105/105**. İlk backend denemesi çalışan API'nin DLL kilidi nedeniyle derlenemedi; uygulama kapsamı kontrol edilip tekrar çalıştırıldığında baseline geçti. Bu durum test başarısı olarak sayılmadı.

## Mobil davranış

- `Diğer → Profil` ve `Diğer → Ayarlar` mevcut `/settings` ekranını paylaşır; ikisi de aynı `ProfilePhoto` bileşenini kullanır. Ekran/route kopyası oluşturulmadı.
- Yuvarlak fotoğraf, fotoğraf yokken gerçek görünen adın baş harfleri; ad yokken `?` gösterilir. Fotoğraf yüklenirken sahte kullanıcı/görsel kullanılmaz.
- Fotoğrafa dokununca galeri seçimi/değiştirme, mevcut fotoğrafı kaldırma ve iptal seçenekleri açılır. Kaldırma ayrıca onay ister. Android geri tuşunu mevcut modal karşılar.
- Sistem galeri seçicisi, kare kırpma ve yalnız JPEG/PNG kontrolü kullanılır. Android'de geniş galeri erişimi istenmez; iOS izin reddi Türkçe/İngilizce hata ile ele alınır. Kamera ve mikrofon izinleri plugin'de kapalıdır.
- Yüklemede ilerleme/yüklenme, hatada anlaşılır mesaj ve yeniden okuma eylemi vardır. Başarısız değiştirmede önceki görüntü tutulur. Ağ bağlantısı sunucu commit'inden sonra kopmuşsa işlem sonucu belirsiz olabilir; yeniden okuma sunucunun son durumunu getirir, otomatik rollback iddia edilmez.
- Fotoğraf özel authenticated HTTP istemcisiyle alınır ve **yalnız bellekte** data URI olarak gösterilir. SecureStore/kalıcı query cache içine fotoğraf, indirme anahtarı veya URL kaydedilmez. Yeniden açılışta sunucudan okunur.
- Query anahtarı kullanıcı kimliği ve session generation içerir; geç yanıtlar generation kontrolünden geçer. Kimlik değişimi bileşeni temiz başlatır; mevcut provider'ın cache temizleme davranışı korunur. Upload unmount/logout sırasında iptal edilir. Token refresh/single-flight ve auth mimarisi değiştirilmedi.
- Seçicinin uygulamaya ait `ImagePicker` geçici dosyası işlem sonrasında temizlenir; kullanıcının galeri aslı silinmez.
- Uygulamanın mevcut iki dili TR/EN ve light/dark teması desteklenir. iOS native izin açıklaması şu anda İngilizcedir; iOS cihaz kabulü yapılmadı.

## Backend API

Mevcut `/api/auth/me` ve token sözleşmeleri değişmedi. Fotoğraf uçları yalnız doğrulanmış JWT'nin `sub` kullanıcısını hedefler; kullanıcı kimliği veya depolama anahtarı istemciden alınmaz.

| Uç | Sözleşme | Sonuç |
| --- | --- | --- |
| `POST /api/users/me/avatar` | Ham JPEG/PNG binary gövde; `Content-Type: image/jpeg` veya `image/png`; `X-Avatar-Extension: jpg`, `jpeg` veya `png` | `204` |
| `GET /api/users/me/avatar` | JWT Authorization header | `200 image/png`; fotoğraf yoksa `404` |
| `DELETE /api/users/me/avatar` | JWT Authorization header | `204`; fotoğraf yokken de güvenli/idempotent |

Multipart/Base64 upload kullanılmaz. Hatalar mevcut ProblemDetails yaklaşımında sabit `code` döndürür: geçersiz görüntü `400`, yetkisiz `401`, boyut `413`, desteklenmeyen tür `415`, rate limit `429`. **Development dışındaki ortamlarda özellik bilinçli olarak `503 avatar.development_only` döndürür.** Production depolaması henüz seçilmedi.

### Güvenlik ve depolama

- En fazla **5 MiB (5 × 1024 × 1024 bayt)**: Content-Length ve akış sırasında ayrı denetim. Diğer API'lerin mevcut 16 KiB gövde sınırı korunur.
- Uzantı, MIME, magic bytes, gerçek decoder formatı ve decode başarısı birlikte doğrulanır. JPEG/PNG dışı ve animasyonlu görüntüler reddedilir. Maksimum kenar 4096, maksimum piksel sayısı 16 milyon; decode öncesinde denetlenir.
- Görüntü EXIF yönelimi uygulanarak kare kırpılır ve yeni **256 × 256 PNG pikselleri** olarak kodlanır. Orijinal EXIF/GPS, dosya adı ve eklenmiş içerik korunmaz. Dönüşüm için SkiaSharp kullanılır.
- SQL'de yalnız rastgele GUID dosya referansı, boyut ve güncelleme zamanı vardır. Görüntü içeriği SQL'e yazılmaz.
- Development varsayılanı Windows'ta `%LOCALAPPDATA%\EVORA\private-avatars`; kaynak/repository/webroot dışında özel dizindir. İsteğe bağlı gerçek configuration anahtarı `Avatars:StorageRoot` / `Avatars__StorageRoot`; mutlak ve uygulama/repository dışında olmalıdır. Özel yol process environment veya User Secrets ile ayarlanabilir; mevcut `.env` yükleyicisi yalnız `Auth__` alanlarını aktarır, bu yeni anahtarı otomatik yüklemez.
- Windows'ta kullanıcının özel dizin ACL'leri miras alınır; Unix'te dizin 0700/dosya 0600. Dizin statik olarak yayınlanmaz. Orijinal istemci dosya adı depolama yolu değildir; dosya yalnız uygulama üretimi GUID `.png` anahtarıyla açılır.
- Okuma/değiştirme/silme aynı kullanıcı satırında SQL transaction kilidiyle sıralanır. Yeni dosya yazılır, metadata commit edilir, sonra eski dosya kaldırılır. Commit sonucu belirsizse olası geçerli dosya silinmez.
- Silinemeyen veya yarım kalmış dosyalar için Development'ta saatlik uzlaştırma vardır: yalnız SQL'de referansı bulunmayan, GUID biçimli ve **24 saatten eski** PNG dosyaları kaldırılır. Bu bir production storage/purge hizmeti olarak sunulmaz.
- Kullanıcı başına yazma/silme toplam 5/dakika, okuma 60/dakika; kuyruk yok. Yanıtlarda `no-store`, `no-cache`, `nosniff`; JWT yalnız Authorization header'dadır. Public/signed download URL oluşturulmaz.
- Kamera, video, PDF ve belge upload'u yoktur. Token, parola, fotoğraf byte'ları ve özel dosya yolu uygulama loglarına yazılmaz.
- Development LAN HTTP mevcut yerel geliştirme istisnasıdır; güvenilmeyen ağlarda kullanılmamalıdır. Production HTTPS zorunluluğu korunur.

## Migration ve veri koruma

`20261205080756_UserProfileAvatar` yalnız `Users` tablosuna nullable `AvatarKey varchar(36)`, `AvatarBytes int`, `AvatarUpdatedAt datetimeoffset` ekler. Yeni tablo, seed, mevcut kullanıcıya sahte fotoğraf ataması veya veri silme yoktur.

Migration SQL'i uygulama öncesi incelendi. Mevcut kısıtlı `Evora.Database` aracı yeni migration kimliğini ve izlenmeyen avatar sütunlarını denetleyecek şekilde genişletildi; hedef koruması gevşetilmedi. Yalnız yerel SQL Server `127.0.0.1:14333`, veritabanı `Evora` kullanıldı.

Değişen/yeni 34 kaynak ve doküman dosyası; private key/JWT/GitHub token kalıpları, hassas dosya adları ve mevcut yerel SQL/JWT secret değerleriyle eşleşme açısından tarandı: **engelleyici bulgu 0**. Bu sınırlı kaynak taraması bağımsız güvenlik denetimi değildir. `.env`, gerçek fotoğraflar, native build çıktıları ve yerel loglar Git kapsamına alınmadı.

**PASS:** migration uygulandı, model/snapshot tutarlı, uygulanan migration 7, pending 0. Migration öncesi/sonrası ve bütün backend testleri sonrası mevcut iş tablolarının satır sayıları ve SHA-256 içerik özetleri aynı. Yeni metadata sütunları bu karşılaştırmadan çıkarıldı. SQL içeriği rapora dökülmedi. Testler yalnız kendi ürettikleri kullanıcı ve ilişkili kayıtları temizledi; test fotoğrafları ayrı, benzersiz geçici dizinde tutuldu ve temizlendi. Diğer projelere/containerlara dokunulmadı.

## Bağımlılıklar

| Paket | Kesin sürüm | Amaç |
| --- | --- | --- |
| `expo-image-picker` | 58.0.10 (`~58.0.10`) | SDK 58 galeri/kırpma |
| `expo-file-system` | 58.0.16 (`~58.0.16`) | Seçilen dosyayı binary okuma; önceki transitive 58.0.15 patch güncellemesi |
| `expo-image-loader` | 58.0.3 | ImagePicker transitive bağımlılığı |
| `SkiaSharp` | 4.159.0 | Gerçek decode, boyut kontrolü, metadata içermeyen yeniden kodlama |
| `SkiaSharp.NativeAssets.Linux.NoDependencies` | 4.159.0 | Linux test/CI native decoder asset'i; Windows asset'leri transitive |

Kaynaklar: [Expo SDK 58](https://docs.expo.dev/versions/v58.0.0/), [ImagePicker](https://docs.expo.dev/versions/v58.0.0/sdk/imagepicker/), [FileSystem](https://docs.expo.dev/versions/v58.0.0/sdk/filesystem/), [ASP.NET Core dosya yükleme güvenliği](https://learn.microsoft.com/en-us/aspnet/core/mvc/models/file-uploads?view=aspnetcore-10.0), [SkiaSharp 4.159.0](https://www.nuget.org/packages/SkiaSharp/4.159.0). Expo/React Native/.NET ana sürümleri değiştirilmedi.

## Otomatik doğrulamalar

| Kontrol | Güncel sonuç |
| --- | --- |
| Backend tüm testler | **397/397 PASS**, 0 fail/skip; mevcut 374 korundu |
| Yeni backend fotoğraf testleri | **23 PASS**: 13 birim/codec ve 10 gerçek SQL/API |
| Mobil tüm testler | **580/580 PASS**, 45 suite; mevcut 559 korundu |
| Kritik authentication suite | **105/105 PASS**, 11 suite; mobil toplamın alt kümesi |
| Yeni mobil fotoğraf testleri | **21 PASS**, 2 suite; mobil toplama dahil |
| Release solution build | **PASS**, 0 uyarı/hata |
| TypeScript / ESLint | **PASS / PASS** |
| Android Hermes export | **PASS**, `.hbc` üretildi; native cihaz/build kabulü değildir |
| Expo Doctor | **19/20**; mevcut Expo 58.1.0 → beklenen ~58.1.1, Router 58.0.33 → ~58.0.34 patch farkları açık |
| NuGet vulnerable + transitive | **Bilinen bulgu yok**, bütün 8 proje |
| npm audit all / omit=dev | **23 moderate / 21 moderate**, high/critical 0 |
| Migration / snapshot / pending | **PASS / PASS / 0** |
| LAN live / ready | **HTTP 200 / 200**; oturumsuz avatar **401** |

npm sonuçları bağımsız 23/21 exploitable açık anlamına gelmez; üst paketlere yayılan bağımlılık zincirleri vardır. Aynı gün feature öncesi checkpoint lock dosyası yeniden tarandı: all sonucu yine **23 moderate**. Fotoğraf paketleri yeni audit bulgusu eklemedi. All ile omit=dev arasındaki iki paket `jest-expo`, `@react-native/jest-preset`; omit=dev'de bulunan Jest/Expo araç zinciri paketleri otomatik olarak cihaz runtime açığı sayılmamalıdır. `glob`, `minimatch`, `terser` ve bağlı Expo/Jest zincirlerinin değerlendirme/uyumlu çözümü açık kalır. Audit bastırılmadı; force fix veya ilgisiz SDK yükseltmesi yapılmadı.

Komutlar (proje kökünden; mobil komutları `mobile/` içinde):

```powershell
./.tools/dotnet/dotnet.exe build backend/Evora.slnx -c Release --no-restore
powershell.exe -NoProfile -ExecutionPolicy Bypass -File backend/scripts/Test-Authentication.ps1
./.tools/dotnet/dotnet.exe list backend/Evora.slnx package --vulnerable --include-transitive
cd mobile
npm.cmd run typecheck
npm.cmd run lint
npm.cmd test -- --ci
npm.cmd run test:auth-regression
npx.cmd expo-doctor
npx.cmd expo export --platform android --output-dir ../.artifacts/phase-6e-profile/android-bundle
npm.cmd audit --json
npm.cmd audit --omit=dev --json
```

Ara denemelerde eski Skia overload'u, eksik namespace, testlerin async bildirim beklemeleri, sentetik UUID ve Jest CJS dynamic import sorunu giderildi. Son tabloda yalnız yeniden çalıştırılmış başarılı sonuçlar kullanıldı. İlk Hermes sandbox denemesi geçici dosya/derleyici erişimi yüzünden başarısızdı; gerekli erişimle aynı kontrol tekrar çalıştırılıp geçti. Ham loglar yerel gitignored `.artifacts/phase-6e-profile/` altındadır; kişisel içerik/depolama dosyaları kaynak ağacına eklenmedi.

Testler: gerçek PNG/JPEG decode/kare çıktı, eklenmiş metadata temizliği, MIME/uzantı/içerik uyumsuzluğu, bozuk dosya, decode boyut sınırı, 5 MiB dahil/üstü, transaction hata sıralaması, owner-only erişim, anonim engeli, değiştirme sonrası eski dosya temizliği, silme/idempotence, rate limit ve production 503. Mobilde baş harf, upload/değiştirme/silme onayı, izin reddi, ağ hatası, yeniden mount/login'de kalıcılık, başka hesap izolasyonu, gecikmiş yanıt/generation, binary taşıma ve tema/dil kontrolleri vardır. Native galeri/kırpıcı ve gerçek uygulama process restart testleri bu otomatik testlerle doğrulanmış sayılmaz.

## Fiziksel Android kabulü — henüz yapılmadı

**Aşağıdaki bütün cihaz adımları NOT TESTED.** Geliştirme LAN API'si bu oturumda `http://192.168.1.155:5080` üzerinde açıldı. Adres yeniden bağlanmada değişebilir. Telefon ve bilgisayar aynı güvenilir Wi-Fi'de olmalı; telefonda `/health/ready` açılmadan fotoğraf kabulüne başlanmamalı. Firewall, hesap veya token paylaşımı gerekmez; mevcut LAN erişimi çalışmıyorsa önce bağlantı sorunu çözülür.

API durmuşsa proje kökünde mevcut başlatıcıları aynı PowerShell process'inde çalıştırın:

```powershell
powershell.exe -NoProfile -ExecutionPolicy Bypass -Command ". .\backend\scripts\Set-DevelopmentEnvironment.ps1; .\backend\scripts\Start-DevelopmentLan.ps1"
```

Başka terminal:

```powershell
cd mobile
npx.cmd expo start --clear --lan
```

SDK 58 ile eşleşen Expo Go'nun içerdiği ImagePicker/FileSystem modülleriyle test edilebilir. Mevcut özel development build bu native modülleri içermiyorsa **Metro reload yeterli değildir**: Android geliştirme araçları hazırken `npx.cmd expo run:android --device` ile build yeniden oluşturulup kurulmalıdır. Native klasörler elle düzenlenmez. Hermes export APK/native modül doğrulaması değildir.

1. TEST hesabıyla giriş → Diğer → Profil ve Ayarlar. Baş harfleri, yuvarlak dokunma alanını ve mevcut beş sekmeyi doğrulayın.
2. Galeriden kişisel olmayan sentetik JPEG seçin; kare kırpıp yükleyin. İlerleme bitince fotoğraf görünmeli; iki menü bağlantısında aynı olmalı.
3. PNG ile değiştirin. İptal edilen seçimin veya kaldırma onayındaki İptal'in mevcut fotoğrafı değiştirmediğini kontrol edin.
4. Büyük dosya (>5 MiB) ve desteklenmeyen görsel seçin. Anlaşılır hata olmalı; mevcut fotoğraf korunmalı. Sınır seçicinin kırpma sonrası upload dosyası içindir; sıkıştırılan galeri aslı sınır üstü olsa da sonuç dosyası küçük olabilir.
5. Yüklerken Wi-Fi'yi kapatın. Sürekli spinner/oturum kapanması olmamalı; bağlantı sonrası yeniden okuma son sunucu durumunu göstermeli. Hızla uygulamadan çıkma/geri dönme ve logout sırasında geç yanıt senaryolarını da deneyin.
6. Uygulamayı tamamen kapatıp tekrar açın; session restore sonrası aynı fotoğraf sunucudan gelmeli. Çıkış/giriş ve ikinci hesapta önceki hesabın fotoğrafının görünmediğini doğrulayın.
7. Kaldırmayı onaylayın; baş harfler dönmeli ve yeniden açılışta fotoğraf gelmemeli.
8. TR/EN, light/dark, küçük ekran/büyük font, TalkBack etiketleri, Android geri tuşu, galeri/kırpma iptali ve izin reddini kontrol edin. Android sistem seçicisi hiç geniş galeri izni istemeyebilir; bu beklenen davranıştır.
9. Auth, hane geçişi, alışveriş, görev ve finans ekranlarına dönüşün hâlâ çalıştığını doğrulayın. Hesap/parola/token veya kişisel fotoğraf içeren log/ekran görüntüsü paylaşmayın; yalnız adım numarası ve PASS/FAIL yeterlidir.

## Açık riskler ve karar

- **Production NO-GO:** cloud/provider, private storage ACL/backup/purge politikası, kota/izleme ve malware tarayıcı seçilmedi. Re-encode savunması bir antivirüs taraması olarak sunulmaz. Production uçları bu nedenle kapalıdır.
- Skia native decoder Windows'ta test edildi; Linux native yükleme/CI ayrıca doğrulanmalıdır. NuGet taramasının temiz olması sıfır risk garantisi değildir.
- Native Android fotoğraf/kırpma/yeniden başlatma kabulü ve önceki iki fiziksel cihaz/release kabul kapıları açık.
- Expo Doctor patch uyumu, npm moderate zincirleri, production SMTP/TLS ve hukuki KVKK/gizlilik/retention incelemesi açık; önceki faz riskleri kapatılmış sayılmadı. Fotoğraf kişisel veridir; production öncesi saklama/silme/erişim açıklamaları hukuk incelemesine dahil edilmelidir.

**Development Android kabulüne GO; production/release için NO-GO.** Yeni modüle geçilmedi.
