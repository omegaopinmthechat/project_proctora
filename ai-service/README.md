# Proctora AI Service (`ai-service/`)

Stateless Python FastAPI + LangGraph + Gemini quiz-builder agent.

## Local Setup

1. Copy `.env.example` to `.env` (already created locally at `ai-service/.env`) and paste your Google AI Studio API key into `GOOGLE_API_KEY`.
2. Install dependencies with `uv`:
   ```bash
   cd ai-service
   uv sync
   ```
3. Run locally:
   ```bash
   uv run uvicorn app.main:app --host 0.0.0.0 --port 8000 --reload
   ```
4. Check health:
   ```bash
   curl http://localhost:8000/health
   ```
5. Lint & typecheck:
   ```bash
   uv run ruff check .
   uv run mypy app
   ```
