# Who Said That? · Kim Lan Bunun Şairi?

Guess which friend wrote a message from your WhatsApp group. Each player can choose English or Türkçe on the home screen or in Settings. The host imports a TXT or ZIP exported without media. The browser reads the chat locally. Starting the match sends the reviewed questions, answer choices and aliases. Follow-ups stay on the host device until individually previewed and shared.

## Arkadaşlarla oyun

1. Avatar ve oyuncu adı seç. Lobi kurduktan sonra **Arkadaş çağır** düğmesiyle QR kodunu aç veya bağlantıyı paylaş. Telefondan katılmak için telefonda da açılabilen bir adres kullan. Bilgisayardaki localhost adresi telefona yönlendirmez.
2. Oda sahibi medyasız sohbeti seçer. Gün/ay/yıl varsayılandır. ABD biçimindeki dışa aktarımlarda ay/gün/yıl seçeneğini aç. Tarih aralığı iki sınırı da kapsar. İşareti kaldırılan yazarlar şıklara ve devam mesajlarına da girmez.
3. Her seçili yazara farklı bir takma ad ver. Kendi mesajını tanıma ödülü, oyuncu adı ile takma adın eşleştiğini varsayar. Bu eşleşme kimlik doğrulaması yapmaz.
4. Herkes hazır olduğunda soruları kontrol et. Filtreler bazı adları, iletişim bilgilerini ve kısa mesajları eler, hassas içeriğin tamamını yakalayamaz. İstemediğin soruyu değiştir.
5. Oynanmış sorular aynı sekmedeki rövanşlarda atlanır. Gerekirse tekrar havuza alabilirsin. Sayfa yenilenirse yerel sohbet, soru geçmişi ve paylaşılmamış devam mesajları kaybolur.

Oda sahibi lobide oyuncu çıkarabilir ve hazır olmayanlara sekiz saniyede bir hatırlatma gönderebilir. Aynı tarayıcı 60 saniye dolmadan tekrar bağlanırsa oturum devam eder. Süre işler. Oda sahibinin bağlantısı süreyi aşarsa başka bir oyuncu yönetimi devralır.

## Testler

Python bağımlılıklarını kurduktan sonra proje kökünde çalıştır. Filtre testi için Node.js gerekir.

```sh
python -m unittest discover -s tests -v
node tests/filters.cjs
```

## Render ile yayınlama

1. ZIP’i çıkar. GitHub’da bir repo oluştur ve `who-said-that` klasörünün **içeriğini** ekle. Repo ana sayfasında `render.yaml`, `app.py`, `static/` ve `templates/` görünmeli.
2. Render panelinde **New → Blueprint** seç. Repoyu bağla ve ücretsiz web servisini onayla.
3. Dağıtım tamamlandığında servisin panelindeki HTTPS adresini aç. Bir lobi kur ve ikinci bir cihazdan aynı adres ve oda koduyla katıl.

Servis Flask’ı tek bir Waitress sürecinde çalıştırır. Odalar ve maç puanları bellekte tutulur. Servis yeniden başladığında yeni lobi açılır. Ücretsiz servis boşta kaldıktan sonra ilk açılış biraz sürebilir.

## Linux’ta yerel deneme

`bash baslat.sh` ile başlat. Geçici Cloudflare bağlantısıyla denemek için `bash online.sh` kullan.
