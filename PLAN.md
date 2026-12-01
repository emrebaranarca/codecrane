# CodeCrane — Plan

Kodun görünmez. CodeCrane onu bir şantiyeye çevirir: sen (ya da agent'ın) kod
yazdıkça ekranın köşesinde projenin binası kat kat yükselir.

Paket ve komut adı: `codecrane` (`npx codecrane`).

## Fikir

- Çıkış noktası: Henry Petroski, *To Engineer Is Human* ve Fred Brooks'un
  "yazılım görünmezdir" tespiti. İnşaat mühendisi köprüsünü gösterebilir,
  yazılımcı gösteremez.
- CodeCrane bir analiz aracı değil, bir **yol arkadaşı**: hep orada durur,
  oturum iki gün açık kalsa da bina kaldığı yerden devam eder.
- Her projenin binası kendi karakterine göre seçilir: gökdelen, dağ evi,
  fabrika, prefabrik.

## Kararlar

| Konu | Karar |
|---|---|
| İlk yüzey | Sağ alt köşede yüzen, her zaman üstte duran küçük pencere |
| Görsel stil | İzometrik pixel-art |
| Görsel kaynak | Tamamen kodla çizilir (hazır asset yok) |
| Bina türü | Kullanıcının kendi agent'ı projeyi okuyup seçer, `.codecrane/blueprint.json` dosyasına yazar. API anahtarı gerekmez |
| Büyüme | LLM'siz, deterministik: satır, dosya, klasör ve test ölçümlerinden hesaplanır |
| Gerçeklik | Bina kodu yansıtır: kod silinirse kat sökülür, test kırılırsa çatlak çıkar |
| Platformlar | macOS (Swift pencere), Windows ve Linux (Tauri pencere) |

## Mimari

1. **Çekirdek:** Projeyi izleyen yerel servis. İki kaynaktan beslenir:
   Claude Code hook'ları (agent yazarken anında) ve dosya izleyici (diğer
   araçlar ve elle yazılan kod için). Çıktısı: "binanın şu anki durumu".
2. **Çizim motoru:** Durumu alıp canvas'a çizer. Web teknolojisi olduğu için
   yüzen pencerede, tarayıcıda ve başka yüzeylerde aynı kod çalışır.
3. **Kabuk:** Yüzen pencere (Tauri) ve tek komutluk kurulum.

## Eşleme

| Kodda | Yapıda |
|---|---|
| Satır sayısı | Kat sayısı |
| Dosya sayısı | Taban alanı |
| Üst düzey klasörler | Ana kule ve ek binalar |
| Kırık test | Cephede çatlak |
| Agent o an yazıyor | Vinç çalışıyor, kat örülüyor |
| Kod silindi | Kat sökülüyor |

## Aşamalar

- [x] **1. Çizim motoru.** Tarayıcıda sahte veriyle büyüyen izometrik pixel
      bina: kat ekleme, söküm, vinç, iskele, çatlak. Dört bina türü.
- [x] **2. Çekirdek.** Gerçek bir klasörü tarayan ve izleyen yerel servis.
- [x] **3. Claude Code bağlantısı.** Hook'lar ve bina türünü seçen ruhsat komutu.
- [x] **4. Yüzen pencere.** Sağ alt köşede, her zaman üstte, sürüklenebilir.
- [x] **5. Tek komutla kurulum.** `npx codecrane`. Paket hazır ve yerelde denendi; npm'e yayınlanmadı.
- [ ] **6. Sonrası.** MCP (agent binayı görür), terminal görünümü, Codex ve
      Cursor desteği, yeni bina türleri.

## 1. aşamada yapılanlar

- Dört bina türü: ofis kulesi, dağ evi, fabrika, prefabrik. Her türün kendi
  cephesi, çatısı, zemini ve çevre nesneleri var (`src/site/arch/`).
