# Phase 3B.1 — Household loading, navigation ve retry düzeltmesi

27 Kasım 2026. Yalnız gözlenen hane erişim/retry ve Windows development build sorunları giderildi.
Auth sözleşmesi, gerçek kullanıcı/hane kayıtları, migration'lar ve görev/alışveriş DEMO verileri korundu.

## Kanıtlanan kök neden

**Backend 404 ve MSB3027/MSB3021 aynı eski API sürecinden kaynaklanıyordu.** Windows'ta PID **17220**,
bu çalışma dizininin `backend/src/Evora.API/bin/Debug/net10.0/Evora.API.exe` dosyasını 25 Kasım'dan beri
çalıştırıyordu. Bu süreç hane backend'inin eklendiği yeni derlemeyi yüklememişti.

Önceki fazdaki ayrı 5087 doğrulamaları, 5080'deki bu eski süreci değiştirmemişti. Ekran görüntüsündeki
kilit sahibi süreç yolu ve PID, Windows process bilgisiyle doğrulandı. Hem localhost hem fiziksel
LAN `192.168.1.155:5080` OpenAPI belgesinde `/api/auth/me` vardı, household yolu **0** idi.
Yeni geçici hesapla register/login/me başarılı olduktan sonra:

| Eski çalışan API | HTTP |
| --- | --- |
| GET `/api/households` | 404 |
| GET `/api/households/{test-id}` | 404 |
| İstek sonrası auth state | authenticated |

Yani yeni kullanıcının hane sahibi olmaması 404 üretmiyordu; list endpoint'i eski çalışan binary'de
yoktu. Başarılı gerçek liste sözleşmesi **200 ve JSON array**'dir; hane yoksa **200 []** gelir.
Mobil `householdSchema.array()` ayrıştırması kaynak sözleşmesiyle uyumluydu. JWT, SQL bağlantısı,
kalıcı eski householdId veya kullanıcı kimliğini değiştirmek gerekmiyordu.

**Retry deneyimi:** callback zaten refetch çağırıyordu; eski API her seferinde yine 404 döndüğü için
işlem düzelmiyordu. Ayrıca veri önceden cache'de varken başarısız background refetch sonrası yalnız
`isPending` ile loading kontrolü eksikti: bu durumda `isFetching` true olsa da `isPending` false
kalabilir. Butonun tekrar basılmasını önleyen ortak bir kilit de yoktu. Bu durum, cache doluyken
background500 → gecikmiş retry → 200[] regresyon testiyle ayrıca kapsandı.

## Backend ve development süreç düzeltmesi

1. Yalnız tam executable yolu doğrulanan eski PID 17220 durduruldu; diğer dotnet/proje/container
   süreçlerine toplu işlem yapılmadı. DLL/bin/obj veya SQL volume silinmedi.
2. **Debug ve Release build 0 uyarı / 0 hata** ile geçti.
3. Güncel Debug API mevcut güvenli LAN başlatıcısıyla yeniden açıldı. Localhost ve LAN'da 11 household
   işlemi, live200 ve ready200 doğrulandı. API çalışma sonunda LAN'da açık bırakıldı.
4. `Assert-DevelopmentApiStopped.ps1`, aynı dizinin Debug apphost'u açıkken yeniden başlatmanın
   derleme/DLL copy döngüsüne girmesini engeller. Mesaj PID ve kontrollü durdurma komutunu söyler.
   `Start-Development.ps1` ve `Start-DevelopmentLan.ps1` bunu kullanır; otomatik process kill yapmaz.
5. `Stop-Development.ps1` yalnız bu workspace'in tam Debug apphost yoluna uyan EVORA süreçlerini
   durdurur. Ürün/DB verisi silmez; başka projenin aynı isimli executable'ına dokunmaz. Windows development
   içindir; production process yönetimi değildir. Durdur → Debug build → LAN başlat akışı gerçekten test edildi.

**Windows'ta çalışan Debug API kendi DLL'lerini kilitler.** API açıkken aynı Debug çıktılarına yeniden
build veya ikinci `dotnet run` başlatmak normal olarak yine kilit hatası verebilir. Önce durdurun:

```powershell
# Proje kökü. Görünür API terminaliniz varsa önce Ctrl+C tercih edilebilir.
powershell -NoProfile -ExecutionPolicy Bypass -File backend/scripts/Stop-Development.ps1
& ./.tools/dotnet/dotnet.exe build backend/Evora.slnx -c Debug --no-restore
powershell -NoProfile -ExecutionPolicy Bypass -File backend/scripts/Start-DevelopmentLan.ps1
```

