# EVORA Phase 0.5 — güvenlik ve bağımlılık değerlendirmesi

**18 Kasım 2026 · karar: Phase 1 için NO-GO.** Uyumluluk ve build kontrolleri başarılı;
üç temel advisory açık, gerçek SQL ve cihaz doğrulaması eksik. Bu değerlendirme risk kabulü değildir.

## Kapsam ve değişiklik güvenliği

Önce `git status --short`, dosyalar, `mobile/AGENTS.md`, paket manifesti/lock, Compose ve CI incelendi.
Depoda henüz commit yok; mevcut proje dosyaları untracked idi. Kullanıcı dosyası silinmedi, commit/push
yapılmadı. Paket başlangıç kopyaları ve ham denetim çıktıları gitignore kapsamındaki
`.artifacts/phase-0.5/` altına alındı. Ham JSON bu belgeye dökülmedi.

Ürün kodu, backend kaynakları, Expo SDK ve Compose değiştirilmedi. Kalıcı değişiklikler:
`mobile/package-lock.json`, bu değerlendirme, Docker yönergesi ve README bağlantıları.

## Başlangıç / bitiş audit özeti

| Kapsam | Başlangıç high / moderate / toplam | Bitiş high / moderate / toplam |
| --- | --- | --- |
| All: `npm audit --json` | 73 / 6 / **79** | 73 / 6 / **79** |
| Prod ağacı: `npm audit --omit=dev --json` | 61 / 6 / **67** | 61 / 6 / **67** |
| Dev-only: all paket adları kümesi − prod kümesi | 12 / 0 / **12** | 12 / 0 / **12** |

Her iki raporda critical/low/info 0. Dev-only ayrı bir npm komutunun sonucu değildir; iki JSON'un
`vulnerabilities` anahtar farkıdır. All = prod ∪ dev-only bu anlık rapor için geçerlidir. Ortak
bağımlılıklar iki çalışma bağlamında da kullanılabilir; dev araçlarının tüm riski 12 kayıtla sınırlı değildir.