- Yerleşim ortak: ana bina ve en fazla dört ek bina. Ek binalar ana binanın
  görünen iki yüzüne yaslanır, hiçbiri arkada kalmaz. Beşinci klasörden
  sonrası son ek binaya eklenir.
- Kule dışındaki türlerde kat sayısı sınırlı (dağ evi 4, fabrika ve prefabrik
  3). Sınırı aşan büyüme taban alanını genişletir.
- Fabrikanın bacaları ve çatı camları agent çalışırken yanar. Dağ evinin
  bacası hep tüter.
- Boştayken saniyede 2-3 kare, inşaat sırasında 14 kare çizilir. Sayfa
  gizliyken hiç çizilmez.
- Demo sayfası: agent, test ve hız düğmeleri, tür seçici, dört başlangıç
  projesi, otomatik oturum ve köşe penceresi önizlemesi.

## 2. aşamada yapılanlar

Çalıştırmak için: `npm run live` (bu klasörü izler) ya da
`npm run live -- /baska/proje`.

- **Dosya listesi:** Git deposunda `.gitignore` kurallarına uyar. Git yoksa
  bilinen derleme ve bağımlılık klasörlerini atlar (`src/core/files.ts`).
- **Satır sayımı:** Kod, biçim ve doküman dosyalarının boş olmayan satırları
  sayılır. JSON, CSV gibi veri dosyaları, üretilmiş dosyalar, ikili dosyalar
  ve 512 KB üstü dosyalar sayılmaz.
- **Klasör gruplama:** Üst düzey klasörler bina olur. Satırların %70'inden
  fazlasını tutan klasör (örneğin `src/`) alt klasörlerine açılır. Açılan
  klasör, payı %50'nin altına düşene kadar açık kalır; böylece binalar
  eşikte gidip gelmez (`src/core/modules.ts`).
- **İzleme:** Değişiklikten 200 ms sonra yeniden tarar. Değişmeyen dosyalar
  yeniden okunmaz.
- **Bina türü:** `.codecrane/blueprint.json` varsa oradan okunur. Yoksa
  boyuta göre tahmin edilir (birkaç dosya prefabrik, 5000 satırın altı dağ
  evi, üstü kule). Dosya değişince bina canlı dönüşür.
- **Sunucu:** Yalnızca bu bilgisayardan erişilir (127.0.0.1). Port doluysa
  sıradaki boş portu dener. Çalışma zamanı bağımlılığı yok.
- **Canlı sayfa:** İlk açılışta mevcut kod hazır bina olarak görünür, sadece
  sonraki değişiklikler animasyonla işlenir.
- **Testler:** `npm test`, çekirdek için 22 test.

## 3. aşamada yapılanlar

Bir projeyi bağlamak için: `node src/core/cli.ts init /proje/yolu`.
Geri almak için aynı komuta `--remove` eklenir.

- **Kurulum (`init`):** Projenin `.claude/settings.local.json` dosyasına
  hook'ları, `.claude/skills/codecrane-blueprint/` altına ruhsat skill'ini
  yazar. Başkasının hook'larına ve diğer ayarlara dokunmaz, tekrar
  çalıştırılınca çoğaltmaz, okuyamadığı ayar dosyasının üzerine yazmaz.
- **Hook'lar:** Beş olayı dinler: istem gönderildi, araç başarılı, araç
  başarısız, agent durdu, oturum bitti. Arka planda çalışır, agent'ı
  bekletmez, hiçbir şey yazdırmaz (yaklaşık 60 ms).
- **Kırık testler:** Agent bir test komutu çalıştırınca çıktısından kırık
  test sayısı okunur. Tanınan araçlar: jest, vitest, pytest, go test, cargo,
  node:test, mocha, rspec, phpunit, maven/junit, dotnet, unittest, deno,
  playwright, bun. CodeCrane testleri kendisi çalıştırmaz.
- **Agent çalışıyor işareti:** Vinç kabininin ışığı yanar, fabrikada camlar
  ve bacalar çalışır, sayfadaki nokta maviye döner. Agent 10 dakika ses
  vermezse (çökme, kapanan bilgisayar) işaret kendiliğinden söner.
