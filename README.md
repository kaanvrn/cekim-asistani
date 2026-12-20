# Çekim asistanı

Konuma ve saate göre drone, kamera ve iPhone çekim ayarlarını gösteren telefon uygulaması (web uygulaması, ana ekrana eklenir).

- GPS ile konum, yer arama (Open-Meteo), Google Maps koordinatı
- Güneş eğrisi: altın saat, mavi saat, doğuş/batış (konumun yerel saatiyle)
- Hava durumu: bulut, rüzgâr, yağış (Open-Meteo) → ışık seçimi ve drone rüzgâr uyarısı
- Güneş pusulası (telefonun pusulasıyla döner)
- 7 günlük çekim planlayıcı
- Ekipman: DJI drone, Sony A7 IV + 50mm f/1.2, iPhone 11 (Kamera uygulaması / Blackmagic Camera)
- İnternet yokken son açılan sürüm çalışır

## Telefona ekleme
iPhone: Safari'de aç → Paylaş → Daha Fazla → **Ana Ekrana Ekle**.
Android: Chrome'da aç → ⋮ → **Ana ekrana ekle**.

## Güncelleme
Kart değerleri `app.js` içinde (KART VERİSİ bölümü). Dosyaları değiştirince `sw.js` içindeki `SURUM`'u bir artır, sonra GitHub'a gönder.

Kaan Varan
