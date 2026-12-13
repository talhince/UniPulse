"""FastAPI application. Run from /backend:  uvicorn app.main:app --reload"""

import logging
from contextlib import asynccontextmanager

from fastapi import APIRouter, FastAPI
from fastapi.middleware.cors import CORSMiddleware

from app.config import settings
from app.controllers import (
    admin_controller,
    auth_controller,
    club_controller,
    event_controller,
    game_controller,
    organizer_controller,
    registration_controller,
)
from app.database import init_db

logger = logging.getLogger("uvicorn.error")


@asynccontextmanager
async def lifespan(_: FastAPI):
    if settings.JWT_SECRET_KEY == "change-me":
        logger.warning("JWT_SECRET_KEY is the default value. Set it in backend/.env.")
    init_db()
    yield


app = FastAPI(title="UniPulse API", version="0.1.0", lifespan=lifespan)

app.add_middleware(
    CORSMiddleware,
    allow_origins=[o.strip() for o in settings.CORS_ORIGINS.split(",") if o.strip()],
    allow_methods=["*"],
    allow_headers=["*"],
)

api = APIRouter(prefix="/api")  # matches baseUrl in /api-contract.json
api.include_router(auth_controller.router)
api.include_router(event_controller.router)
api.include_router(registration_controller.router)
api.include_router(club_controller.router)
api.include_router(game_controller.router)
api.include_router(organizer_controller.router)
api.include_router(admin_controller.router)
app.include_router(api)