- **Durum dosyası:** `.codecrane/status.json`. Servis kapalıyken de yazılır,
  yeniden açılınca kaldığı yerden okunur. Git'e girmez; yanındaki
  `blueprint.json` girer.
- **Ruhsat skill'i:** `/codecrane-blueprint`. Agent projeyi okur, dört türden
  birini seçer, gerekçesiyle `.codecrane/blueprint.json` dosyasına yazar.
- **Testler:** `npm test`, toplam 71 test.

Sınırlar:

- Tek bir test dosyası çalıştırılıp geçerse sayı sıfırlanır, başka kırık
  testler olsa bile. Sayı her zaman son test çalıştırmasını yansıtır.
- Yalnızca Claude Code bağlı. Codex ve Cursor 6. aşamada.
- Hook komutu bu deponun mutlak yolunu içerir. Paketleme (5. aşama) bunu
  kurulu komuta çevirecek.

## 4. aşamada yapılanlar

`npm run live` artık binayı tarayıcı yerine ekranın sağ alt köşesinde yüzen
bir pencerede açar. Pencere bir kere derlenir: `npm run build:window`.

- **Kabuk:** macOS için küçük bir Swift uygulaması
  (`native/macos/CodeCraneWindow.swift`, derlenmiş hali 166 KB). Planda Tauri
  yazıyordu; bu bilgisayarda Rust kurulu olmadığı ve ilk platform macOS
  olduğu için yerel araçlarla yazıldı. Ek kurulum gerektirmez.
- **Pencere:** Çerçevesiz, şeffaf arka planlı, diğer pencerelerin üstünde,
  tüm masaüstlerinde ve tam ekran uygulamaların yanında görünür. Dock'ta
  simgesi yoktur. Tıklanınca odağı almaz, yani editördeki imleç yerinde kalır.
- **Sürükleme ve menü:** Binayı tutup sürükleyerek taşınır. Sağ tıkla açılan
  menüde boyut (küçük, orta, büyük), köşeye geri gönderme, tarayıcıda açma ve
  çıkış vardır.
- **Konum hafızası:** Sürüklendiği yeri ve boyutu hatırlar. Kayıtlı konum
  artık ekranda değilse (monitör çıkarıldıysa) köşeye döner. Boyut değişince
  sağ alt köşe sabit kalır.
- **Yaşam döngüsü:** Komut durunca pencere kapanır. Pencereden çıkılınca
  komut durur. Komut zorla öldürülürse pencere 2 saniye içinde fark edip
  kapanır.
- **Güvenlik:** Pencere yalnızca bu bilgisayardaki sayfayı açar, başka adrese
  gitmeyi reddeder.
- **Seçenekler:** `--browser` tarayıcıda açar, `--no-open` hiçbir şey açmaz.
  Pencere derlenmemişse ya da platform macOS değilse tarayıcıya düşer.
- **Testler:** `npm run test:window` pencereyi birkaç saniyeliğine açıp 13
  kontrol yapar. `npm test` toplam 73 test.

### Windows ve Linux penceresi (Tauri)

macOS dışındaki platformlar için ikinci bir pencere yazıldı:
`native/tauri/` (Rust, Tauri 2). Derlemek için `npm run build:window:tauri`.

- **İki pencere, tek dil:** İkisi de aynı komut satırı arayüzünü konuşur
  (`--url`, `--self-test`, açılınca tek satır JSON). Başlatıcı
  (`src/core/window.ts`) platforma göre seçer: macOS'ta Swift, Windows ve
  Linux'ta Tauri. `CODECRANE_WINDOW=tauri` ile macOS'ta da Tauri denenebilir.
- **macOS'ta neden Swift kaldı:** Odağı çalmayan panel ve tam ekran
  uygulamaların yanında görünme, macOS'un kendi araçlarıyla tam yapılabiliyor.
  Tauri penceresi sıradan bir pencere olduğu için tıklanınca uygulamayı öne
  alır.
