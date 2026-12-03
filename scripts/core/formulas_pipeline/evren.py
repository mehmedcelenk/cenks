"""Seri EVREN çağrıları ve JSON yanıtları."""
import json
import re
import time

from requests.exceptions import RequestException

MODELS = ('qwen3.8-flash-next', 'gemma-4-31b', 'deepseek-v4.1-flash')


def rate_limited(exc):
    response = getattr(exc, 'response', None)
    return (getattr(response, 'status_code', None) == 429
            or any(marker in str(exc).lower() for marker in ('429', 'hız sınırı')))


def parse_json(text):
    try:
        return json.loads(text)
    except json.JSONDecodeError:
        # Preserve LaTeX \frac before repairing invalid JSON escapes.
        text = re.sub(r'\\(?:\\.|frac\b)',
                      lambda match: r'\\frac' if match.group() == r'\frac' else match.group(), text)
        text = re.sub(r'\\(?!["\\/bfnrtu])', r'\\\\', text)
        positions = [pos for pos in (text.find('{'), text.find('[')) if pos >= 0]
        return json.JSONDecoder().raw_decode(text[min(positions):] if positions else text.lstrip())[0]


def request(client, model, prompt):
    for attempt in range(5):
        try:
            content, _ = client.chat_completion(
                [{'role': 'user', 'content': prompt}], model=model, temperature=0.1,
                max_tokens=8192, thinking=False)
            text = content.strip()
            if text.startswith('```'):
                text = text.split('\n', 1)[1].rsplit('```', 1)[0]
            return parse_json(text)
        except (json.JSONDecodeError, RuntimeError, TimeoutError, RequestException) as exc:
            if isinstance(exc, RuntimeError) and not any(
                    marker in str(exc).lower() for marker in ('503', '429', 'hız sınırı')):
                raise
            if attempt == 4:
                raise
            time.sleep(min(60, 4 * 2 ** attempt))
