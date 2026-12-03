import json
import signal
import unittest
from fractions import Fraction
from pathlib import Path
from unittest.mock import patch

from .engine import expand, validate
from .model import generate, review
from .parameters import display
from .safe_math import calculate

ROOT = Path(__file__).resolve().parents[3]
TEMPLATE = {
    'sablon_metin': 'A = {A} ve B = {B}. A ∩ B kaç elemanlıdır?',
    'temali_metin': 'Takımın A bölgesi {A}, B bölgesi {B}. Ortak bölge kaç elemanlıdır?',
    'tema': 'strateji',
    'parametre_araliklari': {
        'A': {'tip': 'int_set', 'aralik': [1, 12], 'boyut': [5, 5]},
        'B': {'tip': 'int_set', 'aralik': [1, 12], 'boyut': [5, 5]},
    },
    'orijinal_parametreler': {'A': [1, 2, 3, 4, 5], 'B': [2, 3, 4, 5, 6]},
    'cozum_python': 'len(A & B)', 'cevap_bicimi': 'tam_sayi',
    'siklar_kurali': ['len(A | B)', 'len(A)+len(B)', 'len(A)', 'len(A-B)', 'len(B-A)', 'len(A)+len(B)-len(A & B)+1'],
    'kisitlar': [],
}


class FakeClient:
    def __init__(self):
        self.models = []

    def chat_completion(self, messages, model, **kwargs):
        self.models.append(model)
        return json.dumps(TEMPLATE if len(self.models) == 1 else {'onay': True}), {}


class SetsTest(unittest.TestCase):
    def test_real_question_and_fake_client(self):
        questions = json.loads((ROOT / 'data/subjects/AOO_MAT.json').read_text())
        question = next(q for q in questions if q['id'] == 81436)
        client = FakeClient()
        template, used_model = generate(client, question)
        validate(template, question)
        self.assertTrue(review(client, question, template, used_model)[0])
        self.assertNotEqual(*client.models)
        rows = expand(template, question, 'AOO_MAT', 100)
        self.assertEqual(len(rows), 100)
        self.assertEqual(len({row['soru'] for row in rows}), 100)
        self.assertTrue(all(row['parent_question_id'] == 81436 for row in rows))

    def test_operations(self):
        cases = {'len({1,2,3} & {2,3,4})': 2, 'sum(x for x in range(8) if x%2 == 0)': 12,
                 'set([x for x in range(5) if x in {1,3}])': {1, 3},
                 'comb(5,2)+factorial(3)+gcd(6,9)+lcm(2,3)': 25,
                 '7/3': Fraction(7, 3), '1 if 2 in {1,2} else 0': 1,
                 'len(frozenset({1,2}) ^ {2,3})': 2, 'max(sorted({2,3}))': 3}
        for expression, expected in cases.items():
            with self.subTest(expression=expression):
                self.assertEqual(calculate(expression, {}), expected)
        self.assertEqual(display({3, 1, 2}), '{1, 2, 3}')
        self.assertEqual(display(Fraction(7, 3)), '7/3')

    def test_rejections_and_timeout(self):
        for expression in ('__import__("os")', 'math.comb(3,2)', 'open(1)', 'import os',
                           'set(range(100000))', '{x for x in range(1000) for y in range(1000)}'):
            with self.subTest(expression=expression), self.assertRaises((ValueError, SyntaxError)):
                calculate(expression, {})
        def interrupt(*args):
            signal.raise_signal(signal.SIGALRM)
        with patch('variants_pipeline.safe_math.checked', side_effect=interrupt):
            with self.assertRaises(TimeoutError):
                calculate('1', {})


if __name__ == '__main__':
    unittest.main()
