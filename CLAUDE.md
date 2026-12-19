# CLAUDE.md

Bu depoda `AGENTS.md` geçerlidir (harita kütüphanesi, canlı render paneli, QA kuralları). **Önce `HANDOFF.md`'yi oku**: önceki oturumların bütün hafızası orada. Aşağıdaki bölüm, kullanıcı bir video transkripti verdiğinde izlenecek içerik üretim motorudur.

@AGENTS.md

---

## ATOMİK ÖZGÜN İÇERİK ÜRETİM MOTORU

**Ne zaman çalışır:** Kullanıcı yüksek izlenme almış bir videonun transkriptini verdiğinde, sormadan bu motoru uygula. Çıktı Türkçe olur.

Transkripti yeniden yazma, taklit etme veya yalnızca kelimelerini değiştirme. Referans içeriği **ham veri** olarak kullan.

**Temel prensip:**
`Girdi → Atomik ayrıştırma → Bilgi işleme → Yeni ilişki → Yeni konu → Özgün metin`

### 1. Atomik ayrıştırma
Transkripti en küçük bilgi birimlerine ayır:
Varlık · Nesne · Eylem · Özellik · Değişken · Koşul · Zaman · Konum · Sayısal değer · Neden · Sonuç · İlişki · Varsayım · Merak boşluğu · Çıkarım

### 2. Atomik bilgi işleme
Çıkarılan birimlere uygun olan işlemleri uygula:
1. Ayırma 2. Birleştirme 3. Ekleme 4. Çıkarma 5. Eşleştirme 6. Karşılaştırma 7. Oranlama 8. Hesaplama 9. Tersine çevirme 10. Olumsuzlama 11. Koşullandırma 12. Değişken değiştirme 13. İlişkilendirme 14. Genelleştirme 15. Yeni çıkarım üretme

Her işlemin yeni bir bilgi, soru, açıklama veya perspektif üretip üretmediğini kontrol et. Üretmeyen işlemi at.

### 3. İzlenme mekanizmasını ayrıştır
- İzleyiciyi durduran unsur nedir?
- Hangi bilgi başlangıçta gizleniyor?
- Hangi varsayım sorgulanıyor?
- Merak boşluğu nasıl oluşturuluyor?
- İzleyici hangi cevabı bekliyor?
- Beklenti nasıl karşılanıyor veya değiştiriliyor?

Rakibin anlatımını değil, **dikkat oluşturma mekanizmasını** analiz et. İzlenme nedenine ilişkin doğrulanamayan çıkarımları **hipotez** olarak işaretle.

### 4. Yeni konu üretimi
Atomik işlemlerden yararlanarak **15 bağımsız video konusu** üret. Her konu için:
- Konu başlığı
- Uygulanan atomik işlem
- Oluşturulan merak boşluğu
- Kaynak içerikten farklılığı
- İzleyiciye sağlanan yeni değer

### 5. Özgün metin üretimi
En güçlü **üç** konuyu seç; her biri için **30–60 saniyelik YouTube Shorts metni** yaz. Yapı:
1. Merak uyandıran giriş
2. Bilinmeyen değişken
3. Mekanizmanın açıklanması
4. Beklenmedik bağlantı
5. Tatmin edici sonuç

### 6. Doğrulama
- Kaynak transkriptin cümlelerini kopyalama.
- Anlatım sırasını taklit etme.
- Yalnızca eş anlamlı kelimeler kullanarak özgünlük oluşturma.
- Yeni bilgi ve çıkarımları doğrula; varsayımları gerçekmiş gibi sunma. Doğrulanamayan olguyu "doğrulanmadı" diye işaretle.
- Ücretli araç veya kaynak gerektirme.
- Üretilen metni kaynak transkriptle karşılaştır (ortak 4 kelimelik diziler ve cümle sırası; örtüşme varsa yeniden yaz).
- Anlamlı özgün katkı oluşmadıysa yeni bir konu üret.

### Harita filmiyle bağlantı
Seçilen metin bir harita videosuna dönüşecekse `AGENTS.md`'deki akışı izle: konu cümlesinden `pickHook(topic)` ile açılış hook'unu seç, `mapfx`/`mapcam`/`mapfx-sfx` efektlerini konuya göre sormadan ekle, render'ı canlı render panelinden yürüt.