Normal loopback geliştirme için son komut yerine `Start-Development.ps1` kullanılabilir. Mevcut
background LAN API'yi yeniden başlatmanız gerekmiyorsa bu komutları tekrar çalıştırmayın. Firewall,
production HTTPS, JWT policy/key ve User Secrets yapılandırması gevşetilmedi/değiştirilmedi.

## Mobil düzeltmeler

- `HouseholdQueryFeedback`: ilk yükleme, `isFetching` ve kontrollü retry için ortak loading. Synchronous
  ref kilidi ve `cancelRefetch: false` tekrar tıklamaların paralel/cancel-restart refetch üretmesini engeller.
  Yalnız başarısız query'ler tekrar çalışır; başarılı üye sorgusu gereksiz yere tekrarlanmaz.
- Başarılı query sonucu error state'in yerini alır. Hâlâ başarısızsa aynı rotada anlaşılır hata ve
  tekrar deneme kalır. Query throwOnError kullanmadığından React ErrorBoundary reset gerekmez;
  “Bu görünüm hazırlanamadı” burada sunumsal EvoraErrorState başlığıydı.
- Liste **403/404**, erişilemeyen hane servisi olarak anlatılır; asla `[]` veya başarılı boş durum sayılmaz.
  Liste500/timeout da hane yokmuş gibi yönlendirme veya otomatik logout üretmez.
- Hane sayısı 0 yalnız başarılı liste sonrası setup'a gider. Tek hane otomatik seçilir; çoklu hanede
  geçerli önceki seçim korunur, yoksa sunucu listesindeki ilk hane güvenli varsayılandır.
- Önceki kullanıcının veya listede bulunmayan seçimin kimliği başarılı üyelik listesiyle mutabık hale
  getirilir. State diske yazılmıyor; userId + authEpoch query key izolasyonu ve logout temizliği korundu.
- List observer mount'larında sürekli tekrar fetch yerine 30 saniyelik freshness kullanılır;
  foreground, açık retry/yenileme ve mutation invalidation hâlâ sunucuyu doğrular.
- Detay **403 ve 404** üyelik listesini yeniden doğrulatır; artık erişilemeyen üye/Owner içeriği gösterilmez.
  Üyelik listeden düşerse seçim başka haneye veya setup'a geçer.
- Detay erişim hatasındaki **Hanelerime dön**, korumalı `/households` seçim ekranına gider. Bu ekran
  eski detay rotasına otomatik dönmez; yalnız doğrulanmış listeyi gösterir. Anonim deep link auth guard'ı aşamaz.
- Auth restore bitmeden household isteği/yönlendirmesi yoktur. Task/list DEMO ve auth navigasyonu
  yeniden yazılmadı; mevcut logout, session restore ve deep-link regresyon testleri korundu.

## Değiştirilen dosyalar

- `mobile/src/households/{hooks,components,copy}.ts(x)`; yeni `QueryFeedback.tsx`.
- `mobile/src/screens/HouseholdScreen.tsx`; yeni `HouseholdPickerScreen.tsx`.
- Yeni `mobile/src/app/households.tsx`; `mobile/src/auth/AuthNavigator.tsx` rota kaydı.
- Yeni `mobile/__tests__/household-retry.test.tsx`; `router-fixture.ts` ve `households.test.tsx`.
- `backend/scripts/Start-Development.ps1`, `Start-DevelopmentLan.ps1`; yeni
  `Assert-DevelopmentApiStopped.ps1`, `Stop-Development.ps1`.
- Bu rapor ve README bağlantısı. Yeni paket/sürüm, backend endpoint veya migration yok.

## Doğrulama

| Kontrol | Sonuç |
| --- | --- |
| Mobil toplam | **250/250**, 0 başarısız / 0 atlanan |
| Yeni mobil regresyon | **16**; önceki 234 senaryo korunur |
| TypeScript / ESLint | Başarılı |
| Debug / Release build | Başarılı, 0 uyarı / 0 hata |
| Backend testleri | **99/99**, 0 atlanan; gerçek EVORA SQL kullanıldı |
| Expo Doctor | **20/20** |
| Android Hermes export | Başarılı .hbc çıktısı |
| Güncel 5080 API | Localhost ve LAN live200/ready200; OpenAPI 11 household işlemi |
| Gerçek typed mobile API + SQL kabulü | **13 kontrol**, iki geçici hesapla başarılı |
| Migration inspect | InitialAuth + HouseholdManagement uygulanmış, pending0; model tutarlı |
| Başlatma koruması | İkinci start build'e girmeden engellendi, mevcut API değişmedi |
| Fiziksel Android kabulü | **Yapılmadı**; aşağıdaki manuel adımlar bekliyor |

