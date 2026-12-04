importScripts("chat.js");
let selected = null;
self.onmessage = async ({data}) => {
  try {
    if (data.clear) {
      selected = null;
      return;
    }
    if (data.file) {
      const file = data.file;
      if (!file.size) throw Error("Seçilen dosya boş.");
      let raw;
      try {
        raw = await readChat(file);
      } catch (error) {
        if (error.constructor === Error) throw error;
        throw Error("Dosya okunamadı. ZIP içindeki sohbet TXT dosyasını seç veya sohbeti yeniden dışa aktar.");
      }
      const chat = parseChat(raw);
      if (!chat.total) throw Error("WhatsApp mesajı bulunamadı. Medyasız dışa aktarılan sohbeti seç.");
      if (chat.authors.length < 2) throw Error("Oyunda şık oluşturmak için en az iki kişinin mesaj yazmış olması gerekiyor.");
      if (!chat.eligible) throw Error("Bu sohbette soru olarak kullanılabilecek mesaj bulunamadı.");
      selected = chat;
      self.postMessage({value:{authors:chat.authors,eligible:chat.eligible}});
    } else {
      if (!selected || data.count > selected.eligible) throw Error("Tur sayısını uygun mesaj sayısına göre azalt.");
      self.postMessage({value:makeDeck(selected,data.count,data.context)});
    }
  } catch (error) {
    self.postMessage({error:error.message});
  }
};