- **Güvenlik yapısı:** Tauri penceresinin kendi küçük yerel sayfası var
  (`native/tauri/shell/`). CodeCrane sayfası onun içinde, pencereye hiçbir
  erişimi olmayan bir çerçevede gösterilir. Sürükleme ve sağ tık, üstteki
  şeffaf katmandan yönetilir. Pencereye yalnızca kendi sayfası komut
  verebilir.
- **Başlatıcıyı izleme:** Tauri penceresi standart girdisinin kapanmasını
  izler; başlatıcı ölünce pencere de kapanır. Bu yöntem her platformda aynı
  çalışır.
- **Boyut:** Derlenmiş Tauri penceresi 3,5 MB (Swift 166 KB).
- **Testler:** Rust tarafında 10 yerleşim testi (`npm run test:window:rust`),
  pencerenin kendi 13 kontrolü (`npm run test:window -- tauri`).
- **CI:** `.github/workflows/ci.yml` Windows ve Linux'ta derler ve test
  eder. macOS geliştiricinin kendi makinesinde test edilir; CI'da olmamasının
  sebebi, macOS çalıştırıcılarının dakika hakkından 10 kat düşmesidir.

Bu aşamada bulunan ve düzeltilen hatalar:

- Boyut değiştirirken bir kilit tutulurken menü güncelleniyordu; menü ana iş
  parçacığını, ana iş parçacığı kilidi bekliyordu. Pencere donuyordu.
- "Yalnızca kendi sayfama gidebilirim" kuralı macOS'ta iç çerçeveler için de
  çalışıyor ve CodeCrane sayfasını engelliyordu. Pencere boş açılıyordu.
- Rust derleme klasörü `.gitignore`'da değildi; tarayıcı onu da sayıp
  projeyi 23.000 satırlık bir kuleye çevirdi.

Sınırlar:

- **Windows ve Linux CI'da doğrulandı, gerçek bir masaüstünde değil.** İki
  sistemde de pencere derlendi ve kendi 13 kontrolünü geçti (Linux'ta sanal
  ekranda). Yerleşim, sürükleme, boyut değişimi ve sayfanın çizilmesi
  doğrulandı. Şeffaflığın, görev çubuğunda görünmemenin ve tüm masaüstlerinde
  görünmenin gerçek bir Windows ya da Linux masaüstünde nasıl durduğunu
  henüz kimse görmedi.
- Linux'ta Wayland, pencerelerin kendi konumunu ve "hep üstte" durumunu
  belirlemesine izin vermez. Orada pencere köşeye yerleşmeyebilir; X11'de
  sorun beklenmez.