Yeni testler: eski backend list404 regresyonu; retry200[] / retry200+tek hane; başarısız retry;
timeout; aynı/başka kullanıcıdan eski seçimin temizlenmesi; çoklu hane seçiminin korunması;
detay403/404 veri gizleme ve listeye dönüş; üyelik bitince yeniden seçim; yalnız başarısız query retry;
auth restore; logout sırasında gecikmiş retry; anonim picker deep link/back; cache doluyken background
hatasının retry loading'i. Mevcut account-switch/late-response ve navigasyon testleri de geçti.

Gerçek kabulde ilk yeni kullanıcının `GET /api/households` yanıtı **200 []** idi. Create201 sonrası
liste200 ve doğru hane, detail200, ikinci hesapla davet kabulü/üyeler ve izin sınırları doğrulandı.
Ek kontroller: idempotent kabul, outsider404, Member403, stale409, revoke404, leave/remove/transfer,
son Owner409 ve logout. Yalnız oluşturulan test hesapları ve test hanesi temizlendi. Eski API probe'u
ayrıca yalnız kendi tek test kullanıcısını temizledi. Gerçek kullanıcı/hane silme veya DB reset yapılmadı.

Kanıtlar gitignored `.artifacts/phase-3b-1/` altındadır. Secret, JWT/davet tokenı veya gerçek kişisel
veri tanı logu eklenmedi. Fiziksel Android/SecureStore/native share test edilmiş sayılmamalıdır.

## Android'de şimdi yapılacaklar

1. API şu anda `http://192.168.1.155:5080` adresinde açıktır. Telefon ve PC aynı Wi-Fi'deyken telefon
   tarayıcısında **`http://192.168.1.155:5080/health/ready`** açılmalı (Healthy). PC LAN sorgusunun
   başarılı olması telefon firewall/AP isolation yolunun da başarılı olduğunu tek başına kanıtlamaz.
2. Eski Metro terminalinde Ctrl+C, ardından aşağıdaki komutla başlatıp QR'dan tam reload yapın:

   ```powershell
   cd mobile
   npx.cmd expo start --clear --lan
   ```

   Mevcut EXPO_PUBLIC_API_URL development dosyasında aynı LAN/5080 adresidir; ağ değişirse mevcut
   güvenli LAN yönergelerine göre güncelleyin. Secret koymayın; production HTTP'ye izin vermeyin.
3. Hesabınızla giriş: hane yoksa oluştur/katıl görünmeli; tek hane varsa Bugün; çokluysa seçim kartı.
4. Hane oluştur, başarı sonrası Haneye git; Hane ve üyeler, davet/ikinci hesap kabulünü deneyin.
5. API'yi kontrollü durdurup foreground/yenilemede hata üretin: Yeniden Dene → görünür loading;
   kapalıysa yeniden hata. API'yi yeniden açtıktan sonra retry başarılı veriye/setup'a götürmeli.
6. Çift dokunma, Android geri tuşu, `/households` anonim deep link, logout/başka hesap, light/dark,
   klavye/küçük ekran/TalkBack ve üyelik kaybı senaryolarını kontrol edin.

## Açık riskler ve karar

Paketler Phase 3B'deki sürümlerinde kaldı. Mevcut audit raporları **all22 / omit-dev20 moderate**,
high/critical0; bağımsız CVE veya Android runtime açık sayısı değildir. Bu fazda audit fix/force/exclude
yoktur; glob/minimatch araç zinciri riskleri ve production SMTP/reset teslimi eksikliği açık kalır.

**Phase 3C: fiziksel Android kabulü tamamlanması koşuluyla GO. Production yayın: NO-GO.** Hane listesi404'ü
boş liste sayarak veya auth güvenliğini gevşeterek aşan bir düzeltme yapılmadı. Phase 4/5 uygulanmadı.

Teknik referans: [TanStack Query useQuery: isPending/isFetching/refetch](https://tanstack.com/query/latest/docs/framework/react/reference/useQuery).
