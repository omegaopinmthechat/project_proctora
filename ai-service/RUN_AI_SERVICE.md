```powershell
Set-Location C:\project_proctora\ai-service
uv sync
uv run dev
```

Or run uvicorn directly:

```powershell
uv run uvicorn app.main:app --host 0.0.0.0 --port 8000 --reload
```
