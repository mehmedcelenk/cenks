# LGS özgün soru havuzu

`sources.json` MEB/ÖDSGM kaynak sayfalarını kataloglar. Kaynak PDF'leri, OCR ve
referans metinleri yerel kalır; ürün havuzuna yalnız bağımsız üretilen sorular
girer. Kaynak soru metinleri yeniden yayımlanmak üzere kullanılmaz.

## Pipeline

```sh
python3 scripts/lgs/collect_sources.py
python3 scripts/lgs/ocr_sources.py
python3 scripts/lgs/prepare_references.py
python3 scripts/lgs/quota.py
python3 scripts/lgs/generate_all.py --target 1000 --batch 4 --provider evren
python3 scripts/lgs/audit_pool.py
```

Üretim `data/lgs/generated/<DERS>.jsonl` dosyalarına eklemeli ve kaldığı yerden
devam eder. Kota veya bağlantı kesilirse aynı komut yeniden çalıştırılır. Denetim;
ders başına hedefi, soru uzunluğu dağılımını, yakın tekrarları ve bozuk kayıtları
raporlar. Her kayıt otomatik kontrollerden sonra bile `needs_human_review` olarak
kalır; yayın öncesi editör onayı gerekir.

Hedef uzunluk karışımı yaklaşık %25 kısa, %50 orta, %25 uzun köktür. Üretim; MEB
kazanımlarını ve ölçme becerisini rehber alır, her soruya yeni bağlam ve akıl yürütme
kurar. Birebir/kelime düzeyinde yakın tekrarlar yerel benzerlik filtresinden, konu ve
senaryo benzerliği de EVREN editör incelemesinden geçer.
