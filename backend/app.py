"""The uChat server: holds the key, answers questions and serves the web app."""

import hashlib
import json
import logging
import secrets
from collections.abc import AsyncIterator
from contextlib import asynccontextmanager
from pathlib import Path
from typing import Annotated, Literal

import httpx2 as httpx
from fastapi import Depends, FastAPI, Header, HTTPException, Query, Request
from fastapi.concurrency import run_in_threadpool
from fastapi.responses import FileResponse, JSONResponse, StreamingResponse
from fastapi.staticfiles import StaticFiles
from pydantic import BaseModel, Field, StringConstraints

from .config import Settings
from .limits import Cache, DailyBudget, RateLimit
from .llm import ModelError, stream_answer
from .prompting import KINDS, build_messages
from .retrieval import Passage, select_context
from .transcript_fetcher import NoCaptions, get_transcript

log = logging.getLogger("uchat")
FRONTEND = Path(__file__).parent.parent / "frontend"
MAX_BODY = 400_000

VideoId = Annotated[str, StringConstraints(pattern=r"^[A-Za-z0-9_-]{11}$")]
Language = Annotated[str, StringConstraints(pattern=r"^[A-Za-z -]{0,30}$")]

HEADERS = {
    "Content-Security-Policy": (
        "default-src 'none'; script-src 'self'; style-src 'self'; font-src 'self'; "
        "img-src 'self'; connect-src 'self'; manifest-src 'self'; "
        "frame-src https://www.youtube-nocookie.com; "
        "base-uri 'none'; form-action 'self'; frame-ancestors 'none'"
    ),
    "X-Content-Type-Options": "nosniff",
    # YouTube's player refuses to play when it gets no referrer at all.
    "Referrer-Policy": "strict-origin-when-cross-origin",
    "Permissions-Policy": "camera=(), microphone=(), geolocation=()",
}


class PassageIn(BaseModel):
    t: float = Field(ge=0, le=200_000)
    text: str = Field(max_length=4_000)


class Turn(BaseModel):
    q: str = Field(max_length=1_000)
    a: str = Field(max_length=6_000)


class Question(BaseModel):
    video_id: VideoId
    question: str = Field(min_length=1, max_length=1_000)
    kind: str = Field(default="", max_length=20)
    language: Language = ""
    whole: bool = True
    passages: list[PassageIn] = Field(default=[], max_length=600)
    history: list[Turn] = Field(default=[], max_length=3)
    stream: bool = False


class BodyLimit:
    """Refuses oversized requests before they are read into memory."""

    def __init__(self, app, limit: int):
        self.app, self.limit = app, limit

    async def __call__(self, scope, receive, send):
        if scope["type"] != "http":
            return await self.app(scope, receive, send)
        length = dict(scope["headers"]).get(b"content-length", b"0")
        chunked = b"transfer-encoding" in dict(scope["headers"])
        if chunked or not length.isdigit() or int(length) > self.limit:
            reply = JSONResponse({"error": "That request is too large."}, status_code=413)
            return await reply(scope, receive, send)
        return await self.app(scope, receive, send)


