# LGS Özgün Soru Havuzu Pipeline'ı

MEB LGS kaynaklarından (çıkmış sorular ve örnek kitapçıklar) telif-temiz, çift-model doğrulamalı özgün soru havuzu üretir ve `anlatansorular` şemasına aktarır.

## Gereksinimler
`.env` dosyasında en az biri tanımlı olmalı (öncelik: `EVREN_API_KEY` → `NVIDIA_API_KEY`):
- `EVREN_API_KEY` (birincil)
- `NVIDIA_API_KEY` (otomatik fallback; isteğe bağlı `NVIDIA_MODEL`)

## Adım Adım Komutlar

1. **Resmî MEB PDF'lerini indir** (mevcutları atlar):
```bash
python3 -u scripts/lgs/fetch_sources.py
```

2. **PDF'leri ayrıştır** (`data/lgs/raw` boşsa otomatik `data/lgs/source_pdfs` kullanır):
```bash
python3 -u scripts/lgs/parse_pdfs.py
```

3. **50'şer soruluk pilot üretim** (6 ders × 50 = 300 soru):
```bash
python3 -u scripts/lgs/generate_pool.py --subject all --count 50 --provider auto --verify-provider auto --max-tokens 3000000 --resume
```

4. **Ders başı 1.000 soruya ölçekleme** (tek tek veya `all`):
```bash
python3 -u scripts/lgs/generate_pool.py --subject turkce --count 1000 --provider auto --verify-provider auto --max-tokens 5000000 --resume
```

5. **Şema doğrulama ve `data/subjects/` dışa aktarım**:
```bash
python3 -u scripts/lgs/validate_and_export.py --subject all --dry-run
python3 -u scripts/lgs/validate_and_export.py --subject all
```

6. **Proje doğrulama ve derleme**:
```bash
npm run check && npm run build
```
