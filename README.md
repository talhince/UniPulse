# UniPulse

**Campus club events, student registrations, club engagement, and a daily campus Wordle — built as a full-stack web application.**

[![FastAPI](https://img.shields.io/badge/FastAPI-0.115-009688?logo=fastapi&logoColor=white)](https://fastapi.tiangolo.com/)
[![React](https://img.shields.io/badge/React-19-61DAFB?logo=react&logoColor=black)](https://react.dev/)
[![Vite](https://img.shields.io/badge/Vite-8-646CFF?logo=vite&logoColor=white)](https://vite.dev/)
[![Tailwind CSS](https://img.shields.io/badge/Tailwind_CSS-v4-06B6D4?logo=tailwindcss&logoColor=white)](https://tailwindcss.com/)
[![PostgreSQL](https://img.shields.io/badge/PostgreSQL-15-4169E1?logo=postgresql&logoColor=white)](https://www.postgresql.org/)
[![Docker](https://img.shields.io/badge/Docker-Compose-2496ED?logo=docker&logoColor=white)](https://docs.docker.com/compose/)

---

## Overview

UniPulse centralizes university club activity into a single, calm, editorial-style platform. Students discover upcoming events across campus, manage their schedule without time conflicts, follow and rate clubs they actively attend, and play a shared daily 5-letter Wordle. Club organizers manage their own events and attendee rosters, while SKS (Health, Culture & Sports) administrators oversee clubs, organizer accounts, and event moderation.

The project follows a contract-first architecture anchored by [`api-contract.json`](./api-contract.json) and documented end-to-end across Software Engineering deliverables D1–D4 in [`process-docs/`](./process-docs/).

---

## Key Features

### Students
- **Event Discovery & Filtering:** Browse upcoming campus events with live search and filters by category (`Technology`, `Music`, `Sports`, `Career`, `Arts`, `Academic`), date, club, **This week**, and **Followed clubs**.
- **One-Click Registration & Conflict Detection:** Register or cancel attendance with real-time remaining capacity checks. Automatically detects overlapping event times on the same day and warns before double-booking, with inline conflict indicators on **My Events**.
- **Calendar Export:** Add registered events directly to Google Calendar with pre-filled title, time, location, and description.
- **Club Follows & Ratings:** Follow/unfollow clubs from event pages, view followed clubs from the home feed, and submit a 1–5 star rating per club. To prevent abuse, club ratings require authentication and attendance at **≥ 5 non-cancelled events** hosted by that club (enforced server-side).
- **Daily Campus Wordle:** One shared 5-letter English word per day (aligned to `Europe/Istanbul` midnight) with 6 guesses, personal statistics (played, win rate, streak), and a **Top 3 on campus** leaderboard.

### Club Organizers
- **Club Dashboard:** View upcoming and past events for the assigned club with registration counts and capacity status.
- **Event Lifecycle Management:** Create, edit, and cancel events with optional poster images, dates, time ranges, locations, categories, and attendee caps.
- **Attendee Roster:** Inspect the live list of registered students per event.

### SKS Administrators
- **Admin Portal:** Create and rename clubs, assign or manage club organizers, and moderate or remove events across the platform.

### Experience & Accessibility
- **Bilingual UI (EN / TR):** Instant language switching persisted across sessions.
- **Light & Dark Themes:** Editorial design system with warm paper/ink tokens and full dark mode support.
- **Role-Based Access Control:** JWT-authenticated sessions (`STUDENT`, `ORGANIZER`, `ADMIN`) with server-side authorization checks on every protected route.

---

## Architecture

```text
                       Production (Cloudflare Tunnel)
Browser ──HTTPS──▶ Cloudflare ──▶ cloudflared ──▶ web (Nginx :80)
                                                      │
                     ┌────────────────────────────────┴───────────────────────────────┐
                     │ Static SPA (React 19)                                          │ /api/*
                     ▼                                                                ▼
              HTML / CSS / JS                                                api (FastAPI :8000)
                                                                                      │
                                                                             SQLAlchemy 2.0 ORM
                                                                                      │
                                                                                      ▼
                                                                             db (PostgreSQL 15)
```

- **Backend:** Layered MVC-style FastAPI service (`controllers/`, `models.py`, `schemas.py`, `security.py`, `database.py`) using PostgreSQL 15 and SQLAlchemy 2.0.
- **Frontend:** React 19 SPA bundled with Vite 8 and Tailwind CSS v4, communicating with the API via a typed client layer (`src/api/`) and React Context/hooks.
- **Contract-First Integration:** [`api-contract.json`](./api-contract.json) defines endpoints, payloads, status codes, and machine-readable error codes shared between frontend and backend.

---

## Tech Stack

| Layer | Technologies |
| --- | --- |
| **Backend** | Python 3.11+, FastAPI `0.115.6`, Uvicorn, SQLAlchemy `2.0.36`, Pydantic `2.10.3`, PyJWT, bcrypt, psycopg2 |
| **Frontend** | React `19.3`, React Router `7.18`, Vite `8.4`, Tailwind CSS `4.3` (`@tailwindcss/vite`), Spectral & Schibsted Grotesk fonts |
| **Database** | PostgreSQL `15-alpine` |
| **Testing & QA** | Pytest `8.3`, HTTPX, `pytest-cov`, Locust `2.32` (load testing) |
| **Deployment** | Docker, Docker Compose, Nginx, Cloudflare Tunnel (`cloudflared`) |

---

## Project Structure

```text
UniPulse/
├── api-contract.json            # Shared REST API specification & error codes
├── docker-compose.yml           # Local PostgreSQL database for development
├── docker-compose.test.yml      # Isolated pytest + coverage + Locust test stack
├── docker-compose.prod.yml      # Production stack (db, api, web, cloudflared)
├── .env.prod.example            # Production environment template
├── backend/
│   ├── app/
│   │   ├── main.py              # FastAPI app, CORS, router registration
│   │   ├── config.py            # Pydantic settings (.env loader)
│   │   ├── database.py          # SQLAlchemy engine, session, init_db
│   │   ├── models.py            # ORM models (User, Student, Club, Event, Registration, ClubFollow, ClubRating, Wordle...)
│   │   ├── schemas.py           # Request/response Pydantic schemas
│   │   ├── security.py          # bcrypt hashing, JWT creation/verification, RBAC dependencies
│   │   └── controllers/         # auth, event, club, registration, organizer, admin, game
│   ├── tests/                   # Unit, API, integration, admin, Wordle & Locust load tests
│   ├── seed.py                  # Idempotent dev seed script (--reset supported)
│   ├── create_organizer.py      # Production CLI to create clubs & organizers
│   ├── create_admin.py          # Production CLI to create SKS admin accounts
│   ├── requirements.txt
│   └── Dockerfile
├── frontend/
│   ├── public/                  # Favicon & static assets
│   ├── src/
│   │   ├── api/                 # HTTP client & domain service wrappers
│   │   ├── components/          # Layout, EventCard, ClubRating, FollowedClubsDialog, dialogs, icons
│   │   ├── context/             # AuthContext, LanguageContext, ThemeContext
│   │   ├── hooks/               # Club engagement store, followed clubs, ratings, document title
│   │   ├── lib/                 # i18n (EN/TR), time & conflict detection, filters, Google Calendar
│   │   └── pages/               # EventFeed, EventDetails, MyEvents, WordleGame, ClubDashboard, EventEditor, AdminPage, LoginRegister
│   ├── nginx.conf               # Production SPA + /api reverse proxy config
│   ├── Dockerfile
│   └── package.json
├── deploy/
│   └── README.md                # Step-by-step production deployment guide (Cloudflare Tunnel)
└── process-docs/                # Course engineering artifacts (D1–D4)
    ├── Team3_D1_SDP.pdf         # Software Development Plan
    ├── Team3_D2_SRS.pdf         # Software Requirements Specification
    ├── Team3_D3_SDD.pdf         # Software Design Document
    └── Team3_D4_TPI.pdf         # Test Plan & Implementation
```

---

## Quick Start (Local Development)

### Prerequisites
- **Docker** (for PostgreSQL)
- **Python 3.11+**
- **Node.js `>=20.19.0` or `>=22.12.0`**

### 1. Start PostgreSQL
From the repository root:

```bash
docker compose up -d
```

This starts PostgreSQL 15 on `localhost:5432` (`unipulse_db` / `unipulse_user` / `unipulse_password`).

### 2. Run the Backend API

```bash
cd backend
python -m venv .venv
```

Activate the virtual environment:
- **macOS / Linux:** `source .venv/bin/activate`
- **Windows (PowerShell):** `.\.venv\Scripts\Activate.ps1`

Install dependencies, configure `.env`, seed sample data, and start FastAPI:

```bash
pip install -r requirements.txt
cp .env.example .env
python seed.py
uvicorn app.main:app --reload --port 8000
```

- API base URL: `http://localhost:8000/api`
- Interactive Swagger UI: `http://localhost:8000/docs`

### 3. Run the Frontend

In a second terminal:

```bash
cd frontend
cp .env.example .env
npm install
npm run dev
```

Open **`http://localhost:5173`** in your browser.

### Seeded Development Accounts

Running `python seed.py` creates sample clubs, events, and test accounts (for local development only):

| Role | Email | Password | Club |
| --- | --- | --- | --- |
| Student | `ali.student@unipulse.edu` | `Student123` | — |
| Organizer | `ayse.organizer@unipulse.edu` | `Organizer123` | Computer Science Club |
| Organizer | `mehmet.organizer@unipulse.edu` | `Organizer123` | Music Society |

To create additional organizer or admin accounts via CLI:

```bash
python create_organizer.py --club "Robotics Club" --name "Jane Doe" --email jane@unipulse.edu
python create_admin.py --name "SKS Admin" --email admin@unipulse.edu
```

---

## Environment Variables

### Backend (`backend/.env`)

| Variable | Default | Description |
| --- | --- | --- |
| `DATABASE_URL` | `postgresql+psycopg2://unipulse_user:unipulse_password@localhost:5432/unipulse_db` | SQLAlchemy PostgreSQL connection string |
| `JWT_SECRET_KEY` | `change-me` | Signing key for HS256 JWT tokens (use ≥ 32 random chars in prod) |
| `JWT_EXPIRE_MINUTES` | `60` | Access token lifetime in minutes |
| `APP_TIMEZONE` | `Europe/Istanbul` | Timezone for event schedules and daily Wordle rollover |
| `CORS_ORIGINS` | `http://localhost:5173` | Comma-separated allowed frontend origins |
| `SQL_ECHO` | `false` | Enable SQLAlchemy query logging |

### Frontend (`frontend/.env`)

| Variable | Default | Description |
| --- | --- | --- |
| `VITE_API_URL` | `http://localhost:8000/api` | Base URL for backend API requests |

---

## API Overview

Full request/response schemas and error codes are documented in [`api-contract.json`](./api-contract.json).

| Domain | Endpoints |
| --- | --- |
| **Auth** | `POST /api/auth/register`, `POST /api/auth/login` |
| **Events** | `GET /api/events`, `GET /api/events/{id}`, `POST /api/events/{id}/register`, `DELETE /api/events/{id}/register` |
| **Clubs & Engagement** | `GET /api/clubs`, `GET /api/clubs/ratings`, `POST/DELETE /api/clubs/{id}/follow`, `PUT/DELETE /api/clubs/{id}/rating` |
| **Student Profile** | `GET /api/students/me/registrations`, `GET /api/students/me/clubs` |
| **Organizer** | `GET /api/organizer/events`, `POST /api/organizer/events`, `PUT /api/organizer/events/{id}`, `DELETE /api/organizer/events/{id}`, `GET /api/organizer/events/{id}/attendees` |
| **Admin (SKS)** | `GET/POST /api/admin/clubs`, `PATCH/DELETE /api/admin/clubs/{id}`, `GET/POST /api/admin/organizers`, `DELETE /api/admin/events/{id}` |
| **Daily Wordle** | `GET /api/game/today`, `POST /api/game/guess`, `GET /api/game/leaderboard` |

---

## Testing & Verification

An isolated Docker test environment (`docker-compose.test.yml`) runs against an ephemeral in-memory (`tmpfs`) PostgreSQL instance and never touches your development database.

```bash
# Run full pytest suite with coverage report
docker compose -f docker-compose.test.yml run --rm tests

# Run Locust load test (50 concurrent users, 60s)
docker compose -f docker-compose.test.yml run --rm load

# Tear down test containers
docker compose -f docker-compose.test.yml down
```

### Frontend Production Build Check

```bash
cd frontend
npm run build
```

---

## Production Deployment

UniPulse ships with a production Docker Compose stack (`docker-compose.prod.yml`) that builds the Nginx-served React frontend and FastAPI backend, keeps PostgreSQL isolated on the internal Docker network, and exposes HTTPS traffic exclusively via **Cloudflare Tunnel**.

```bash
cp .env.prod.example .env.prod
# Fill POSTGRES_PASSWORD, JWT_SECRET_KEY, and TUNNEL_TOKEN in .env.prod
docker compose -f docker-compose.prod.yml --env-file .env.prod up -d --build
```

> **Security note:** Never run `seed.py` in production — seeded test credentials are public. Provision real accounts with `create_admin.py` and `create_organizer.py`.

See [`deploy/README.md`](./deploy/README.md) for the complete server setup, Cloudflare DNS/Tunnel routing, backup, and maintenance guide.

---

## Documentation

| Document | Description |
| --- | --- |
| [`process-docs/Team3_D1_SDP.pdf`](./process-docs/Team3_D1_SDP.pdf) | Software Development Plan |
| [`process-docs/Team3_D2_SRS.pdf`](./process-docs/Team3_D2_SRS.pdf) | Software Requirements Specification |
| [`process-docs/Team3_D3_SDD.pdf`](./process-docs/Team3_D3_SDD.pdf) | Software Design Document |
| [`process-docs/Team3_D4_TPI.pdf`](./process-docs/Team3_D4_TPI.pdf) | Test Plan & Implementation |
| [`api-contract.json`](./api-contract.json) | REST API Contract |
| [`deploy/README.md`](./deploy/README.md) | Production Deployment Guide |
