"""Validate, sample and display typed template parameters and answers."""
import re
from fractions import Fraction


def normalize_parameters(ranges, original):
    """Normalize unambiguous JSON variants before strict validation."""
    if not isinstance(ranges, dict) or not isinstance(original, dict):
        raise ValueError('Parametreler geçersiz')
    normalized = {}
    for name, spec in ranges.items():
        if isinstance(spec, dict):
            spec = spec.copy()
            for low, high in (('min', 'max'), ('baslangic', 'bitis')):
                if low in spec and high in spec and 'aralik' not in spec:
                    spec['aralik'] = [spec.pop(low), spec.pop(high)]
            if 'tip' not in spec and 'aralik' in spec:
                spec['tip'] = 'int'
        normalized[name] = spec
    values = {name: int(value) if isinstance(value, str) and re.fullmatch(r'[+-]?[0-9]{1,5}', value) else value
              for name, value in original.items()}
    return normalized, values


def specification(name, spec, original):
    if not re.fullmatch(r'[A-Za-z][A-Za-z0-9_]{0,15}', name):
        raise ValueError('Parametre adı geçersiz')
    if isinstance(spec, list):
        kind, bounds, size = 'int', spec, None
    elif isinstance(spec, dict) and set(spec) <= {'tip', 'aralik', 'boyut'}:
        kind, bounds, size = spec.get('tip'), spec.get('aralik'), spec.get('boyut')
    else:
        raise ValueError('Parametre tanımı geçersiz')
    if kind not in ('int', 'int_list', 'int_set') or not isinstance(bounds, list) or len(bounds) != 2:
        raise ValueError('Parametre türü veya aralığı geçersiz')
    if any(type(x) is not int for x in bounds) or not -1000 <= bounds[0] <= bounds[1] <= 1000 or bounds[1] - bounds[0] > 500:
        raise ValueError('Parametre aralığı sınır dışında')
    if kind == 'int':
        if size is not None or type(original) is not int or not bounds[0] <= original <= bounds[1]:
            raise ValueError('Orijinal parametre geçersiz')
    else:
        if not isinstance(size, list) or len(size) != 2 or any(type(x) is not int for x in size):
            raise ValueError('Boyut geçersiz')
        if not 0 <= size[0] <= size[1] <= min(20, bounds[1] - bounds[0] + 1):
            raise ValueError('Boyut sınırı')
        if not isinstance(original, list) or not size[0] <= len(original) <= size[1] or any(type(x) is not int or not bounds[0] <= x <= bounds[1] for x in original):
            raise ValueError('Orijinal koleksiyon geçersiz')
        if kind == 'int_set' and len(set(original)) != len(original):
            raise ValueError('Küme elemanları tekrarlı')
    return kind, bounds, size


def original_params(ranges, original):
    result = {}
    for name, spec in ranges.items():
        kind, _, _ = specification(name, spec, original[name])
        result[name] = set(original[name]) if kind == 'int_set' else original[name]
    return result


def sample(spec, original, name, rng):
    kind, bounds, size = specification(name, spec, original)
    if kind == 'int':
        return rng.randint(*bounds)
    values = rng.sample(range(bounds[0], bounds[1] + 1), rng.randint(*size))
    return set(values) if kind == 'int_set' else values


def display(value):
    if type(value) is bool:
        return 'Doğru' if value else 'Yanlış'
    if isinstance(value, (set, frozenset)):
        return '{' + ', '.join(map(str, sorted(value))) + '}'
    if isinstance(value, list):
        return '[' + ', '.join(map(str, value)) + ']'
    if isinstance(value, (int, Fraction)):
        return str(value)
    raise ValueError('Cevap türü geçersiz')
