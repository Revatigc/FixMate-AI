# FixMate AI

A maintenance intake and request tracking app with a voice-capable assistant, a review-before-submit flow, and SQLite-backed tickets.

## Features

- Responsive resident workspace with assistant, open requests, and activity views.
- Speech recognition using the browser Web Speech API (Chrome/Edge), with text input available everywhere and speech synthesis left to the browser.
- English/Hinglish voice recognition selector.
- Review and edit issue, category, room, urgency, and requested time before submission.
- Tickets persist in SQLite and support Open, In Progress, and Resolved status updates.
- Optional Gemini structured JSON assistant via `GEMINI_API_KEY`; the app falls back to a clearly reported local intake parser if no key is configured or Gemini is unavailable.
- Confirmation required before a ticket is created.

## Run locally

The workspace's live preview uses Node.js 24, Fastify and its built-in SQLite API because Python is not installed in the current development environment. The Python FastAPI implementation is also included under `backend/` for the intended Python deployment.

1. Install Node.js 22+ and npm.
2. Run `npm install`.
3. Copy `.env.example` to `.env`, then optionally set `GEMINI_API_KEY` and `GEMINI_MODEL`.
4. Run `npm run dev`.
5. Open `http://localhost:3003`.

The Vite UI runs on port 3003 and the Fastify API runs on port 8000. SQLite is created at `data/fixmate.db`.

### Python FastAPI backend

Use Python 3.10+, then run:

```bash
python -m venv .venv
# Windows: .venv\Scripts\activate
# macOS/Linux: source .venv/bin/activate
pip install -r requirements.txt
uvicorn backend.main:app --reload --port 8000
```

Set `DATABASE_PATH` for another SQLite file. The FastAPI version implements the same `/api/health`, `/api/assistant`, `/api/tickets`, and `/api/tickets/{id}` API contract.

## API

- `GET /api/health` — backend and assistant mode.
- `POST /api/assistant` — `{ "text": "The kitchen tap is leaking, room 204", "language": "English" }`; returns a response and editable draft.
- `GET /api/tickets` — persisted ticket list.
- `POST /api/tickets` — validated ticket draft; creates an Open ticket only after the resident confirms.
- `PATCH /api/tickets/{id}` — `{ "status": "In Progress" }`.

## Notes

Speech recognition is provided by the user's browser and may require a network connection/browser permission. No voice recording is saved. Without a Gemini key the assistant uses transparent, conservative category and urgency matching; it does not call that path an LLM. This starter is intended for a single building demo and does not include resident authentication or multi-tenant authorization yet.
