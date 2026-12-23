<div align="center">

# COLDLAP

**Çizdiğin yolu ilk gördüğü anda süren bir araba. Sürücü model, sıfırdan yazılmış bir PPO ile sıradan bir işlemcide eğitildi, hiç görmediği 500 pistte bir kez sınandı ve hesaplanmış bir referans turla karşılaştırıldı. Tarayıcında, sunucu olmadan çalışır.**

[English](README.md) | Türkçe

[![CI](https://github.com/ayberkaarda/coldlap/actions/workflows/ci.yml/badge.svg)](https://github.com/ayberkaarda/coldlap/actions/workflows/ci.yml)
[![Release](https://img.shields.io/github/v/release/ayberkaarda/coldlap)](https://github.com/ayberkaarda/coldlap/releases/latest)
[![License: Apache-2.0](https://img.shields.io/badge/license-Apache--2.0-blue.svg)](LICENSE)

### [Bir yol çiz →](https://ayberkaarda.github.io/coldlap/)

<img src="docs/images/tr/ride.png" alt="Ziyaretçinin çizdiği yolda arkadan görünen kırmızı bir karting arabası. Sol altta yeni yol çizme alanı, sağ üstte bu yolun haritası" width="900">

</div>

> **Sürüm 1.0.0.** Geliştirme makinesinde, plandaki hedeflerin biri dışında hepsi tuttu: 50 izle Firefox saniyede 60 yerine 59 kare çiziyor. Bkz. [Hedeflere karşı ölçümler](#hedeflere-karşı-ölçümler). Sayfa gerçek bir telefonda, Safari'de ve ekran okuyucuyla henüz denenmedi. Bkz. [Bilinen sınırlar](#bilinen-sınırlar).

**Öne çıkanlar:**

- **Bir yolu değil, yolları sürer.** Birçok sürüş gösterisi, eğitildiği pistteki aracı gösterir. Bu model hiç görmediği 500 pistin %97,2'sini bitirdi (beş tohumun ortancası). Kendin çizip hemen sınayabilirsin ([Sonuçlar](docs/results.md)).
- **En iyi denetimle karşılaştırıldı.** Referans, aynı sınırlarla kurulan bir en kısa süre problemidir. IPOPT ile çözülür, sonra simülatörde gerçekten *sürülür*; yalnızca simülatörün kabul ettiği tur sayılır. Model bundan %8,5 yavaş ([Referans turlar](docs/methods/reference.md)).
- **Kaybettiği yerler de yayımlandı.** Elle yazılmış bir sürücü modelden daha çok pist bitiriyor, ama turları referansa iki kat uzak. Bir hata galerisi ve beş tohumdan birinin yaklaşık dörtte bir oranında başaramadığı sade bir şekil de sonuçların içinde.
- **Hazır kütüphanesiz PPO ve çalıştığının kanıtı.** Araba görmeden önce, en iyi yanıtı bilinen iki küçük problemi çözmesi gerekti. Süre sınırını hata saymak sık yapılan bir yanlıştır; bunun ayrı bir testi var ([Öğrenme](docs/methods/ppo.md)).
- **İki simülatör, tek fizik.** Araba hem Python'da (Numba) hem TypeScript'te var. Saklanan tek adımlar Node.js, Chromium ve Firefox'ta 1e-9 içinde aynı çıkmazsa CI düşer ([Tarayıcı](docs/methods/browser.md)).
- **Test pistleri bir kez açıldı.** Ödül, ayarlar ve eğitim süresi ayrı doğrulama pistlerinde seçildi. Test pistleri iki ödülü ters sıraya koyunca seçim değiştirilmedi.
- **Küçük ve hızlı.** 5.800 parametre, iki iş parçacığıyla bir saatten kısa eğitim, Chromium'da karar başına 0,03 ms.

## Demo

<img src="docs/images/demo.webp" alt="Kayıt: tek hamlede bir yol çizilir, araba yola çıkar, sayfa en yavaş virajı açıklar, kaydırıcı da eğitimi yerinden kıpırdamayan arabadan, yoldan çıkan üç denemeden geçerek turu 24,1 saniyede bitirene kadar gezer" width="900">

Gerçek sayfadan ve gerçek modelle, görünmez bir tarayıcıda adım adım kaydedildi (arayüz İngilizce). Sürüş gerçek hızında oynar. Turun tamamı değil, ilk altı saniyesi görünür. Yaklaşık 0,3 saniyelik bir bekleme kesildi, fare imleci sonradan eklendi.

## Özellikler

- **Çiz.** Fareyle ya da parmakla tek hamle, klavyeyle noktalar. Sayfa aralığı kapatır, çizgiyi yumuşatır, fazla dar virajı genişletir. Yol olmuyorsa yerini ve nedenini gösterir, çizgin silinmez.
- **İzle.** Araba üç saniye içinde yola çıkar. Örnek yollarda mavi bir araba hesaplanmış referansı sürer.
- **Neden yavaş?** Her metrede hız, pedal ve tutunma, en çok zaman kaybedilen yerler ve oradan görünüm.
- **Nasıl öğrendi?** Eğitimin 14 aşamasını gezen kaydırıcı. Hepsi senin yolunu aynı anda sürer.
- **Ne ölçüyor?** Modele verilen dokuz uzaklık, direksiyonu ve pedalıyla yan yana.
- **Sen sür.** Aynı yolu klavyeyle ya da dokunarak, modele karşı.
- **Paylaş.** Yol, bağlantının `#` işaretinden sonraki bölümündedir; tarayıcılar bu bölümü sunucuya göndermez.
- **Türkçe ve İngilizce**, ikisi de eksiksiz. Hareket azaltılmışsa sayfa durur ve adım adım ilerler.

Kapsam dışı: gerçekçi lastik, girdi olarak kamera görüntüsü, trafik, gerçek araç ve tarayıcıda eğitim.

## Mimari

```mermaid
flowchart LR
  subgraph PY["Python, kendi bilgisayarında"]
    GEN["Pistler<br/>üreteç, onarım, doğrulayıcı"]
    SIM["Simülatör<br/>Numba, binlerce araba"]
    PPO["PPO<br/>PyTorch"]
    REF["Referans tur<br/>CasADi + IPOPT"]
    EVAL["Değerlendirme<br/>tohumlar, eksiltmeler, hatalar"]
  end
  subgraph WEB["Tarayıcı, sunucu yok"]
    TS["Simülatör ve onarım<br/>TypeScript"]
    ORT["Model<br/>işçide ONNX Runtime"]
    UI["Sayfa<br/>React + Canvas 2D"]
  end
  GEN --> SIM
  SIM <--> PPO
  GEN --> REF
  REF -- "yalnızca sürülmüş turlar" --> EVAL
  PPO --> EVAL
  PPO -- "14 ONNX dosyası" --> ORT
  SIM -. "ortak ölçüt adımlar" .-> TS
  TS <--> ORT
  TS --> UI
```

Simülatör ödülü, öğrenme kodu da geometriyi bilmez; ikisi tek bir sınıfta buluşur. Her sonuç ayarını, commit'ini, tohumlarını, pistlerini ve işlemcisini yazar.

**Çizgiden tura**

```mermaid
sequenceDiagram
  participant V as Ziyaretçi
  participant P as Sayfa
  participant R as Onarım ve doğrulayıcı
  participant W as İşçi
  V->>P: tek hamle
  P->>R: metre olarak noktalar
  alt sürülemez
    R-->>P: yer ve neden
    P-->>V: çizgi kalır, yer işaretlenir
  else yol oldu
    R-->>P: birer metre arayla düğümler
    P->>W: yol ve model
    loop sürüşün her saniyesinde 20 kez
      W->>W: ölç, karar ver, iki fizik adımı
    end
    W-->>P: turun tamamı
    P-->>V: araba yola çıkar
  end
```

## Ekran görüntüleri

Görünmez bir tarayıcıda gerçek sayfadan, hepsi aynı çizilmiş yolda.

### Neden yavaş?

Duvarın yüksekliği hızdır. Bu yol yeni olduğu için referansı yoktur, tabelalar en yavaş virajları gösterir.

![Yüksekliği hız olan bir duvar gibi çizilmiş yol, en yavaş dört virajda tabelalar, metre metre hız, pedal ve tutunma eğrileri](docs/images/tr/why-slow.png)

### Nasıl öğrendi?

46 saatlik sürüş, eğitimin yaklaşık iki dakikasıdır. Bu aşamada bu yolu bitirebiliyor.

![Kırmızı arabanın önünde başka aşamalardan gri arabalar; kaydırıcı ve liste eğitimin 14 aşamasını karşılaştırır](docs/images/tr/how-it-learned.png)

### Ne ölçüyor?

![Arabadan yolun kenarlarına uzanan sarı çizgiler ölçtüğü uzaklıkları gösterir. Bir pano bunları direksiyon ve pedalla birlikte listeler](docs/images/tr/what-it-measures.png)

### Sen sür

![Ziyaretçi sarı arabayı modelin kırmızı arabasının yanında sürüyor](docs/images/tr/drive-yourself.png)

### Olmayan bir yol

![Kendini kesen çizgi, kesişme yerinde kırmızı halka ve nedeni](docs/images/tr/refused.png)

### Telefonda

<img src="docs/images/tr/phone.png" alt="Telefon boyutunda sayfa, üstte araba, altta düğmeler" width="260">

## Sonuçlar

500 test pistinde beş eğitim tohumunun ortancası, parantezde en düşük ve en yüksek:

| | Bitirme | Hesaplanmış referanstan yavaşlık |
|---|---|---|
| **Ana model** | **%97,2** (96,4–98,4) | **%8,5** (7,6–9,1) |
| Kaymaya bedel konunca | %97,6 (96,2–98,2) | %8,7 (8,2–10,5) |
| İlerideki eğrilik olmadan | %94,6 (91,4–95,6) | %15,1 (13,1–16,6) |
| Kademeli zorluk olmadan | %96,2 (95,4–98,2) | %8,6 (8,0–9,5) |
| Dokuz yerine üç ışın | %95,8 (94,0–98,0) | %12,9 (12,1–13,9) |
| Elle yazılmış sürücü | %98,6 | %18,0 |

En önemlisi ilerideki eğriliği görmek. Kademeli zorluk ve kayma bedeli, tohumlar arasındaki dağılımdan büyük bir fark yaratmıyor. Elle yazılmış sürücü bütün pisti önceden bilir ve tutunmanın dörtte üçünü kullanır; bu güvenli ama yavaştır.

![Beş tohum için, eğitim boyunca doğrulama pistlerini bitirme oranı](docs/images/learning-curves.svg)

Zorluğa göre sonuçlar, hatalar ve bütün çizimler [docs/results.md](docs/results.md) sayfasında (İngilizce).

### Hedeflere karşı ölçümler

Hedefler ilk satır koddan önce kondu. Ryzen 5 7600, 12 iş parçacığı, Windows 11.

| Alan | Hedef | Ölçülen | Tuttu mu |
|---|---|---|---|
| Bitirme, görülmemiş 500 pist | en az %95 | %97,2, beş tohumun ortancası | evet |
| Hesaplanmış referansla fark | en çok %15 | %8,5 | evet |
| Bitirme, 50 çizim | en az %90 | %94. **Çizimleri insanlar değil, titrek bir elin modeli yaptı** | evet |
| Tohum başına eğitim | en çok 8 saat | iki iş parçacığıyla 27–52 dk | evet |
| Algılayıcılarla simülatör | saniyede en az 1 milyon araba adımı | 2,7 milyon, 12 iş parçacığı | evet |
| Tarayıcıda karar | orta sınıf dizüstünde en çok 2 ms | Chromium 0,03 ms, Firefox 0,09 ms. **Bu masaüstünde; dizüstü ölçülmedi** | burada |
| 50 izle görüntü | saniyede 60 kare | Chromium'da 68, ekranın sınırı. **Firefox'ta 59, ekran kartı olmadan Chromium'da 56–58** | yalnızca Chromium |
| Çizimden sonra ilk sürüş | en çok 5 sn | 2,4 sn | evet |
| İlk sürüş için indirme | en çok 5 MB | 4,3 MB | evet |

## Teknolojiler

| Parça | Yol | Teknoloji |
|---|---|---|
| Pistler ve simülatör | [`src/coldlap/track`](src/coldlap/track), [`sim`](src/coldlap/sim) | Python 3.13, NumPy, Numba |
| Öğrenme | [`src/coldlap/learn`](src/coldlap/learn) | PyTorch (işlemci sürümü) üzerinde kendi PPO'su |
| Referans tur | [`src/coldlap/reference`](src/coldlap/reference) | CasADi ve IPOPT |
| Değerlendirme, dışa aktarma | [`evaluate`](src/coldlap/evaluate), [`export`](src/coldlap/export) | Pydantic, ONNX |
| Sayfa | [`playground`](playground) | TypeScript, React, Canvas 2D, ONNX Runtime Web, Tailwind CSS |
| Testler | | pytest, Hypothesis, Vitest, Playwright, axe |

## Hızlı başlangıç

**Kullan.** [ayberkaarda.github.io/coldlap](https://ayberkaarda.github.io/coldlap/) adresini aç.

**Derle.** Gerekenler: [uv](https://docs.astral.sh/uv/) 0.13.9, Node.js 26.15.1, pnpm 12.30.1 ve [just](https://just.systems/) 1.60.0.

```sh
git clone https://github.com/ayberkaarda/coldlap.git
cd coldlap
just setup                                                       # kilitli paketleri kurar
pnpm --dir playground dev                                        # sayfa kendi bilgisayarında
uv run coldlap train configs/easy.toml --folder runs/easy        # birkaç dakikada ilk model
uv run coldlap train configs/base.toml --folder runs/base-1 --seed 1 --threads 2
uv run coldlap evaluate runs/base-1/final.pt                     # doğrulama pistlerinde
```

Eğitilmiş modeller [sürüme](https://github.com/ayberkaarda/coldlap/releases/latest) eklidir. Yayımlanan tablonun onlarla nasıl yineleneceği [docs/results.md](docs/results.md#repeat-it) sayfasında.

## Testler

```sh
just check        # aşağıdakilerin hepsi
just python       # biçim, lint, katı tipler, testler
just playground   # tipler, lint, birim testleri, derleme
just e2e          # Chromium ve Firefox'ta görünmez tarayıcı testleri
```

## CI

- **python:** Windows ve Linux'ta biçim, lint, katı tipler ve bütün testler; aralarında öğrendiğini göstermesi gereken kısa bir eğitim de var.
- **playground:** tipler, lint, birim testleri, iki simülatörün karşılaştırması ve erişilebilirlik denetimiyle tarayıcı testleri.
- **supply-chain:** geçmişteki gizli bilgiler, bilinen açıklar, riskli ayarlar.
- **pages:** her birleştirmeden sonra sayfayı yayımlar.

## Güvenlik notları

- **Sayfa hiçbir şey göndermez.** Sunucu, hesap ve telemetri yok. İçerik güvenlik politikası yalnızca sayfanın kendi dosyalarına izin verir.
- **Bağlantı ve dosyalara güvenilmez.** Paylaşılan yolların, modellerin ve saklanan turların boyutu, sürümü ve içeriği kullanılmadan önce denetlenir.
- **Modeller yalnızca ağırlık olarak yüklenir**, dosya kod çalıştıramaz.
- **Lisanslar sayfayla birlikte gelir:** [THIRD-PARTY-NOTICES.md](THIRD-PARTY-NOTICES.md).

## Proje durumu

| Faz | Kapsam | Durum |
|---|---|---|
| 0 | Paketler, CI, kararlar | Bitti |
| 1 | Pistler ve simülatör | Bitti |
| 2 | PPO, küçük problemler, ilk model | Bitti |
| 3 | Referans turlar ve elle yazılmış sürücü | Bitti |
| 4 | Beş tohum, iki ödül, eksiltmeler, test pistleri | Bitti |
| 5 | Tarayıcıda simülatör ve model | Bitti |
| 6 | Sayfa | Bitti |
| 7 | Barındırma, belgeler, sürüm | Bitti |

### Bilinen sınırlar

- **Bazen yoldan çıkar.** En çok, yarıçapı 8 metrenin altındaki virajlarda. Bazı modeller tek tek sade şekilleri de sevmiyor: birinde beş tohum, denemelerin %77'si ile %100'ünü bitirdi.
- **Sayfada beş modelin en iyisi var.** Doğrulama pistlerinde seçildi (5. tohum; test pistlerinde %97,4). Tablolar beşini birden kullanır.
- **Test çizimlerini insanlar yapmadı.** Bir eli taklit ederler. Gerçek çizimlerde ne kadar iyi olduğunu ancak ziyaretçiler gösterir.
- **Denenmedi:** gerçek telefon, Safari, ekran okuyucu, yavaş ağ.
- **Referans yerel bir en iyidir**, olabilecek en hızlı tur değildir.
- **Araba hayalîdir.** Sınırları akla yatkındır ama gerçek bir karting arabasında ölçülmedi.

## Proje yapısı

```text
coldlap/
├── src/coldlap/
│   ├── track/        Üreteç, çizim onarımı, doğrulayıcı
│   ├── sim/          Araba, algılayıcılar, çağrı başına binlerce araba
│   ├── learn/        PPO, ödül, kademeli zorluk
│   ├── reference/    En iyi denetim ve elle yazılmış sürücü
│   ├── evaluate/     Ölçümler, tablolar, şekiller
│   └── export/       ONNX dosyaları, saklanan turlar, ortak ölçüt adımlar
├── playground/       Sayfa ve kendi simülatörü
├── configs/          Yayımlanan her eğitimin ayarları
├── golden/           İki simülatörün anlaşması gereken değerler
├── results/          Yayımlanan her tablonun bütün turları
├── tests/
└── docs/
```

## Belgeler

Belgeler İngilizcedir.

| Belge | İçerik |
|---|---|
| [docs/results.md](docs/results.md) | Zorluğa göre bütün sonuçlar ve hatalar |
| [docs/methods/simulator.md](docs/methods/simulator.md) | Pistler, araba, algılayıcılar ve denetimleri |
| [docs/methods/ppo.md](docs/methods/ppo.md) | Algoritma, ödül ve nasıl sınandığı |
| [docs/methods/reference.md](docs/methods/reference.md) | Referans turlar ve elle yazılmış sürücü |
| [docs/methods/browser.md](docs/methods/browser.md) | Birbirine eşit iki simülatör, tarayıcıdaki model |
| [docs/adr/](docs/adr/) | Kararlar: [0001](docs/adr/0001-cpu-only.md) yalnızca işlemci, [0002](docs/adr/0002-vehicle-model.md) araç modeli, [0003](docs/adr/0003-observation.md) modelin gördükleri, [0004](docs/adr/0004-two-simulators.md) iki simülatör, [0005](docs/adr/0005-own-ppo.md) kendi PPO'su |
| [docs/DECISIONS.md](docs/DECISIONS.md), [docs/versions.md](docs/versions.md) | Küçük kararlar, sürümler |

## Lisans

Apache-2.0, bkz. [LICENSE](LICENSE). Archivo yazı tipi SIL Open Font License 1.1 altındadır.
