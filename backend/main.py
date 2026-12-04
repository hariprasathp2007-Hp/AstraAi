import os
import threading
from typing import Literal

import torch
from fastapi import FastAPI, HTTPException
from fastapi.middleware.cors import CORSMiddleware
from pydantic import BaseModel, ConfigDict, Field, field_validator
from transformers import AutoModelForCausalLM, AutoTokenizer


MODEL_ID = "HuggingFaceTB/SmolLM2-135M-Instruct"
DEVICE_PREFERENCE = os.getenv("ASTRA_DEVICE", "auto").strip().lower()
MAX_INPUT_TOKENS = int(os.getenv("ASTRA_MAX_INPUT_TOKENS", "2048"))
MAX_NEW_TOKENS = int(os.getenv("ASTRA_MAX_NEW_TOKENS", "256"))
MAX_MESSAGE_CHARS = int(os.getenv("ASTRA_MAX_MESSAGE_CHARS", "12000"))
MAX_HISTORY_MESSAGES = int(os.getenv("ASTRA_MAX_HISTORY_MESSAGES", "32"))
MODEL_CACHE = os.getenv("ASTRA_MODEL_CACHE")

app = FastAPI(title="Astra AI API", version="1.0.0")
app.add_middleware(
    CORSMiddleware,
    allow_origins=["http://localhost:5173", "http://127.0.0.1:5173"],
    allow_credentials=False,
    allow_methods=["GET", "POST"],
    allow_headers=["Content-Type"],
)

_tokenizer = None
_model = None
_device = None
_model_status = "not_loaded"
_model_error = None
_load_lock = threading.Lock()
_inference_lock = threading.Lock()


class ChatMessage(BaseModel):
    model_config = ConfigDict(extra="forbid")

    role: Literal["user", "assistant"]
    content: str = Field(min_length=1, max_length=MAX_MESSAGE_CHARS)

    @field_validator("content")
    @classmethod
    def content_must_not_be_blank(cls, value: str) -> str:
        if not value.strip():
            raise ValueError("Message content cannot be blank.")
        return value


class ChatRequest(BaseModel):
    model_config = ConfigDict(extra="forbid")

    messages: list[ChatMessage] = Field(
        min_length=1, max_length=MAX_HISTORY_MESSAGES
    )

    @field_validator("messages")
    @classmethod
    def last_message_must_be_from_user(
        cls, messages: list[ChatMessage]
    ) -> list[ChatMessage]:
        if messages[-1].role != "user":
            raise ValueError("The latest message must be from the user.")
        return messages


class ChatResponse(BaseModel):
    response: str


def _load_model() -> None:
    global _tokenizer, _model, _device, _model_status, _model_error

    if _model is not None:
        return

    with _load_lock:
        if _model is not None:
            return

        _model_status = "loading"
        _model_error = None
        try:
            if DEVICE_PREFERENCE not in {"auto", "cpu", "cuda"}:
                raise ValueError("ASTRA_DEVICE must be 'auto', 'cpu', or 'cuda'.")
            if DEVICE_PREFERENCE == "cuda" and not torch.cuda.is_available():
                raise RuntimeError(
                    "ASTRA_DEVICE is set to cuda, but CUDA is not available in this PyTorch installation."
                )
            load_options = {"cache_dir": MODEL_CACHE} if MODEL_CACHE else {}
            tokenizer = AutoTokenizer.from_pretrained(MODEL_ID, **load_options)
            tokenizer.truncation_side = "left"
            use_cuda = DEVICE_PREFERENCE == "cuda" or (
                DEVICE_PREFERENCE == "auto" and torch.cuda.is_available()
            )
            device = torch.device("cuda" if use_cuda else "cpu")
            model_options = dict(load_options)
            if device.type == "cuda":
                model_options["torch_dtype"] = torch.float16
            model = AutoModelForCausalLM.from_pretrained(MODEL_ID, **model_options)
            model.to(device)
            model.eval()

            _tokenizer = tokenizer
            _model = model
            _device = device
            _model_status = "ready"
        except Exception as exc:
            _model_status = "error"
            message = str(exc)
            if isinstance(exc, (MemoryError, torch.cuda.OutOfMemoryError)):
                message = (
                    "There is not enough memory to load the model. Close other "
                    "applications or set ASTRA_DEVICE=cpu to use system memory."
                )
            elif "out of memory" in message.lower():
                message = (
                    "There is not enough memory to load the model. Close other "
                    "applications or set ASTRA_DEVICE=cpu to use system memory."
                )
            _model_error = message[:500]
            raise RuntimeError(_model_error) from exc


@app.get("/health")
def health() -> dict[str, object]:
    return {
        "status": "ok",
        "model": MODEL_ID,
        "model_status": _model_status,
        "device": str(_device) if _device is not None else None,
        "error": _model_error,
    }


@app.post("/chat", response_model=ChatResponse)
def chat(request: ChatRequest) -> ChatResponse:
    try:
        _load_model()
    except RuntimeError as exc:
        raise HTTPException(
            status_code=503,
            detail=f"Could not load the local model: {exc}",
        ) from exc

    messages = [
        {"role": message.role, "content": message.content}
        for message in request.messages
    ]
    try:
        with _inference_lock, torch.inference_mode():
            inputs = _tokenizer.apply_chat_template(
                messages,
                add_generation_prompt=True,
                tokenize=True,
                return_tensors="pt",
                truncation=True,
                max_length=MAX_INPUT_TOKENS,
            )
            inputs = inputs.to(_device)
            generated = _model.generate(
                inputs,
                max_new_tokens=MAX_NEW_TOKENS,
                do_sample=True,
                temperature=0.7,
                top_p=0.9,
                pad_token_id=_tokenizer.eos_token_id,
            )
            new_tokens = generated[0, inputs.shape[-1] :]
            response_text = _tokenizer.decode(
                new_tokens, skip_special_tokens=True
            ).strip()
    except torch.cuda.OutOfMemoryError as exc:
        if _device.type == "cuda":
            torch.cuda.empty_cache()
        raise HTTPException(
            status_code=503,
            detail="The model ran out of GPU memory while responding. Try a shorter conversation or restart the backend with ASTRA_DEVICE=cpu.",
        ) from exc
    except Exception as exc:
        raise HTTPException(
            status_code=500,
            detail=f"Local inference failed: {str(exc)[:300]}",
        ) from exc

    if not response_text:
        raise HTTPException(
            status_code=500,
            detail="The local model returned an empty response. Please try again.",
        )
    return ChatResponse(response=response_text)
