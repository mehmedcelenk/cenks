"""Small EVREN/NVIDIA chat client with safe fallback and a per-run token budget."""
from __future__ import annotations

from dataclasses import dataclass
from datetime import datetime, timezone
import json
import math
import os
from pathlib import Path
import time
import uuid
from typing import Any

import requests

ROOT = Path(__file__).resolve().parents[2]
NVIDIA_URL = "https://integrate.api.nvidia.com/v1/chat/completions"
DEFAULT_NVIDIA_MODEL = "nvidia/nemotron-3.5-lightning-30b-a3b"


def load_project_env() -> None:
    """Load local keys without ever printing them; existing process env wins."""
    for filename in (".env.local", ".env"):
        path = ROOT / filename
        if not path.is_file():
            continue
        for line in path.read_text(encoding="utf-8").splitlines():
            key, separator, value = line.partition("=")
            if separator and key.strip() and not key.strip().startswith("#"):
                os.environ.setdefault(key.strip(), value.strip().strip("\"'"))


class TokenBudgetExceeded(RuntimeError):
    pass


@dataclass(frozen=True)
class Completion:
    content: str
    provider: str
    model: str
    usage: dict[str, int]


class LLMClient:
    """Provider order: auto=EVREN then NVIDIA; verification can exclude a provider."""

    def __init__(self, max_tokens: int = 8000, nvidia_model: str | None = None) -> None:
        load_project_env()
        self.max_tokens = max_tokens
        self.tokens_used = 0
        self.run_id = uuid.uuid4().hex[:12]
        self.nvidia_model = (nvidia_model or os.getenv("NVIDIA_MODEL") or DEFAULT_NVIDIA_MODEL).strip()
        self.evren_model = os.getenv("EVREN_MODEL", "glm-5.3").strip()
        self.evren_verify_model = os.getenv("EVREN_VERIFY_MODEL", "qwen3.8-flash-next").strip()
        self.evren_key = os.getenv("EVREN_API_KEY", "").strip()
        self.nvidia_key = os.getenv("NVIDIA_API_KEY", "").strip()
        self.evren_client: Any = None
        if self.evren_key:
            import sys
            sys.path.insert(0, str(ROOT))
            from scripts.core.evren_client import EvrenClient
            self.evren_client = EvrenClient(api_key=self.evren_key, timeout=60)
        self.log_path = ROOT / "data/lgs/logs/llm_usage.jsonl"

    @staticmethod
    def estimate_tokens(text: str) -> int:
        # Conservative estimate used only to reserve budget before making a request.
        return max(1, math.ceil(len(text) / 3))

    @property
    def remaining_tokens(self) -> int:
        return max(0, self.max_tokens - self.tokens_used)

    def reserve(self, *prompt_and_output_pairs: tuple[str, int]) -> None:
        estimate = sum(self.estimate_tokens(prompt) + output for prompt, output in prompt_and_output_pairs)
        if estimate > self.remaining_tokens:
            raise TokenBudgetExceeded(
                f"Token bütçesi yetersiz: tahmini {estimate}, kalan {self.remaining_tokens}. "
                "--max-tokens artırın veya --resume ile daha küçük bir ders çalıştırın."
            )

    def complete(
        self,
        prompt: str,
        *,
        provider: str = "auto",
        model: str | None = None,
        exclude_provider: str | None = None,
        max_output_tokens: int = 2048,
        temperature: float = 0.35,
    ) -> Completion:
        if provider not in {"auto", "evren", "nvidia"}:
            raise ValueError("provider auto|evren|nvidia olmalı")
        order = self._provider_order(provider, exclude_provider)
        prompt_estimate = self.estimate_tokens(prompt)
        if prompt_estimate + max_output_tokens > self.remaining_tokens:
            raise TokenBudgetExceeded(
                f"İstek token sınırına sığmıyor: tahmini giriş {prompt_estimate}, "
                f"çıkış üst limiti {max_output_tokens}, kalan {self.remaining_tokens}."
            )
        failures: list[str] = []
        for index, selected in enumerate(order):
            if not self._configured(selected):
                failures.append(f"{selected}: anahtar yok")
                continue
            selected_model = model or (
                self.evren_verify_model if selected == "evren" and exclude_provider == "evren"
                else self._default_model(selected)
            )
            try:
                content, usage, actual_model = self._request(
                    selected, selected_model, prompt, max_output_tokens, temperature
                )
                normalized = self._normalize_usage(usage, prompt, content)
                self.tokens_used += normalized["total_tokens"]
                self._log(selected, actual_model, normalized)
                if self.tokens_used > self.max_tokens:
                    raise TokenBudgetExceeded("Sağlayıcı kullanım raporu token bütçesini aştı; yeni istek yapılmadı.")
                return Completion(content, selected, actual_model, normalized)
            except TokenBudgetExceeded:
                raise
            except Exception as exc:
                # Never include exception text in logs: providers may echo request metadata.
                failures.append(f"{selected}: {type(exc).__name__}")
                self._log_failure(selected, selected_model, type(exc).__name__)
                if provider != "auto" or index == len(order) - 1:
                    continue
                time.sleep(min(0.5 * (2 ** index), 2.0))
        raise RuntimeError("LLM sağlayıcıları kullanılamadı (" + "; ".join(failures) + ")")

    def _provider_order(self, provider: str, exclude: str | None) -> list[str]:
        if provider != "auto":
            return [provider]
        first = "nvidia" if exclude == "evren" else "evren"
        second = "evren" if first == "nvidia" else "nvidia"
        return [first, second]

    def _configured(self, provider: str) -> bool:
        return bool(self.evren_key if provider == "evren" else self.nvidia_key)

    def _default_model(self, provider: str) -> str:
        if provider == "evren":
            return self.evren_model
        return self.nvidia_model

    def _request(self, provider: str, model: str, prompt: str, max_output: int,
                 temperature: float) -> tuple[str, dict[str, Any], str]:
        if provider == "evren":
            assert self.evren_client is not None
            candidates = list(dict.fromkeys([model, "deepseek-v4.1-flash", "gemma-4-31b", "qwen3.8-flash-next"]))
            last_err: Exception | None = None
            for cand in candidates:
                try:
                    content, usage = self.evren_client.chat_completion(
                        [{"role": "user", "content": prompt}], model=cand,
                        temperature=temperature, max_tokens=max_output, thinking=False,
                        response_format={"type": "json_object"},
                    )
                    routed = usage.get("evren", {}).get("routed_model") if isinstance(usage, dict) else None
                    if not isinstance(content, str) or not content.strip():
                        raise RuntimeError("empty response")
                    return content, usage if isinstance(usage, dict) else {}, str(routed or cand)
                except Exception as exc:
                    last_err = exc
            raise last_err or RuntimeError("evren failed")

        response = requests.post(
            NVIDIA_URL,
            headers={"Authorization": f"Bearer {self.nvidia_key}", "Content-Type": "application/json"},
            json={
                "model": model,
                "messages": [{"role": "user", "content": prompt}],
                "temperature": temperature,
                "max_tokens": max_output,
                "stream": False,
                "response_format": {"type": "json_object"},
            },
            timeout=(8, 45),
        )
        if not response.ok:
            raise RuntimeError(f"NVIDIA HTTP {response.status_code}")
        payload = response.json()
        choices = payload.get("choices") or []
        message = choices[0].get("message", {}) if choices else {}
        content = message.get("content")
        if not isinstance(content, str) or not content.strip():
            raise RuntimeError("empty response")
        usage = payload.get("usage") if isinstance(payload.get("usage"), dict) else {}
        return content, usage, model

    def _normalize_usage(self, usage: dict[str, Any], prompt: str, content: str) -> dict[str, int]:
        prompt_tokens = usage.get("prompt_tokens")
        output_tokens = usage.get("completion_tokens")
        total = usage.get("total_tokens")
        if not isinstance(prompt_tokens, int):
            prompt_tokens = self.estimate_tokens(prompt)
        if not isinstance(output_tokens, int):
            output_tokens = self.estimate_tokens(content)
        if not isinstance(total, int):
            total = prompt_tokens + output_tokens
        return {"prompt_tokens": prompt_tokens, "completion_tokens": output_tokens, "total_tokens": total}

    def _log(self, provider: str, model: str, usage: dict[str, int]) -> None:
        self._write_log({"run_id": self.run_id, "timestamp": datetime.now(timezone.utc).isoformat(),
                         "provider": provider, "model": model, **usage})

    def _log_failure(self, provider: str, model: str, error_type: str) -> None:
        self._write_log({"run_id": self.run_id, "timestamp": datetime.now(timezone.utc).isoformat(),
                         "provider": provider, "model": model, "error_type": error_type,
                         "total_tokens": 0})

    def _write_log(self, record: dict[str, Any]) -> None:
        self.log_path.parent.mkdir(parents=True, exist_ok=True)
        with self.log_path.open("a", encoding="utf-8") as stream:
            stream.write(json.dumps(record, ensure_ascii=False) + "\n")
