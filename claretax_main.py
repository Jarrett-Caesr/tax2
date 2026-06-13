"""
claretax_main.py — ClareTax FastAPI Backend
Run with: uvicorn claretax_main:app --reload --port 8000

Endpoints:
  GET  /api/v1/health           — health check
  POST /api/v1/interview        — AI interview turn (streams through Claude)
  POST /api/v1/documents/parse  — parse a tax document image or PDF
  POST /api/v1/calculate        — deterministic tax calculation (no AI)
"""
from __future__ import annotations
import os
import json
import base64
import anthropic

from fastapi import FastAPI, HTTPException, UploadFile, File
from fastapi.middleware.cors import CORSMiddleware
from pydantic import BaseModel
from typing import Optional, List, Any

from claretax_schemas import (
    InterviewRequest, InterviewResponse,
    ParseDocumentRequest, ParseDocumentResponse,
    TaxCalculationInput, TaxCalculationResult,
)
from claretax_interview_service import (
    build_system_prompt,
    DOC_PARSE_SYSTEM,
    parse_interview_response,
    validate_parsed_document,
    map_document_to_prefill,
    verify_and_patch_summary,
    TAX_YEAR,
)
from claretax_tax_service import calculate_full_return

# ─── App setup ────────────────────────────────────────────────────────────────

app = FastAPI(
    title="ClareTax API",
    description="Professional tax filing backend — 2025 tax year",
    version="4.0.0",
)

# CORS — update allow_origins for production (replace "*" with your frontend domain)
app.add_middleware(
    CORSMiddleware,
    allow_origins=["*"],
    allow_credentials=True,
    allow_methods=["*"],
    allow_headers=["*"],
)

# Anthropic client — reads ANTHROPIC_API_KEY from environment
client = anthropic.Anthropic(api_key=os.environ.get("ANTHROPIC_API_KEY", ""))

MODEL = "claude-sonnet-4-6"


# ─── Helpers ──────────────────────────────────────────────────────────────────

def _detect_filing_status(messages: list) -> str:
    """
    Best-effort extraction of filing status from conversation history.
    Used by verify_and_patch_summary.
    """
    keywords = {
        "married filing jointly": "mfj",
        "mfj": "mfj",
        "head of household": "hoh",
        "hoh": "hoh",
        "married filing separately": "mfs",
        "mfs": "mfs",
        "qualifying surviving spouse": "qss",
        "qss": "qss",
    }
    full_text = " ".join(
        (m.content if isinstance(m.content, str) else "")
        for m in messages
    ).lower()
    for phrase, status in keywords.items():
        if phrase in full_text:
            return status
    return "single"


# ─── Routes ───────────────────────────────────────────────────────────────────

@app.get("/api/v1/health")
async def health():
    """Health check — confirms the server is running and Anthropic key is set."""
    key_set = bool(os.environ.get("ANTHROPIC_API_KEY"))
    return {
        "status": "ok",
        "tax_year": TAX_YEAR,
        "model": MODEL,
        "anthropic_key_configured": key_set,
    }


@app.post("/api/v1/interview", response_model=InterviewResponse)
async def interview(req: InterviewRequest):
    """
    Run one turn of the ClareTax tax interview.

    The frontend sends the full conversation history (messages[]) plus optional
    state_code and pre_filled_fields. This endpoint:
      1. Builds the system prompt with state-specific rules and pre-fill hints.
      2. Calls the Claude API.
      3. Parses the response for widgets, quick replies, and TAXSUMMARY.
      4. If a TAXSUMMARY is present, runs server-side arithmetic verification.
      5. Returns the (patched) full response text to the frontend.
    """
    if not client.api_key:
        raise HTTPException(status_code=500, detail="ANTHROPIC_API_KEY not configured on server.")

    system_prompt = build_system_prompt(
        state_code=req.state_code,
        pre_filled=req.pre_filled_fields or {},
    )

    # Convert messages to Anthropic SDK format
    sdk_messages = []
    for msg in req.messages:
        if isinstance(msg.content, str):
            sdk_messages.append({"role": msg.role, "content": msg.content})
        else:
            # Content blocks (e.g. document + text for the first message)
            sdk_messages.append({"role": msg.role, "content": msg.content})

    try:
        response = client.messages.create(
            model=MODEL,
            max_tokens=req.max_tokens,
            system=system_prompt,
            messages=sdk_messages,
        )
    except anthropic.AuthenticationError:
        raise HTTPException(status_code=401, detail="Invalid Anthropic API key.")
    except anthropic.RateLimitError:
        raise HTTPException(status_code=429, detail="Anthropic rate limit reached — please retry in a moment.")
    except anthropic.APIError as e:
        raise HTTPException(status_code=502, detail=f"Anthropic API error: {str(e)}")

    full_text = "".join(
        block.text for block in response.content if hasattr(block, "text")
    )

    # Parse response
    parsed = parse_interview_response(full_text)

    # Server-side arithmetic verification when summary is present
    if parsed["has_summary"] and parsed["summary"]:
        filing_status = _detect_filing_status(req.messages)
        patched = verify_and_patch_summary(
            parsed["summary"],
            state_code=req.state_code,
            filing_status=filing_status,
        )
        # Re-inject patched summary into the response text
        patched_json = json.dumps(patched, separators=(",", ":"))
        full_text = full_text.replace(
            full_text[full_text.find("<TAXSUMMARY>"):full_text.find("</TAXSUMMARY>") + len("</TAXSUMMARY>")],
            f"<TAXSUMMARY>{patched_json}</TAXSUMMARY>",
        )

    return InterviewResponse(
        content=full_text,
        step_complete=parsed["has_summary"],
    )


