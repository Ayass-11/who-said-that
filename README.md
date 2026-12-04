# Who Said That? · Kim Lan Bunun Şairi?

Guess which friend wrote a message from your WhatsApp group. Each player can choose English or Türkçe on the home screen or in Settings. The host imports a TXT or ZIP exported without media. The browser reads the chat locally and sends the selected rounds, including any enabled follow-ups, to the game server.

## Render ile yayınlama

1. ZIP’i çıkar. GitHub’da bir repo oluştur ve `who-said-that` klasörünün **içeriğini** ekle. Repo ana sayfasında `render.yaml`, `app.py`, `static/` ve `templates/` görünmeli.
2. Render panelinde **New → Blueprint** seç. Repoyu bağla ve ücretsiz web servisini onayla.
3. Dağıtım tamamlandığında servisin panelindeki HTTPS adresini aç. Bir lobi kur ve ikinci bir cihazdan aynı adres ve oda koduyla katıl.

Servis Flask’ı tek bir Waitress sürecinde çalıştırır. Odalar ve maç puanları bellekte tutulur. Servis yeniden başladığında yeni lobi açılır. Ücretsiz servis boşta kaldıktan sonra ilk açılış biraz sürebilir.

## Linux’ta yerel deneme

`bash baslat.sh` ile başlat. Geçici Cloudflare bağlantısıyla denemek için `bash online.sh` kullan.
