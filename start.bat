@echo off
echo Starting RESINBYUNZE E-Commerce Server...
set PATH=C:\Users\Dell\.local\bin;%PATH%
.venv\Scripts\uvicorn.exe app.main:app --host 127.0.0.1 --port 8000 --reload
