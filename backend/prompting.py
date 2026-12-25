"""Builds the messages for one request. The words live in frontend/lib/prompts.json."""

import json
import re
from pathlib import Path

from .retrieval import Passage

PROMPTS = json.loads(
    (Path(__file__).parent.parent / "frontend/lib/prompts.json").read_text(encoding="utf-8")
)
KINDS = frozenset(PROMPTS["kinds"])


def format_time(seconds: float) -> str:
    total = max(0, int(seconds))
    hours, minutes, secs = total // 3600, total % 3600 // 60, total % 60
    return f"{hours}:{minutes:02}:{secs:02}" if hours else f"{minutes}:{secs:02}"


def build_messages(
    passages: list[Passage],
    whole: bool,
    question: str,
    kind: str = "",
    history: list[dict] | None = None,
    language: str = "",
) -> list[dict]:
    rules = [
        PROMPTS["system"],
        "" if whole else PROMPTS["partial"],
        PROMPTS["language"].replace("{language}", language)
        if language
        else PROMPTS["sameLanguage"],
    ]
    # A caption that contains a closing tag must not be able to end the block.
    lines = "\n".join(
        f"[{format_time(p.t)}] {re.sub(r'(?i)</?transcript>', '', p.text)}" for p in passages
    )
    system = "\n\n".join(filter(None, rules)) + f"\n\n<transcript>\n{lines}\n</transcript>"
    messages = [{"role": "system", "content": system}]
    for turn in (history or [])[-3:]:
        messages += [
            {"role": "user", "content": turn["q"]},
            {"role": "assistant", "content": turn["a"]},
        ]
    messages.append({"role": "user", "content": PROMPTS["kinds"].get(kind, question)})
    return messages
