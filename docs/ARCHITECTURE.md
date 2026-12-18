# Mimari ve özellik haritası

Bu harita, kod tabanındaki özelliklerin tek başvuru noktasıdır.

Bu proje Vite, ES modülleri ve kademeli TypeScript kullanır. React yoktur. Mevcut DOM tabanlı arayüz korunmuştur. TypeScript bugün soru sözleşmesini, paylaşılan durumu ve arama yardımcılarını denetler; bütün JavaScript arayüzünü henüz tip denetiminden geçirmez. JS kaynakları ESLint ile denetlenir.

## Nerede değişiklik yapacağım?

| İstek | Başlangıç dosyası |
|---|---|
| Başlangıç akışı | `src/app/bootstrap.js` |
| Karşılama portalı ve giriş akışları | `src/features/welcome/init.ts`, `welcome-view.ts` & `src/styles/welcome.css`, `src/styles/welcome-auth.css` |
| Oturum & kimlik köprüsü (Jenga sınırı) | `src/app/auth-bridge.ts` |
| `data-action` kaydı ve olay delegasyonu | `src/app/actions.ts`, `src/app/events.js` & ilgili özelliğin giriş modülü |
| Çalışma ekranı alt gezinme çubuğu | `index.html` & `src/styles/bottom-nav.css`; eylemler ilgili `welcome`, `subjects`, `booklet`, `classroom` ve `appearance` modüllerinde |
| Paylaşılan durum, tipler ve olay omurgası | `src/app/state.ts`, `src/app/store/`, `state-types.ts` & `state-events.ts` |
| Kalıcı depolamanın merkezi kapısı | `src/app/storage.ts`; anahtar sözlüğü: `src/shared/storage-keys.ts` |
| Soru veri biçimi/doğrulama | `src/data/question.ts` |
| Dijital ders kitabı & dönemsel ıstılah şeması | `src/data/textbook.ts` |
| PDF ders kitabını Markdown/JSON'a çevirme | `scripts/core/pdf_to_book.py` & `scripts/core/evren_client.py` |
| EVREN (SSYZ) GPU & AI Entegrasyon Rehberi | `docs/EVREN_ENTEGRASYON_REHBERI.md` |
| EVREN İstemcisi | `scripts/core/evren_client.py` |
| LGS kaynak toplama, özel referans OCR'ı ve özgün soru havuzu üretimi | `scripts/lgs/collect_sources.py`, `ocr_sources.py`, `prepare_references.py`, `generate_pool.py`, `generate_all.py` & `data/lgs/` |
| MEB Kitap İndirme & Dönem Markdown Dilimleme | `scripts/core/download_all_courses.py` & `scripts/core/organize_course_folders.py` |
| Hassas Kavram & Formül Katalogları | `scripts/core/build_all_subjects_concept_catalogs.py` & `data/concepts/` |
| JSON yükleme & Supabase Hibrit Fallback | `src/data/questions.js` & `src/data/supabase-client.ts` |
| Misafir/hesap çalışma sahipliği ve yerel veri ayrımı | `src/features/welcome/study-session.ts`, `src/app/state.ts`, `src/app/storage.ts`; sözleşme: [GUEST_SESSION.md](GUEST_SESSION.md) |
| Supabase Auth, Oturum & Bulut İlerleme Eşitleme | `src/data/supabase-auth.ts`, `src/features/welcome/auth-modal.ts`, `auth-submit.ts`, `cloud-sync.ts` |
| Supabase DDL Şeması & Toplu Aktarım | `supabase/schema.sql` & `scripts/core/sync_to_supabase.py` |
| Ders adları/kodları | `src/data/subjects.js` |
| Arama ekranı | `src/features/search/search.js` |
| Türkçe arama eşleştirmesi | `src/shared/search.ts` |
| Ders/kademe seçimi | `src/features/subjects/selection.js`, `selection-model.ts` & `source-toggle.ts` |
| Ortak konu anahtarı | `src/shared/topic.ts` |
| Kök branş normalleştirme | `src/shared/subject-base.ts` |
| Kütüphane katalogları & soru yardımcıları | `src/features/library/init.ts`, `library-model.ts`, `library-actions.ts`, `library-drawer.ts`, `question-aids.ts`, `question-aids-match.ts` & `src/data/library-catalog.ts`, `library-manifest.ts` |
| Kayıtlı cevap doğrulama | `src/shared/saved-choices.ts` |
| Konu gruplama/kesişim | `src/features/subjects/topic-model.js` |
| Konu listesi | `src/features/subjects/topics.js` |
| Kitapçığa hangi sorular girecek? | `src/features/booklet/selection.js` |
| Kurum yanlış sıralaması ve doğru/yanlış çubuğu | `src/features/booklet/multi-filter.ts`, `card-stat-badge.ts`, `src/shared/question-filter.ts`, `src/features/welcome/cloud-sync.ts`, `src/data/institution-stats.ts` |
| Soru kartı, şıklar, sayfalama ve eklenti kancaları | `src/features/booklet/render.js`, `pagination.ts`, `question-card.ts`, `card-query.ts` & `card-hooks.ts` |
| Şık eleme | `src/features/annotations/eliminate-choice.ts` |
| Soru Özellik Çubuğu & Şık Eleme | `src/features/booklet/features-bar.ts` |
| Tek tıkla cevaplama ve tıklama hızı sınırı | `src/features/answers/marking.ts`, `rate-limit.ts` |
| Cevap ve ipucu gösterme | `src/features/answers/marking.ts` |
| Cevapların yerel kaydı, yükleme ve hata uyarısı | `src/app/store/library.ts`, `src/features/answers/storage.ts`, `init.ts` |
| Seri ve kombo bildirimleri | `src/features/gamification/combo-toast.ts` & `src/shared/combo.ts` |
| Kelime balonu | `src/features/english/vocabulary.js` |
| Kelime meali (satır arası çeviri) | `src/features/english/interlinear.ts` |
| Çeviri/röntgen/tuzak açıklaması | `src/features/english/translations.js` |
| Tema, vurgu rengi, sütun/zoom | `src/features/appearance/` |
| Yazdırma/PDF | `src/features/print/print.ts` |
| Açılış kurtarma | `startup-recovery.js` modül yükleme hatasında bir kez yeni URL dener, sonra elle deneme sunar. |
| Ortak oda raporu | `src/features/classroom/room-monitor.ts`, `monitor-sync.ts`, `src/features/youtube/playback.ts`, `supabase/migrations/20261218170000_room_monitor.sql` ile ders ayarları, hızlı seçim ve video durumu paylaşılır. |
| Katılımcı durumu ve yönetim yetkileri | `src/features/classroom/attendance.ts`, `teacher-view.ts`, `exit-report.ts`, `functions/lib/classroom-access.ts` ve [oturum denetimi](SESSION_REVIEW.md) |
| Sesli soru anlatımı | `src/features/narrator/player.ts`, `lesson.ts`, `diagram.ts`, `src/styles/narrator.css`, `functions/api/narrate.ts` |
| Sınıf oturumu, öğretmen odağı & görünürlük takibi | `src/features/classroom/room-service.ts`, `room-ui.ts`, `room-ui-actions.ts`, `focus-tracker.ts`, `teacher-view.ts`; soru verisi `src/data/questions.js`, RPC istemcisi `src/data/classroom.ts`, şema `supabase/migrations/` |
| Tuval/tahta görünümü, sınıf sorusu sunumu & etkileşimleri | `src/features/board/board-mode.ts`, `board-view.ts` & ekran kalemi `screen-pen*.ts`; sınıf eklentisi `classroom:present-question` olayıyla bağlanır |
| UI etkileşim analitiği, hata takibi, modal kabuğu & puan | `src/app/ui-analytics.ts`, `src/app/error-tracking.ts`, `src/app/modal-shell.ts`, `src/app/points.ts`, `src/app/screen-guard.ts`, `src/app/institutional-notice.ts` |
| QR giriş, kurum/medrese, profil ve online oda akışları | `src/features/welcome/qr-login.ts`, `qr-auto-signup.ts`, `org-teacher-login.ts`, `organization-*.ts`, `online-room-*.ts`, `profile-screen*.ts`, `arena-report.ts` |
| YouTube eğitim akışı | `src/features/youtube/init.ts`, `youtube-controller.ts`, `youtube-store.ts`, `youtube-view.ts`, `youtube-floating.ts` |
| Kitapçık filtreleri, devam etme ve görünüm modu | `src/features/booklet/filter.ts`, `multi-filter.ts`, `resume.ts`, `view-mode.ts` |
| Çoklu oda, realtime varlık, push bildirimi & sekme kilidi | `src/features/classroom/multi-room-*.ts`, `org-auto-join.ts`, `room-presence-realtime.ts`, `room-pulse.ts`, `push-notifications.ts`, `tab-lock.ts` |
| Ortak ikonlar, rütbe & kurumsal haklar | `src/shared/icons.ts`, `src/shared/entitlements.ts`, `src/features/gamification/sky-rank-popover.ts` |
| CSS | `src/styles/` altında ilgili özellik dosyası; büyük stil girişleri sıralı `@import` ile bileşen parçalarını yükler |

