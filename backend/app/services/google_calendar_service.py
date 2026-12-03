"""GoogleCalendarService (D3).

Not implemented yet: no Google API calls are made. It exists so that event deletion
already has the single place where remote calendar entries must be removed.
"""

import logging

logger = logging.getLogger(__name__)


class GoogleCalendarService:
    def remove_events(self, google_event_ids: list[str]) -> None:
        if google_event_ids:
            logger.warning(
                "Google Calendar integration is not implemented; these entries were NOT "
                "removed remotely: %s",
                google_event_ids,
            )