def create_app(
    settings: Settings | None = None, *, fetch=get_transcript, transport=None
) -> FastAPI:
    settings = settings or Settings()
    transcripts = Cache(size=60, seconds=6 * 3600)
    answers = Cache(size=300, seconds=24 * 3600)
    rate = RateLimit(settings.per_minute)
    budget = DailyBudget(settings.daily_limit)

    @asynccontextmanager
    async def lifespan(app: FastAPI):
        async with httpx.AsyncClient(
            timeout=httpx.Timeout(90, connect=10), transport=transport
        ) as client:
            app.state.client = client
            yield

    app = FastAPI(title="uChat", lifespan=lifespan, docs_url=None, redoc_url=None, openapi_url=None)
    app.add_middleware(BodyLimit, limit=MAX_BODY)

    @app.middleware("http")
    async def add_headers(request: Request, call_next):
        response = await call_next(request)
        for name, value in HEADERS.items():
            response.headers.setdefault(name, value)
        return response

    @app.exception_handler(HTTPException)
    async def plain_error(request: Request, error: HTTPException):
        body = error.detail if isinstance(error.detail, dict) else {"error": error.detail}
        return JSONResponse(body, status_code=error.status_code)

    def caller(request: Request) -> str:
        """The caller's address. A forwarded one counts only from known proxies."""
        if settings.proxy_hops:
            chain = [p.strip() for p in request.headers.get("x-forwarded-for", "").split(",")]
            if len(chain) >= settings.proxy_hops and chain[-settings.proxy_hops]:
                return chain[-settings.proxy_hops]
        return request.client.host if request.client else "unknown"

    def guard(request: Request, x_access_code: Annotated[str, Header()] = "") -> None:
        if not rate.allow(caller(request)):
            raise HTTPException(429, "That's a lot of requests. Wait a minute, then try again.")
        if settings.access_code and not secrets.compare_digest(
            x_access_code.encode(), settings.access_code.encode()
        ):
            raise HTTPException(401, "This server needs its access code. Add it in Settings.")

    async def transcript_for(video_id: str, language: str) -> dict:
        key = (video_id, language)
        if (saved := transcripts.get(key)) is not None:
            return saved
        try:
            found = await run_in_threadpool(fetch, video_id, language)
        except NoCaptions as error:
            raise HTTPException(422, {"error": str(error), "reason": error.reason}) from error
        transcripts.set(key, found)
        return found

    @app.get("/health")
    def health() -> dict:
        return {"ok": True}

    @app.get("/transcript/{video_id}", dependencies=[Depends(guard)])
    async def transcript(
        video_id: VideoId, lang: Annotated[str, Query(pattern=r"^[A-Za-z-]{0,12}$")] = ""
    ) -> dict:
        return await transcript_for(video_id, lang)

    @app.post("/ask", dependencies=[Depends(guard)], response_model=None)
    async def ask(body: Question) -> JSONResponse | StreamingResponse:
        if not settings.api_key:
            raise HTTPException(
                503, "The server has no OpenRouter key. Its owner needs to add one."
            )
        kind = body.kind if body.kind in KINDS else ""
        if body.passages:
            passages, whole = [Passage(p.t, p.text) for p in body.passages], body.whole
        else:
            found = await transcript_for(body.video_id, "")
            passages, whole = select_context(found["segments"], body.question, overview=bool(kind))

        history = [turn.model_dump() for turn in body.history]
        messages = build_messages(passages, whole, body.question, kind, history, body.language)
        key = hashlib.sha256(json.dumps(messages).encode()).hexdigest()

        async def events() -> AsyncIterator[dict]:
            if (saved := answers.get(key)) is not None:
                yield {"delta": saved["answer"]}
                yield {"model": saved["model"]}
                return
            if not budget.spend():
                raise ModelError(
                    "The server has used today's free questions. They reset at midnight UTC."
                )
            text, model = "", ""
            async for event in stream_answer(
                app.state.client, settings.api_key, settings.models, messages
            ):
                text += event.get("delta", "")
                model = event.get("model", model)
                yield event
            if text.strip():
                answers.set(key, {"answer": text, "model": model})

        if body.stream:

            async def lines() -> AsyncIterator[str]:
                try:
                    async for event in events():
                        yield f"data: {json.dumps(event)}\n\n"
                except ModelError as error:
                    yield f"data: {json.dumps({'error': str(error)})}\n\n"
                except Exception:
                    log.exception("Answering failed")
                    yield f"data: {json.dumps({'error': 'The server failed. Ask again.'})}\n\n"
                yield "data: [DONE]\n\n"

            return StreamingResponse(
                lines(),
                media_type="text/event-stream",
                headers={"Cache-Control": "no-store", "X-Accel-Buffering": "no"},
            )
        try:
            text = "".join([event.get("delta", "") async for event in events()])
        except ModelError as error:
            raise HTTPException(502, str(error)) from error
        return JSONResponse({"answer": text})

    # Only the web app's own files. The extension's entry points stay private.
    @app.get("/", include_in_schema=False)
    def home() -> FileResponse:
        return FileResponse(FRONTEND / "web.html", headers={"Cache-Control": "no-cache"})

    @app.get("/{name}", include_in_schema=False)
    def web_file(name: Literal["web.js", "web.webmanifest"]) -> FileResponse:
        kind = "text/javascript" if name == "web.js" else "application/manifest+json"
        return FileResponse(FRONTEND / name, media_type=kind, headers={"Cache-Control": "no-cache"})

    for folder in ("ui", "lib", "platform", "fonts", "icons"):
        app.mount(f"/{folder}", StaticFiles(directory=FRONTEND / folder), name=folder)
    return app
