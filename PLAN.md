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

## Büyük projelerde ölçek

5.000 satıra kadar mevcut bina görünümü korunur. Üstünde şantiye avlusu,
30.000 satırda ek binalı yerleşke, 250.000 satırda küçük bir mahalle başlar.
Yerleşim yaklaşık 1 milyon satıra kadar sokaklar ve beş kata varan ek
yapılarla yoğunlaşır. Dosya yoğunluğu komşu
eşikler arasındaki ilerlemeyi etkiler. Ek yapıların rengi ve ayrıntıları
projenin parmak izinden gelir, katlar inşa edilir ve sökülür. Tarayıcı kaynak metnini saklamaz. Dosya
başına parmak izi belleği, 1 milyon dolu satırda yaklaşık 8 MB tutar. Buna
dosya kayıtları ve değişen dosyaların geçici belleği eklenir. Baraj ve
köprüde ek yapılar suyun önündeki rıhtımın iki yanına dizilir. Zemin 264 piksel
genişliği aşmaz. Ana bina ile vincin kendi ölçeği korunur.

## Katlar arasında ilerleme

Mevcut kat ile sonraki kat arasındaki satır aralığı 32 iskele adımına
bölünür. Kat sınırına gelince iskele bir sonraki genişlemeyi, ana bina
daha fazla genişleyemiyorsa yerleşimdeki ek yapıyı gösterir. Çatı yerinde
kalır ve sahnede en ileri aşamadaki tek iskele görünür. Zemindeki iskele
temelden başlayıp iki kata kadar çıkar. İlk adımda parselin sokağa bakan
kenarlarına mavi şantiye panoları ve küçük bir malzeme asansörü kurulur.
Eşik geçildiğinde mevcut inşa animasyonu devralır. Kod azalınca
iskele de geriler. İlerleme satır sayısından hesaplandığı için servis
yeniden açıldığında geri gelir.

Vinç yanındaki paletler servis açıldığından beri taramalar arasında dosya
başına eklenen ve silinen dolu satırların toplamını gösterir. Bir satırın
değişmesi bir silme ve bir ekleme sayılır. Karşılaştırma satır sırasına
bakmaz ve aynı satırın tekrarlarını hesaba katar. Boş satırlar, satır sonu
biçimi ve mevcut tarama kurallarının dışladığı dosyalar sayılmaz.
İlk tarama başlangıç durumunu kaydeder. İlk dört palet 10'ar satırda
gelir. Aralık önce 40, sonra 225 satıra çıkar. Alan 2.000 satırda dolar
ve servis yeniden açıldığında boşalır.

Git'te HEAD'in dalı veya commit'i, HEAD günlüğü, ORIG_HEAD, birleştirme
ve rebase işaretleri ya da stash referansı ve günlüğü değişirse o tarama
palet eklemeden önbelleği yeniler. Normal commit de önceki toplamı
korur. Bağlı çalışma ağaçlarında yerel HEAD ve ortak stash izlenir.
Git işlemiyle aynı tarama aralığına denk gelen el değişiklikleri de
atlanabilir. Bir işlem taramayla çakışırsa veya iki tarama arasında
izini kaybederse ayrım kesin değildir.

