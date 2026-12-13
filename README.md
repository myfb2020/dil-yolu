# Dil Yolu 🗣️

15 yaşında bir lise öğrencisi için **dinleme ve konuşma odaklı**, telefonda çalışan dil öğrenme uygulaması.
Uygulama mağazası gerekmez: Safari'de açılır, ana ekrana eklenir, internetsiz de çalışır.

- Arayüz Türkçe. Dört dil aynı yapıda: 🇬🇧 İngilizce (A1–A2 hazır), 🇩🇪 Almanca (1 örnek ünite), 🇫🇷 Fransızca ve 🇮🇹 İtalyanca (yapı hazır, içerik bekliyor).
- Hesap yok, reklam yok, takip yok. İlerleme yalnızca telefonda saklanır.

## Günlük görev (~15–20 dk)

| Adım | Ne yapılır |
|---|---|
| 🃏 Kelime kartları | Önce sesi duyar, anlamı hatırlar. Bildim / Zor / Bilmedim → aralıklı tekrar (Leitner kutuları). Kartı sesli söyleyebilir. |
| 🎧 Dinleme | İlgi alanına göre bir diyalog. Önce **metni görmeden** yavaş veya normal hızda dinler, sonra anlama soruları, en son metin ve çeviriyle tekrar. |
| 🎤 Konuşma | **Dinle ve tekrar et** (shadowing): diyalogdan 3 cümle. **Rol yap**: uygulama soru sorar, öğrenci cevap verir. Konuşma tanıma 0–100 puan verir; yanlış kelime kırmızı, eksik kelime üstü çizili, yakın kelime turuncu gösterilir. |
| 📖 Okuma | Kısa metin. Cümleye dokununca sesli okunur, sonra sorular. Okuma bittiyse yerine ikinci bir diyalog gelir. |

Her ünitede 3 diyalog (oyun, dizi, spor, müzik, seyahat konularından), 1 okuma, 4 rol yapma sorusu ve 8 soruluk bir **ünite testi** var.
Testten %70 ve üstü alınca sonraki ünite açılır. Bir seviyenin bütün üniteleri bitince seviye atlanır.

**Motivasyon:** puan, seviye (Lv), günlük seri, 7 günlük seride kazanılan ❄️ dondurma hakkı (bir günü kaçırınca seriyi korur) ve 13 rozet.

**Ebeveyn ekranı** (Ayarlar › Ebeveyn, 4 haneli PIN): her dilde seviye, bu hafta kaç gün çalıştığı ve kaç dakika, dinleme doğru oranı, konuşma ortalaması, son 4 hafta ve son 7 gün.

## 📱 Telefonda kurulum (iPhone)

1. iPhone'da **Safari**'yi aç ve uygulama adresine git: `https://myfb2020.github.io/dil-yolu/`
2. Alttaki **Paylaş** düğmesine (kare ve yukarı ok) dokun ve **Ana Ekrana Ekle**'yi seç, sonra **Ekle**.
3. Ana ekrandaki **Dil Yolu** simgesinden aç. İlk açılışta takma ad (isteğe bağlı), ilgi alanları ve başlangıç seviyesi (A1/A2) seçilir.
4. Son ekranda **🔊 Sesi dene** ve **🎤 Mikrofonu dene** düğmelerine dokun. İzin sorulunca **İzin Ver** de.

**Ses gelmiyorsa:** iPhone'un yan tarafındaki sessiz mod düğmesini kapat ve sesi aç.
**Daha doğal ses için:** Ayarlar › Erişilebilirlik › Seslendirilen İçerik › Sesler › İngilizce menüsünden "Gelişmiş" (Enhanced) bir ses indir (ör. Samantha veya Ava). Uygulama bu sesleri kendisi seçer.
**Konuşma tanıma için:** Ayarlar › Genel › Klavye › **Dikte Özelliğini Etkinleştir** açık olmalı, internet de gerekli.

### Konuşma tanıma ana ekranda çalışmazsa

Bazı iOS sürümlerinde, ana ekrandan açılan web uygulamalarında konuşma tanıma kapalı olabilir. Uygulama bunu kendisi algılar ve **Kaydet & karşılaştır** moduna geçer: öğrenci kendini kaydeder, sesini örnekle karşılaştırır ve kendini değerlendirir.
Puanlı konuşma için aynı adresi doğrudan **Safari'de** aç. İlerleme ortaktır, çünkü ikisi de aynı Safari verisini kullanır.
(Not: iOS bazen ana ekran uygulamasının verisini Safari'den ayrı tutabilir. Tutarlı kalmak için tek bir yolu tercih et ya da yedek al/yükle.)

### Yedek

İlerleme sadece telefonda durur. Safari geçmişi ve verileri silinirse ilerleme kaybolur.
Ayarlar › Yedek › **Yedeği kaydet** ile bir dosya oluşturulur. Bu dosya Dosyalar uygulamasına veya iCloud'a kaydedilebilir.

## Yeni dil veya ünite eklemek (kod değişmez)

```
content/
  languages.json        → diller ve konular
  en/course.json        → seviyeler (A1…C1) ve ünite sırası
  en/units/a1-u01.json  → bir ünite: vocab, dialogues, reading, roleplay, test
  de/ fr/ it/           → aynı yapı
```

1. `content/<dil>/units/` altına İngilizce ünitelerle aynı biçimde bir JSON dosyası ekle.
2. Dosyanın adını `content/<dil>/course.json` içinde ilgili seviyenin `units` listesine yaz.
3. `content/languages.json` içinde o dilin `status` alanını `"active"` yap.
4. `npm run check` ile içeriği doğrula, `node tools/build-sw.mjs` ile internetsiz kullanım listesini güncelle.

Rol yapma cevaplarında `*` "serbest kısım" demektir. Örneğin `"My name is *."` kalıbı, herhangi bir isimle verilen cevabı kabul eder.

## Geliştirme

```
python3 -m http.server 8765      # yerel sunucu
npm test                         # puanlama, aralıklı tekrar, seri ve rozet testleri
npm run check                    # içerik doğrulama
node tests/e2e.mjs               # iPhone ekranında uçtan uca test (Playwright)
node tests/mic.e2e.mjs           # mikrofon yalnızca konuşurken açık mı
node tools/build-sw.mjs          # kod/içerik değişince sw.js'i yeniden üret
```

Derleme adımı yok: düz HTML, CSS ve JavaScript (ES modülleri).
Tasarım kararları için: [docs/tasarim.md](docs/tasarim.md)
