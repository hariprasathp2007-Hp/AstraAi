# Astra AI

**Your ideas. Infinite possibilities.**

Astra AI is a local-first chat application with a React + Vite frontend and a FastAPI backend. It runs `HuggingFaceTB/SmolLM2-135M-Instruct` on your own computer using Transformers and PyTorch. There are no API keys, paid inference services, or Ollama dependency.

## Requirements

- Windows 10/11, 64-bit.
- Python 3.11 (recommended) and Node.js 20 LTS or newer. Install both from their official websites if missing, then reopen PowerShell.
- Internet access for the first model download. No Hugging Face account or token is needed for this public model.
- About 2 GB of free disk space for the model cache, plus space for Python and npm packages.
- **Memory:** 8 GB or more of system RAM is recommended for CPU inference. A compatible CUDA GPU is used automatically when PyTorch detects one. CPU generation is local; speed depends on the machine.

PyTorch's standard Windows installation works on CPU and requires no CUDA setup. To use a GPU, first install the PyTorch build compatible with your CUDA setup using the official PyTorch selector, then install the remaining packages below.

## Check prerequisites (PowerShell)

```powershell
python --version
node --version
npm --version
```

If `python` is not recognized, install Python 3.11 from [python.org](https://www.python.org/downloads/windows/) and enable **Add python.exe to PATH**. If `node` or `npm` is missing, install Node.js LTS from [nodejs.org](https://nodejs.org/en/download/). Reopen PowerShell after installation. You can also use the Python launcher (`py -3.11`) if it is installed.

## Install

Run these commands from the project root (`AstraAi`):

```powershell
# Create and activate the backend virtual environment
python -m venv .\backend\.venv
.\backend\.venv\Scripts\Activate.ps1

# If PowerShell blocks activation, allow it for this terminal only:
# Set-ExecutionPolicy -Scope Process -ExecutionPolicy Bypass
# Then activate again.

python -m pip install --upgrade pip
python -m pip install -r .\backend\requirements.txt

# Install frontend dependencies
Set-Location .\frontend
npm install
Set-Location ..
```

## Run locally

Open **two PowerShell terminals** in the project root.

Terminal 1 — FastAPI:

```powershell
.\backend\.venv\Scripts\Activate.ps1
Set-Location .\backend
python -m uvicorn main:app --host 127.0.0.1 --port 8000
```

Terminal 2 — Vite:

```powershell
Set-Location .\frontend
npm run dev
```

Open **http://127.0.0.1:5173**. The Vite development server proxies `/api/*` to FastAPI on `http://127.0.0.1:8000`; for example, the browser's `POST /api/chat` request reaches backend `POST /chat`.

## Check the API

Health check (server starts without loading the model):

```powershell
Invoke-RestMethod http://127.0.0.1:8000/health
```

Chat request (this triggers the first model download and load):

```powershell
$body = @{
    messages = @(
        @{ role = "user"; content = "Say hello and tell me one interesting fact about space." }
    )
} | ConvertTo-Json -Depth 5

Invoke-RestMethod -Uri http://127.0.0.1:8000/chat -Method Post `
    -ContentType "application/json" -Body $body
```

An empty message is rejected with HTTP 422:

```powershell
$invalid = '{"messages":[{"role":"user","content":"   "}]}'
Invoke-RestMethod -Uri http://127.0.0.1:8000/chat -Method Post `
    -ContentType "application/json" -Body $invalid
```

`GET /health` reports `not_loaded`, `loading`, `ready`, or `error`. The browser settings panel shows the same local model status. The model is loaded once per backend process, on the first chat request. The first request downloads several gigabytes and can take a while; keep the server running and the browser will show a loading indicator. Model files are cached locally by Hugging Face Transformers for later runs. After the cache is complete, the model can run without internet; set `HF_HUB_OFFLINE=1` and `TRANSFORMERS_OFFLINE=1` in the backend terminal to require offline cache access.

## Configuration and privacy

Optional backend environment variables:

- `ASTRA_MAX_INPUT_TOKENS` (default `2048`)
- `ASTRA_MAX_NEW_TOKENS` (default `256`)
- `ASTRA_MAX_MESSAGE_CHARS` (default `12000`)
- `ASTRA_MAX_HISTORY_MESSAGES` (default `32`)
- `ASTRA_MODEL_CACHE` (optional custom model cache directory)
- `ASTRA_DEVICE` (`auto` by default; `cpu` forces CPU inference, `cuda` requires an available CUDA-enabled PyTorch install)

The browser sends chat content only to the local FastAPI server. Inference is performed on this computer. The UI loads DM Sans and Manrope from Google Fonts when internet access is available; system fonts are used if they are unavailable.

## Verification notes

The project is configured for local installation and inference. Dependency installation, frontend build, API checks, and real model inference must be run on a computer with Python, Node.js, and (for a chat response) sufficient memory and the model downloaded. A successful health response alone does not mean model inference has been tested.
