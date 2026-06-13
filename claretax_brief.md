# ClareTax — Project Brief for New Claude Chat
> Paste or upload this file at the start of any new chat to resume instantly.

---

## What This Project Is
ClareTax is a CPA-quality 2025 tax filing assistant built in React (Claude.ai artifact) with a FastAPI Python backend. It conducts a structured interview, parses uploaded tax documents (W-2, 1099-*, 1098, K-1, etc.), and computes a complete federal + state return with every deduction and credit the filer qualifies for.

**Current version: 4.1.0** · Tax year: 2025 · Filing year: 2026

---

## File Inventory (7 files, all complete and working)

| File | Lines | Purpose |
|------|-------|---------|
| `ClareTax.jsx` | 1110 | React frontend — runs in Claude.ai or points at FastAPI |
| `claretax_main.py` | 283 | FastAPI app — 4 routes, CORS, Anthropic SDK |
| `claretax_tax_service.py` | 794 | 30+ deterministic tax calculation functions |
| `claretax_interview_service.py` | 417 | System prompt, response parser, doc mapper |
| `claretax_schemas.py` | 234 | Pydantic models |
| `claretax_requirements.txt` | 21 | Python deps |
| `claretax_README.md` | 266 | Architecture + setup guide |

---

## Architecture

```
ClareTax.jsx  (React frontend)
  │
  ├─ API_CONFIG.mode = "direct"   → calls api.anthropic.com from browser (Claude.ai)
  └─ API_CONFIG.mode = "backend"  → calls FastAPI server (production)
       │
       ├─ POST /api/v1/interview        (claretax_main.py → claretax_interview_service.py)
       ├─ POST /api/v1/documents/parse  (claretax_main.py → Claude vision API)
       ├─ POST /api/v1/calculate        (claretax_main.py → claretax_tax_service.py)
       └─ GET  /api/v1/health
```

**Key design principle:** AI = interview conductor only. All arithmetic is deterministic Python in `claretax_tax_service.py`. The backend verifies and patches AI TAXSUMMARY output before returning it.

---

## Current State (as of last session)

### ✅ Fully working
- Complete 22-step structured tax interview with widget system (choice, toggle, number, year, multi, text)
- Document upload + OCR parsing (W-2, 1099-NEC, 1099-INT, 1099-DIV, 1099-B, 1099-R, 1098, 1098-E, 1098-T, SSA-1099, K-1)
- Document cross-validation (EIN format, SS withholding math, year check, confidence scoring)
- Pre-fill from documents → interview confirmation flow
- All 50 states + D.C. tax rates
- Federal bracket tax, SE tax, QBI §199A, LTCG rates, NIIT, Additional Medicare Tax
- SS benefit taxation (0/50/85% tiers)
- SALT cap ($40,000, 2025 OBBBA phase-out $500K–$530K AGI)
- All credits: CTC, Additional CTC, EITC, Child Care, AOC, LLC, energy (25C/25D), EV (30D/25E), Adoption, Saver's, Foreign Tax
- Capital loss netting + $3,000 deduction + carryforward
- Wash sale flag, AMT screening, hobby loss flag
- Edit any previous answer → recalculate from that point
- Retry banner on connection error
- Copy summary to clipboard button
- Dashboard with lifetime savings history
- Lucide-react icons (no external CSS deps)
- Model: `claude-sonnet-4-6` (current, correct)

### 🔧 Known improvements to make
1. **State graduated brackets** — `calc_state_tax()` uses flat-rate exact for flat states, ~70% effective rate approximation for graduated states. Replace with full bracket tables per state for production accuracy.
2. **Session persistence** — conversation history lives in React state only; adding Redis/DB would allow resuming sessions.
3. **Rate limiting** — no rate limiting on FastAPI endpoints yet; add `slowapi` before public deployment.
4. **Form 8812** — Additional CTC calculation is simplified; full Form 8812 logic (tax liability offset) would improve accuracy for edge cases.
5. **MFS SALT cap** — Set to $5,000 flat; OBBBA MFS treatment may need further IRS guidance.

---

## Key Code Locations

### To change from Claude.ai to FastAPI (literally 2 lines):
```js
// ClareTax.jsx line ~30
const API_CONFIG = {
  mode: "backend",                       // ← change from "direct"
  backendUrl: "http://localhost:8000",   // ← your server URL
};
```

### Interview system prompt: `claretax_interview_service.py` → `build_system_prompt()`
### Tax calculation entry point: `claretax_tax_service.py` → `calculate_full_return(inp)`
### Document validation: `claretax_interview_service.py` → `validate_parsed_document(doc)`
### AI response parser: `claretax_interview_service.py` → `parse_interview_response(text)`

---

## 2025 Tax Rules Implemented
- Standard deductions: $15K single / $30K MFJ / $22.5K HOH
- Age 65+ add-on: $2,000 single/HOH · $1,600 MFJ per person
- SALT: $40K cap (AGI ≤$500K), phases to $10K at $530K (2025 OBBBA)
- SE tax: 15.3% × 92.35%; SS caps at $176,100; 50% deductible
- QBI: 20% of net SE; phase-out $197,300/$394,600 MFJ
- LTCG: 0%/15%/20% based on taxable income position
- NIIT: 3.8% on NII above $200K/$250K
- Additional Medicare: 0.9% above $200K/$250K
- CTC: $2,000/child; phase-out $200K/$400K; Add. CTC $1,700 refundable
- EITC: up to $7,830; investment income limit $11,600
- AOC: $2,500 (40% refundable); LLC: $2,000
- Solar 25D: 30% no cap; Heat pump 25C: 30% max $2K; Insulation: $1,200 cap
- New EV 30D: $7,500; Used EV 25E: $4,000
- Saver's Credit: 10/20/50% tiers
- Adoption: $16,810; phase-out $252K–$292K
- AMT exemption: $88,100/$137,000 MFJ; phase-out $626,350/$1,252,700
- Tip/overtime income exclusions (2025 OBBBA)

---

## How to Start a New Chat

Paste this at the top:
> "I'm continuing work on ClareTax, a tax filing app. Here's the project brief: [attach this file]. The last thing we worked on was [describe]. The files are complete and working — here's what I need next: [your request]."

Then attach or paste whichever specific file you want to edit. You don't need to paste all 7 files — only the one being changed.

---

## FastAPI Quick Start
```bash
export ANTHROPIC_API_KEY=sk-ant-...
pip install -r claretax_requirements.txt
uvicorn claretax_main:app --reload --port 8000
```
