# Tasarım notları (v1)

## Amaç
A1–A2 seviyesindeki, dinleme ve konuşmada zorlanan 15 yaşında bir öğrencinin her gün kısa ve oyun gibi çalışması. Uzun vadeli hedef C1.

## Verilen kararlar
- **PWA, derleme adımı yok.** Bilgisayar olmadığı için düz HTML, CSS ve JavaScript seçildi. GitHub Pages'te ücretsiz ve HTTPS ile yayınlanıyor.
- **Gramer yerine kalıp cümle.** Üniteler bir iletişim hedefine göre kurulu (tanışma, sipariş verme, yol sorma…). Gramer yalnızca kalıp cümlelerin içinde ve testte kısa seçmeli sorularla geçiyor.
- **Önce dinle.** Diyalog metni ilk dinlemede gizli. Sorulardan sonra metin, çeviri ve satır satır tekrar açılıyor.
- **Konuşma iki biçimde:** shadowing (duyduğunu tekrarlama) ve rol yapma (soruya cevap verme). İkisinin de içeriği aynı diyalogdan ve üniteden geliyor.
- **Puanlama:** Web Speech API metni kelime düzeyinde hizalanıyor (Levenshtein). Kısaltmalar (`I'm` = `I am`) ve sayılar (`15` = `fifteen`) eşit sayılıyor. Kelimeler doğru, yakın, yanlış veya eksik olarak işaretleniyor. Ses düzeyinde (fonem) telaffuz analizi **yok**, çünkü tarayıcı bunu sağlamıyor. "Telaffuz" puanı, tanımanın doğru kelimeyi duyup duymadığına dayanıyor.
- **iPhone yedeği:** Konuşma tanıma yoksa veya izin reddedilirse uygulama "kaydet ve karşılaştır" moduna geçiyor. Bu moddaki puanlar ebeveyn ekranında öğrencinin kendi değerlendirmesi olarak işaretleniyor.
- **İngilizce ağırlığı:** Günlük görev etkin dilde. İkinci dil seçilirse göreve 2–3 dakikalık mini kart tekrarı ekleniyor.
- **Veri:** localStorage, `navigator.storage.persist()` ve elle yedek dosyası. Ağ isteği yalnızca uygulama dosyaları için yapılıyor.

## Sonraki adımlar
- İngilizce B1 üniteleri.
- Almanca, Fransızca ve İtalyanca A1 içeriği.
- Uzun dinleme parçaları (B1 ve üstü için 1–2 dakikalık monologlar).
- Kelime kartlarında "duyduğunu yaz" (dikte) modu.
