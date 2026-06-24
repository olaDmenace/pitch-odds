"""Print the FBref match-log URLs to fetch + the exact cache filename each must be saved as.

Run from model/:  uv run python scripts/fbref_urls.py [--seasons N] [competition_id ...]

FBref blocks automated requests (403 to httpx and to headless browsers), so the match-log pages
must be fetched by a HUMAN in a normal browser and saved into the FbrefClient cache. This prints,
per competition-season, the page URL and the cache file path to save it as. Once every file is in
``model/.fbref_cache/``, ``run_ingest_xg.py`` and ``build_xg_crosswalk.py`` run fully offline (the
client serves cached pages without hitting the network).

To save a page: open the URL in your browser, then "Save Page As" -> "Web Page, HTML Only", and
rename/move the file to the printed cache path.
"""

from __future__ import annotations

import sys
from datetime import UTC, datetime
from pathlib import Path

from pitchodds.ingest.fbref import FBREF_BASE
from pitchodds.ingest.fbref_paths import FBREF_COMPS, match_log_path, recent_seasons

_CACHE = Path(__file__).resolve().parents[1] / ".fbref_cache"


def _cache_name(path: str) -> str:
    # Mirror FbrefClient.get_html's cache key exactly.
    return path.strip("/").replace("/", "_") + ".html"


def main() -> None:
    args = sys.argv[1:]
    n_seasons = 3
    if "--seasons" in args:
        i = args.index("--seasons")
        n_seasons = int(args[i + 1])
        args = args[:i] + args[i + 2 :]
    comp_ids = [int(a) for a in args] or list(FBREF_COMPS)

    now = datetime.now(UTC)
    total = 0
    for cid in comp_ids:
        if cid not in FBREF_COMPS:
            continue
        fbref_comp_id, slug = FBREF_COMPS[cid]
        for season in recent_seasons(cid, n_seasons, year=now.year, month=now.month):
            path = match_log_path(fbref_comp_id, slug, season)
            print(f"{FBREF_BASE}{path}")
            print(f"  -> {_CACHE / _cache_name(path)}\n")
            total += 1
    print(f"{total} pages to fetch into {_CACHE}")


if __name__ == "__main__":
    main()
