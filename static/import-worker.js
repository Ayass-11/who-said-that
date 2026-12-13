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
      if (chat.excluded && chat.authors.length < 2) throw Error("Telefon ve e-posta ile görünen yazarlar çıkarıldığında en az iki yazar kalmalı.");
      if (!chat.total) throw Error("WhatsApp mesajı bulunamadı. Medyasız dışa aktarılan sohbeti seç.");
      if (chat.authors.length < 2) throw Error("Oyunda şık oluşturmak için en az iki kişinin mesaj yazmış olması gerekiyor.");
      if (!chat.eligible) throw Error("Bu sohbette soru olarak kullanılabilecek mesaj bulunamadı.");
      selected = chat;
      self.postMessage({value:{authors:chat.authors,eligible:chat.eligible}});
    } else {
      const skip = new Set(data.skip);
      const filtered = filterChat(selected, data.filters, skip);
      if (data.check) {
        self.postMessage({value:{eligible:filtered.eligible, active:filtered.authors.length}});
        return;
      }
      if (filtered.authors.length < 2 || data.count > filtered.eligible) throw Error("Tur sayısını uygun mesaj sayısına göre azalt.");
      const aliases = new Map();
      const used = new Set();
      selected.authors.forEach((author,index) => {
        if (!data.filters.enabled[index]) return;
        const label = data.aliases[index].trim();
        if (!label) throw Error("Her yazar için bir takma ad gir.");
        const key = label.normalize("NFKC").toLowerCase();
        if (contactLabel(label)) throw Error("Takma adlarda telefon veya e-posta kullanma.");
        if (used.has(key)) throw Error("Her yazara farklı bir ad ver.");
        used.add(key);
        aliases.set(author,label);
      });
      const deck = makeDeck(filtered,data.count,data.context,skip);
      for (const question of deck) {
        question.author = aliases.get(question.author);
        question.choices = question.choices.map(name => aliases.get(name));
        for (const line of question.context || []) line.author = aliases.get(line.author);
      }
      self.postMessage({value:deck});
    }
  } catch (error) {
    self.postMessage({error:error.message});
  }
};
