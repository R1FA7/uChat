"""Reads captions from YouTube for callers that don't send their own."""

import logging

import httpx2 as httpx
from youtube_transcript_api import (
    CouldNotRetrieveTranscript,
    IpBlocked,
    NoTranscriptFound,
    RequestBlocked,
    TranscriptsDisabled,
    YouTubeTranscriptApi,
)

log = logging.getLogger("uchat")


class NoCaptions(Exception):
    """`reason` is one of the panel's own reasons: none or blocked."""

    def __init__(self, reason: str, message: str):
        super().__init__(message)
        self.reason = reason


def _choose(available, preferred: str):
    """The same order as pickTrack in frontend/lib/captions.js."""

    def base(code: str) -> str:
        return code.lower().split("-")[0]

    tracks = list(available)
    spoken = next((base(t.language_code) for t in tracks if t.is_generated), "")

    def score(track) -> int:
        lang = base(track.language_code)
        return (
            (0 if track.is_generated else 1)
            + (8 if preferred and lang == base(preferred) else 0)
            + (4 if spoken and lang == spoken else 0)
            + (2 if not spoken and lang == "en" else 0)
        )

    return max(tracks, key=score)


def _title(video_id: str) -> tuple[str, str]:
    """Title and channel from YouTube's public oEmbed address, which needs no key."""
    try:
        data = httpx.get(
            "https://www.youtube.com/oembed",
            params={"url": f"https://www.youtube.com/watch?v={video_id}", "format": "json"},
            timeout=5,
        ).json()
        return str(data["title"]), str(data.get("author_name", ""))
    except Exception:  # A missing title should never cost someone the transcript.
        return "YouTube video", ""


def get_transcript(video_id: str, preferred: str = "") -> dict:
    try:
        track = _choose(YouTubeTranscriptApi().list(video_id), preferred)
        rows = track.fetch()
    except (TranscriptsDisabled, NoTranscriptFound, ValueError) as error:
        raise NoCaptions("none", "This video has no captions.") from error
    except (IpBlocked, RequestBlocked) as error:
        log.warning("YouTube blocked this server's address")
        raise NoCaptions("blocked", "YouTube blocks this server's address.") from error
    except CouldNotRetrieveTranscript as error:
        log.warning("No transcript for %s: %s", video_id, type(error).__name__)
        raise NoCaptions("blocked", "YouTube didn't hand over the captions.") from error

    segments = [
        {"t": round(row.start, 2), "d": round(row.duration, 2), "text": " ".join(row.text.split())}
        for row in rows
    ]
    segments = [segment for segment in segments if segment["text"]]
    if not segments:
        raise NoCaptions("none", "This video has no captions.")
    title, author = _title(video_id)
    return {
        "title": title,
        "author": author,
        "duration": round(segments[-1]["t"] + segments[-1]["d"]),
        "language": track.language_code,
        "auto": track.is_generated,
        "segments": segments,
    }
