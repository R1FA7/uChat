"""Settings, all from the environment or a .env file."""

import os
from dataclasses import dataclass, field

from dotenv import load_dotenv

load_dotenv()

DEFAULT_MODELS = (
    "nvidia/nemotron-3.5-lightning:free,nvidia/nemotron-3-ultra-550b-a55b:free,openrouter/free"
)


def _list(name: str, default: str = "") -> list[str]:
    return [item.strip() for item in os.getenv(name, default).split(",") if item.strip()]


@dataclass(frozen=True)
class Settings:
    api_key: str = field(default_factory=lambda: os.getenv("OPENROUTER_API_KEY", ""), repr=False)
    models: list[str] = field(default_factory=lambda: _list("UCHAT_MODELS", DEFAULT_MODELS))
    # Anyone who knows the address can spend your key, so set this before you
    # put the server on the internet.
    access_code: str = field(default_factory=lambda: os.getenv("UCHAT_ACCESS_CODE", ""), repr=False)
    # OpenRouter's free plan allows 50 requests a day. 45 leaves some spare.
    daily_limit: int = field(default_factory=lambda: int(os.getenv("UCHAT_DAILY_LIMIT", "45")))
    per_minute: int = field(default_factory=lambda: int(os.getenv("UCHAT_PER_MINUTE", "10")))
    # How many proxies sit in front of the server. 0 trusts no forwarded address.
    proxy_hops: int = field(default_factory=lambda: int(os.getenv("UCHAT_PROXY_HOPS", "0")))
