"""Feature flag for the coding-agent surface.

Off by default so existing installs keep today's behaviour. Turn on with
``SANDWALK_CODING_FEATURES=1`` (also accepts ``true`` / ``yes`` / ``on``).
"""

from __future__ import annotations

import os

_TRUE = {"1", "true", "yes", "on"}


def coding_features_enabled() -> bool:
    raw = (os.environ.get("SANDWALK_CODING_FEATURES") or "").strip().lower()
    return raw in _TRUE