## Çalışma akışı

`index.html → src/main.js → olay bağlantıları → startApp()`.
Başlangıçta `welcome/study-session.ts` çalışma sahibini belirleyip cevapları, kayıtlı soruları, rövanşı ve seriyi yükler. `app/bootstrap.js` isteğe bağlı özelliklerin başlatma hatalarını ayrı ayrı kaydeder. Sınıf başlatılamazsa bireysel çalışma açılabilir. Ana ekrandaki Tüm Sorular kısayolu `bottom-nav-questions` eylemiyle kayıtlı çalışmayı açar. `src/data/questions.js` yalnızca doğrulanmış soruları döndürür; çağıran uygulama/özellik modülü bunları `store.appendQuestions` ile state'e ekler. Diğer ders verileri ihtiyaç oldukça yüklenir. Tekrarlanan eşzamanlı yüklemeler aynı promise'i kullanır.

Çekirdek özellikler (`answers`, `booklet`, `subjects`, `appearance`) silinebilir eklentileri doğrudan import etmez. Cevap yan etkileri `app/state-events.ts` olaylarıyla, soru kartı uzantıları `booklet/card-hooks.ts` kancalarıyla bağlanır; eklentiler kayıtlarını `app/bootstrap.js` içindeki kendi `init*` fonksiyonlarında yapar. Ortak değişkenlerin tek kaynağı `app/state.ts` dosyasıdır. Kalıcılık işlemleri yalnızca `app/storage.ts` üzerinden yürür; `shared` saf yardımcıları uygulamayı başlatmaz ve DOM'a bağlı değildir.