İşaret bırakmayan `git stash apply` ve dosya bazlı `git restore` /
`git checkout -- <dosya>` için ikinci bir kural vardır: bir taramada
değişen dosyaların içeriği git'e sorulur (`git hash-object
--stdin-paths` ve tek bir `git cat-file --batch-check`). İçerik index'teki,
HEAD'deki ya da son sekiz stash kaydındaki (izlenmeyen dosyalar dahil)
blob ile birebir aynıysa o dosyanın satırları sayılmaz. Yalnızca bir şey
değiştiğinde, yalnızca değişen dosyalar için ve iki git süreciyle
çalışır; bir taramada 128'den fazla dosya değiştiyse tarama git işlemi
sayılır. Git çağrıları 1,5 saniyede zaman aşımına uğrar; hata olursa
satırlar eskisi gibi sayılır. Kalan kör noktalar: çakışmayla ya da yerel
değişikliklerle birleşerek uygulanan stash (içerik hiçbir blob'a eşit
değildir, elle yazılmış sayılır), sekizden eski stash kayıtları ve
kullanıcının kendi değişikliğini elle geri alıp HEAD'e eşitlemesi (sıfır
sayılır, kabul edilmiştir).

`scripts/smoke-share.ts` geçici bir depoda üç commit oluşturur, derlenmiş
`lib/cli.js` ile `snapshot` (adında boşluk olan bir yola) ve `timelapse`
çalıştırır, PNG ve GIF yapısını bağımlılıksız denetler. CI bunu Windows ve
Linux'ta derlemeden hemen sonra koşar; ayrı bir depo kullandığı için
checkout'un geçmişi çekmesi gerekmez.

## Yüzen pencerede çalışma kamerası

Sahnenin tamamı bir sahne pikseli başına en az iki ekran pikseliyle
sığıyorsa mevcut görünüm korunur. Yer daraldığında kamera iskeleyi veya
yapılan katı, vinç kancasını ve teslimat alanını yakınlaştırır. Tek kadraja
sığmayan çalışma alanları sırayla gösterilir. Proje açıldığında, bir kat
tamamlandığında, yeni bir çatlak belirdiğinde ve belirli aralıklarla birkaç
saniyeliğine genel görünüme dönülür. Binaya tıklamak veya dokunmak iki görünüm
arasında geçiş yapar ve seçimi bir süre tutar. Hareket azaltma tercihinde
geçişler animasyonsuz yapılır.
Kamera devredeyken genel görünüm, yoğun ekranlarda (dpr 1,5 ve üstü)
kesirli ölçekle pencereyi doldurur; tam sayıya yuvarlamak pencerenin
neredeyse yarısını boş bırakıyordu. Normal ekranlarda tam sayı ölçek kalır.
Kadrajdaki görüntü, yalnızca çizimin kesildiği kenarlarda kamerayla birlikte
yumuşakça saydamlaşır. Piksel çizimi net kalır ve genel görünüm ile pencerenin
altındaki bilgi çubuğu değişmez.

## Görüntü ve zaman atlamalı animasyon

- `codecrane snapshot [klasör]` canlı tarayıcının sayımını, proje parmak izini
  ve ruhsatı kullanarak PNG yazar. Katlar tamamlanmış halde görünür. İskele
  ilerlemesi ve kayıtlı test çatlakları korunur. Ruhsatın gerekçesi PNG
  açıklamasına yazılır. Altyazı çizimin genişliğine göre ölçeklenir ve
  gerektiğinde birden çok satıra bölünür.
- `codecrane timelapse [klasör]`, ilk ebeveyn zincirindeki commit'leri ölçer
  ve en fazla 60 ana kareyi satır sayısındaki değişime göre seçer. Değişimin
  az olduğu dönemlere de commit aralığına göre pay verilir. İlk commit ve
  HEAD her zaman seçilir. Boş parsel yaklaşık yarım saniye görünür. Büyük
  değişimler daha uzun sürer. Kısa veya düşük kare hızlı çıktıda ana kare
  sayısı azalır. İkiden az commit varsa komut 1 koduyla çıkar.
- `git ls-tree -r -l -z` dosya yollarını ve boyutlarını, açık kalan
  `git cat-file --batch` süreci yeni blob'ların içeriğini okur. Satır sayıları
  blob kimliğine göre önbelleğe alınır. Son kare, temiz HEAD'in yeni bir
  taramasındaki modül sınırlarını ve bina sırasını bütün kareler kullanır.
  HEAD'de bulunmayan eski modüller altyazı toplamında kalır ve çizime
  girmez. Sembolik bağlar atlanır.
  Çalışma ağacındaki değişiklikler ve Git'in dosyayı açarken uyguladığı
  dönüşümler sayımları farklılaştırabilir.
- Tek bir çizim sahnesi her oynatımda ölçümleri sırayla alır. Kamera, izdüşüm
  koordinatlarına sabitlenir ve tuval önceki daha geniş veya yüksek parselleri
  de kapsar. GIF kodlayıcısı ortak palet, LZW ve opak arka planlarda kare
  farkları kullanır. Şeffaf arka planda hareket eden çizgilerin iz bırakmaması
  için her kare kendi çizim alanını temizler. Otomatik ölçekleme, uzun
  kenarı 1.200 pikseli aşmayan en büyük tam sayı ölçeğiyle başlar.
  Gerekirse ölçek, ardından kare hızı düşürülür. Saydamlığa ayrılan
  girişin yanında 255 opak renk kullanılabilir. Bu sınır aşılırsa
  sık kullanılan renkler korunur, seyrek renkler en yakın renge
  eşlenir ve azaltma standart hata akışında bildirilir.
- CLI derlemesi çizim motorunu `lib/` içine alır. Node tarafındaki küçük
  `ImageData` uyarlaması yeterlidir. Çizim sırasında Vite, tarayıcı veya servis
  çalışmaz ve ağ bağlantısı kurulmaz.

## Aşamalar

- [x] **1. Çizim motoru.** Tarayıcıda sahte veriyle büyüyen izometrik pixel
      bina: kat ekleme, söküm, vinç, iskele, çatlak. Dört bina türü.
- [x] **2. Çekirdek.** Gerçek bir klasörü tarayan ve izleyen yerel servis.
- [x] **3. Claude Code bağlantısı.** Hook'lar ve bina türünü seçen ruhsat komutu.
- [x] **4. Yüzen pencere.** Sağ alt köşede, her zaman üstte, sürüklenebilir.
- [x] **5. Tek komutla kurulum.** `npx codecrane`. Paket hazır ve yerelde denendi; npm'e yayınlanmadı.
- [ ] **6. Diğer araçlar.** Codex, Antigravity, yerel model kullanan araçlar
      ve IDE kullanıcıları. Ayrıntısı aşağıda, "6. aşama planı" başlığında.
- [ ] **7. Sonrası.** Terminal görünümü, yeni bina türleri. İlk tur (kale,
      kütüphane, veri merkezi, deniz feneri) ve ikinci tur (pagoda, yel
      değirmeni, baraj, köprü) ve üçüncü tur (pazar, gözlemevi, roket rampası,
      sinema) ve lunapark yapıldı; ayrıntısı "Yeni bina türleri" başlıklarında.
- [ ] **8. Yayın.** Provası yapıldı ("Yayın provası" başlığı). Gerçek yayın
      hesap sahibinin kararı.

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
- Boştayken saniyede 2-3 kare, agent çalışırken 9, inşaat sırasında 14 kare
  çizilir. Sayfa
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

Depo: `emrebaranarca/codecrane` (6 Aralık 2026'da herkese açıldı; commit'lerdeki e-posta GitHub'ın gizli adresiyle değiştirilip temiz geçmiş yeni depoya gönderildi, eski depo `codecrane-old-private` adıyla gizli yedek). İlk gönderimden sonraki CI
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
- Lisans MIT olarak kesinleşti (proje sahibinin kararı, 6 Aralık 2026).
  Telif satırı: "Copyright (c) 2026 Emre Baran ARCA".
- Depo gizli. Açık kaynak yayın için herkese açık yapılmalı.

## 6. aşama planı: Claude dışındaki araçlar

Bugünkü durum: bina her araçla büyür, çünkü CodeCrane dosyaları izler, kodu
kimin yazdığına bakmaz. Üç özellik ise yalnızca Claude Code'da çalışır:
çatlaklar, "agent çalışıyor" işareti ve bina türünü agent'ın seçmesi.

"Yerel model desteği" ayrı bir iş değildir. Model dosyaya dokunmaz, onu saran
araç dokunur. CodeCrane modeli hiç görmez.

### Araştırma (Aralık 2026, resmi belgelerden)

| Araç | Hook | Proje düzeyinde yeri | Test çıktısı hook'a geliyor mu | Talimat dosyası |
|---|---|---|---|---|
| Claude Code (terminal) | Var | `.claude/settings.local.json` | Evet | `CLAUDE.md`, skill |
| Claude desktop (Code sekmesi) | Var, aynı ayar dosyalarını okur | aynı | Evet | aynı |
| Codex (terminal ve masaüstü) | Var | `.codex/hooks.json` | Evet | `AGENTS.md` |
| Antigravity (uygulama, terminal, IDE) | Var | `.agents/hooks.json` | Hayır, yalnızca komut ve hata bilgisi | `AGENTS.md`, `GEMINI.md` |
| Yerel model araçları (OpenCode, Cline, Aider...) | Araca göre değişir | - | - | Çoğu `AGENTS.md` |

Güven düzeyi:

- **Resmi belgeden okundu:** Codex hook'ları (olaylar, veri alanları, dosya
  yeri), Antigravity hook'ları (aynı), Claude desktop'ın aynı ayar dosyalarını
  okuduğu.
- **İkincil kaynak, doğrulanmadı:** Antigravity'nin `AGENTS.md` okuduğu,
  Gemini CLI'ın yerini Antigravity terminal aracının aldığı, yerel model
  araçlarının `AGENTS.md` ve MCP desteği.
- **Hiçbiri denenmedi.** Bu araçların hiçbirinde CodeCrane çalıştırılmadı.

Önemli bulgular:

- **Codex'in hook biçimi Claude Code'unkiyle neredeyse aynı:** aynı olay
  adları, aynı veri alanları. Fark: başarısız komut için ayrı olay yok,
  `PostToolUse` her durumda gelir. Mevcut hook kodu küçük bir uyarlamayla
  Codex'te de çalışır.
- **Codex hook'ları kullanıcı onayı ister.** Proje hook'ları, kullanıcı
  `/hooks` ile gözden geçirip güvenene kadar çalışmaz. `init` bunu söylemeli.
- **Antigravity'nin biçimi farklı** (alan adları, olay adları) ve komutun
  çıktısını vermiyor. "Agent çalışıyor" işareti hook'tan gelir, kırık test
  sayısı gelmez.
- **VS Code'un test sonuçlarını izleme API'si hâlâ taslak.** Yayınlanan bir
  eklenti onu kullanamaz. Eklenti yapılırsa test sonuçlarını başka yoldan
  (terminalde çalışan komutları izleyerek) almak gerekir; bu da doğrulanmalı.

### Karar

**MCP sunucusu yapılmayacak.** Kod yazan her agent kabuk komutu
çalıştırabilir. Agent'ın CodeCrane'e bir şey söylemesi için bir komut
(`codecrane ...`) en evrensel arayüzdür ve hiçbir araçta ayar gerektirmez.
MCP aynı işi araç başına ayarla yapar. İhtiyaç çıkarsa sonra eklenir.

Sıra:

1. **Tek hook, üç araç.** `init`, Claude Code'un yanında Codex ve
   Antigravity'ye de bağlanır. Hook kodu üç aracın verisini tek biçime
   çevirir. Kapsam: listedeki bütün araçlarda "agent çalışıyor" işareti;
   Claude ve Codex'te kendiliğinden çatlaklar.
2. **Araçtan bağımsız taban.** Hook'u olmayan ya da çıktı vermeyen araçlar
   için:
   - `codecrane test -- <komut>`: testi çalıştırır, sonucu kaydeder.
   - `codecrane blueprint <tür>`: bina türünü seçer.
   - Dosya hareketinden "biri çalışıyor" çıkarımı.
   - `init`, `AGENTS.md` dosyasına bu komutları anlatan kısa bir not ekler.
   Kapsam: Antigravity'de çatlaklar, yerel model araçları, gelecekteki
   araçlar.
3. **VS Code eklentisi.** En büyük iş, en sona. Binayı yan panelde gösterir,
   proje açılınca başlatır. Bugün de yüzen pencere editörün üstünde durduğu
   için IDE kullanıcıları dışarıda kalmıyor; eklenti bunu daha rahat hale
   getirir.

Dürüst sınır: hook'u test çıktısı vermeyen araçlarda çatlaklar, agent'ın
testi `codecrane test` ile çalıştırmasına bağlıdır. Talimat dosyası bunu
ister, ama agent'ın uyacağı garanti değildir.

### 6. aşama, 1. adım: tek hook, üç araç (yapıldı)

- `init`, bu bilgisayarda kurulu araçları ev klasöründeki izlerinden bulur
  ve her birine bağlanır. `--agent` ile elle seçilebilir.
- Hook tek dosyadır ve artık projenin `.codecrane/hook.mjs` yolunda durur
  (önceden `.claude/hooks/` altındaydı). Üç aracın ayarı da aynı dosyayı
  çağırır. Proje kökünü kendi konumundan bulur.
- Hook üç aracın verisini tek biçime çevirir (`readEvent`).
- Kaldırma, yalnızca bizim hook'larımızı içeren ayar dosyalarını ve boş kalan
  klasörleri siler; kullanıcının başka ayarı varsa dokunmaz.

Doğrulama durumu:

| Araç | Durum |
|---|---|
| Claude Code | Gerçek oturumla denendi, yeni hook konumuyla da: kırık test sayısı yazıldı, oturum bitince işaret kapandı. |
| Antigravity 1.5 | Gerçek oturumla denendi: çalışırken işaret açıldı, durunca kapandı. |
| Codex 0.171 | Çalışma durumu, çatlaklar, bina seçimi (2 Aralık 2026). |

Antigravity'de önce hook'a gelen gerçek veri kaydedildi, kod ona göre
yazıldı. Bulgular: komut `run_command` adıyla ve `CommandLine` alanıyla
gelir; başarısız bir test komutunda bile hata alanı boştur; konuşma kaydında
da çıktı yoktur. Bu yüzden Antigravity'de çatlaklar hook'tan gelemez.

Codex gerçek bir oturumla denendi (`codex exec`, geçici klasör, güven ve hook
onayı yalnızca o oturum için verildi; genel ayarlar değişmedi). İstek yalnızca
"iki test kırık, düzelt" idi:

- İstek gelince `agentActive` açıldı, oturum bitince kapandı.
- Codex notu okudu, testleri `npx codecrane test -- npm test` ile çalıştırdı;
  2 kırık test çatlak oldu, düzelince 0'a indi.
- Seçenekleri listeleyip binayı kendisi seçti: webhook ileten küçük proje için
  `airship`, `terracotta post` paleti ve bir cümlelik gerekçe.
- Komut çıktısı hook'a düz metin olarak geliyor. Aynı biçimde düz bir `npm test`
  çıktısı verilince hook 2 kırık testi kendi başına da okudu.
- Yalnızca "testleri çalıştır, kodu değiştirme" denen ilk oturumda bina
  seçmedi. Hook'lara güven verilmemişse çatlaklar yine çalışır, ama çalışma
  durumu görünmez.
- Codex oturum sonu hook'una en çok 3 saniye veriyor ve fazlası için uyarıyordu;
  `init` artık o olay için 3 yazıyor.

Önceki denemeden öğrenilen: Codex'te **iki ayrı kapı** var. Güvenilmeyen bir
projenin yerel ayarları (hook'lar dahil) tümüyle devre dışıdır; proje
güvenilir yapıldıktan sonra hook'ların da gözden geçirilmesi gerekir.
`init`in gösterdiği not ikisini de söyleyecek şekilde düzeltildi.

### 6. aşama, 2. adım: araçtan bağımsız taban (yapıldı)

- **`codecrane test -- <komut>`:** Test komutunu olduğu gibi çalıştırır,
  çıktısını gösterir, çıkış kodunu aynen döndürür ve kırık test sayısını
  kaydeder. Özet okunamazsa çıkış koduna bakar. Başlatılamayan komut sayıyı
  değiştirmez. Windows'ta argümanları kabuk için tırnaklar.
- **`codecrane blueprint [tür] [--reason ...]`:** Bina türünü gösterir ya da
  seçer.
- **Çalışma çıkarımı:** Projeye hiçbir agent bağlı değilse, kodun son iki
  dakikada değişmiş olması "biri çalışıyor" sayılır. Bağlı agent varsa
  yalnızca onun hook'larına bakılır, çünkü o başladığını ve durduğunu tam
  olarak söyler.
- **`AGENTS.md` notu:** `init`, Codex ya da Antigravity bağlanırken dosyaya
  işaretli kısa bir bölüm ekler: testleri `codecrane test` ile çalıştır,
  bina türünü `codecrane blueprint` ile seç. `--no-agents-md` ile atlanır.
  Kaldırma bölümü siler; dosyada başka bir şey yoksa dosyayı da siler.

Gerçek oturumla doğrulandı (Antigravity 1.5): agent'a yalnızca "testleri
çalıştır" denildi. Notu okuyup kendiliğinden bina türünü seçti
(`codecrane blueprint prefab --reason ...`) ve testleri
`npx codecrane test -- npm test` ile çalıştırdı. Durum dosyasına 1 kırık
test yazıldı. Böylece Antigravity'de çatlaklar da çalışıyor.

Sınırlar:

- Bu, agent'ın nota uymasına bağlıdır. Tek bir oturumda uydu; her zaman
  uyacağı garanti değildir.
- O oturumda agent komutları birden fazla kez çalıştırdı (ruhsat üç, test iki
  kez). Sebebi incelenmedi; sonuç doğruydu.
- `npx codecrane`, paket npm'de yayınlanana kadar yalnızca paketin projeye
  kurulu olduğu yerde çalışır. Denemede paket yerelden kuruldu.
- Yerel model kullanan araçlarla (OpenCode, Cline, Aider) hiç denenmedi.


### 6. aşama, 3. adım: editör eklentisi (yapıldı, yayınlanmadı)

`vscode/` klasörü. VS Code ve onun üzerine kurulu editörler için.

- **Kurulum gerektirmez.** Komut satırı aracıyla aynı çekirdeği editörün
  içinde çalıştırır. Derlenmiş hali 35 KB, yanında canlı sayfa.
- **Görünüm:** Bina, dosya gezgininin altındaki "CodeCrane" bölümünde durur.
  Başka bir panele sürüklenebilir.
- **Terminaldeki testler çatlak olur.** Editörün terminalinde çalışan test
  komutunun çıktısını ve çıkış kodunu okur; kim çalıştırırsa çalıştırsın.
  Kendi `codecrane test` sarmalayıcımızı dinlemez, o zaten kaydeder.
- **Komutlar:** bina türünü seçme, binayı tarayıcıda açma.
- **Kullanılmadığı projeye dokunmaz.** Bölüm açılmadıkça servis başlamaz ve
  `.codecrane` klasörü oluşmaz. `codecrane` zaten o klasör için çalışıyorsa
  ikinci bir servis başlatmaz, ona bağlanır.
- **Güvenlik:** Görünümdeki sayfa yalnızca yerel servisi çerçeveler; tek bir
  küçük betiğe izin verir (çizim haberini eklentiye iletir).

Gerçek editörlerde otomatik test (`npm run test:vscode`): eklenti gerçek
bir editörde, geçici bir projede çalıştırılır.

| Editör | Sonuç |
|---|---|
| VS Code 1.139 | 7 / 7 |
| Cursor 1.128 | 7 / 7 |
| Antigravity IDE 1.107 | 6 / 7; terminal testi atlandı (kabuk entegrasyonu 15 saniyede devreye girmedi) |

Kontroller: görünüm açılmadan projeye dokunmuyor; görünüm açılınca servis
başlıyor; sayfa eklentinin içinden sunuluyor; bina görünümün içinde
çiziliyor; dosya değişikliği binaya ulaşıyor; komut bina türünü seçiyor;
terminalde çalışan kırık test kaydediliyor.

Sınırlar:

- **Görünüm yalnızca VS Code'da, koyu temada görüldü.** Ekran görüntüsüyle
  doğrulandı: bina dosya gezgininin altındaki bölümde çiziliyor, durum satırı
  okunuyor. Binanın arkasındaki kutu kenar çubuğundan bir ton koyu duruyor;
  bunun sayfadan mı yoksa VS Code'un görünüm zemininden mi geldiği
  ayırt edilemedi. Kozmetik.
- **Açık tema, Cursor ve Antigravity IDE'deki görünüm gözle kontrol
  edilmedi.** O editörlerde bina çizildiği programla doğrulandı, ekran
  görüntüsü alınmadı. Açık temada sayfa koyu bir kart olarak kalır.
- Varsayılan bölüm yüksekliğinde bina küçük görünür; bölüm büyütülünce büyür.
- **VS Code Marketplace'te yayında** (`codecrane.codecrane`, 0.1.1; 7 Aralık 2026'da yeni logoyla güncellendi, davranış 0.1.0 ile aynı. Open VSX'teki yükleme hâlâ 0.1.0; onay gelince 0.1.1 yüklenecek). Open VSX'e
  yüklendi, ad alanı onayı bekliyor; ayrıntı "Yayın provası" bölümünde.
- Terminal testi, kabuk entegrasyonu olmayan terminallerde (eski Windows
  Komut İstemi, bazı özel kabuk ayarları) çalışmaz.
- Birden fazla klasörlü çalışma alanında yalnızca ilk klasör çizilir.
- Agent bağlama (`codecrane init`) eklentiden yapılamıyor; terminalden
  çalıştırılmalı.

## Parmak izi: her projeye kendi binası (yapıldı)

Sorun: aynı boyutta ve aynı klasör yapısında iki proje neredeyse ikiz bina
alıyordu. Renkler, cephe, çatı ve çevre herkeste aynıydı.

Çözüm: her projenin değişmez bir tohum sayısı var. Git deposunda deponun ilk
commit'inden ve klasörün depo içindeki yerinden türer; yani bir projenin her
kopyası, klasör adı ne olursa olsun aynı binayı alır. Git yoksa klasör adından
türer. Bu sayı binanın görünen seçimlerini belirler (`src/site/traits.ts`).

| Tür | Değişenler | Yaklaşık kombinasyon |
|---|---|---|
| Kule | 12 renk ailesi, 6 cam rengi, 3 ışık rengi, 5 pencere biçimi, kat bantları, köşe sütunları, 6 sundurma rengi, 6 çatı tipi (düz, basamaklı taç, piramit, bahçe, su deposu, helikopter pisti), avlu zemini, konteyner rengi | 18 milyon |
| Dağ evi | 8 ahşap ailesi, 8 çatı rengi, kar, 6 panjur rengi, panjurlu ya da panjursuz, 4 çiçek rengi, 3 taş türü, bacanın yeri | 180 bin |
| Fabrika | 8 duvar ailesi, 5 çatı sacı, 4 cam tonu, 5 baca bandı, 1-3 baca, taban şeridi, tuğla ya da sac, 3 avlu zemini | 650 bin |
| Prefabrik | 10 konteyner ailesi, 7 şerit, 4 kapı rengi, oluklu ya da lambri, pencere biçimi, çatı üstü (çanak, güneş paneli, bayrak), 3 zemin | 67 bin |

Her türde ek binaların çatıları ayrıca seçilir ve çevre de projeye göre
değişir: hangi noktaların ağaçlandırıldığı, ağaç mı çalı mı, sokak lambası,
park etmiş araba ve rengi. Bunlar tablodaki sayılara dahil değil. Sayılar
seçeneklerin çarpımıdır; hepsi bir bakışta ayırt edilemez.

Doğrulama:

- Galeri sayfası (`npm run dev`, sonra `/gallery.html`): her türden altı
  farklı proje, aynı kodla yan yana. 60 çiftin 60'ı piksel düzeyinde farklı,
  aynı proje yeniden çizildiğinde piksel piksel aynı.
- Dört türün galerisi tarayıcıda gözle incelendi. (Sonradan eklenen dört tür
  için "Yeni bina türleri" başlığına bak.)
- Kimlik için testler: git dışında klasör adı; bir kopya başka klasör adıyla
  aynı kimlik; depo içindeki alt klasör ayrı kimlik; aynı klasör için iki
  servis aynı tohumu verir.

Sınırlar:

- Dağ evlerinde fark daha yumuşak: görüntüye çatı hâkim ve renklerin çoğu
  kahverengi-kırmızı ailesinden.
- Henüz hiç commit'i olmayan bir depoda kimlik klasör adından gelir; ilk
  commit atılınca bir kereliğine değişir.
- Çizim motorunun otomatik testi yok; yalnızca galerideki piksel
  karşılaştırması ve gözle inceleme var.

## Karakter: agent binaya anlam verir (yapıldı)

Parmak izi binayı farklı yapar ama rastgeledir; projenin ne olduğunu
anlatmaz. İkinci katmanda agent, projeyi okuduktan sonra bazı seçimleri adıyla
yapar. Yapmadığı her seçim yine parmak izinden gelir.

- **Katalog** (`src/site/catalog.ts`): seçilebilen her şeyin adı tek yerde
  durur. Çizim kodu dizilerini buradan üretir (tip sistemi her seçeneğe değer
  verilmesini zorlar), komut satırı buna göre doğrular, agent talimatları
  buradan üretilir. Üçü birbirinden kopamaz.
- **Seçilebilenler:** kule için renk ailesi, cam, pencere, çatı; dağ evi için
  renk ailesi, çatı rengi, panjur; fabrika için renk ailesi, çatı sacı;
  prefabrik için renk ailesi, şerit.
- **Renk aileleri anlam taşır.** Her birinin yanında hangi projeye yakıştığı
  yazar: "midnight" güvenlik ve ödeme, "pastel" eğlenceli tüketici
  uygulamaları, "olive" bilim ve veri, "lilac" yapay zekâ ve deneysel işler.
- **Ruhsat dosyası:** `blueprint.json` içinde `style` alanı. Bilinmeyen adlar
  hata sayılmaz, düşürülür; bina yine çizilir.
- **Komut satırı:** `codecrane blueprint --options [tür]` seçenekleri listeler,
  `--style alan=değer` seçer. Yanlış ad verilirse geçerli adları söyler.
- **Agent talimatları:** Claude Code skill'i kataloğun tamamını içerir.
  `AGENTS.md` notu `--options` komutuna yönlendirir.
- **Demo sayfası:** her alan için bir seçim menüsü.

Gerçek oturumlarla doğrulandı. Örnek proje: bir ödeme API'si (kart
yetkilendirme, defter, dolandırıcılık kontrolü).

| Agent | Yol | Seçtiği |
|---|---|---|
| Claude Code (en küçük model) | skill | fabrika, "dark brick", koyu çatı |
| Antigravity 1.5 | `AGENTS.md` notu, `--options` ve `--style` | fabrika, "painted blue", arduvaz çatı |

İkisi de geçerli adlar yazdı, ikisi de gerekçe verdi. Claude Code'un
skill'i ilk kez gerçek oturumda denendi.

Sınırlar:

- İki agent aynı projeye farklı karakter verdi. Seçim bir yorumdur; aynı
  proje için iki kişinin agent'ı farklı ruhsat yazabilir. Ruhsat dosyası
  commit'lenirse takım tek bir binada buluşur.
- Editör eklentisindeki "bina türü seç" komutu yalnızca türü seçer,
  karakteri seçmez.
- Codex bu katmanda da denendi: bina türünü ve paleti kendisi seçti.
- Seçilebilen alanlar sınırlı. Pencere ışığı rengi, sundurma, çevre gibi
  şeyler yalnızca parmak izinden gelir.

## Yeni bina türleri: ilk tur

Dört tür eklendi. Toplam sekiz tür var.

| Tür | Kimin için | Görünüş |
|---|---|---|
| Kale (`castle`) | Oyunlar; kimlik doğrulama, güvenlik, erişim denetimi | Taş örgü duvar, mazgallar, parmaklıklı kapı, dört köşe burcu ve (yer varsa) ortada büyük kule, sivri çatılar, dalgalanan bayraklar, hendek ve tahta köprü |
| Kütüphane (`library`) | Başkalarının üstüne kurduğu kod: kütüphane, paket, SDK, framework | Sütun dizisi arasında uzun pencereler, bronz kapı, basamaklar, iki lamba; çatıda alınlık, kubbe ya da cam piramit |
| Veri merkezi (`datacenter`) | Veri ve makine öğrenmesi | Penceresiz paneller, durum ışıkları (agent çalışırken hızlanır), çatıda soğutucular (agent çalışırken döner), güneş panelleri, direk ya da su deposu, otopark |
| Deniz feneri (`lighthouse`) | Tek iş yapan tek araç: CLI, yardımcı araç, izleyici, bot | Denizin ortasında kayalık, yukarı doğru incelen gövde, bantlar, fener odası ve dönen ışık (agent çalışırken hızlanır), bekçi evleri, mavna, şamandıra |

Nasıl yapıldı:

- **Tür listesi tek yerde:** `src/site/catalog.ts` içindeki `KINDS`. Komut
  satırı, agent'lara verilen not ve skill, editör eklentisi, demo düğmeleri
  ve ruhsat doğrulaması oradan okur. Yeni tür eklemek için bir `KINDS`
  satırı, bir `CATALOG` girişi ve `src/site/arch/` altında bir dosya yeter;
  biri eksikse derleme hata verir.
- **İçe çekilen katlar:** bir tür katlarını taban alanından içeri çekebilir
  (`Archetype.inset`). Fenerin gövdesi bununla arsa ne kadar büyürse büyüsün
  aynı incelikte kalır, dipte genişler, tepede daralır. Çatlaklar yüzün
  ortasından sayılır, böylece dar katlarda da görünür.
- **Zemin temaları:** yürüyüş yolu ve arsanın kesit yüzü türe göre
  boyanabilir (kalenin köprüsü, fenerin iskelesi ve deniz kesiti).
- **Ortak şekiller:** `src/site/shapes.ts` (piramit çatı, bayrak, su, taş
  örgü).
- **Kat sınırları:** kale 6 (ek binalar 3), kütüphane 3 (2), veri merkezi 4
  (3), deniz feneri 12 (2).

Kombinasyonlar (seçeneklerin çarpımı; ek bina çatıları ve çevre dahil değil):

| Tür | Değişenler | Yaklaşık kombinasyon |
|---|---|---|
| Kale | 8 taş ailesi, 5 renk sırası, 6 çatı rengi, 6 bayrak rengi, 3 mazgal biçimi, iri ya da ince taş, sarmaşık | 17 bin |
| Kütüphane | 8 taş ailesi, 5 renk sırası, 5 çatı rengi, 3 çatı tipi, 4 cam, 4 kapı, 3 friz, 3 bahçe | 86 bin |
| Veri merkezi | 8 panel ailesi, 5 renk sırası, 6 ışık rengi, 3 kaplama, 3 şerit yeri, 3 çatı donanımı, 3 avlu, 3 kulübe | 58 bin |
| Deniz feneri | 8 boya, 4 bant düzeni, 5 külah rengi, 5 kapı, 3 ışık rengi, 3 korkuluk, 3 kaya | 21 bin |

Agent adıyla seçebilir: kalede palet, çatı, bayrak; kütüphanede palet, çatı;
veri merkezinde palet, ışık; fenerde palet, çatı. Her paletin hangi projeye
uyduğu yazılı (`codecrane blueprint --options castle`).

Doğrulama:

- 159 test geçiyor. Yeni testler: her türün seçenekleri var, ruhsat her türü
  kabul ediyor, not ve skill her türü anlatıyor.
- Galeride dört yeni türden altışar proje gözle incelendi; her türde 15
  çiftin 15'i farklı, yeniden çizim piksel piksel aynı.
- Tarayıcıda zorlama denemesi: dört yeni tür, altı proje biçimi (tek dosyadan
  145 bin satıra), 24'er tohum, inşaat, söküm ve çatlaklarla 6 bin kare.
  Hata yok, tuvalin kenarına taşan piksel yok. Bu deneme elle yapıldı; depoda
  otomatik bir çizim testi yok, çünkü çizim kodu Node'da değil tarayıcıda
  çalışıyor.
- Derlenmiş paketle gerçek bir klasörde: `codecrane blueprint lighthouse`
  ile fener, sonra `castle` ile kale çizildi; `codecrane test` ile kırılan üç
  test kalenin duvarında çatlak oldu.
- Editör eklentisinin testleri (7/7) geçiyor; tür seçici sekiz türü gösterir.

Sınırlar:

- Ana kapı iki ek bina arasındaki dar aralıkta kalabiliyor (ortak yerleşimin
  eski bir özelliği); kalede kapı ve köprü o zaman zor görünür.
- Tek katlı fener bir kulübe gibi durur; fener asıl üç kattan sonra fenere
  benzer.
- Yeni türler gerçek bir agent oturumunda seçtirilmedi; skill ve not
  metinleri testle doğrulandı.

## Yeni bina türleri: ikinci tur

Dört tür daha eklendi; toplam on iki tür var.

| Tür | Kimin için | Görünüş |
|---|---|---|
| Pagoda (`pagoda`) | Katman katman biriken bilgi: kurs, alıştırma, not, belge, algoritma, araştırma | Yukarı doğru daralan katlar, her katta kalkık uçlu saçak, altın alem, fenerler, tırmıklanmış kum bahçesi, çiçekli ya da sonbahar ağaçları |
| Yel değirmeni (`windmill`) | Kendi kendine dönen işler: zamanlayıcı, cron, otomasyon, tarayıcı, senkronizasyon | İncelen gövde, dönen dört kanat (agent çalışırken hızlanır), ambarlar, çiçek tarlaları |
| Baraj (`dam`) | Tutan ve bırakan şeyler: veritabanı, önbellek, kuyruk, hız sınırlayıcı, vekil sunucu | Vadiyi kapatan tek duvar, payandalar, arkasında göl, kapaklar (agent çalışırken hepsi açılır), nehir |
| Köprü (`bridge`) | İki yakayı bağlayan şeyler: entegrasyon, uyarlayıcı, ağ geçidi, protokol, dönüştürücü | Nehirde kuleler, içlerinden geçen yol, asma ya da gergin eğik kablolar, trafik (agent çalışırken artar) |

Nasıl yapıldı:

- **Yan yana yerleşim** (`Archetype.row`): baraj ve köprüde klasörler ana
  binaya yaslanmaz, x ekseninde sıralanır; ana klasör ortadadır.
  - Köprüde her klasör bir kule, dosya sayısı kulenin payına düşen açıklık.
    Yol, kule yükseldikçe iki yana uzanarak kurulur; kablolar kule bitince
    takılır.
  - Barajda her klasör duvarın bir bölümü. Duvarın tek boyu var: en büyük
    klasörün istediği yükseklik. Küçük klasör duvarı kısaltmaz, yalnızca dar
    bir bölüm olur.
- **Göl seviyesi** duvarın en alçak yerine göre yükselir ve alçalır. Yeni bir
  klasör eklenince göl boşalır, bölüm yükseldikçe yeniden dolar.
- **Kat süsü** (`Archetype.trim`): biten her kattan dışarı taşan parçalar
  (pagodanın saçakları, barajın payandaları).
- Kat sınırları: pagoda 9 (ek binalar 2), yel değirmeni 7 (1), baraj 8,
  köprü 9.

Doğrulama: tarayıcıda on iki türün hepsi, yedi proje biçimi (boş projeden 154
bin satıra), inşaat, söküm, çatlak ve adıyla seçilebilen her seçenek. Hata yok,
tuvalin kenarına taşan piksel yok. Galeride gözle de bakıldı.

Sınırlar:

- Tek katlı yel değirmeninin kanatları küçücüktür; üç kattan sonra yerini bulur.
- Köprüde çatlaklar yalnızca kulelerin sol yüzünde görünür; sağ yüz açıktır.
- Baraj ve köprünün eni sınırlı (72 birim): daha genişi, Retina ekranda orta
  boy köşe penceresine sığmayıp yarı boya iniyordu. Küçük pencerede yine yarı
  boy çizilirler; büyük diğer binalar da öyle.
- Bu türler de gerçek bir agent oturumunda seçtirilmedi.

## Yeni bina türleri: üçüncü tur

Dört tür daha eklendi; toplam on altı tür var.

| Tür | Kimin için | Görünüş |
|---|---|---|
| Pazar yeri (`market`) | Satan şeyler: mağaza, ödeme, pazar yeri, rezervasyon, sipariş | Cam ve demir tonoz, çizgili tenteler, saat kulesi, tezgâhlar (agent çalışırken çoğalır) |
| Gözlemevi (`observatory`) | Bakan ve bulan şeyler: arama, log, izleme, veri keşfi | Yuvarlak kule, yarığından teleskop çıkan kubbe (agent çalışırken gökyüzünü tarar), çanak antenler |
| Roket rampası (`launchpad`) | Yola çıkaran şeyler: dağıtım, sürüm, CI/CD, paketleme | Her katta bir bölüm uzayan roket, servis kulesi, montaj hangarları, buhar (agent çalışırken) |
| Sinema (`theater`) | Gösteren şeyler: video, ses, yayın, animasyon, yaratıcı araçlar | Çatıda dev perde (boşta kapalı, agent çalışırken film oynar), ışıklı tabela, afişler, ışıldaklar |

Nasıl yapıldı:

- **Yuvarlak şekiller** (`turned`, `shapes.ts`): bir dış çizgiyi düşey eksen
  etrafında döndürür. Kubbe, kule, roket ve çanak bununla çizilir.
- **Kutu olmayan kat** (`Archetype.shape`): biten katın duvarlarının yerine
  geçer. Çatlaklar yuvarlak duvarda da görünür.

Aynı turda:

- **Otomatik çizim testi** (`render.test.ts`): her tür için yedi proje boyu,
  inşaat, söküm, tuvalden taşma, en fazla en, parmak izinin tekrarlanabilmesi,
  adıyla seçilen her seçeneğin resmi değiştirmesi ve çatlakların görünmesi.
  Önceden elle bakılıyordu. Çizim, tarayıcı olmadan Node'da koşar
  (`scripts/site-node.ts`).
- **Bulduğu eski hata:** tek bir test başarısızsa çatlak, bir kanadın arkasında
  tümüyle gizli kalabiliyordu. Artık çatlak görünen bir yere açılır.
- **Adım adım genişleme:** taban alanı değişince bina bir anda değil, üçer
  birimlik adımlarla büyür ya da küçülür; yeni kanatlar yer açılınca başlar.
- **README görseli:** `node scripts/render-buildings.ts` on altı türü tek
  resimde üretir. Tür adı verilirse o türü farklı hâlleriyle çizer.

Sınırlar:

- Gözlemevinin ana kulesi yapım sırasında dört köşe iskele içindedir; kat
  bitince yuvarlak görünür.
- Roketin küçük projelerde alt bölümü hangarların arkasında kalır.
- Bu türler de gerçek bir agent oturumunda seçtirilmedi.

## Lunapark

On yedinci tür (`funfair`): eğlence için yapılan şeyler. Oyuncak projeler, deneme
alanları, parti uygulamaları, hackathon işleri, çocuklar için olanlar.

- **Dönme dolap** ana klasördür. Göbeği ana binanın yüksekliğinde durur, katlar
  çıktıkça çember alttan yukarı tamamlanır. Kabinler dönerken düz kalır.
- **Ek klasörler:** atlıkarınca, çizgili çadır ya da oyun tezgâhları.
- **Hız treni** arsanın sağ ve ön kenarını dolaşır. Agent çalışırken tren koşar,
  tepede yavaşlar, inişte hızlanır; boşta önde bekler. Yüksekliği ve tepeleri
  parmak izinden gelir, kod miktarını göstermez.

## Yeni türleri başka bir agent'a yaptırmak

On sekizinci tür olan tren garını (`station`) Antigravity yazdı, Claude
denetledi. Yöntem:

1. Fikir ve uyduğu proje türü kısa bir göreve dönüşür. Sistemin anlatımı
   `docs/new-kind.md` içindedir.
2. Antigravity, uzak bağlantısı olmayan ayrı bir kopyada çalışır; yalnızca beş
   dosyaya dokunabilir, commit ve push yapamaz.
3. Claude testleri kendisi koşar, resme ve hareketin karelerine bakar, farkı
   okur, sonra projeye ekler.

İlk denemenin sonucu: düzeltme gerekmeden kabul edildi (12,5 dakika). Bedeli
ağır: `agy usage` görevden önce haftalık kotanın %85'ini, sonra %13'ünü
gösterdi (`gemini-4-hydrogen-high`). Kota 8 Aralık 2026'da yenileniyor.

On dokuzuncu tür olan dev robotu (`robot`) tarayıcıdaki Gemini yazdı; oradaki
kota terminaldekinden ayrı. Sohbet projeyi göremediği için yol farklı:

1. `node scripts/kind-by-chat.ts pack <tür> <örnek türler>` her şeyi tek dosyada
   toplar (`workshop/<tür>.md`). Kullanıcı dosyayı sohbete sürükler, cevabı
   kopyalar.
2. `node scripts/kind-by-chat.ts apply <tür> <cevap>` kodu yerine koyar.
3. Claude dener, resmini çizer; gerekirse resimle birlikte ölçülü bir düzeltme
   listesi geri gider.

Robot iki turda oldu; son küçük eksiği (gövdenin üstü açıktı) Claude kapattı.

Botanik bahçesi (`greenhouse`), zeplin limanı (`airship`) ve konteyner limanı
(`harbor`) tek turda kabul edildi. Claude'un düzelttikleri: serada yanlış yüze çizilen arka duvar, camda
görünmeyen çatlaklar, çatının kavisi ve kelebeklerin yolu; zeplinde küçük
binada resimden taşan uç ve havada kalan posta çuvalları; limanda boş projede
çökme ve var olmayan bir alanın okunması.

Volkan (`volcano`) iki turda oldu: ilki kare basamaklıydı, ölçülü düzeltme
listesinden sonra yuvarlak bir koni geldi. Claude'un beş fikri böylece bitti.

İkinci beşliyi (`clocktower`, `mine`, `treehouse`, `pyramid`, `jukebox`) Codex
yazdı (`codex exec`, her tür projenin ayrı bir kopyasında, kılavuz ve görev
metniyle). Projeyi görüp resmini kendisi çizebildiği için sonuç iyi, kullanıcıya
iş düşmüyor. `pyramid` tek turda, ötekiler Claude'un resimle gönderdiği ölçülü
bir düzeltme listesinden sonra kabul edildi. Bedeli tür başına haftalık kotanın
yaklaşık %1'i. Dikkat: Codex bir kez ortak çizim betiğine kendi türüne özel bir
istisna koydu; farkı okumak şart.

Yeni fikirlerin görev metinleri `docs/ideas/` altına yazılır, türü eklenince
silinir.

## Yayın provası

**0.1.0, 6 Aralık 2026'da npm'e yayınlandı** (`v0.1.0` etiketi, `release.yml` ilk kez gerçek etiketle koştu; 24 dosya, üç sistemin penceresi içinde). Temiz bir klasörde `npx codecrane` ile yardım, `snapshot`, `--detach` ve `stop` denendi. Aynı gün yayın anahtarsız yönteme geçirildi: npm'de paketin ayarlarında güvenilir yayıncı olarak `emrebaranarca/codecrane`, `release.yml` tanımlı ve yalnızca bekletmeye izinli ("Allow npm publish" kapalı). `release.yml` artık `npm stage publish` çalıştırır (npm 11.21 ya da sonrası gerekir, iş akışı kurar); sürüm npm'e yüklenir ama hesap sahibi npmjs.com'da "Staged Packages" sayfasından iki adımlı doğrulamayla onaylamadan yayına çıkmaz. Bu akış 0.1.1 ile denendi (içerik 0.1.0 ile aynı). 0.1.2, 7 Aralık 2026'da aynı akışla yayınlandı: mesajlarda `npx codecrane stop`, piksel yazı tipinde düzeltilmiş N harfi. Depodaki `NPM_TOKEN` sırrı artık kullanılmıyor; anahtarın kendisi 13 Aralık 2026'da biter. Eklenti 0.1.0, aynı gün VS Code Marketplace'e yayınlandı: yayıncı `codecrane` (ad CodeCrane, sahibinin kişisel Microsoft hesabına bağlı), eklenti kimliği `codecrane.codecrane`. `.vsix` dosyası `npm run package:vscode` ile üretilip marketplace.visualstudio.com/manage sayfasından elle yüklendi; yalıtılmış bir VS Code klasörüne mağazadan kurulabildiği denendi. Open VSX'e de aynı gün yüklendi (open-vsx.org'da web arayüzünden, anahtarsız; Eclipse hesabı GitHub'a bağlandı, yayıncı sözleşmesi imzalandı, `codecrane` ad alanı oluşturuldu), ama ad alanı doğrulanana kadar eklenti pasif: sahiplik talebi https://github.com/EclipseFdn/open-vsx.org/issues/16833 adresinde, onay Eclipse ekibinde. Aşağıdaki notlar yayın öncesi provadan kalmadır.

- **npm paketi:** `npm pack` 20 dosya, yaklaşık 194 KB (yalnızca macOS
  penceresiyle; yayında üç sistemin penceresi birden girer). Temiz bir
  klasöre kurulup bina seçimi, `init`, servis, `test`, `stop` ve
  `init --remove` denendi; hepsi çalıştı.
- **Eklenti:** `npm run package:vscode` 60 KB'lık bir `.vsix` üretir. VS Code
  1.139'un yalıtılmış bir profiline kuruldu.
- **Provada çıkan eksikler, giderildi:** paketlerde depo adresi yoktu (npm ve
  eklenti sayfalarında README görselleri açılmazdı); eklentinin simgesi ve
  lisans dosyası yoktu.

Gerçek yayın için hesap sahibinin yapması gerekenler, sırayla:

1. Depoyu herkese açmak (README görselleri ve bağlantılar buna bağlı).
2. npm hesabında bir yayın anahtarı üretip depoya `NPM_TOKEN` olarak eklemek.
3. `package.json`'dan `"private": true` satırını silmek, sürüm etiketini
   göndermek: `git tag v0.1.0 && git push --tags`. Gerisini `release.yml`
   yapar. Bu akış gerçek bir etiketle henüz hiç koşmadı.
4. Eklenti için VS Code Marketplace ve Open VSX'te `codecrane` yayıncı
   hesabını açmak ve `.vsix` dosyasını yüklemek. Yayıncı adının boş olup
   olmadığı kontrol edilmedi.

## Site: codecrane.tech

`web/` tek sayfalık tanıtım sitesidir (`npm run build:site`, çıktı
`dist-site/`). 7 Aralık 2026'da baştan tasarlandı (kullanıcı ilk hâlini
beğenmedi: üstte boş gökyüzü vardı, kodun binaya dönüştüğü anlaşılmıyordu).

- Üst bölüm: solda bir agent oturumu kod yazar, sağda aynı kodun binası
  yükselir. Bina resim değildir: pencerenin kullandığı `Site` sınıfı
  tarayıcıda çalışır. Altında satır ve kat sayacı (piksel rakamlar) ile
  "sıradaki kata kaç satır kaldı" çubuğu durur.
- "One project, four moments": üstteki projenin 300, 2.500, 9.000 ve 32.000
  satırdaki hâli, aynı ölçekte, canlı çizilir.
- Kurulumun birinci yolu agent'a tek satır yapıştırmaktır:
  `Set up CodeCrane in this project: https://codecrane.tech/llms.txt`.
  Yönerge hem sayfada ("If you are a coding agent") hem düz metin olarak
  `/llms.txt` adresinde durur. `web/llms.txt` şablondur; tür listesi
  derlemede `vite.site.config.ts` içindeki eklentiyle katalogdan eklenir.
