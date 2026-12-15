"""Load test (D4): students opening the event feed at the same time."""

from locust import HttpUser, constant, task


class StudentUser(HttpUser):
    wait_time = constant(1)  # each user waits 1 second between requests

    @task
    def open_event_feed(self):
        self.client.get("/api/events")