`app/study-context.ts`, kullanıcı eyleminden veya gecikmiş sonuçtan önce çalışma sahibini olay yoluyla uzlaştırır; işlem nesli değişmişse eski eylemi reddeder. İlerleme eşitleme isteği de olay üzerinden karşılama özelliğine iletilir; cevap çekirdeği bu özelliği import etmez.

Python akışı:

`data/raw_pipeline/ + Python veri modülleri → scripts/core/build_webapp.py → data/subjects + src/data/generated`.

Arayüz kodu Python içinde tutulmaz. Veri güncellemesi HTML/CSS/JS dosyalarını yeniden yazmaz. `data/` yolu korunmuştur; Vite build çalışma anında gereken verileri ve varlıkları `dist/` içine kopyalar.

## Bir değişikliği AI ile yaptırmak

Örnek istek:

> Arama sonuçlarına ders adına göre sıralama ekle. Önce AGENTS.md ve mimari haritasını oku. Arama modülünü ve gerekiyorsa saf arama yardımcılarını değiştir. Mevcut Türkçe eşleştirmeyi koru. İlgili testi güncelle, build ve tarayıcı kontrollerini çalıştır.

Önce davranışı ve kabul ölçütünü tarif et: örneğin “sayfa yenilenince işaretlenen cevap korunmalı”. Her değişiklikte bütün uygulamayı yeniden yazdırmak yerine ilgili özellik üzerinde çalış. Dosya sınırı otomatik denetlenir; sınırı aşınca anlamlı bir alt sorumluluğu ayrı modüle taşı.

## Kontrollerin kapsamı