- Linux'ta sistemde WebKitGTK 4.1, Windows'ta WebView2 kurulu olmalı
  (Windows 10 ve 11'de genellikle hazır gelir).
- Aynı anda iki proje açılırsa pencereler aynı köşede üst üste gelir.
- Swift penceresi klavye odağının olduğu ekranın, Tauri penceresi fare
  imlecinin olduğu ekranın köşesine yerleşir.

## 5. aşamada yapılanlar

Paket üretildi, temiz bir klasöre kurulup oradan çalıştırıldı. **npm'e
yayınlanmadı**: yayın, hesap sahibinin vereceği bir karar.

- **Paket:** `npm pack` 17 dosyalık, 153 KB'lık bir paket üretir: derlenmiş
  komut (`lib/`), sayfalar (`dist/`), pencere programı (`bin/`), README ve
  lisans. Kaynak kod, testler ve bu plan pakete girmez.
- **Düz JavaScript:** Kaynaktan çalışırken TypeScript doğrudan koşar, ama
  Node bunu `node_modules` içindeki dosyalar için reddeder. Bu yüzden komut
  yayın için derlenir (`npm run build:lib`). Node 20 ve üstü yeterlidir.
- **Arka planda çalışma:** `codecrane --detach` başlatıp terminali geri
  verir, `codecrane stop` durdurur. Bir agent'ın takılmadan kurup
  başlatabilmesi için eklendi. Aynı proje için ikinci kez başlatılırsa
  "zaten çalışıyor" der, ikinci bir bina açmaz.
- **Hook artık projeye kopyalanıyor:** `init`, hook'u tek dosya olarak
  projenin `.claude/hooks/codecrane.mjs` yoluna kopyalar. Böylece `npx`
  önbelleği temizlense ya da paket taşınsa bile hook'lar çalışmaya devam
  eder.
- **macOS penceresi evrensel:** Apple silicon ve Intel Mac'lerde çalışan tek
  dosya (389 KB).
- **Pencereler pakette:** Her platformun penceresi `bin/<platform>/` altında
  taşınır. Yayın sırasında üç sistemde derlenip tek pakette toplanır
  (`.github/workflows/release.yml`).
- **Nokta ile başlayan klasörler sayılmıyor:** `.github`, `.claude`,
  `.vscode` gibi klasörler araç ayarıdır, bina olmaz.
- **README ve lisans:** İngilizce README (agent'lar için kurulum bölümüyle)
  ve MIT lisansı.
- **Testler:** `npm test` toplam 92 test.

Bu aşamada bulunan ve düzeltilen hata:

- Port doluyken sunucu doğru şekilde sıradaki porta geçiyor ama ilk denediği
  portu bildiriyordu. Pencere başka bir projenin sayfasını açıyordu. 2.
  aşamadan beri vardı, hep boş portla test edildiği için görülmemişti. Artık
  iki sunucuyu aynı portta başlatan bir test var.

## GitHub ve CI

Depo: `emrebaranarca/codecrane` (gizli). İlk gönderimden sonraki CI
sonuçları:

| Sistem | Birim testleri | Rust testleri | Pencere kontrolleri | Paket kurulup çalıştı |
|---|---|---|---|---|
| Windows | 92 / 92 | 10 / 10 | 13 / 13 | evet |
| Linux | 92 / 92 | 10 / 10 | 13 / 13 (sanal ekran) | evet |
| macOS | 92 / 92 | 10 / 10 | 13 / 13 (Swift), 13 / 13 (Tauri) | evet |

macOS satırı ilk çalışmadandır; sonrasında macOS CI'dan çıkarıldı.

İlk çalışmada Windows'ta bir test kaldı. Hata testin beklentisindeydi: hook
komutundaki yol Windows'ta bilerek düz eğik çizgiye çevrilir, test ters eğik
çizgili yolu bekliyordu.

Derlenen pencere boyutları: Windows 3,2 MB, Linux 3,9 MB, macOS 389 KB. Üçü
birlikte paket yaklaşık 3 MB olur.

Yayınlamak için kalanlar:

- `package.json` içindeki `"private": true` satırı bilerek duruyor; yanlışlıkla
  yayını engeller. Yayına karar verilince kaldırılır.
- npm'de `codecrane` adının hâlâ boş olduğu doğrulanmalı.
- Yayın betiği (`release.yml`) hiç çalışmadı. Bir `NPM_TOKEN` tanımlanmalı.
- Lisans MIT, telif satırında git kullanıcı adı yazıyor. İkisi de
  değiştirilebilir.
- Depo gizli. Açık kaynak yayın için herkese açık yapılmalı.

## Bilinen sınırlar

- Taban alanı değişince bina bir anda genişler, arada animasyon yok.
- Kat sınırı olan türlerde kod silmek çoğu zaman kat sökmez, binayı daraltır.
- Ana bina inşa halindeyken fabrika bacası tütmez (çatı henüz yok).

## Açık konular

- Alan adı ve marka tescili kontrol edilmedi.
- npm'de `codecrane` adı boş ama ayrılmış değil; ilk yayına kadar alınabilir.
- Windows ve Linux paketlemesi kurulum aşamasında ele alınacak.
