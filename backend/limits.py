"""Small in-memory guards that keep one free key and one small server alive."""

import time
from collections import OrderedDict, deque
from collections.abc import Callable
from datetime import UTC, datetime
from threading import Lock
from typing import Any


class Cache:
    """Keeps the most recently used items, each for a limited time."""

    def __init__(self, size: int, seconds: float, clock: Callable[[], float] = time.monotonic):
        self._size, self._seconds, self._clock = size, seconds, clock
        self._items: OrderedDict[Any, tuple[float, Any]] = OrderedDict()
        self._lock = Lock()

    def get(self, key: Any) -> Any | None:
        with self._lock:
            item = self._items.get(key)
            if item is None:
                return None
            if self._clock() - item[0] > self._seconds:
                del self._items[key]
                return None
            self._items.move_to_end(key)
            return item[1]

    def set(self, key: Any, value: Any) -> None:
        with self._lock:
            self._items[key] = (self._clock(), value)
            self._items.move_to_end(key)
            while len(self._items) > self._size:
                self._items.popitem(last=False)


class RateLimit:
    """At most `limit` calls a minute for each caller."""

    def __init__(self, limit: int, clock: Callable[[], float] = time.monotonic):
        self._limit, self._clock = limit, clock
        self._calls: OrderedDict[str, deque[float]] = OrderedDict()
        self._lock = Lock()

    def allow(self, caller: str) -> bool:
        now = self._clock()
        with self._lock:
            calls = self._calls.setdefault(caller, deque())
            self._calls.move_to_end(caller)
            while calls and now - calls[0] > 60:
                calls.popleft()
            while len(self._calls) > 5000:
                self._calls.popitem(last=False)
            if len(calls) >= self._limit:
                return False
            calls.append(now)
            return True


class DailyBudget:
    """Requests to OpenRouter since midnight UTC, when its own count resets."""

    def __init__(self, limit: int, today: Callable[[], str] | None = None):
        self._limit = limit
        self._today = today or (lambda: datetime.now(UTC).date().isoformat())
        self._day, self._used = self._today(), 0
        self._lock = Lock()

    def _roll(self) -> None:
        if self._today() != self._day:
            self._day, self._used = self._today(), 0

    def spend(self) -> bool:
        with self._lock:
            self._roll()
            if self._used >= self._limit:
                return False
            self._used += 1
            return True

    @property
    def left(self) -> int:
        with self._lock:
            self._roll()
            return self._limit - self._used
