# Oturum denetimi

## İdare ve öğretmen

Oda → Katılımcılar ekranında Tümü, Ayrıldı, Sinyal yok, Arka planda, Uyarı ve Aktif filtreleri bulunur. Uyarı diğer gruplarla kesişebilir. Aktif, uygulamanın görünür olduğunu ve son bağlantı sinyalini ifade eder. Öğrencinin ekrana baktığını kanıtlamaz.

| Durum | Uygulamanın davranışı | Denetim |
| --- | --- | --- |
| Üyelik veya hesap değişir | Sunucunun oda rolü ve kurum yetkisi birlikte kontrol edilir. Oturum kapatılınca önceki sınıf seçimi temizlenir. | classroom-session, classroom-access |
| İkinci sekme açılır | Desteklenen tarayıcılarda sekme kilidi bağlantının devralınmasını önler. | classroom |
| Bağlantı kesilir | Sinyal kaybı ayrı gösterilir. Tek başına çıkış hakkını tüketmez. | exit-report |
| Uygulama arka plana geçer | Görünürlük ayrıca izlenir. Üç saniyenin altındaki tamamlanmış aralar raporda elenir. | classroom, exit-report |
| Öğrenci ayrılır, geri gelir | LEAVE ve JOIN üyelik olaylarıdır. Yönetici çıkarma işlemi de LEAVE üretir. Öğrencinin niyeti bu kayıttan çıkarılamaz. | classroom-access |
| Birden fazla oda seçilir | Liste hatası gösterilir. Eski isteğin sonucu yeni seçimin üstüne yazılmaz. Bildirim sayısı, en az bir cihaza gönderim yapılan oda sayısıdır. | multi-room-control |
| Çıkarma, cevap sıfırlama veya yetki verme | Sunucu hedef odayı denetler. Çıkarma, tekrar katılmayı kalıcı olarak engellemez. | 20261217223000_scope_room_kick.sql ve multi-room-control |
| Sürüm değişir | Aktif sınıf varken güncelleme ertelenir. | update-version |

Duyuru ve sınıf kapatma için mevcut veritabanı kurucuyu kontrol eder. Yardımcı yönetici yetkisi bu işlemleri otomatik olarak kapsamaz. İzinler, teneffüs ve rapor ayarları cihazlar arasında ortak bir idare kaydı olarak değerlendirilmemelidir. Akış temizliği ve rapor süresini sıfırlama farklı işlemlerdir. Tarayıcı kapalıyken cihazın ne yaptığı bilinemez.

## Anlatıcı

Soru araçları → Anlatıcı. Giriş yapılmışsa istemci yalnızca soru numarasını ve kullanıcı oturumunu kendi sunucusuna gönderir. Sunucu hesabı doğrular, açık odadaki öğrenci için üretimi engeller ve soruyu kullanıcının okuma izinleriyle alır. Gemini'ye soru, seçenekler, cevap anahtarı ve varsa kaynak gerekçe gider. Ad, öğrenci cevabı ve oturum bilgisi gönderilmez.

Cloudflare Pages Functions ortamında GEMINI_API_KEY ve SUPABASE_SERVICE_ROLE_KEY gizli değişken olarak, SUPABASE_URL veya VITE_SUPABASE_URL adres olarak tanımlanır. Yerelde Vite aynı işlevi kullanır. Sağlayıcı kotası ayrıca sınırlandırılmalıdır. Süre ve önbellek kontrolleri tek sunucu örneği için geçerlidir.

Model yanıtı anahtarla uyuşmazsa, soru şekilliyse, varyantsa veya hizmet kullanılamazsa kaynak okumasına geçilir. Bu modda yeni gerekçe üretilmez. Ses, cihazın Türkçe konuşma motorundan gelir. Cihazda ses olmasa da adımlar okunabilir. Anlatıcıdaki işaret öğrenci cevabı olarak kaydedilmez. Model açıklaması öğretmen değerlendirmesinin yerini tutmaz.
