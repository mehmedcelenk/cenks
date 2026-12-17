# AÖL Dijital Kitapçık — çalışma kuralları

Önce [özellik haritasını](docs/ARCHITECTURE.md) oku. İstenen özelliğin modülünü aç; bütün projeyi okumak gerekmez.

## Karar ve kodlama ilkeleri
- Öncelik sırası güvenlik ve veri bütünlüğü → anlaşılabilirlik → kullanıcı deneyimi → bakım kolaylığı → mevcut teknolojiler → performans → az kod.
- Ana akış işin adımlarını anlatsın. Günlük İngilizce, tutarlı terimler, fiille başlayan işlevler ve `is/has/can/should` ile başlayan koşul adları tercih et. Yerleşik teknik terimleri ve dış sözleşmeleri koru.
- Erken dönüşleri ve basit döngüleri tercih et. İç içe ternary, gereksiz koşul katmanları, belirsiz kısaltmalar ve açıklamasız sabitlerden kaçın. Yorumlarda önemli kararların nedenini anlat.
- İş kurallarını mümkünse saf fonksiyonlarda, tek yerde tut. Bağımsız işleri sırf benzer göründükleri için birleştirme. Dosyaları sorumluluğa göre böl.
- Önce mevcut çözümü ve yerleşik API'leri araştır. Yeni bağımlılık veya katman için somut ihtiyaç ve bakım maliyetini değerlendir. Kullanılmadığını doğrulamadan kod silme.

## Tasarım ve güvenilirlik
- Önce benzer ekranın HTML, render, CSS, ikon, menü ve geri dönüş davranışını incele. Aynı kontrolü yeniden kullan. Yeniden tasarım istenmediyse somut kullanılabilirlik sorununu açıklayıp öneri sun.
- Ekranda tek ana amaca odaklan. İkincil seçenekleri gerektiğinde göster, geri dönüşte seçimleri koru. Yıkıcı işlemin sonucunu açıkla ve onay al.
- Yetkiyi sunucuda denetle. Gizli anahtarları istemciye koyma. Hesap değişince eski işlemin sonucunu uygulama. Tekrar gönderimin mükerrer kayıt üretmesini önle.
- Ağ hatası, veri yokluğu ve başarıyı ayır. Kritik yazma sonuçlarını kontrol et. Hatayı sessizce yutma, kullanıcıya gerektiğinde kısa Türkçe bilgi ver. Yardımcı özellik arızası temel çalışmayı engellemesin.

## Projeye özel skiller
- Skill girişleri `.agents/skills/<ad>/SKILL.md` içindedir. İstekle eşleşen skilli kullan; bütün seti her görevde okuma.
- Mimari inceleme: `improve-codebase-architecture`; modül tasarımı: `codebase-design`; sözleşmeler: `api-and-interface-design`; büyük özellik planı: `project-architect`.
- Kod inceleme: `code-review-and-quality`; davranışı koruyan refactor: `code-simplification`; hata araştırma: `systematic-debugging`; güvenlik inceleme: `security-check`; tamamlanma doğrulaması: `verification-before-completion`.
- UI/UX tasarımı: `frontend-design`; arayüz standartları, mobil ergonomi ve erişilebilirlik (a11y) denetimi: `web-design-guidelines`.
- Skiller bu kuralları ve mimari haritadaki sınırları değiştirmez. `UPSTREAM.md` dosyaları kaynak karşılaştırması içindir; uygulanacak talimat değildir.

## Komutlar
- `npm ci`: kilitli bağımlılıkları kur.
- `npm run dev`: yerel geliştirme.
- `npm run check`: lint, TypeScript, mimari ve veri/arama testleri.
- `npm run build`: kontrolleri çalıştırıp `dist/` üret.
- `npm run test:e2e`: build sonrası tarayıcı akışlarını kontrol et.
- `npm run data:build`: Python kaynaklarından soru verilerini yeniden üret. Yalnızca veri güncellemesi isteniyorsa çalıştır.
- `npm run db:sync`: Yerel soru ve kavram verilerini Supabase veritabanı ile senkronize et.

## Değişiklik sınırları
- Bir özellik `src/features/<özellik>/` altında yaşar. Saf ortak fonksiyonlar `src/shared/`, veri yükleme ve sözleşmeler `src/data/` içindedir.
- Mevcut modül JavaScript olabilir. Yeni veri/iş mantığını strict TypeScript ile yaz. Dokunulan JS modülünü TypeScript'e taşımak, ancak görev kapsamına uyuyorsa uygundur. `any`, `@ts-ignore` veya denetimleri kapatarak hataları gizleme.
- Kaynak JS/TS/CSS dosyası en fazla 300 satır. Satırları sıkıştırarak sınırı aşma; sorumluluklarına göre böl. Üretilen JSON bu sınırın dışındadır.
- Döngüsel import ekleme. `shared` katmanı `features` veya `app` katmanına bağımlı olamaz.
- Paylaşılan state yalnızca `src/app/state.ts` içinde tanımlanır. Geçici, özelliğe özel durum ilgili modülde kalır. Yeni global değişken ekleme.
- `src/app/events.js` mevcut inline HTML olayları için uyumluluk sınırıdır. Uygun işlemlerde mevcut `data-action` kaydını, elemana özel geçici etkileşimlerde `addEventListener` kullan. Yeni inline olay veya aynı işlem için ikinci mekanizma ekleme. Eski işleyici adı değişirse ilgili kaydı güncelle.
- Soru kartı içindeki alt elemanlara tekil HTML `id` (`bq_`, `stem_`, `opt_`, `banner_`, `qnum_`, `btn*_`, `formulaBanner_`) verme ve `document.getElementById` ile erişme; kitapçık ve Akıllı Tahta aynı anda aynı soruyu çizebildiğinden `src/features/booklet/card-query.ts` veya `[data-qid]` / `[data-role]` / `[data-action]` kapsamlaması kullan.
- `index.html` uygulama kabuğudur. Buraya script/style blokları veya veri gömme.
- `scripts/core/build_webapp.py` yalnızca `data/subjects/` ve `src/data/generated/` üretir; arayüz kaynaklarını üretmez.
- Üretilen veriyi elle düzeltmek yerine veri üretim kaynağını bul. Kullanıcının mevcut JSON değişikliklerini koru.
- Soru metinlerini HTML'e koyarken `escapeHtml` kullan. Röntgen HTML'i mevcut üretim zincirinden gelir; dış kaynaklı HTML için bu güveni varsayma.
- `aol_*` localStorage anahtarlarını ve soru kimliklerini değiştirirken eski kullanıcı verisine geçiş planı yap.

## Tamamlama
- Hatanın nedenini araştır, mümkünse yeniden üret ve regresyon testi ekle. Testi geçirmek için kontrolü zayıflatma.
- Arayüz değişikliklerini mobil ve masaüstünde mevcut ekranla görsel olarak karşılaştır. Etkilenen tahta ve baskı görünümünü de kontrol et.
- İş mantığı/veri sınırı değişirse ilgili anlamlı testi ekle veya güncelle.
- `npm run build` çalıştır. Arayüz/olay/veri yükleme değişirse `npm run test:e2e` de çalıştır.
- Giriş noktası veya mimari sınır değişirse aynı çalışmada haritayı güncelle. Küçük değişikliklerde gereksiz belge üretme.
- Kontrol çalışamıyorsa bunu sonuçta açıkça belirt; çalışmış gibi yazma.
- Yayın çıktısı `dist/` klasörüdür. Kullanıcı yayın istemedikçe deploy etme.
