"""Independent template generation and review via EVREN."""
import json
import time

GENERATOR = 'glm-5.3'
REVIEWER = 'qwen3.8-flash-next'
MODELS = (GENERATOR, REVIEWER, 'deepseek-v4.1-flash')


def extract_json(content):
    """Find a complete JSON object even when the model wraps it in prose."""
    if not isinstance(content, str) or not content.strip():
        raise ValueError('Model yanıtı boş')
    decoder = json.JSONDecoder()
    for index, char in enumerate(content):
        if char == '{':
            try:
                result, _ = decoder.raw_decode(content, index)
            except json.JSONDecodeError:
                continue
            if isinstance(result, dict):
                return result
    raise ValueError('Model yanıtında geçerli JSON nesnesi yok')


def request_json(client, model, prompt, exclude=None, return_model=False):
    models = [candidate for candidate in (model, *MODELS)
              if candidate != exclude]
    models = list(dict.fromkeys(models))
    if not models:
        raise ValueError('Kullanılabilir model yok')
    for attempt, current in enumerate(models):
        try:
            content, _ = client.chat_completion([{'role': 'user', 'content': prompt}],
                                                model=current,
                                                temperature=0.1,
                                                max_tokens=2048,
                                                thinking=False,
                                                response_format={'type': 'json_object'})
            result = extract_json(content)
            return (result, current) if return_model else result
        except Exception:
            if attempt == len(models) - 1:
                raise
            time.sleep(1)
    raise RuntimeError('EVREN tekrar denemeleri tükendi')


def generate(client, question):
    prompt = '''Bu çıkmış soru için yalnız JSON döndür. Şablonlanamıyorsa {"atla":"neden"} döndür.
Alanlar: sablon_metin, temali_metin, tema, parametre_araliklari, orijinal_parametreler,
cozum_python, cevap_bicimi (tam_sayi, kesir, kume veya bool), siklar_kurali (en az 3 ifade), kisitlar.
Parametre tanımı: tam sayı için [alt, üst] veya {"tip":"int","aralik":[alt,üst]};
koleksiyon için {"tip":"int_list" veya "int_set","aralik":[alt,üst],"boyut":[en az,en çok]}.
Orijinal koleksiyon parametrelerini JSON sayı dizisi olarak ver. Metinlerde {isim} yer tutucuları kullan.
sablon_metin özgün akademik dille, temali_metin aynı matematiksel/fiziksel işlemi genel bir spor veya oyun senaryosuna (ör. koşu, basketbol, yarış, turnuva, satranç) uyarlayarak yazılır; marka adı kullanma. Özgün sorunun konusu ne olursa olsun temali_metin'de mutlaka bir spor veya oyun senaryosuna uyarla; bu nedenle soruyu asla atlama.
temali_metin fiziksel ve matematiksel birimlerin ve oranların yönünü cozum_python ile tam korumalıdır: V // I için hız teması metre/dakika sormalı, dakika/metre sormamalıdır. Pozitif miktarları sayan sorularda sıfır kullanmadan pozitif, gerçekçi çeldiriciler üret. {parametre} yer tutucularının hemen ardından sabit Türkçe ek yazma; "değeri {x} olan" gibi eksiz ifadeleri tercih et.
İfadeler sadece Python ifade sözdizimidir: + - * / // % **, | & - ^, karşılaştırma, in,
koşullu ifade, sınırlı liste/küme/üreteç kapsamaları. İzinli çıplak fonksiyon adları:
set, frozenset, len, sorted, range, min, max, sum, comb, factorial, gcd, lcm.
cozum_python ve her kural tek satır saf ifade olmalı: örnek "a+b"; return, atama,
içe aktarma, özellik erişimi, indisleme ve başka fonksiyon kullanma.
cozum_python, siklar_kurali ve kisitlar içinde { } süslü parantez ve # yorum KULLANMA; doğrudan çıplak değişken adları yaz (örnek: "b**2 + b*(a**d)", "c == a**2"). Kısıt yoksa "kisitlar": [] döndür. Kök/trigonometri/sembolik seçenek gerekiyorsa {"atla":"neden"} döndür.
Örnek (uydurma): A ve B kümelerinin ortak eleman sayısı için metin "A={A}, B={B}; ortak eleman sayısı?",
parametreler {"A":{"tip":"int_set","aralik":[1,10],"boyut":[2,4]},
"B":{"tip":"int_set","aralik":[1,10],"boyut":[2,4]}}, çözüm "len(A & B)";
çeldiriciler örneğin "len(A | B)", "len(A)+len(B)", "len(A-B)" olabilir.
Özgün parametreler ve çözüm doğru şıkkı tam karşılamalı; tüm izinli değerlerde kısıtlar geçerli olmalı.
Soru: ''' + json.dumps(question, ensure_ascii=False)
    return request_json(client, GENERATOR, prompt, return_model=True)


def review(client, question, template, used_model):
    prompt = ('Bağımsız matematik denetçisi olarak özgün soru, iki şablon ve çözüm ifadesinin '
              'tüm izinli parametrelerde aynı anlamı taşıdığını, özgün değerlerin doğru cevabı '
              'verdiğini ve çeldiricilerin anlamlı olduğunu incele. Özgün sorunun çeldiricileriyle birebir aynı olması gerekmez; çeldiricilerin doğru cevaptan farklı ve makul olması yeterlidir. Emin değilsen reddet. '
              'temali_metin, cozum_python ifadesine göre fiziksel veya matematiksel birimleri ya da oranları ters çeviriyorsa veya sayma sorularında anlamsız ya da sıfır çeldiriciler üretiyorsa mutlaka REDDET. '
              'Yalnız {"onay": true veya false, "neden": "..."} JSON döndür.\n' +
              json.dumps({'soru': question, 'sablon': template}, ensure_ascii=False))
    result = request_json(client, REVIEWER, prompt, exclude=used_model)
    return result.get('onay') is True, str(result.get('neden', ''))
