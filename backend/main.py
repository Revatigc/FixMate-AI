"""FastAPI production backend for FixMate AI. Run with: uvicorn backend.main:app --reload --port 8000"""
import json, os, re, sqlite3, uuid, urllib.request
from datetime import datetime, timezone
from pathlib import Path
from typing import Literal
from fastapi import FastAPI, HTTPException
from fastapi.middleware.cors import CORSMiddleware
from pydantic import BaseModel, Field

DB_PATH = Path(os.getenv("DATABASE_PATH", "./data/fixmate.db"))
DB_PATH.parent.mkdir(parents=True, exist_ok=True)
app = FastAPI(title="FixMate AI API", version="1.0.0")
app.add_middleware(CORSMiddleware, allow_origins=["http://localhost:3003"], allow_methods=["*"], allow_headers=["*"])

def connect():
    con = sqlite3.connect(DB_PATH); con.row_factory = sqlite3.Row; return con

with connect() as con:
    con.execute("CREATE TABLE IF NOT EXISTS tickets (id TEXT PRIMARY KEY, issue TEXT NOT NULL, category TEXT NOT NULL, location TEXT NOT NULL, urgency TEXT NOT NULL, preferred_time TEXT NOT NULL, status TEXT NOT NULL DEFAULT 'Open', created_at TEXT NOT NULL)")

class Intake(BaseModel):
    text: str = Field(min_length=3, max_length=1200)
    language: Literal["English", "Hinglish"] = "English"
class Draft(BaseModel):
    issue: str = Field(min_length=3, max_length=500)
    category: str = Field(min_length=1, max_length=80)
    location: str = Field(max_length=120)
    urgency: Literal["Low", "Medium", "High"]
    preferred_time: str = Field(min_length=1, max_length=100)
class TicketDraft(Draft): pass
class StatusUpdate(BaseModel): status: Literal["Open", "In Progress", "Resolved"]

def ticket_dict(row): return dict(row)
@app.get("/api/health")
def health(): return {"ok": True, "storage": "sqlite", "assistant": "gemini-configured" if os.getenv("GEMINI_API_KEY") else "local-intake"}
@app.get("/api/tickets")
def tickets():
    with connect() as con: return [ticket_dict(r) for r in con.execute("SELECT * FROM tickets ORDER BY created_at DESC")]
@app.post("/api/assistant")
def assistant(payload: Intake):
    text = payload.text.strip(); low = text.lower()
    api_key = os.getenv("GEMINI_API_KEY")
    if api_key:
        model = os.getenv("GEMINI_MODEL", "gemini-2.0-flash")
        prompt = {"systemInstruction": {"parts": [{"text": "You are FixMate, a careful maintenance intake assistant. Return JSON only: reply, issue, category, location, urgency, preferred_time. Summarize truthfully; do not invent location or facts. Infer urgency conservatively. Category must be General maintenance, Plumbing, Electrical, Carpentry, Appliance, or Other. Urgency must be Low, Medium, or High. Never claim a ticket was submitted."}]}, "contents": [{"role": "user", "parts": [{"text": f"Language: {payload.language}\nResident message: {text}"}]}], "generationConfig": {"responseMimeType": "application/json"}}
        try:
            request = urllib.request.Request(f"https://generativelanguage.googleapis.com/v1beta/models/{model}:generateContent", data=json.dumps(prompt).encode(), headers={"content-type": "application/json", "x-goog-api-key": api_key}, method="POST")
            with urllib.request.urlopen(request, timeout=12) as response:
                generated = json.loads(json.loads(response.read()).get("candidates", [])[0]["content"]["parts"][0]["text"])
            draft = Draft.model_validate({key: generated[key] for key in ("issue", "category", "location", "urgency", "preferred_time")})
            return {"reply": generated["reply"], "draft": draft.model_dump(), "source": "gemini"}
        except Exception:
            # Never expose provider internals or lose the intake request on a transient AI failure.
            pass
    category = "Plumbing" if re.search(r"water|tap|leak|pipe|drain|plumb", low) else "Electrical" if re.search(r"light|power|switch|socket|electric|fan", low) else "Carpentry" if re.search(r"door|lock|window|cabinet|furniture", low) else "Appliance" if re.search(r"ac|air.?condition|cool|heat|fridge", low) else "General maintenance"
    urgency = "High" if re.search(r"urgent|emergency|flood|spark|smoke|danger|asap", low) else "Medium" if re.search(r"today|soon|not working", low) else "Low"
    location = re.search(r"\b(?:room|unit|flat|apt|apartment)\s*(?:no\.?\s*)?[A-Za-z0-9-]+", text, re.I)
    draft = Draft(issue=text[:69].rstrip()+"…" if len(text)>72 else text, category=category, location=location.group(0) if location else "", urgency=urgency, preferred_time="As soon as possible" if urgency=="High" else "Flexible")
    return {"reply": f"I’ve got it. This sounds like a {category.lower()} request. Please review the details before I send it to your maintenance team.", "draft": draft.model_dump(), "source": "local-intake"}
@app.post("/api/tickets", status_code=201)
def create_ticket(payload: TicketDraft):
    ticket = {"id": "FM-"+uuid.uuid4().hex[:8].upper(), **payload.model_dump(), "status": "Open", "created_at": datetime.now(timezone.utc).isoformat()}
    with connect() as con: con.execute("INSERT INTO tickets VALUES (:id,:issue,:category,:location,:urgency,:preferred_time,:status,:created_at)", ticket)
    return ticket
@app.patch("/api/tickets/{ticket_id}")
def update_ticket(ticket_id: str, payload: StatusUpdate):
    with connect() as con:
        cur = con.execute("UPDATE tickets SET status=? WHERE id=?", (payload.status, ticket_id))
        row = con.execute("SELECT * FROM tickets WHERE id=?", (ticket_id,)).fetchone()
    if not cur.rowcount or row is None: raise HTTPException(404, "Ticket not found")
    return ticket_dict(row)
