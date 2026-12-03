"""Campus wall-clock time. Event dates/times are stored naive, in this timezone."""

from datetime import datetime
from zoneinfo import ZoneInfo

from app.config import settings


def now_local() -> datetime:
    return datetime.now(ZoneInfo(settings.APP_TIMEZONE)).replace(tzinfo=None)
