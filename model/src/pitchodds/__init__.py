"""PitchOdds — pre-match football prediction jobs (ingest, model, reasoning, eval)."""

import logging

__version__ = "0.1.0"

# httpx logs every request URL at INFO, and some providers take their API key as a query
# parameter. Job logs are public (GitHub Actions on a public repo), so keep URLs out of them.
logging.getLogger("httpx").setLevel(logging.WARNING)
logging.getLogger("httpcore").setLevel(logging.WARNING)