- ESLint: JavaScript'teki tanımsız/değersiz değişkenler ve temel hatalar.
- TypeScript strict: `.ts` dosyalarındaki veri sözleşmeleri; mevcut `.js` dosyalarının tamamı için garanti değildir.
- Mimari kontrol: import, yeniden dışa aktarma ve sabit yollu dinamik importlarda eksik veya döngüsel bağımlılık, katman/Jenga izolasyonu ihlali, `localStorage` ve `sessionStorage` için merkezi kapı, 300 satır sınırı ve HTML'ye gömülü JS/CSS. Satır sınırı `src/`, `functions/`, `edge/`, testler, bakım betikleri ve kök yapılandırma kaynakları için geçerlidir.
- Şablonlarda yeni inline olaylar denetimi durdurur. İç içe ternary, dört katmanlı koşul ve açıklamasız boş catch inceleme uyarısı üretir.
- `tests/document-links.test.ts` özellik haritasındaki dosya yollarını ve proje kurallarıyla skill girişlerindeki yerel Markdown bağlantılarını denetler. Tabloda kısaltılmış adlar aynı satırdaki son açık yolun klasörüne göre çözülür.
- Veri testleri: tüm ders JSON'larının yapısı, benzersiz soru kimlikleri, manifest sayıları, hatalı verinin reddi ve Türkçe arama.
- Tarayıcı testleri: gerçek üretim çıktısında ders/arama, cevap kaydı ve kilidi, İngilizce araçları, görünüm ve mobil açılış.

## Mevcut sınırlar

Özellikler `data-action` işleyicilerini kendi `init` fonksiyonlarında `app/actions.ts` ile kaydeder. `app/events.js` click/change olaylarını tek noktadan bu kayıtlara yönlendirir; eklenti import etmez. `change` kontrolleri `data-action-event="change"`, yalnızca arka plana tıklamayla kapanan katmanlar `data-action-self="true"` kullanır. Eski dinamik şablonlarda inline `onclick` gibi olaylar bulunur. Bunların çekirdek isimleri `registerLegacyHandlers()` içinde, eklenti isimleri ilgili eklentinin `init` modülünde `window` üzerine bağlanır. Yeni olayların seçim kuralı [AGENTS.md](../AGENTS.md) içinde.

Kitapçık render fonksiyonu halen HTML şablonu üretir. Yeni bir kart türü veya daha karmaşık bölüm eklenirse ayrı renderer'a çıkar.

Bu düzen AI değişikliklerini kontrol edilebilir hale getirir; otomatik kontroller her olası davranış hatasını tespit etmez. Özellikle fiziksel yazdırma ayrıca kullanıcı cihazında kontrol gerektirir.

## Yayın ve tarayıcı önbelleği

`npm run dev`, HTML girişindeki üretim işaretçilerini `src/main.js` ve `src/styles/index.css` kaynaklarına yönlendirir. Böylece geliştirme önizlemesi eski `dist/assets/app.js` veya `styles.css` dosyalarına bağlı kalmaz. `npm run preview` ise üretilen `dist/` çıktısını sunar.

Üretim HTML dosyaları, Vite'ın o derlemede ürettiği içerik özetli JavaScript ve CSS dosyalarına işaret eder. `emptyOutDir: false`, aynı `dist/` üzerinde ardışık derlemelerde eski varlıkları korur; yayın öncesinde `dist/` temizlenmemeli ve farklı bir makineden yayınlanacaksa önce önceki yayın çıktısındaki `assets/` dosyaları taşınmalıdır. Aksi halde eski sekmelerin sonradan istediği parçalar sunucuda bulunmayabilir. `sw.js` bildirim işlevini korur; güncelleme sırasında açık sayfayı yenilemez.

Her derlemenin benzersiz sürümü `version.json` ve istemciye yazılır. `src/app/update.ts`, dosyayı önbelleği atlayarak başlangıçta, görünürlüğe dönüşte ve açıkken beş dakikada bir kontrol eder. Oda dışında başlangıçta veya sayfaya dönüşte yeni sürüme geçer; kullanım sırasında güncelleme düğmesi gösterir. Bağlanılan veya aktif sınıfta otomatik yenileme yapılmaz, düğme oturum bitince etkinleşir. Eski HTML yanıtında sonsuz yenileme engellenir. Bu davranış yalnızca onu içeren sürümü en az bir kez açmış istemcilerde çalışır.

`npm run deploy:surge` yayından önce canlı `release-assets.json` kaydındaki bütün eski varlıkların yerel `dist/assets/` içinde aynı içerikle bulunduğunu doğrular; eksiklik, bozuk kayıt veya bağlantı hatasında yayını durdurur. Manifesti olmayan ilk eski yayında, eksiksiz eski yayın çıktısı `CENKS_PREVIOUS_DIST` ile belirtilir; HTML'in canlı sürümle eşleşmesi ve eski varlıkların yeni çıktıda bulunması zorunludur. Bu kaynak, daha eski açık sekmeler için de korunması gereken tüm önceki `assets/` dosyalarını içermelidir.