- Eklenti bağlantıları: VS Code Marketplace ve Open VSX. Open VSX onayı
  gelince sayfadaki, README'deki ve `web/llms.txt`'deki "waiting for
  approval" notları kaldırılacak.
- Yazı tipleri Barlow ve Barlow Condensed (`@fontsource`, siteyle birlikte
  sunulur). Sayfa dış kaynak yüklemez (izleme, analiz yok). Başlık, görüntü
  altyazılarındaki 3x5 piksel harflerle çizilir.

`.github/workflows/site.yml` master'a her ilgili gönderimde siteyi GitHub
Pages'e yayınlar. Alan adı `codecrane.tech` (GitHub öğrenci paketiyle
6 Aralık 2026'da bir yıllığına ücretsiz alındı, kayıt firması get.tech /
Namify; otomatik yenileme kapalı, yenileme yılda 29,99 dolar; bitiş
6 Aralık 2027).

## Bilinen sınırlar

- Kat sınırı olan türlerde kod silmek çoğu zaman kat sökmez, binayı daraltır.
- Ana bina inşa halindeyken fabrika bacası tütmez (çatı henüz yok).

## Açık konular

- Alan adı ve marka tescili kontrol edilmedi.
- npm'de `codecrane` adı boş ama ayrılmış değil; ilk yayına kadar alınabilir.
