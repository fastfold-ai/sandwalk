"""Shared SSE framing for WKWebView (Tauri) flush padding."""

WKWEBVIEW_PAD = ":" + (" " * 8192) + "\n\n"


def sse_data(payload: str, *, event_id: str | None = None, pad: bool = True) -> str:
    prefix = f"id: {event_id}\n" if event_id else ""
    frame = f"{prefix}data: {payload}\n\n"
    return frame + WKWEBVIEW_PAD if pad else frame
