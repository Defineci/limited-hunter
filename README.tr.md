# Limited Hunter

[English](README.md) · **Türkçe**

Bir Roblox limited ürününün fiyatını izleyen ve belirlediğin sınır içinde satın alan bir Chrome eklentisi (Manifest V3).

> [!WARNING]
> Roblox Kullanım Koşulları otomatik satın alma araçlarını yasaklar. Hesabın uyarı alabilir ya da kapatılabilir. Sorumluluk sana aittir. Roblox ile bağlantısı yoktur.

<sub>Görsellerde örnek veriler kullanılmıştır.</sub>

## İçindekiler

[Özellikler](#özellikler) · [Gereksinimler](#gereksinimler) · [Kurulum](#kurulum) · [Kullanım](#kullanım) · [Ayarlar](#ayarlar) · [Güvenlik kuralları](#güvenlik-kuralları) · [Güncelleme](#güncelleme) · [Kaldırma](#kaldırma) · [Sorun giderme](#sorun-giderme)

## Özellikler

- Sınırın içinde otomatik alım, sorarak ya da sormadan, 1-50 adet.
- Satıcısı ve seri numarasıyla en ucuz ilanlar. İstediğini elle alabilirsin.
- Üzerinde sınırın çizili 30, 90 ya da 180 günlük fiyat grafiği.
- İstekleri duraklatma, düzenleme, kaldırma. Alım geçmişi.
- Robux harcamayan deneme modu, varsayılan olarak açık.
- Türkçe dahil 10 dil.

## Gereksinimler

- Chrome 120 veya üstü, ya da aynı yaşta başka bir Chromium tarayıcı.
- Aynı tarayıcıda [roblox.com](https://www.roblox.com) oturumu açık olmalı.
- Otomatik kurulum ve güncelleme Windows 10 veya 11 ister.

## Kurulum

### Windows (önerilen, kendini günceller)

1. [**LimitedHunter-Setup.cmd**](https://github.com/Defineci/limited-hunter/releases/latest/download/LimitedHunter-Setup.cmd) dosyasını indirip çift tıkla. Windows uyarı gösterirse **Ek bilgi → Yine de çalıştır**.
2. Kurulum eklentiyi `%USERPROFILE%\LimitedHunter\extension` klasörüne koyar ve yolu panoya kopyalar.
3. `chrome://extensions` adresini açıp **Geliştirici modu**nu aç.
4. **Paketlenmemiş öğe yükle**'ye bas, yolu yapıştır ve onayla.
5. Yapboz parçası menüsünden Limited Hunter'ı sabitle.

### Diğer sistemler (elle)

[limited-hunter.zip](https://github.com/Defineci/limited-hunter/releases/latest/download/limited-hunter.zip) dosyasını indir, silmeyeceğin bir klasöre çıkart ve 3-5. adımlardaki gibi yükle.

## Kullanım

Nasıl davrandığını öğrenene kadar **Deneme modu**nu açık bırak.

### 1. Bir limited aç

roblox.com'da giriş yap, yeniden satılan bir limited ürünün sayfasını aç ve eklenti simgesine tıkla. Üstte en ucuz ve ortalama fiyat görünür. Altında üç sekme vardır: **Otomatik alım**, **Satıcılar** ve **Grafik**.

### 2. Otomatik alımı kur

1. **Adet başı en fazla** fiyatı yaz, çubuğu sürükle ya da kısayolu kullan (en ucuz, ortalama −%10, ortalama −%20).
2. **Adet** seç.
3. **İlan bulununca** altında **Önce bana sor** ya da **Sormadan al** seç.
4. **1 adet al** ya da **N adet al** düğmesine bas.

<img src="docs/item-tr.png" width="400" alt="Otomatik alım sekmesi">

### 3. İsteği onayla

Özet, en fazla ne kadar harcanabileceğini gösterir ve örneğin sınırın ortalamanın çok üstündeyse ya da bakiyen yetmeyebilecekse uyarır. Otomatik modda ayrıca bir kutuyu işaretlemen gerekir.

<img src="docs/confirm-request-tr.png" width="400" alt="İsteği onaylama">

### 4. Uygun ilanı bekle

**Önce bana sor** modunda, sınırına uyan bir ilan çıkınca fiyatı ve satıcıyı gösteren küçük bir pencere açılır. **Al** ya da **Geç** için 45 saniyen vardır. Geçtiğin ilan tekrar sunulmaz; yanıtlamadığın ilan 2 dakika bekletilir.

<img src="docs/ask-window-tr.png" width="380" alt="Alım onay penceresi">

### 5. İsteklerini yönet

**Ana menü** sekmesi isteklerini listeler. Her karttaki simgeler isteği duraklatır, düzenler ya da kaldırır; durdurulan istekte **Devam et**, bekleyende **Onay penceresini aç** düğmesi olur. **Tüm istekleri iptal et** hepsini kaldırır. **Geçmiş** sekmesi alınanları ve toplam harcamayı gösterir.

<img src="docs/requests-tr.png" width="400" alt="Açık istekler">

Tarayıcıyı kapatınca istekler iptal olur.

### Tek bir ilanı elle al

**Satıcılar** sekmesinde bir ilanın yanındaki **Satın al**'a bas ve onayla. Yalnızca hâlâ aynı kopya aynı fiyattaysa alınır ve açık isteğine sayılmaz. Deneme modu burada da geçerlidir.

<img src="docs/sellers-tr.png" width="400" alt="Satıcılar sekmesi">

### Fiyat grafiği

**Grafik** sekmesi 30, 90 ya da 180 günü en düşük, en yüksek ve ortalama fiyatla gösterir. Kesik çizgi senin sınırındır. Tek bir günü okumak için grafiğin üzerine gel.

<img src="docs/chart-tr.png" width="400" alt="Grafik sekmesi">

## Ayarlar

<img src="docs/settings-tr.png" width="400" alt="Ayarlar">

| Ayar | Ne yapar |
|---|---|
| Dil | Tarayıcı dilini izler ya da 10 dilden biri. |
| Deneme modu | Robux harcamadan ne alınacağını gösterir. Sonradan açtığın isteklere ve elle alıma uygulanır. |
| Bakiyede hep kalsın (R$) | Hiçbir alım bakiyeni bunun altına indirmez. |
| Arama aralığı (saniye) | İlanlar kaç saniyede bir okunsun, 1-25 (varsayılan 2). Kısa aralık Roblox'un istek sınırına takılabilir. |
| Ses | Onay penceresi açılınca ses çalar. |

Gerçek alım için **Deneme modu**nu kapatıp onayla. Açık istekler oluşturuldukları modda kalır.

## Güvenlik kuralları

- Bir istek sınırının üstünde ödeme yapmaz, istediğin adetten fazlasını almaz.
- İstek için otomatiği seçmediysen her alımdan önce sorulur.
- Elle alınan ilan hâlâ aynı kopya ve aynı fiyatta olmalıdır.
- Sonucu belli olmayan bir alım alınmış sayılır ve istek durur.
- Doğrulama (2 adımlı ya da captcha), oturumun kapanması ya da hesap değişikliği isteği durdurur.
- 3 başarısız alımdan sonra ya da bakiye yetmediğinde istek durur.
- Tarayıcı kapanınca istekler silinir.

## Güncelleme

Windows kurulumunda bir zamanlanmış görev (`LimitedHunterUpdate`) 10 dakikada bir yeni sürüme bakar. Bitmemiş isteğin varken eklenti yeniden yüklenmez.

## Kaldırma

1. `chrome://extensions` sayfasından eklentiyi kaldır.
2. `schtasks /delete /tn LimitedHunterUpdate /f` çalıştır.
3. `%USERPROFILE%\LimitedHunter` klasörünü sil.

## Sorun giderme

| Sorun | Çözüm |
|---|---|
| **Ürün** sekmesi görünmüyor | Adresinde `/catalog/` geçen bir ürün sayfası açıp simgeye tıkla. |
| "Bu ürün yeniden satılan bir limited değil" | İstekler yalnızca yeniden satış ilanı olan limited ürünlerde çalışır. |
| İstek durduruldu | Kartındaki nedeni oku, roblox.com'da çöz ve **Devam et**'e bas. |
| Çok fazla istek | Arama aralığını artır. |
| "Manifest file is missing or unreadable" | Doğrudan `manifest.json` içeren klasörü seç. |

## Geliştiriciler için

Robux yalnızca `extension/background.js` içindeki `doBuy()` (istekler) ve `buyNow()` (elle alınan ilan) ile harcanır. Testler: `node test/safety.js`. Sürüm çıkarmak için `extension/manifest.json` içindeki `version` değerini yükseltip `main`'e gönder.
