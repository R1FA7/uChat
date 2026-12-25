"""Streams an answer from OpenRouter."""

import json
from collections.abc import AsyncIterator

import httpx2 as httpx

URL = "https://openrouter.ai/api/v1/chat/completions"


class ModelError(Exception):
    """Carries a message that is safe to show to anyone."""


def _explain(status: int, detail: str) -> str:
    if status in (401, 402, 403):
        return "The server's OpenRouter key was refused. Its owner needs to check it."
    if status == 404:
        return "The server's models are no longer available. Its owner needs to pick others."
    if status == 429 and ("per-day" in detail or "daily" in detail):
        return "The server has used today's free questions. They reset at midnight UTC."
    if status == 429:
        return "The free models are busy. Wait a minute, then ask again."
    return "The model stopped responding. Ask again in a moment."


async def stream_answer(
    client: httpx.AsyncClient, api_key: str, models: list[str], messages: list[dict]
) -> AsyncIterator[dict]:
    """Yields {"delta": text} pieces, then one {"model": id}."""
    body = {
        "models": models,
        "messages": messages,
        "stream": True,
        "temperature": 0.2,
        "max_tokens": 4000,
        "reasoning": {"effort": "low", "exclude": True},
    }
    headers = {"Authorization": f"Bearer {api_key}", "X-Title": "uChat"}
    used = models[0]
    try:
        async with client.stream("POST", URL, json=body, headers=headers) as response:
            if response.status_code != 200:
                detail = (await response.aread()).decode(errors="replace")
                raise ModelError(_explain(response.status_code, detail))
            async for line in response.aiter_lines():
                if not line.startswith("data:"):
                    continue
                data = line[5:].strip()
                if data == "[DONE]":
                    break
                try:
                    event = json.loads(data)
                except ValueError:
                    continue
                if event.get("error"):
                    raise ModelError(_explain(500, ""))
                used = event.get("model") or used
                for choice in event.get("choices", [])[:1]:
                    if piece := (choice.get("delta") or {}).get("content"):
                        yield {"delta": piece}
    except httpx.HTTPError as error:
        raise ModelError(
            "The server can't connect to OpenRouter. Ask again in a moment."
        ) from error
    yield {"model": used}
