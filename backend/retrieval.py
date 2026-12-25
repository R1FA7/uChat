"""Decides which parts of a transcript go to the model.

This is frontend/lib/retrieve.js in Python. It is only used when a caller sends
a question without passages. tests/fixtures/retrieval.json keeps the two in step.
"""

import math
import re
import unicodedata
from dataclasses import dataclass

STOP = set(
    "a an and are as at be but by can did do does for from had has have he her his how i if in "
    "is it its me my of on or our she so that the their them then there these they this to was "
    "we were what when where which who why will with you your about say says said video".split()
)
UNSPACED = re.compile(r"[\u3040-\u30ff\u3400-\u9fff\u0e00-\u0e7f]")


@dataclass(frozen=True)
class Passage:
    t: float
    text: str


def _words(text: str) -> list[str]:
    words, current = [], ""
    for char in unicodedata.normalize("NFKC", text).lower():
        # Letters, digits and combining marks. \w would drop Bangla vowel signs.
        if unicodedata.category(char)[0] in "LMN":
            current += char
        elif current:
            words.append(current)
            current = ""
    return [*words, current] if current else words


def _stem(word: str) -> str:
    if not re.fullmatch(r"[a-z]{4,}", word):
        return word
    for ending in ("ing", "ed", "es", "s"):
        if word.endswith(ending) and len(word) - len(ending) >= 3 and not word.endswith("ss"):
            return word[: -len(ending)]
    return word


def tokenize(text: str) -> list[str]:
    out: list[str] = []
    for word in _words(text):
        if UNSPACED.search(word):
            out += [word] if len(word) == 1 else [word[i : i + 2] for i in range(len(word) - 1)]
        elif word not in STOP:
            out.append(_stem(word))
    return out


def to_passages(segments: list[dict], size: int = 700) -> list[Passage]:
    out: list[Passage] = []
    start, text = 0.0, ""
    for segment in segments:
        if text and len(text) + len(segment["text"]) + 1 > size:
            out.append(Passage(start, text))
            text = ""
        if not text:
            start, text = segment["t"], segment["text"]
        else:
            text += " " + segment["text"]
    if text:
        out.append(Passage(start, text))
    return out


def rank(texts: list[str], query: str) -> list[int]:
    docs = [tokenize(text) for text in texts]
    average = (sum(map(len, docs)) / len(docs) if docs else 1) or 1
    scores = [0.0] * len(docs)
    for term in dict.fromkeys(tokenize(query)):
        counts = [doc.count(term) for doc in docs]
        seen = sum(1 for count in counts if count)
        if not seen:
            continue
        idf = math.log(1 + (len(docs) - seen + 0.5) / (seen + 0.5))
        for i, tf in enumerate(counts):
            if tf:
                scores[i] += idf * tf * 2.2 / (tf + 1.2 * (0.25 + 0.75 * len(docs[i]) / average))
    hits = [i for i, score in enumerate(scores) if score > 0]
    return sorted(hits, key=lambda i: (-scores[i], i))


def _cost(passage: Passage) -> int:
    return len(passage.text) + 12


def select_context(
    segments: list[dict], question: str, *, budget: int = 48_000, overview: bool = False
) -> tuple[list[Passage], bool]:
    """Returns the passages to send, and whether they are the whole transcript."""
    passages = to_passages(segments)
    total = sum(map(_cost, passages))
    if total <= budget:
        return passages, True

    ranked = [] if overview else rank([p.text for p in passages], question)
    if not ranked:
        step, at, used, picked = max(1.0, total / budget), 0.0, 0, []
        while int(at) < len(passages):
            passage = passages[int(at)]
            if used + _cost(passage) > budget:
                break
            used += _cost(passage)
            picked.append(passage)
            at += step
        return picked, False

    chosen: set[int] = set()
    used = 0
    for i in [0, *(n for hit in ranked for n in (hit, hit + 1, hit - 1))]:
        if i in chosen or not 0 <= i < len(passages) or used + _cost(passages[i]) > budget / 2:
            continue
        chosen.add(i)
        used += _cost(passages[i])
    return [passages[i] for i in sorted(chosen)], False