@app.post("/api/v1/documents/parse", response_model=ParseDocumentResponse)
async def parse_document(req: ParseDocumentRequest):
    """
    Parse a tax document (W-2, 1099-*, 1098, K-1, SSA-1099, etc.).
    Accepts base64-encoded PDF or image data.
    Returns structured field extraction, validation flags, and pre-fill mapping.
    """
    if not client.api_key:
        raise HTTPException(status_code=500, detail="ANTHROPIC_API_KEY not configured on server.")

    # Build content block based on MIME type
    if req.mime_type == "application/pdf":
        content_block = {
            "type": "document",
            "source": {
                "type": "base64",
                "media_type": "application/pdf",
                "data": req.data,
            },
        }
    elif req.mime_type.startswith("image/"):
        content_block = {
            "type": "image",
            "source": {
                "type": "base64",
                "media_type": req.mime_type,
                "data": req.data,
            },
        }
    else:
        raise HTTPException(
            status_code=415,
            detail=f"Unsupported media type: {req.mime_type}. Use PDF or image.",
        )

    try:
        response = client.messages.create(
            model=MODEL,
            max_tokens=900,
            system=DOC_PARSE_SYSTEM,
            messages=[{
                "role": "user",
                "content": [
                    content_block,
                    {"type": "text", "text": "Extract all tax fields from this document. Return only JSON."},
                ],
            }],
        )
    except anthropic.APIError as e:
        raise HTTPException(status_code=502, detail=f"Document parse error: {str(e)}")

    raw = "".join(block.text for block in response.content if hasattr(block, "text"))

    # Strip markdown fences if the model added them
    clean = raw.replace("```json", "").replace("```", "").strip()

    try:
        parsed_doc = json.loads(clean)
    except json.JSONDecodeError:
        raise HTTPException(status_code=422, detail="Could not parse document — try a clearer photo or PDF.")

    validation  = validate_parsed_document(parsed_doc)
    pre_filled  = map_document_to_prefill(parsed_doc)

    return ParseDocumentResponse(
        parsed=parsed_doc,
        validation=validation,
        pre_filled_fields=pre_filled,
    )


@app.post("/api/v1/documents/parse-upload", response_model=ParseDocumentResponse)
async def parse_document_upload(file: UploadFile = File(...)):
    """
    Alternative document parse endpoint that accepts a raw file upload
    instead of base64 — useful for server-to-server or direct form posts.
    """
    allowed = {"application/pdf", "image/jpeg", "image/jpg", "image/png", "image/heic", "image/webp"}
    mime = file.content_type or ""
    if mime not in allowed and not mime.startswith("image/"):
        raise HTTPException(status_code=415, detail=f"Unsupported file type: {mime}")

    contents = await file.read()
    if len(contents) > 20 * 1024 * 1024:
        raise HTTPException(status_code=413, detail="File too large — maximum 20 MB.")

    b64 = base64.b64encode(contents).decode("utf-8")

    req = ParseDocumentRequest(data=b64, mime_type=mime, filename=file.filename or "upload")
    return await parse_document(req)


@app.post("/api/v1/calculate")
async def calculate(req: TaxCalculationInput):
    """
    Deterministic tax calculation — no AI involved.
    Accepts structured tax data and returns a complete federal + state return.
    Useful for: verification of AI output, batch processing, testing.
    """
    try:
        result = calculate_full_return(req)
    except Exception as e:
        raise HTTPException(status_code=422, detail=f"Calculation error: {str(e)}")
    return result


# ─── Dev entry point ──────────────────────────────────────────────────────────
if __name__ == "__main__":
    import uvicorn
    uvicorn.run("claretax_main:app", host="0.0.0.0", port=8000, reload=True)
