import json
from pathlib import Path

from backend.limits import Cache, DailyBudget, RateLimit
from backend.prompting import format_time
from backend.retrieval import rank, select_context, tokenize

FIXTURE = json.loads((Path(__file__).parent.parent / "fixtures/retrieval.json").read_text("utf-8"))


def test_search_matches_the_extension():
    for row in FIXTURE["tokens"]:
        assert tokenize(row["text"]) == row["tokens"]
    for row in FIXTURE["queries"]:
        assert rank(FIXTURE["passages"], row["query"]) == row["order"]


def test_long_transcripts_are_searched():
    long = [{"t": i * 5, "d": 5, "text": f"filler words number {i} go here"} for i in range(4000)]
    long[3000]["text"] = "the walrus sang at midnight"
    passages, whole = select_context(long, "what did the walrus do?", budget=10_000)
    assert not whole and any("walrus" in p.text for p in passages)
    assert sum(len(p.text) for p in passages) <= 10_000
    summary, _ = select_context(long, "Summary", budget=10_000, overview=True)
    assert summary[-1].t > long[-1]["t"] * 0.85


def test_cache_expires_and_evicts():
    now = [0.0]
    cache = Cache(2, 10, clock=lambda: now[0])
    cache.set("a", 1), cache.set("b", 2), cache.get("a"), cache.set("c", 3)
    assert (cache.get("a"), cache.get("b"), cache.get("c")) == (1, None, 3)
    now[0] = 11
    assert cache.get("a") is None


def test_rate_limit_forgets_after_a_minute():
    now = [0.0]
    rate = RateLimit(1, clock=lambda: now[0])
    assert rate.allow("x") and not rate.allow("x") and rate.allow("y")
    now[0] = 61
    assert rate.allow("x")


def test_daily_budget_resets():
    day = ["1"]
    budget = DailyBudget(1, today=lambda: day[0])
    assert budget.spend() and not budget.spend()
    day[0] = "2"
    assert budget.left == 1 and budget.spend()


def test_times():
    assert [format_time(t) for t in (5, 65.9, 3723)] == ["0:05", "1:05", "1:02:03"]