**79 kayıt, 79 bağımsız açık veya 79 Android runtime istismarı değildir.** Üç kök advisory, npm'in
metavulnerability hesabıyla üst paketlere yayılır. `--omit=dev` dosya/bağımlılık sınıflandırmasıdır;
cihaza hangi modülün paketlendiğini söylemez. Expo CLI, Metro ve fingerprint production dependency
ağacındadır. Router'ın optional testing-library peer'i, kurulu test ağacının da prod raporunda
görünmesine yol açar; örneğin RNTL/Jest zinciri Android release ekranında çalıştığı anlamına gelmez.
Bu davranış [npm audit belgesindeki](https://docs.npmjs.com/cli/v11/commands/npm-audit/) omit ve
metavulnerability açıklamalarıyla birlikte değerlendirildi.

## Önemli advisory'ler, sürümler ve çözüm yolları

| Paket ve kurulu etkilenen sürümler | Advisory / CVE | Etki ve düzeltilmiş sürüm |
| --- | --- | --- |
| `picomatch` **2.3.2, 4.0.7** | [GHSA-fc5q-39xc-vjpf](https://github.com/advisories/GHSA-fc5q-39xc-vjpf), **CVE-2026-112366**, high | Saldırgan glob girdisiyle regex kaynaklı CPU tüketimi. Etkilenen aralık ≤4.0.7; advisory'de **patched version yok**. npm latest sorgusu da 4.0.7 verdi. |
| `minimatch` **9.0.9, 10.2.6** | [GHSA-g3hv-75wg-m249](https://github.com/advisories/GHSA-g3hv-75wg-m249), **CVE-2026-118764**, moderate | Pattern preprocessing kaynaklı CPU/bellek tüketimi. Aralık ≥7.0.0, <11.0.1; çözüm **11.0.1+**. Mevcut üst paket aralıklarını aşar. |
| `glob` **10.5.0, 13.0.7** | [GHSA-3g3m-2fjr-6pw4](https://github.com/advisories/GHSA-3g3m-2fjr-6pw4), **CVE-2026-118773**, moderate | İptal edilen dizin taramasının arka planda sürmesi. Aralık ≥9.0.0, ≤14.0.1; çözüm **14.0.2+**. Mevcut üst paket aralıklarını aşar. |

Lock dosyasından çözülen temsilî bağımlılık zincirleri:

```text
expo 58.0.26 → @expo/cli 58.1.21 → picomatch 4.0.7
expo 58.0.26 → @expo/metro 58.0.0 → metro-file-map 0.87.1
  → micromatch 4.0.8 → picomatch 2.3.2
expo 58.0.26 → @expo/fingerprint 0.21.10 → minimatch 10.2.6
jest 30.5.2 → @jest/core 30.5.2 → @jest/reporters 30.5.2 → glob 13.0.7
jest-expo 58.0.15 → babel-jest 30.5.2 → babel-plugin-istanbul 8.0.2
  → test-exclude 7.0.2 → glob 10.5.0 → minimatch 9.0.9
```

Son zincirdeki plugin başlangıçta 8.0.0 idi. Etkilenmeyen örnek: ESLint 10.15.0 ağacındaki
minimatch 11.0.9, bu minimatch advisory aralığı dışındadır. Paket adı eşleşmesi tek başına bulgu değildir.

## Çalışma ortamına göre sınıflandırma

| Sınıf | Kanıt ve sonuç |
| --- | --- |
| Production / Android release runtime | Mevcut route için doğrulanmış advisory çağrı yolu **bulunmadı**. Önce/sonra Hermes export kaynak haritasındaki 1158 source girdisi tarandı; üç riskli paketin modülü **0**. Ürün kodunda glob işleme veya saldırgan pattern alanı yok. |
| Development / build-only — kanıtlanan yollar | Üç advisory'nin yukarıdaki yolları Node tabanlı Metro/CLI, fingerprint, Jest/coverage ve dosya izleme işlemlerine gider. Windows geliştirici bilgisayarı ve Linux CI da bu risk bağlamındadır. |
| Henüz belirlenemeyen | Her Node çağrısının saldırgan girdisine erişilebilirliği ve glob/minimatch seçenekleri dinamik olarak kanıtlanmadı. Expo Go/debug, native APK ve fiziksel cihaz çalışma zamanı test edilmedi; bu ortamlar için “etkilenmez” sonucu verilmez. |

Bu sınıflar 79 kaydı üç bağımsız risk sayısına bölmez. Aynı advisory'nin build yolu bilinirken
başka çalışma koşulundaki erişilebilirliği belirsiz kalabilir. Kaynak haritası kanıtı yalnız bu
konfigürasyondaki Android release JS export'una aittir; native güvenlik taraması veya tam çağrı-grafiği
ispatı değildir. Backend bu npm zincirini çalıştırmaz; backend için ayrı kapsamlı güvenlik taraması yapılmadı.

## Dry-run ve uygulanan güncelleme

`npm audit fix --dry-run --json` uygulama öncesi incelendi. npm çıktısı JSON öncesinde düz metin
değişiklik satırları da içerdi; analiz JSON nesnesinden başlatıldı. Dry-run'ın package.json/lock
hash'lerini değiştirmediği doğrulandı.

Ardından tek grup halinde **`npm audit fix --json`** çalıştırıldı; `--force` kullanılmadı.

- Sürümü değişen tek paket ailesi: **babel-plugin-istanbul 8.0.0 → 8.0.2**, 7 nested kayıt.
  Node ≥18 koşulu mevcut Node 24.22.0 ile uyumlu. Bu bir bakım patch'idir;
  [release notu](https://github.com/istanbuljs/babel-plugin-istanbul/releases/tag/v8.0.2) güvenlik
  düzeltmesi iddiası taşımaz. Üç advisory'yi kapatmadı.
- npm 9 kayıt ekledi, 10 kayıt kaldırdı: CLI/router-server aynı sürümlerle hoist edildi,
  aynı sürüm yardımcı kopyalar yer değiştirdi, artık kullanılmayan AJV 8.20.0 ve yardımcıları kaldırıldı.
  Bu sayılar yeni ürün bağımlılığı veya major güncelleme sayısı değildir.
- `package.json` değişmedi. Expo **58.0.26**, Router **58.0.32**, React Native **0.88.1**,
  React/React DOM **19.3.0** ve tüm doğrudan sürümler korundu. Override/ignore/advisory suppression eklenmedi.
- npm'in önerdiği `expo 52.0.49`, RNTL 11 gibi eski/uyumsuz major çözümler uygulanmadı.
  glob 14 veya minimatch 11'i eski tüketici aralıklarına zorlamak bu aşamada düşük riskli değildir.

Önce/sonra lock SHA256:

```text
önce  6f83c1604c4c6d4a3f0e07ae518011af6cd7de40b4e384bda8bc231dbbed2fcc
sonra cc6c4555f6425163710b004047bee841b02e649e19d9fd7907f4d6adc9e3436f
```

Geri alma gerekirse yerel `.artifacts/phase-0.5/package-lock.before.json` kopyasıyla yalnız lock
geri yüklenip `npm ci` yapılabilir; tüm repo resetlenmemelidir. Bu yedek gitignore kapsamındadır.

## Expo uyumluluğu ve doğrulama

[Resmi SDK 58 tablosu](https://docs.expo.dev/versions/v58.0.0/) React Native 0.88 / React 19.3.0 ve
minimum Node 22.13.x gerektiriyor. Mevcut Node 24.22.0 bu koşulu karşılıyor. SDK değiştirilmedi.

| Güncellemeden sonra çalıştırılan kontrol | Sonuç |
| --- | --- |
| `npx expo-doctor` | **20/20**, başarılı |
| `npx expo install --check` | Dependencies are up to date |
| `npm run typecheck` | Başarılı |
| `npm run lint` | Başarılı; 0 hata / 0 uyarı |
| `npm test -- --ci --coverage` | **2/2**, 1 suite, 0 başarısız; line coverage %86.95 |
| `npx expo export --platform android --source-maps ...` | Başarılı; 1178 modül; önce/sonra aynı bundle hash'i |
| Backend Release `build --no-restore` | Başarılı; 0 hata / 0 uyarı |
| Backend MTP `test --solution ... --no-build -c Release` | **5/5**, 0 başarısız / 0 atlanan |
| Son all/prod audit | Exit 1; kalan güvenlik bulguları nedeniyle, saklanmadı |
| Compose ve CI YAML statik parse | Başarılı; Docker Compose şema/runtime doğrulaması yerine geçmez |

Windows'ta npm/npx `.cmd` girişleri ve proje içindeki .NET 10.0.404 kullanıldı. İlk yardımcı YAML
inceleme betiği `yaml` paketi olmadığı için çalışmadı; yeni paket yüklemeden mevcut `js-yaml` ile
statik parse tamamlandı. `@parcel/watcher 2.6.0` install-script inceleme uyarısı kaldı; script izni
genişletilmedi. İstenen testler ve bundle buna rağmen başarılıdır; native watcher fallback'i cihazda test edilmedi.

## Kalan riskler ve önerilen çözüm

1. **Picomatch / yüksek önem:** patched sürüm yayımlanmamış. Advisory ve Expo/Metro upstream
   güncellemeleri izlenmeli. Güvenilmeyen glob/pattern veya repo içeriği build aracına aktarılmamalı;
   public Metro/tunnel açılmamalı. CI'da güvenilmeyen PR kodu ayrı, düşük yetkili ortamda çalışmalı.
2. **Glob ve minimatch / orta önem:** düzeltmeler mevcut tüketici major aralıkları dışında.
   Önce Expo 58 uyumlu üst paket güncellemeleri/backport'lar beklenmeli ve manifestleri doğrulanmalı.
   Patch yayımlanınca aynı beş mobil kontrol, audit karşılaştırması ve bundle analizi tekrarlanmalı.
3. **Erişilebilirlik:** bu snapshot'ta release JS'e taşındıklarına dair kanıt yok; bu durum npm
   bulgularını kapatmaz. Node araç zinciri için kalan etki ağırlıkla availability'dir. Gerçek istismar
   kanıtlanmadı; “risk yok” veya risk kabul edildiği iddia edilmez.
4. **Docker/SQL ve cihaz:** [Windows Docker doğrulama yönergesi](docker-windows-validation.md)
   uygulanmalı; fiziksel Android/Expo Go ve gerekirse native APK kontrolleri tamamlanmalı.

Audit yapılandırması kapatılmadı, eşik yükseltilmedi, bulgular ignore listesine alınmadı.
Kullanıcı yetkisi olmadan dış hesap, repo, servis veya kaynak oluşturulmadı.

## Phase 1: NO-GO

Kapanış koşulları: kalan advisory'ler için uyumlu düzeltme veya sorumlu kişinin kayıtlı erişilebilirlik/
risk kararı; gerçek SQL readiness 200/503 doğrulaması; fiziksel Android açılışı ve tema testi.
**SQL Server çalışmadığından veritabanı entegrasyonu test edilmedi.** Backend'in 5 testi HTTP pipeline
ve probe test doubles kullanır. Phase 1 ekranı, kimlik doğrulama veya yeni ürün özelliği eklenmedi.
