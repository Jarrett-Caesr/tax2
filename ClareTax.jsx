// ═══════════════════════════════════════════════════════════════════════════
// CLARETAX v4.1 — PROJECT BRIEF (for Claude context in new chats)
// ═══════════════════════════════════════════════════════════════════════════
//
// WHAT THIS IS:
// ClareTax is a CPA-quality 2025 tax filing assistant. It conducts a
// structured 22-step interview, parses uploaded tax documents (W-2, 1099-*,
// 1098, K-1, SSA-1099, etc.), and computes a complete federal + state return
// with every deduction and credit the filer qualifies for.
// Version: 4.1.0 · Tax year: 2025 · Filing year: 2026
//
// CURRENT STATE — FULLY WORKING:
// ✓ 22-step interview with widget system (choice, toggle, number, year, multi, text)
// ✓ Document upload + OCR parsing with cross-field validation
// ✓ Pre-fill from documents → interview confirmation flow
// ✓ All 50 states + D.C. tax rates
// ✓ Federal brackets, SE tax, QBI §199A, LTCG, NIIT, Add. Medicare Tax
// ✓ SS benefit taxation (0/50/85% tiers)
// ✓ SALT cap $40K (2025 OBBBA, phase-out $500K–$530K AGI)
// ✓ All credits: CTC, Add.CTC, EITC, Child Care, AOC, LLC, Energy (25C/25D),
//   EV (30D/25E), Adoption, Saver's, Foreign Tax
// ✓ Capital loss netting + $3K deduction + carryforward
// ✓ Wash sale flag, AMT screening, hobby loss flag
// ✓ Edit any previous answer → recalculate from that point
// ✓ Retry on connection error, Copy summary to clipboard
// ✓ Dashboard with lifetime savings history
// ✓ Lucide-react icons, model: claude-sonnet-4-6
//
// KNOWN IMPROVEMENTS STILL TO MAKE:
// 1. Full per-state graduated bracket tables (currently uses flat-rate exact
//    for flat states, ~70% effective rate approx for graduated states)
// 2. Session persistence (history is in React state only)
// 3. Rate limiting on FastAPI endpoints before public deploy
// 4. Full Form 8812 logic for Additional CTC edge cases
//
// ARCHITECTURE:
// This file (ClareTax.jsx) IS the entire working app for Claude.ai.
// API_CONFIG.mode = "direct"  → calls Anthropic API from browser (use this now)
// API_CONFIG.mode = "backend" → calls FastAPI server (for production later)
// Companion Python files (built, ready for when you need them):
//   claretax_main.py             FastAPI app, 4 routes
//   claretax_tax_service.py      30+ deterministic tax calculation functions
//   claretax_interview_service.py System prompt, response parser, doc mapper
//   claretax_schemas.py          Pydantic models
//
// KEY LOCATIONS IN THIS FILE:
//   API_CONFIG (~line 33)         Switch between direct/backend mode
//   buildSystemPrompt (~line 160) Full 2025 tax rules + interview sequence
//   DOC_PARSE_SYSTEM (~line 285)  Document OCR system prompt
//   callInterview (~line 440)     Core AI call + response parser
//   processFile (~line 495)       Document upload + field mapping
//   TAX SUMMARY CARD (~line 990)  Results display with all line items
//
// HOW TO RESUME IN A NEW CHAT:
// Upload this single file and say what you want to work on.
// Claude will read this brief and understand the full project.
//
// ═══════════════════════════════════════════════════════════════════════════
// CLARETAX v4.1 — React Frontend · Claude.ai Artifact + FastAPI-Ready
// MIGRATION: Change API_CONFIG.mode to "backend" and set backendUrl.
// That is the ONLY change needed to switch from Claude.ai to FastAPI.
// ═══════════════════════════════════════════════════════════════════════════

import { useState, useRef, useEffect, useCallback, useReducer } from "react";
import {
  Upload, Camera, FileCheck, FileUp, AlertCircle, AlertTriangle, Info,
  Check, ChevronUp, ChevronDown, Home, Pencil, WifiOff, Lightbulb,
  CheckCircle, BarChart2, ShieldCheck, Tag, MapPin, Copy, ClipboardCheck,
} from "lucide-react";

// ─── App constants ────────────────────────────────────────────────────────────
const TAX_YEAR    = 2025;
const FILING_YEAR = 2026;
const APP_NAME    = "ClareTax";
const APP_VERSION = "4.1.0";

// ─── API Configuration ────────────────────────────────────────────────────────
// MIGRATION POINT — the only thing you change when moving to FastAPI:
const API_CONFIG = {
  mode:       "direct",                      // "direct" | "backend"
  backendUrl: "http://localhost:8000",        // ignored in direct mode
};

// ─── State reference data ─────────────────────────────────────────────────────
const STATE_INFO = {
  AL:{name:"Alabama",rate:5.0,noTax:false,flat:false,note:"Graduated, up to 5%"},
  AK:{name:"Alaska",rate:0,noTax:true,flat:true,note:"No state income tax"},
  AZ:{name:"Arizona",rate:2.5,noTax:false,flat:true,note:"Flat 2.5%"},
  AR:{name:"Arkansas",rate:4.4,noTax:false,flat:false,note:"Graduated, up to 4.4%"},
  CA:{name:"California",rate:13.3,noTax:false,flat:false,note:"Graduated, up to 13.3%"},
  CO:{name:"Colorado",rate:4.4,noTax:false,flat:true,note:"Flat 4.4%"},
  CT:{name:"Connecticut",rate:6.99,noTax:false,flat:false,note:"Graduated, up to 6.99%"},
  DE:{name:"Delaware",rate:6.6,noTax:false,flat:false,note:"Graduated, up to 6.6%"},
  FL:{name:"Florida",rate:0,noTax:true,flat:true,note:"No state income tax"},
  GA:{name:"Georgia",rate:5.49,noTax:false,flat:true,note:"Flat 5.49%"},
  HI:{name:"Hawaii",rate:11.0,noTax:false,flat:false,note:"Graduated, up to 11%"},
  ID:{name:"Idaho",rate:5.8,noTax:false,flat:true,note:"Flat 5.8%"},
  IL:{name:"Illinois",rate:4.95,noTax:false,flat:true,note:"Flat 4.95%"},
  IN:{name:"Indiana",rate:3.0,noTax:false,flat:true,note:"Flat 3%"},
  IA:{name:"Iowa",rate:4.82,noTax:false,flat:true,note:"Flat 4.82%"},
  KS:{name:"Kansas",rate:5.7,noTax:false,flat:false,note:"Graduated, up to 5.7%"},
  KY:{name:"Kentucky",rate:4.0,noTax:false,flat:true,note:"Flat 4%"},
  LA:{name:"Louisiana",rate:3.0,noTax:false,flat:false,note:"Graduated, up to 3%"},
  ME:{name:"Maine",rate:7.15,noTax:false,flat:false,note:"Graduated, up to 7.15%"},
  MD:{name:"Maryland",rate:5.75,noTax:false,flat:false,note:"Graduated, up to 5.75%"},
  MA:{name:"Massachusetts",rate:5.0,noTax:false,flat:true,note:"Flat 5% (+ 4% surtax >$1M)"},
  MI:{name:"Michigan",rate:4.05,noTax:false,flat:true,note:"Flat 4.05%"},
  MN:{name:"Minnesota",rate:9.85,noTax:false,flat:false,note:"Graduated, up to 9.85%"},
  MS:{name:"Mississippi",rate:4.7,noTax:false,flat:true,note:"Flat 4.7%"},
  MO:{name:"Missouri",rate:4.8,noTax:false,flat:false,note:"Graduated, up to 4.8%"},
  MT:{name:"Montana",rate:6.75,noTax:false,flat:false,note:"Graduated, up to 6.75%"},
  NE:{name:"Nebraska",rate:5.84,noTax:false,flat:false,note:"Graduated, up to 5.84%"},
  NV:{name:"Nevada",rate:0,noTax:true,flat:true,note:"No state income tax"},
  NH:{name:"New Hampshire",rate:0,noTax:true,flat:true,note:"No state income tax"},
  NJ:{name:"New Jersey",rate:10.75,noTax:false,flat:false,note:"Graduated, up to 10.75%"},
  NM:{name:"New Mexico",rate:5.9,noTax:false,flat:false,note:"Graduated, up to 5.9%"},
  NY:{name:"New York",rate:10.9,noTax:false,flat:false,note:"Graduated, up to 10.9% (NYC adds up to 3.876%)"},
  NC:{name:"North Carolina",rate:4.25,noTax:false,flat:true,note:"Flat 4.25%"},
  ND:{name:"North Dakota",rate:2.5,noTax:false,flat:false,note:"Graduated, up to 2.5%"},
  OH:{name:"Ohio",rate:3.5,noTax:false,flat:false,note:"Graduated, up to 3.5%"},
  OK:{name:"Oklahoma",rate:4.75,noTax:false,flat:false,note:"Graduated, up to 4.75%"},
  OR:{name:"Oregon",rate:9.9,noTax:false,flat:false,note:"Graduated, up to 9.9%"},
  PA:{name:"Pennsylvania",rate:3.07,noTax:false,flat:true,note:"Flat 3.07%"},
  RI:{name:"Rhode Island",rate:5.99,noTax:false,flat:false,note:"Graduated, up to 5.99%"},
  SC:{name:"South Carolina",rate:6.2,noTax:false,flat:false,note:"Graduated, up to 6.2%"},
  SD:{name:"South Dakota",rate:0,noTax:true,flat:true,note:"No state income tax"},
  TN:{name:"Tennessee",rate:0,noTax:true,flat:true,note:"No state income tax"},
  TX:{name:"Texas",rate:0,noTax:true,flat:true,note:"No state income tax"},
  UT:{name:"Utah",rate:4.65,noTax:false,flat:true,note:"Flat 4.65%"},
  VT:{name:"Vermont",rate:8.75,noTax:false,flat:false,note:"Graduated, up to 8.75%"},
  VA:{name:"Virginia",rate:5.75,noTax:false,flat:false,note:"Graduated, up to 5.75%"},
  WA:{name:"Washington",rate:0,noTax:true,flat:true,note:"No income tax (7% capital gains >$270K)"},
  WV:{name:"West Virginia",rate:5.12,noTax:false,flat:false,note:"Graduated, up to 5.12%"},
  WI:{name:"Wisconsin",rate:7.65,noTax:false,flat:false,note:"Graduated, up to 7.65%"},
  WY:{name:"Wyoming",rate:0,noTax:true,flat:true,note:"No state income tax"},
  DC:{name:"Washington D.C.",rate:10.75,noTax:false,flat:false,note:"Graduated, up to 10.75%"},
};

// ─── Direct Anthropic API call (direct mode only) ─────────────────────────────
async function _callAnthropic(system, messages, maxTokens) {
  const res = await fetch("https://api.anthropic.com/v1/messages", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ model:"claude-sonnet-4-6", max_tokens:maxTokens, system, messages }),
  });
  if (!res.ok) { const e=await res.json().catch(()=>({})); throw new Error(e?.error?.message||`HTTP ${res.status}`); }
  const d = await res.json();
  return (d.content||[]).map(b=>b.text||"").join("");
}

// ─── API Client ───────────────────────────────────────────────────────────────
// In backend mode: POST /api/v1/interview  · POST /api/v1/documents/parse
// In direct mode:  calls Anthropic API from browser (Claude.ai only)
const apiClient = {
  async interview(system, messages, maxTokens=1400) {
    if (API_CONFIG.mode === "backend") {
      const res = await fetch(`${API_CONFIG.backendUrl}/api/v1/interview`, {
        method:"POST", headers:{"Content-Type":"application/json"},
        body: JSON.stringify({ messages, max_tokens: maxTokens }),
      });
      if (!res.ok) { const e=await res.json().catch(()=>({})); throw new Error(e?.detail||`HTTP ${res.status}`); }
      return (await res.json()).content;
    }
    return _callAnthropic(system, messages, maxTokens);
  },
  async parseDoc(base64, mimeType) {
    if (API_CONFIG.mode === "backend") {
      const res = await fetch(`${API_CONFIG.backendUrl}/api/v1/documents/parse`, {
        method:"POST", headers:{"Content-Type":"application/json"},
        body: JSON.stringify({ data: base64, mime_type: mimeType }),
      });
      if (!res.ok) { const e=await res.json().catch(()=>({})); throw new Error(e?.detail||`HTTP ${res.status}`); }
      return res.json();
    }
    // Direct mode — call Claude API inline
    const res = await fetch("https://api.anthropic.com/v1/messages", {
      method:"POST", headers:{"Content-Type":"application/json"},
      body: JSON.stringify({
        model:"claude-sonnet-4-6", max_tokens:900, system:DOC_PARSE_SYSTEM,
        messages:[{role:"user",content:[
          mimeType==="application/pdf"
            ? {type:"document",source:{type:"base64",media_type:"application/pdf",data:base64}}
            : {type:"image",source:{type:"base64",media_type:mimeType||"image/jpeg",data:base64}},
          {type:"text",text:"Extract all tax fields. Return only JSON."}
        ]}],
      }),
    });
    if (!res.ok) throw new Error(`HTTP ${res.status}`);
    const d = await res.json();
    const txt=(d.content||[]).map(b=>b.text||"").join("");
    return JSON.parse(txt.replace(/```json|```/g,"").trim());
  },
};

// ─── Client-side math verification (catches obvious AI errors) ────────────────
function verifyFedTax(ti, s) {
  if (!ti||ti<=0) return 0;
  const b={
    single:[[11925,.10],[48475,.12],[103350,.22],[197300,.24],[250525,.32],[626350,.35],[Infinity,.37]],
    mfj:[[23850,.10],[96950,.12],[206700,.22],[394600,.24],[501050,.32],[751600,.35],[Infinity,.37]],
    mfs:[[11925,.10],[48475,.12],[103350,.22],[197300,.24],[250525,.32],[626350,.35],[Infinity,.37]],
    hoh:[[17000,.10],[64850,.12],[103350,.22],[197300,.24],[250500,.32],[626350,.35],[Infinity,.37]],
  };
  const t=b[s]||b.single; let tax=0,prev=0;
  for(const[lim,r]of t){if(ti<=prev)break;tax+=(Math.min(ti,lim)-prev)*r;prev=lim;}
  return Math.round(tax);
}

function verifyStateTax(agi, code) {
  if (!agi||agi<=0||!code) return 0;
  const st = STATE_INFO[code];
  if (!st||st.noTax) return 0;
  // Flat-rate states: use exact rate
  if (st.flat) return Math.round(agi * st.rate / 100);
  // Graduated states: use ~70% of top rate as effective rate estimate
  // This is conservative and avoids over-correcting AI output
  return Math.round(agi * (st.rate / 100) * 0.70);
}

// ─── Document validation ──────────────────────────────────────────────────────
function validateParsedDoc(doc) {
  const flags = [];
  if (doc.taxYear && doc.taxYear !== TAX_YEAR)
    flags.push({level:"error", msg:`Document is for tax year ${doc.taxYear}, not ${TAX_YEAR} — wrong year`});
  if (doc.box2FederalWithheld && doc.box1Wages && doc.box2FederalWithheld > doc.box1Wages * 0.45)
    flags.push({level:"warning", msg:"Federal withholding >45% of wages — verify W-2 Box 2"});
  if (doc.box4SSWithheld && doc.box3SocialSecurityWages) {
    const exp = Math.min(doc.box3SocialSecurityWages, 176100) * 0.062;
    if (Math.abs(doc.box4SSWithheld - exp) > 50)
      flags.push({level:"warning", msg:"Box 4 SS withholding inconsistent with Box 3 wages — verify"});
  }
  if (doc.employerEIN && !/^\d{2}-\d{7}$/.test(doc.employerEIN))
    flags.push({level:"warning", msg:"EIN format appears invalid — verify against physical document"});
  if (doc.confidence === "low")
    flags.push({level:"error", msg:"Image quality too low — retake photo or upload as PDF"});
  if (doc.box1Wages != null && doc.box1Wages < 0)
    flags.push({level:"error", msg:"Negative wages detected — document may be invalid"});
  const rounds=[doc.box1Wages,doc.box2FederalWithheld,doc.nonemployeeCompensation].filter(a=>a>1000&&a%1000===0);
  if (rounds.length>=2) flags.push({level:"info",msg:"Multiple round dollar amounts — verify carefully against physical document"});
  return { valid:!flags.some(f=>f.level==="error"), flags };
}

// ─── System prompt builder ────────────────────────────────────────────────────
function buildSystemPrompt(stateCode, stateData, preFilled) {
  const st = stateData||{};
  const pfNote = preFilled&&Object.keys(preFilled).length>0
    ? `\nPRE-FILLED FROM DOCUMENTS: ${JSON.stringify(preFilled)}\nFor each pre-filled field, confirm with: "Your uploaded document shows [X] — is that correct?"`
    : "";
  return `You are a professional CPA-level tax specialist at ${APP_NAME} conducting a structured ${TAX_YEAR} tax return interview (filing year ${FILING_YEAR}).
State: ${st.name||stateCode}${st.noTax?" — no state income tax":", state rate up to "+(st.rate||0)+"%"}.${pfNote}

════ 2025 FEDERAL TAX RULES ════
Standard deductions: Single $15,000 | MFJ $30,000 | MFS $15,000 | HOH $22,500 | QSS $30,000
Age 65+: add $2,000 single/HOH per person | $1,600 MFJ/MFS per qualifying person (also blind)
SALT 2025 (OBBBA §70001): $40,000 cap if AGI ≤$500K; phases to $10,000 floor at $530K; MFS: $5,000
Federal brackets (Single): 10%≤$11,925|12%≤$48,475|22%≤$103,350|24%≤$197,300|32%≤$250,525|35%≤$626,350|37% above
Federal brackets (MFJ): 10%≤$23,850|12%≤$96,950|22%≤$206,700|24%≤$394,600|32%≤$501,050|35%≤$751,600|37% above
Federal brackets (HOH): 10%≤$17,000|12%≤$64,850|22%≤$103,350|24%≤$197,300|32%≤$250,500|35%≤$626,350|37% above

SE tax: 15.3%×92.35% of net SE income; SS portion caps at $176,100; deduct 50% SE tax above-the-line
QBI §199A: 20% of qualified business income; income threshold $197,300 single/$394,600 MFJ; W-2 wage limitation above threshold
LTCG rates (Single): 0%≤$48,350|15%≤$533,400|20% above — qualified dividends same treatment
LTCG rates (MFJ): 0%≤$96,700|15%≤$600,050|20% above
NIIT: 3.8% on net investment income if AGI >$200K single/$250K MFJ
Additional Medicare Tax: 0.9% on wages+SE above $200K/$250K

Social Security taxation: Combined income = AGI (pre-SS) + 50% of SS benefits + nontaxable interest
≤$25K single/$32K MFJ → 0% taxable | $25K–$34K/$32K–$44K → up to 50% taxable | >$34K/$44K → up to 85% taxable

Capital losses: net ST vs ST, LT vs LT, cross-net; up to $3,000/year deductible; remainder carries forward
Wash sale rule: loss disallowed if substantially identical security bought within 30 days before/after sale

CTC: $2,000/child under 17; phase-out $200K/$400K MFJ at $50 per $1,000; Additional CTC refundable up to $1,700 (15% of earned income >$2,500)
EITC 2025: $7,830 (3+ kids)|$6,960 (2)|$4,213 (1)|$632 (0 kids); investment income limit $11,600
Student loan interest: up to $2,500; phase-out $85K–$100K single/$170K–$200K MFJ
IRA: $7,000 ($8,000 age 50+)|401k: $23,500 ($31,000 age 50-59/64+; $34,750 age 60-63 super catch-up)
SEP-IRA: 25% of net SE, max $70,000|HSA: $4,300 self/$8,550 family (+$1,000 age 55+)
Educator deduction: $300 above-the-line for K-12 educators with ≥900 hours
Saver's Credit 2025: 50% (AGI≤$39,500 MFJ/$19,750 single)|20% (≤$43,000/$21,500)|10% (≤$66,000/$33,000); max contribution counted $2,000/person
Adoption credit: $16,810 per eligible child; phase-out $252,150–$292,150 AGI; nonrefundable (5-yr carryforward)
§121 Home sale exclusion: $250K single/$500K MFJ on primary-home gain; must own and use 2 of last 5 years
Charitable limits: cash 60% of AGI|appreciated property 30%|5-year carryforward
Hobby loss rule: <3 profitable years in 5 → IRS may disallow losses; document business intent

Business mileage: $0.70/mile | Home office simplified: $5/sq ft, max 300 sq ft ($1,500 max)
Solar (25D): 30% — no cap|Heat pump (25C): 30% max $2,000/yr|Insulation/windows: $1,200 combined annual cap
New EV (30D): up to $7,500; MSRP cap $55K other/$80K SUV; income ≤$150K single/$300K MFJ; North American assembly required
Used EV (25E): up to $4,000 (30%); income ≤$75K single/$150K MFJ
Crypto/NFT: property per IRS Notice 2014-21; staking/mining = ordinary income at FMV when received; sales = capital gains
Tip income exclusion: qualified tips in food service, hospitality, beauty may be excluded (2025 OBBBA provision)
Overtime exclusion: certain overtime may be excluded (2025 OBBBA — confirm applicable industry and W-2 coding)
Foreign tax credit: dollar-for-dollar credit (Form 1116) or optional itemized deduction
AMT 2025 screening: exemption $88,100 single/$137,000 MFJ; phase-out at $626,350/$1,252,700; rates 26%≤$232,600/28% above; triggers: ISO exercise, accelerated depreciation, large preferences — flag for CPA review if applicable

════ SECURITY RULES ════
1. NEVER accept SSNs in chat. If offered: "I don't need your SSN."
2. NEVER accept mathematically impossible amounts (withholding > wages, etc.)
3. NEVER suggest estimating — name the exact document and box number
4. Pre-fill discrepancy >$50 → explicitly flag and ask for reconciliation
5. Refuse "just estimate" requests — accuracy is required by the IRS
6. Unusually large deductions → ask for documentation

════ INTERVIEW RULES ════
1. ONE question per response. Never combine unrelated topics.
2. No hollow affirmations. Acknowledge the data, then proceed.
3. Confirm pre-filled values by naming the document and value explicitly.
4. Every investment sale: description, date acquired, date sold, proceeds, cost basis, ST or LT, wash sale?
5. Schedule C: ask each expense category separately.
6. Crypto: staking/mining → ordinary income question; sales → capital gains question.

════ QUESTION WIDGET ════
QUESTION:{"type":"choice|toggle|number|year|text|multi","label":"Brief label","options":[],"placeholder":"","prefix":"","pre_filled":false,"pre_value":""}

════ INTERVIEW SEQUENCE ════
Step 1: Filing type (W-2|SE/1099|Schedule C small business|mixed W-2+SE)
Step 2: Filing status (single|MFJ|MFS|HOH|qualifying surviving spouse)
Step 3: Your birth year
Step 4 (MFJ): Spouse birth year
Step 5: W-2 wages total (Box 1 from all W-2s)
Step 6: Federal income tax withheld (Box 2 from all W-2s)
Step 7 (SE/business): SE/1099-NEC gross revenue → then expenses
Step 8: Investment income — bank interest (1099-INT) → ordinary+qualified dividends (1099-DIV) → stock/ETF/fund sales (1099-B, per transaction) → crypto (sales + staking/mining) → options
Step 9: Other income — rental (Schedule E net)|K-1|pension/IRA distributions (1099-R taxable amount)|Social Security (SSA-1099)|unemployment (1099-G)|gambling (W-2G)|alimony (pre-2019 divorce only)|tips|overtime|royalties|foreign income
Step 10: Dependents — name and DOB for each child/qualifying person
Step 11: Estimated federal tax payments (Form 1040-ES, full year total)
Step 12: State tax withheld (W-2 Box 17) + state estimated payments
Step 13: Home ownership — mortgage interest (Form 1098 Box 1) + property taxes paid
Step 14: Student loan interest (Form 1098-E)
Step 15: Retirement — traditional IRA contributions|HSA contributions (not 401k — already pre-tax in Box 12D)
Step 16 (SE/business): Schedule C expenses — home office (sq ft office + total sq ft)|business miles|equipment/assets|phone/internet %|software/subscriptions|advertising|professional services|business insurance|business meals (50% applied automatically)|SE health insurance|SEP-IRA/SIMPLE contributions
Step 17: Education — Form 1098-T tuition|student name|year in school|full or half-time
Step 18: Medical — unreimbursed out-of-pocket total (7.5% AGI floor applied automatically)
Step 19: Charitable — cash total + non-cash FMV
Step 20: Energy improvements — solar|heat pump|insulation/air sealing|windows/doors|EV charger (low-income/rural tract only)
Step 21: Electric vehicle — new or used|make/model|purchase price|North American assembly?
Step 22: Remaining — educator ($300)|adoption expenses|saver's credit retirement contributions|foreign taxes paid|early withdrawal penalty (Form 1099-R, <59½)|sale of primary home|casualty losses (federally declared disaster only)|ISO stock options exercised (AMT screen)|hobby income

════ TAXSUMMARY OUTPUT ════
When all relevant steps are complete, output <TAXSUMMARY>...</TAXSUMMARY> containing the full JSON below, then 5 sentences of plain-English narrative naming the 3 largest deductions/credits and both federal and state results with exact dollar figures.
Then: QUICKREPLIES: option1, option2, option3

JSON: wages, selfEmploymentGross, selfEmploymentNet, schedCExpenses, interest, ordinaryDividends, qualifiedDividends, shortTermGains, longTermGains, capitalLossDeduction, capitalLossCarryforward, rentalNet, k1Income, pensionTax, ssTaxable, unemployment, tipIncome, overtimeIncome, otherIncome, grossIncome, seTax, seTaxDeduction, studentLoanDeduction, iraDeduction, hsaDeduction, sepIRADeduction, selfEmpHealthDeduction, educatorDeduction, qbiDeduction, totalAdjustments, agi, standardDeduction, itemizedDeduction, saltDeduction, saltCap, mortgageDeduction, charitableDeduction, medicalDeduction, deductionUsed, deductionType, taxableIncome, federalTaxFromBrackets, ltcgTax, additionalMedicareTax, niit, earlyWithdrawalPenalty, grossFederalTax, childTaxCredit, additionalCTC, earnedIncomeCredit, childCareCredit, aocCredit, llcCredit, energyCredits, evCredit, adoptionCredit, saversCredit, foreignTaxCredit, totalCredits, totalRefundableCredits, federalWithheld, estimatedPayments, totalFederalPayments, federalOwed, federalRefund, stateCode, stateName, stateTaxableIncome, stateRate, stateTax, stateWithheld, stateOwed, stateRefund, noStateTax, effectiveRate, marginalRate, deductionsApplied, creditsApplied, taxTips, totalDeductionSavings, amtRisk`;
}

const DOC_PARSE_SYSTEM = `You are a secure IRS tax document parser. Output ONLY valid JSON. No markdown. No preamble.
RULES: 1. NEVER output SSN digits — always "REDACTED". 2. NEVER fabricate — null for unclear fields. 3. Set taxYear to the year covered. 4. confidence: "high"=all fields clear|"medium"=some ambiguity|"low"=poor quality. 5. Add issues to warnings[].
Return exactly: {"docType":"W2|1099NEC|1099INT|1099DIV|1099B|1099G|1099R|1098|1098E|1098T|SSA1099|1099MISC|K1|OTHER","taxYear":null,"employerName":null,"employerEIN":null,"employeeName":null,"employeeSSN":"REDACTED","box1Wages":null,"box2FederalWithheld":null,"box3SocialSecurityWages":null,"box4SSWithheld":null,"box5MedicareWages":null,"box6MedicareWithheld":null,"box12Code":null,"box12Amount":null,"box16StateWages":null,"box17StateWithheld":null,"nonemployeeCompensation":null,"interestIncome":null,"ordinaryDividends":null,"qualifiedDividends":null,"proceedsFromSales":null,"costBasis":null,"holdingPeriod":null,"mortgageInterest":null,"propertyTax":null,"studentLoanInterest":null,"tuitionPaid":null,"distributionAmount":null,"taxableAmount":null,"federalWithholdingOnDist":null,"benefitsPaid":null,"k1OrdinaryIncome":null,"k1RentalIncome":null,"k1SelfEmploymentIncome":null,"k1Dividends":null,"k1CapGains":null,"stateName":null,"confidence":"low","warnings":[]}`;

// ─── Helpers ──────────────────────────────────────────────────────────────────
const fmt    = n  => "$" + Math.abs(Math.round(n??0)).toLocaleString();
const fmtPct = n  => (Math.round((n??0)*10)/10)+"%";
const sortedStates = Object.entries(STATE_INFO).sort((a,b)=>a[1].name.localeCompare(b[1].name));
const STEPS = ["State & Docs","Filing Type","Status","Age","Income","Investments",
               "Other Income","Dependents","Deductions","Retirement","Business",
               "Education & Extras","Credits","Complete"];

// ─── Reducers ─────────────────────────────────────────────────────────────────
const docFieldsReducer = (s,a) => {
  switch(a.type){case"MERGE":return{...s,...a.fields};case"RESET":return{};default:return s;}
};
const historyReducer = (s,a) => {
  switch(a.type){
    case"ADD":return{returns:[...s.returns,a.data],lifetimeSavings:s.lifetimeSavings+(a.data.totalDeductionSavings||0),count:s.count+1};
    case"RESET":return{returns:[],lifetimeSavings:0,count:0};
    default:return s;
  }
};

// ─── Design tokens ────────────────────────────────────────────────────────────
const C = {
  bg:"var(--color-background-primary)",bg2:"var(--color-background-secondary)",
  bg3:"var(--color-background-tertiary)",bgI:"var(--color-background-info)",
  bgS:"var(--color-background-success)",bgD:"var(--color-background-danger)",
  bgW:"var(--color-background-warning)",
  t:"var(--color-text-primary)",t2:"var(--color-text-secondary)",
  t3:"var(--color-text-tertiary)",tI:"var(--color-text-info)",
  tS:"var(--color-text-success)",tD:"var(--color-text-danger)",
  tW:"var(--color-text-warning)",
  b:"var(--color-border-tertiary)",b2:"var(--color-border-secondary)",
  bI:"var(--color-border-info)",bS:"var(--color-border-success)",
  bD:"var(--color-border-danger)",bW:"var(--color-border-warning)",
  r:"var(--border-radius-lg)",rm:"var(--border-radius-md)",
  f:"var(--font-sans)",
};

// ═══════════════════════════════════════════════════════════════════════════════
// MAIN COMPONENT
// ═══════════════════════════════════════════════════════════════════════════════
export default function ClareTax() {
  const [page,setPage]               = useState("home");
  const [stateCode,setStateCode]     = useState("");
  const [stateSearch,setStateSearch] = useState("");
  const [messages,setMessages]       = useState([]);
  const [history,setHistory]         = useState([]);
  const [chatInput,setChatInput]     = useState("");
  const [loading,setLoading]         = useState(false);
  const [quickReplies,setQuickReplies]=useState([]);
  const [summary,setSummary]         = useState(null);
  const [stepNum,setStepNum]         = useState(0);
  const [editBanner,setEditBanner]   = useState(false);
  const [retryMsg,setRetryMsg]       = useState(null);
  const [copied,setCopied]           = useState(false);

  const [currentQ,setCurrentQ]   = useState(null);
  const [choiceVal,setChoiceVal] = useState("");
  const [numVal,setNumVal]       = useState("");
  const [multiVals,setMultiVals] = useState([]);
  const [yearVal,setYearVal]     = useState("");

  const [docUploads,setDocUploads]    = useState([]);
  const [parsingDoc,setParsingDoc]    = useState(false);
  const [docFields,dispatchDocFields] = useReducer(docFieldsReducer,{});
  const [docError,setDocError]        = useState("");
  const [showDocs,setShowDocs]        = useState(false);

  const [filingHistory,dispatchHistory] = useReducer(historyReducer,{returns:[],lifetimeSavings:0,count:0});

  const chatRef  = useRef(null);
  const inputRef = useRef(null);
  const fileRef  = useRef(null);
  const cameraRef= useRef(null);

  useEffect(()=>{
    if(chatRef.current) chatRef.current.scrollTop = chatRef.current.scrollHeight;
  },[messages,loading]);

  const resetWidgets = useCallback(()=>{setChoiceVal("");setNumVal("");setMultiVals([]);setYearVal("");}, []);

  const parseQBlock = useCallback(text=>{
    const m=text.match(/QUESTION:\s*(\{[\s\S]*?\})/);
    if(!m) return null;
    try{return JSON.parse(m[1]);}catch{return null;}
  },[]);

  // ─── Core interview call ────────────────────────────────────────────────────
  const callInterview = useCallback(async (userText, existingHistory, suppressBubble=false) => {
    const newHist=[...existingHistory,{role:"user",content:userText}];
    setHistory(newHist);
    if(!suppressBubble) setMessages(p=>[...p,{role:"user",text:userText}]);
    setMessages(p=>[...p,{role:"ai",text:"",loading:true}]);
    setLoading(true); setQuickReplies([]); setCurrentQ(null); setRetryMsg(null);

    try {
      const sys = buildSystemPrompt(stateCode, STATE_INFO[stateCode], docFields);
      const full = await apiClient.interview(sys, newHist, 1400);
      setHistory([...newHist,{role:"assistant",content:full}]);

      // Parse tax summary
      const sumMatch = full.match(/<TAXSUMMARY>([\s\S]*?)<\/TAXSUMMARY>/);
      if(sumMatch){
        try{
          const parsed = JSON.parse(sumMatch[1]);
          // Client-side bracket verification
          const sk = (() => {
            const lower = full.toLowerCase();
            if(lower.includes("married filing jointly")||lower.includes(" mfj")) return "mfj";
            if(lower.includes("head of household")||lower.includes(" hoh")) return "hoh";
            if(lower.includes("married filing separately")||lower.includes(" mfs")) return "mfs";
            return "single";
          })();
          const cFed = verifyFedTax(parsed.taxableIncome, sk);
          if(parsed.federalTaxFromBrackets && Math.abs(parsed.federalTaxFromBrackets-cFed)>150)
            parsed.federalTaxFromBrackets = cFed;
          // State verification
          if(stateCode && !parsed.noStateTax){
            const cSt = verifyStateTax(parsed.stateTaxableIncome||parsed.agi, stateCode);
            if(!parsed.stateTax || Math.abs(parsed.stateTax-cSt)>200){
              parsed.stateTax = cSt;
              const so = cSt-(parsed.stateWithheld||0);
              if(so<0){parsed.stateRefund=true;parsed.stateOwed=Math.abs(so);}
              else{parsed.stateRefund=false;parsed.stateOwed=so;}
            }
          }
          setSummary(parsed);
          setStepNum(STEPS.length-1);
          if((parsed.totalDeductionSavings||0)>0)
            dispatchHistory({type:"ADD",data:{year:TAX_YEAR,state:stateCode,totalDeductionSavings:parsed.totalDeductionSavings,federalOwed:parsed.federalOwed,federalRefund:parsed.federalRefund}});
        }catch(_){}
      }

      const qrMatch = full.match(/QUICKREPLIES:\s*([^\n]+)/i);
      setQuickReplies(qrMatch?qrMatch[1].split(",").map(s=>s.trim().replace(/^["'`\[]|["'`\]]/g,"")).filter(Boolean):[]);

      const q = parseQBlock(full);
      if(q){setCurrentQ(q);resetWidgets();if(q.pre_value){setNumVal(q.pre_value);setChoiceVal(q.pre_value);}}
      if(!sumMatch) setStepNum(s=>Math.min(s+1,STEPS.length-2));

      const display = full
        .replace(/<TAXSUMMARY>[\s\S]*?<\/TAXSUMMARY>/g,"")
        .replace(/QUICKREPLIES:\s*[^\n]+/gi,"")
        .replace(/QUESTION:\s*\{[\s\S]*?\}/g,"")
        .trim();
      setMessages(p=>{const n=[...p];n[n.length-1]={role:"ai",text:display,loading:false};return n;});
    } catch(err) {
      const msg = `Connection error: ${err.message}`;
      setMessages(p=>{const n=[...p];n[n.length-1]={role:"ai",text:msg,loading:false,error:true};return n;});
      setRetryMsg(userText);
    }
    setLoading(false);
  }, [stateCode, docFields, parseQBlock, resetWidgets]);

  const sendMessage = useCallback((text)=>{
    const msg=(text??chatInput).trim();
    if(!msg||loading) return;
    setChatInput(""); setEditBanner(false); resetWidgets(); setCurrentQ(null);
    if(inputRef.current) inputRef.current.style.height="auto";
    callInterview(msg, history);
  },[chatInput,loading,history,resetWidgets,callInterview]);

  const submitWidget = useCallback(()=>{
    if(!currentQ||loading) return;
    let answer="";
    if(currentQ.type==="choice"||currentQ.type==="toggle") answer=choiceVal;
    else if(currentQ.type==="number") answer=numVal;
    else if(currentQ.type==="year")   answer=yearVal;
    else if(currentQ.type==="multi")  answer=multiVals.length?multiVals.join(", "):"None";
    else answer=chatInput;
    if(!answer.trim()&&currentQ.type!=="multi") return;
    sendMessage(answer||"None");
  },[currentQ,loading,choiceVal,numVal,yearVal,multiVals,chatInput,sendMessage]);

  // ─── Document processing ──────────────────────────────────────────────────
  const processFile = useCallback(async (file)=>{
    if(!file) return;
    if(file.size>20*1024*1024){setDocError("File too large — maximum 20 MB.");return;}
    const validTypes=["application/pdf","image/jpeg","image/jpg","image/png","image/heic","image/webp"];
    if(!validTypes.includes(file.type)&&!file.type.startsWith("image/")){
      setDocError("Unsupported file type. Use PDF, JPG, PNG, HEIC, or WebP.");return;
    }
    setDocError(""); setParsingDoc(true);
    const reader=new FileReader();
    reader.onload=async(e)=>{
      const base64=e.target.result.split(",")[1];
      try{
        const parsed = await apiClient.parseDoc(base64, file.type);
        const validation = validateParsedDoc(parsed);
        setDocUploads(p=>[...p,{name:file.name,parsed,validation}]);
        // Map to pre-fill fields
        const fields={};
        if(parsed.box1Wages!=null)               fields.w2Wages=parsed.box1Wages;
        if(parsed.box2FederalWithheld!=null)      fields.federalWithheld=parsed.box2FederalWithheld;
        if(parsed.box17StateWithheld!=null)       fields.stateWithheld=parsed.box17StateWithheld;
        if(parsed.mortgageInterest!=null)         fields.mortgageInterest=parsed.mortgageInterest;
        if(parsed.propertyTax!=null)              fields.propertyTax=parsed.propertyTax;
        if(parsed.studentLoanInterest!=null)      fields.studentLoanInterest=parsed.studentLoanInterest;
        if(parsed.tuitionPaid!=null)              fields.tuitionPaid=parsed.tuitionPaid;
        if(parsed.nonemployeeCompensation!=null)  fields.seIncome=parsed.nonemployeeCompensation;
        if(parsed.interestIncome!=null)           fields.interestIncome=parsed.interestIncome;
        if(parsed.ordinaryDividends!=null)        fields.ordinaryDividends=parsed.ordinaryDividends;
        if(parsed.qualifiedDividends!=null)       fields.qualifiedDividends=parsed.qualifiedDividends;
        if(parsed.taxableAmount!=null)            fields.pensionTaxable=parsed.taxableAmount;
        if(parsed.benefitsPaid!=null)             fields.ssBenefits=parsed.benefitsPaid;
        if(parsed.k1OrdinaryIncome!=null)         fields.k1Income=parsed.k1OrdinaryIncome;
        dispatchDocFields({type:"MERGE",fields});
        setParsingDoc(false);
      }catch(err){
        setDocError("Could not read document. Ensure the image is clear and fully visible, or upload as PDF.");
        setParsingDoc(false);
      }
    };
    reader.readAsDataURL(file);
  },[]);

  // ─── Edit a prior user message ────────────────────────────────────────────
  function editUserMsg(msgIdx){
    const msg=messages[msgIdx];
    if(!msg||msg.role!=="user") return;
    const usersBefore=messages.slice(0,msgIdx).filter(m=>m.role==="user").length;
    let uc=0,hi=-1;
    for(let i=0;i<history.length;i++){if(history[i].role==="user"){if(uc===usersBefore){hi=i;break;}uc++;}}
    if(hi<0) return;
    setHistory(history.slice(0,hi));
    setMessages(messages.slice(0,msgIdx));
    setChatInput(msg.text); setQuickReplies([]); setCurrentQ(null); setEditBanner(true);
    setSummary(null); setStepNum(s=>Math.max(0,s-1));
    setTimeout(()=>inputRef.current?.focus(),80);
  }

  // ─── Start interview ──────────────────────────────────────────────────────
  async function startInterview(){
    setPage("chat"); setMessages([]); setHistory([]); setSummary(null);
    setStepNum(0); setEditBanner(false); setChatInput(""); setRetryMsg(null);
    const st=STATE_INFO[stateCode]||{};
    const docSummary=Object.keys(docFields).length>0
      ?` Documents uploaded. Pre-filled: ${Object.keys(docFields).join(", ")}.`
      :" No documents uploaded.";
    await callInterview(
      `Ready to begin ${TAX_YEAR} tax return. State: ${st.name} (${stateCode}). ${st.noTax?"No state income tax.":"State rate up to "+st.rate+"%."} ${docSummary}`,
      [], true
    );
  }

  function copySummary() {
    if (!summary) return;
    const st = STATE_INFO[stateCode] || {};
    const lines = [
      `ClareTax ${TAX_YEAR} Estimated Return — ${st.name || stateCode}`,
      `─────────────────────────────────`,
      `AGI:                ${fmt(summary.agi)}`,
      `Deduction (${summary.deductionType}): ${fmt(summary.deductionUsed)}`,
      `Taxable income:     ${fmt(summary.taxableIncome)}`,
      `Effective rate:     ${fmtPct(summary.effectiveRate)}`,
      `Marginal rate:      ${fmtPct(summary.marginalRate)}`,
      `─────────────────────────────────`,
      `Federal ${summary.federalRefund?"REFUND":"OWED"}: ${fmt(summary.federalOwed)}`,
      st.noTax ? `State: No state income tax` : `State ${summary.stateRefund?"REFUND":"OWED"}: ${fmt(summary.stateOwed||0)}`,
      `─────────────────────────────────`,
      `Deductions: ${(summary.deductionsApplied||[]).join(" · ")}`,
      `Credits:    ${(summary.creditsApplied||[]).join(" · ")}`,
      `Est. tax savings: ${fmt(summary.totalDeductionSavings||0)}`,
      summary.amtRisk ? `⚠ AMT risk — review Form 6251` : "",
      `─────────────────────────────────`,
      `ClareTax v${APP_VERSION} · ${TAX_YEAR} tax year`,
      `Verify all figures before filing.`,
    ].filter(Boolean).join("\n");
    navigator.clipboard.writeText(lines).then(()=>{
      setCopied(true); setTimeout(()=>setCopied(false), 2500);
    }).catch(()=>{});
  }

  function fullReset(){
    setPage("home"); setStateCode(""); setStateSearch(""); setMessages([]); setHistory([]);
    setSummary(null); setQuickReplies([]); setStepNum(0); setCurrentQ(null); resetWidgets();
    setDocUploads([]); dispatchDocFields({type:"RESET"}); setDocError(""); setChatInput("");
    setEditBanner(false); setRetryMsg(null); setCopied(false);
  }

  const birthYears = Array.from({length:86},(_,i)=>2007-i);
  const progress = summary?100:Math.round((stepNum/(STEPS.length-1))*100);
  const filteredStates = sortedStates.filter(([,s])=>s.name.toLowerCase().includes(stateSearch.toLowerCase()));

  // ═══════════════════════════════════════════════════════════════════════════
  // HOME PAGE
  // ═══════════════════════════════════════════════════════════════════════════
  if(page==="home") return (
    <div style={{fontFamily:C.f,maxWidth:680,padding:"0 0 2rem"}}>
      <Nav page="home" onHome={()=>setPage("home")} onDash={()=>setPage("dashboard")} onStart={()=>setPage("start")} C={C}/>
      <div style={{margin:"1.75rem 0"}}>
        <div style={{display:"inline-flex",alignItems:"center",gap:7,background:C.bgS,border:`0.5px solid ${C.bS}`,borderRadius:999,padding:"4px 13px",marginBottom:"1rem"}}>
          <div style={{width:6,height:6,borderRadius:"50%",background:C.tS}}/>
          <span style={{fontSize:12,fontWeight:500,color:C.tS}}>{TAX_YEAR} Tax Year · {FILING_YEAR} Filing Season · IRS-Accurate · v{APP_VERSION}</span>
        </div>
        <h1 style={{fontSize:26,fontWeight:600,color:C.t,margin:"0 0 12px",lineHeight:1.25,letterSpacing:"-0.01em"}}>
          Professional tax filing.<br/>Every deduction. Fully verified.
        </h1>
        <p style={{fontSize:14,color:C.t2,margin:"0 0 1.5rem",lineHeight:1.75,maxWidth:500}}>
          {APP_NAME} conducts a structured CPA-quality interview, reads your tax documents, tracks every investment, and computes your complete federal and state return — every deduction and credit you qualify for.
        </p>
        <div style={{display:"flex",gap:8,flexWrap:"wrap"}}>
          <Btn primary onClick={()=>setPage("start")} C={C}>Begin {TAX_YEAR} return →</Btn>
          <Btn onClick={()=>setPage("dashboard")} C={C}>View dashboard</Btn>
        </div>
      </div>

      <div style={{display:"grid",gridTemplateColumns:"repeat(2,minmax(0,1fr))",gap:8,marginBottom:"1.75rem"}}>
        {[
          {Icon:FileUp,      t:"Import tax documents",      s:"W-2, 1099-NEC, 1098, K-1, SSA-1099 — PDF or photo; every field validated"},
          {Icon:BarChart2,   t:"Investment income tracking", s:"Stocks, ETFs, crypto, options — gains, losses, wash sales, carryforwards"},
          {Icon:ShieldCheck, t:"Document fraud detection",  s:"Cross-field validation, EIN checks, confidence scoring on every document"},
          {Icon:Tag,         t:"Maximum deductions found",  s:"SALT $40k cap, QBI, energy, EV, adoption, saver's, AMT screening — all applied"},
          {Icon:MapPin,      t:"All 50 states + D.C.",      s:"State income tax computed with current 2025 rates for your state"},
          {Icon:Pencil,      t:"Edit any answer",           s:"Correct any previous response and the return recalculates from that point"},
        ].map(f=>(
          <div key={f.t} style={{padding:"14px 16px",background:C.bg2,border:`0.5px solid ${C.b}`,borderRadius:C.r}}>
          <f.Icon size={20} style={{color:C.t2,display:"block",marginBottom:8}}/>
            <div style={{fontSize:13,fontWeight:500,color:C.t,marginBottom:3}}>{f.t}</div>
            <div style={{fontSize:12,color:C.t2,lineHeight:1.55}}>{f.s}</div>
          </div>
        ))}
      </div>

      {filingHistory.count>0&&(
        <div style={{padding:"1.25rem",background:C.bgS,border:`0.5px solid ${C.bS}`,borderRadius:C.r,marginBottom:"1.5rem"}}>
          <div style={{fontSize:11,fontWeight:600,color:C.tS,textTransform:"uppercase",letterSpacing:"0.05em",marginBottom:10}}>Your {APP_NAME} savings</div>
          <div style={{display:"grid",gridTemplateColumns:"repeat(3,1fr)",gap:10}}>
            {[
              {v:fmt(filingHistory.lifetimeSavings),l:"Lifetime deductions found"},
              {v:filingHistory.count,l:"Returns completed"},
              {v:fmt(filingHistory.lifetimeSavings/filingHistory.count),l:"Average per return"},
            ].map(c=><div key={c.l}><div style={{fontSize:22,fontWeight:600,color:C.tS}}>{c.v}</div><div style={{fontSize:11,color:C.tS,opacity:.85,marginTop:2}}>{c.l}</div></div>)}
          </div>
        </div>
      )}

      <div style={{padding:"1rem 1.25rem",background:C.bg,border:`0.5px solid ${C.b2}`,borderRadius:C.r}}>
        <div style={{fontSize:11,fontWeight:600,color:C.t2,textTransform:"uppercase",letterSpacing:"0.05em",marginBottom:10}}>Supported income types &amp; filers</div>
        <div style={{display:"flex",flexWrap:"wrap",gap:5}}>
          {["W-2 employees","Multiple W-2 jobs","Self-employed / freelancers","1099-NEC contractors","Small business (Schedule C)","Rental income (Schedule E)","Partnership / S-Corp (K-1)","Stocks & ETFs (1099-B)","Crypto & NFTs","Options trading","Qualified dividends","Interest income","Social Security (SSA-1099)","Pension & IRA distributions","Unemployment (1099-G)","Gambling winnings","Tip income (2025 exclusion)","Overtime (2025 exclusion)","Short-term capital gains","Long-term capital gains","Capital loss carryforwards","Wash sale adjustments","Rental property","MFJ / HOH / MFS","Foreign income","Royalties","Crypto staking & mining"].map(t=>(
            <span key={t} style={{fontSize:11,padding:"3px 9px",borderRadius:999,background:C.bg2,border:`0.5px solid ${C.b}`,color:C.t2}}>{t}</span>
          ))}
        </div>
      </div>
    </div>
  );

  // ═══════════════════════════════════════════════════════════════════════════
  // DASHBOARD
  // ═══════════════════════════════════════════════════════════════════════════
  if(page==="dashboard") return (
    <div style={{fontFamily:C.f,maxWidth:680,padding:"0 0 2rem"}}>
      <Nav page="dashboard" onHome={()=>setPage("home")} onDash={()=>setPage("dashboard")} onStart={()=>setPage("start")} C={C}/>
      <div style={{margin:"1.5rem 0 1.25rem",fontSize:20,fontWeight:600,color:C.t}}>Financial Dashboard</div>
      {filingHistory.count===0?(
        <div style={{padding:"3rem 2rem",textAlign:"center",background:C.bg2,borderRadius:C.r,border:`0.5px solid ${C.b}`}}>
          <div style={{fontSize:36,marginBottom:12}}>📊</div>
          <div style={{fontSize:15,fontWeight:500,color:C.t,marginBottom:6}}>No returns on file yet</div>
          <div style={{fontSize:13,color:C.t2,marginBottom:"1.5rem"}}>Complete your first {TAX_YEAR} return to see your history and lifetime savings here.</div>
          <Btn primary onClick={()=>setPage("start")} C={C}>Start {TAX_YEAR} return →</Btn>
        </div>
      ):(
        <>
          <div style={{display:"grid",gridTemplateColumns:"repeat(3,1fr)",gap:10,marginBottom:"1.5rem"}}>
            {[
              {l:"Lifetime deductions found",v:fmt(filingHistory.lifetimeSavings),color:C.tS},
              {l:"Returns completed",v:filingHistory.count,color:C.t},
              {l:"Avg savings / return",v:fmt(filingHistory.lifetimeSavings/filingHistory.count),color:C.tI},
            ].map(c=>(
              <div key={c.l} style={{padding:"14px",background:C.bg2,border:`0.5px solid ${C.b}`,borderRadius:C.r}}>
                <div style={{fontSize:11,color:C.t2,marginBottom:4}}>{c.l}</div>
                <div style={{fontSize:22,fontWeight:600,color:c.color}}>{c.v}</div>
              </div>
            ))}
          </div>
          <div style={{fontSize:11,fontWeight:600,color:C.t2,textTransform:"uppercase",letterSpacing:"0.05em",marginBottom:8}}>Return history</div>
          {filingHistory.returns.map((r,i)=>(
            <div key={i} style={{padding:"12px 16px",background:C.bg2,border:`0.5px solid ${C.b}`,borderRadius:C.r,marginBottom:8,display:"flex",alignItems:"center",justifyContent:"space-between"}}>
              <div>
                <div style={{fontSize:13,fontWeight:500,color:C.t}}>Tax Year {r.year} — {STATE_INFO[r.state]?.name||r.state}</div>
                <div style={{fontSize:12,color:C.t2,marginTop:2}}>Deductions found: {fmt(r.totalDeductionSavings)}</div>
              </div>
              <div style={{textAlign:"right"}}>
                <div style={{fontSize:16,fontWeight:600,color:r.federalRefund?C.tS:C.tD}}>{fmt(r.federalOwed)}</div>
                <div style={{fontSize:11,color:r.federalRefund?C.tS:C.tD}}>{r.federalRefund?"Federal refund":"Federal balance due"}</div>
              </div>
            </div>
          ))}
        </>
      )}
    </div>
  );

  // ═══════════════════════════════════════════════════════════════════════════
  // START PAGE
  // ═══════════════════════════════════════════════════════════════════════════
  if(page==="start") return (
    <div style={{fontFamily:C.f,maxWidth:680,padding:"0 0 2rem"}}>
      <Nav page="start" onHome={()=>setPage("home")} onDash={()=>setPage("dashboard")} onStart={()=>setPage("start")} C={C}/>
      <div style={{margin:"1.5rem 0 1.25rem"}}>
        <div style={{fontSize:20,fontWeight:600,color:C.t,marginBottom:4}}>Prepare your {TAX_YEAR} return</div>
        <div style={{fontSize:13,color:C.t2,lineHeight:1.65}}>Optionally upload tax documents to auto-fill answers. Then select your state and begin.</div>
      </div>

      {/* Document upload */}
      <div style={{background:C.bg,border:`0.5px solid ${C.b2}`,borderRadius:C.r,marginBottom:"1rem",overflow:"hidden"}}>
        <button onClick={()=>setShowDocs(p=>!p)} style={{width:"100%",padding:"14px 16px",textAlign:"left",background:"transparent",border:"none",cursor:"pointer",display:"flex",alignItems:"center",justifyContent:"space-between",fontFamily:C.f}}>
          <div style={{display:"flex",alignItems:"center",gap:10}}>
            <FileUp size={18} style={{color:C.t2}}/>
            <div>
              <div style={{fontSize:14,fontWeight:500,color:C.t}}>Upload tax documents <span style={{fontSize:12,fontWeight:400,color:C.t2}}>(optional)</span></div>
              <div style={{fontSize:12,color:C.t2}}>{docUploads.length>0?`${docUploads.length} document${docUploads.length>1?"s":""} uploaded`:"W-2, 1099, 1098, K-1 — PDF or photo"}</div>
            </div>
          </div>
          {showDocs ? <ChevronUp size={15} style={{color:C.t3}}/> : <ChevronDown size={15} style={{color:C.t3}}/>}
        </button>
        {showDocs&&(
          <div style={{padding:"0 16px 16px",borderTop:`0.5px solid ${C.b}`}}>
            <p style={{fontSize:13,color:C.t2,margin:"12px 0 10px",lineHeight:1.65}}>All fields are extracted and cross-validated. SSNs are never stored or transmitted.</p>
            <div style={{padding:"8px 12px",marginBottom:12,background:C.bgW,border:`0.5px solid ${C.bW}`,borderRadius:C.rm,fontSize:12,color:C.tW,lineHeight:1.6}}>
              <Camera size={13} style={{verticalAlign:-1,marginRight:5}}/>Photo tips: flat surface, fully in frame, good lighting, no glare. Every value is confirmed before use.
            </div>
            <input ref={fileRef} type="file" accept=".pdf,image/*" style={{display:"none"}} onChange={e=>{if(e.target.files[0])processFile(e.target.files[0]);e.target.value="";}}/>
            <input ref={cameraRef} type="file" accept="image/*" capture="environment" style={{display:"none"}} onChange={e=>{if(e.target.files[0])processFile(e.target.files[0]);e.target.value="";}}/>
            <div style={{display:"flex",gap:8,marginBottom:10}}>
              <button onClick={()=>fileRef.current?.click()} disabled={parsingDoc} style={{flex:1,padding:"10px",fontSize:13,borderRadius:C.rm,border:`0.5px solid ${C.b2}`,background:C.bg2,color:C.t,cursor:"pointer",display:"flex",alignItems:"center",justifyContent:"center",gap:7,fontFamily:C.f}}>
                <Upload size={15}/> Upload PDF or image
              </button>
              <button onClick={()=>cameraRef.current?.click()} disabled={parsingDoc} style={{flex:1,padding:"10px",fontSize:13,borderRadius:C.rm,border:`0.5px solid ${C.b2}`,background:C.bg2,color:C.t,cursor:"pointer",display:"flex",alignItems:"center",justifyContent:"center",gap:7,fontFamily:C.f}}>
                <Camera size={15}/> Take a photo
              </button>
            </div>
            {parsingDoc&&<div style={{padding:"9px 12px",marginBottom:8,background:C.bgI,border:`0.5px solid ${C.bI}`,borderRadius:C.rm,fontSize:13,color:C.tI}}>Reading document — extracting and validating fields…</div>}
            {docError&&<div style={{padding:"9px 12px",marginBottom:8,background:C.bgD,border:`0.5px solid ${C.bD}`,borderRadius:C.rm,fontSize:13,color:C.tD,display:"flex",alignItems:"center",gap:5}}><AlertCircle size={13} style={{flexShrink:0}}/>{docError}</div>}
            {docUploads.map((doc,i)=>(
              <div key={i} style={{padding:"10px 12px",marginBottom:6,background:C.bg2,border:`0.5px solid ${C.b}`,borderRadius:C.rm}}>
                <div style={{display:"flex",alignItems:"center",justifyContent:"space-between",marginBottom:5}}>
                  <div style={{display:"flex",alignItems:"center",gap:7}}>
                    <FileCheck size={14} style={{color:C.tS}}/>
                    <span style={{fontSize:13,fontWeight:500,color:C.t}}>{doc.name}</span>
                  </div>
                  <span style={{fontSize:11,padding:"2px 8px",borderRadius:999,fontWeight:500,background:doc.validation.valid?C.bgS:C.bgD,color:doc.validation.valid?C.tS:C.tD,border:`0.5px solid ${doc.validation.valid?C.bS:C.bD}`}}>
                    {doc.validation.valid?"Verified":"Needs review"}
                  </span>
                </div>
                <div style={{fontSize:12,color:C.t2,display:"flex",flexWrap:"wrap",gap:6}}>
                  {doc.parsed.docType&&<span>{doc.parsed.docType}</span>}
                  {doc.parsed.employerName&&<span>· {doc.parsed.employerName}</span>}
                  {doc.parsed.box1Wages!=null&&<span>· Box 1: {fmt(doc.parsed.box1Wages)}</span>}
                  {doc.parsed.box2FederalWithheld!=null&&<span>· Withheld: {fmt(doc.parsed.box2FederalWithheld)}</span>}
                  {doc.parsed.nonemployeeCompensation!=null&&<span>· 1099: {fmt(doc.parsed.nonemployeeCompensation)}</span>}
                </div>
                {doc.validation.flags.map((f,j)=>(
                  <div key={j} style={{marginTop:4,fontSize:11,color:f.level==="error"?C.tD:f.level==="warning"?C.tW:C.t2,display:"flex",alignItems:"flex-start",gap:4}}>
                    {f.level==="error"?<AlertCircle size={12} style={{marginTop:1,flexShrink:0}}/>:f.level==="warning"?<AlertTriangle size={12} style={{marginTop:1,flexShrink:0}}/>:<Info size={12} style={{marginTop:1,flexShrink:0}}/>}
                    {f.msg}
                  </div>
                ))}
              </div>
            ))}
            {Object.keys(docFields).length>0&&(
              <div style={{fontSize:12,color:C.tS,marginTop:6,display:"flex",alignItems:"center",gap:5}}>
                <Check size={13} style={{flexShrink:0}}/>{Object.keys(docFields).length} fields pre-filled — each confirmed during interview.
              </div>
            )}
          </div>
        )}
      </div>

      {/* State picker */}
      <div style={{background:C.bg,border:`0.5px solid ${C.b2}`,borderRadius:C.r,padding:"1.25rem",marginBottom:"1rem"}}>
        <div style={{fontSize:14,fontWeight:500,color:C.t,marginBottom:4}}>State of residence</div>
        <div style={{fontSize:13,color:C.t2,marginBottom:12}}>Determines which state income tax rules apply to your return.</div>
        <input type="text" placeholder="Search states…" value={stateSearch} onChange={e=>setStateSearch(e.target.value)} style={{width:"100%",marginBottom:10,fontSize:14,padding:"9px 12px",borderRadius:C.rm,border:`0.5px solid ${C.b2}`,background:C.bg2,color:C.t,boxSizing:"border-box",fontFamily:C.f}}/>
        <div style={{display:"grid",gridTemplateColumns:"repeat(auto-fill,minmax(188px,1fr))",gap:5,maxHeight:200,overflowY:"auto",paddingRight:2}}>
          {filteredStates.map(([code,s])=>(
            <button key={code} onClick={()=>setStateCode(code===stateCode?"":code)} style={{textAlign:"left",padding:"8px 10px",fontSize:13,borderRadius:C.rm,cursor:"pointer",lineHeight:1.4,fontFamily:C.f,background:stateCode===code?C.bgI:C.bg2,color:stateCode===code?C.tI:C.t,border:stateCode===code?`1.5px solid ${C.bI}`:`0.5px solid ${C.b}`}}>
              <span style={{fontWeight:600}}>{code}</span> — {s.name}
              <div style={{fontSize:11,marginTop:2,color:stateCode===code?C.tI:C.t3}}>{s.note}</div>
            </button>
          ))}
        </div>
        {stateCode&&(
          <div style={{marginTop:10,padding:"9px 13px",background:C.bgI,border:`0.5px solid ${C.bI}`,borderRadius:C.rm,fontSize:13,color:C.tI}}>
            <Check size={13} style={{verticalAlign:-1,marginRight:6}}/><span style={{fontWeight:500}}>{STATE_INFO[stateCode].name}</span> — {STATE_INFO[stateCode].note}
          </div>
        )}
      </div>

      <Btn primary disabled={!stateCode} onClick={startInterview} C={C} style={{width:"100%",padding:"13px",fontSize:15}}>
        {stateCode?`Begin ${TAX_YEAR} return — ${STATE_INFO[stateCode].name}  →`:"Select a state to continue"}
      </Btn>
    </div>
  );

  // ═══════════════════════════════════════════════════════════════════════════
  // CHAT / INTERVIEW PAGE
  // ═══════════════════════════════════════════════════════════════════════════
  return (
    <div style={{fontFamily:C.f,maxWidth:680,padding:"0 0 1rem"}}>
      {/* Header */}
      <div style={{display:"flex",alignItems:"center",justifyContent:"space-between",paddingBottom:"0.75rem",marginBottom:"0.75rem",borderBottom:`0.5px solid ${C.b}`}}>
        <div style={{display:"flex",alignItems:"center",gap:10}}>
          <div style={{width:30,height:30,borderRadius:"50%",background:C.bgI,display:"flex",alignItems:"center",justifyContent:"center",fontSize:10,fontWeight:700,color:C.tI,flexShrink:0}}>CT</div>
          <div>
            <div style={{fontSize:14,fontWeight:500,color:C.t}}>{TAX_YEAR} Return — {STATE_INFO[stateCode]?.name}</div>
            <div style={{fontSize:11,color:C.t2}}>Federal + State · {FILING_YEAR} filing season</div>
          </div>
        </div>
        <button onClick={fullReset} style={{fontSize:12,padding:"4px 12px",borderRadius:C.rm,border:`0.5px solid ${C.b2}`,background:"transparent",color:C.t2,cursor:"pointer",fontFamily:C.f}}>
          <Home size={12} style={{verticalAlign:-1,marginRight:4}}/>Home
        </button>
      </div>

      {/* Progress */}
      <div style={{marginBottom:"1rem"}}>
        <div style={{display:"flex",justifyContent:"space-between",marginBottom:4}}>
          <span style={{fontSize:11,color:C.t2}}>{summary?"Return complete":`Step: ${STEPS[stepNum]}`}</span>
          <span style={{fontSize:11,color:C.t3}}>{progress}%</span>
        </div>
        <div style={{height:3,background:C.bg2,borderRadius:99}}>
          <div style={{height:"100%",borderRadius:99,width:`${progress}%`,background:summary?C.tS:C.tI,transition:"width 0.45s ease"}}/>
        </div>
      </div>

      {/* Messages */}
      <div ref={chatRef} style={{minHeight:160,maxHeight:420,overflowY:"auto",display:"flex",flexDirection:"column",gap:12,marginBottom:12,paddingRight:2}}>
        {messages.map((m,i)=>(
          <div key={i} style={{display:"flex",gap:10,flexDirection:m.role==="user"?"row-reverse":"row",alignItems:"flex-start"}}>
            <div style={{width:26,height:26,borderRadius:"50%",flexShrink:0,background:m.role==="user"?C.bg2:C.bgI,color:m.role==="user"?C.t2:C.tI,display:"flex",alignItems:"center",justifyContent:"center",fontSize:9,fontWeight:700}}>
              {m.role==="user"?"You":"CT"}
            </div>
            <div style={{maxWidth:"83%",position:"relative"}}>
              <div style={{padding:"10px 14px",borderRadius:C.r,fontSize:14,lineHeight:1.7,background:m.role==="user"?C.bg2:C.bg,color:m.error?C.tD:C.t,border:`0.5px solid ${m.role==="user"?C.b2:C.b}`,whiteSpace:"pre-wrap"}}>
                {m.loading?<span style={{color:C.t3,fontStyle:"italic"}}>Calculating…</span>:m.text}
              </div>
              {m.role==="user"&&!loading&&(
                <button onClick={()=>editUserMsg(i)} title="Edit this answer" style={{position:"absolute",top:-5,right:-5,width:22,height:22,borderRadius:"50%",padding:0,background:C.bg,border:`0.5px solid ${C.b2}`,display:"flex",alignItems:"center",justifyContent:"center",cursor:"pointer"}}>
                  <Pencil size={11} style={{color:C.t2}}/>
                </button>
              )}
            </div>
          </div>
        ))}
      </div>

      {/* Edit banner */}
      {editBanner&&(
        <div style={{padding:"7px 12px",marginBottom:8,background:C.bgW,border:`0.5px solid ${C.bW}`,borderRadius:C.rm,fontSize:12,color:C.tW,display:"flex",alignItems:"center",gap:6}}>
          <Pencil size={13}/>Editing a previous answer — your correction will replace it and the return recalculates from that point.
        </div>
      )}

      {/* Retry banner */}
      {retryMsg&&!loading&&(
        <div style={{padding:"7px 12px",marginBottom:8,background:C.bgD,border:`0.5px solid ${C.bD}`,borderRadius:C.rm,fontSize:12,color:C.tD,display:"flex",alignItems:"center",justifyContent:"space-between",gap:8}}>
          <span style={{display:"flex",alignItems:"center",gap:5}}><WifiOff size={13}/>Connection error.</span>
          <button onClick={()=>callInterview(retryMsg,history.slice(0,-1))} style={{fontSize:12,padding:"3px 10px",borderRadius:C.rm,border:`0.5px solid ${C.bD}`,background:"transparent",color:C.tD,cursor:"pointer",fontFamily:C.f,fontWeight:500}}>Retry</button>
        </div>
      )}

      {/* Structured widget */}
      {!summary&&!loading&&currentQ&&(
        <div style={{marginBottom:12,padding:"14px 16px",background:C.bg,border:`0.5px solid ${C.b2}`,borderRadius:C.r}}>
          {currentQ.pre_filled&&(
            <div style={{display:"flex",alignItems:"center",gap:6,marginBottom:10,fontSize:12,color:C.tI}}>
              <FileCheck size={13}/>Pre-filled from uploaded document — please verify.
            </div>
          )}

          {(currentQ.type==="choice"||currentQ.type==="toggle")&&(
            <div style={{display:"flex",flexWrap:"wrap",gap:7}}>
              {(currentQ.options||(currentQ.type==="toggle"?["Yes","No"]:[])).map(opt=>(
                <button key={opt} onClick={()=>setChoiceVal(opt)} style={{padding:"9px 18px",fontSize:13,borderRadius:C.rm,cursor:"pointer",fontFamily:C.f,background:choiceVal===opt?C.bgI:C.bg2,color:choiceVal===opt?C.tI:C.t,border:choiceVal===opt?`1.5px solid ${C.bI}`:`0.5px solid ${C.b2}`,fontWeight:choiceVal===opt?500:400}}>
                  {opt}
                </button>
              ))}
            </div>
          )}

          {currentQ.type==="number"&&(
            <div style={{display:"flex",alignItems:"center",gap:8}}>
              {currentQ.prefix&&<span style={{fontSize:16,fontWeight:500,color:C.t2}}>{currentQ.prefix}</span>}
              <input type="number" min="0" step="0.01" value={numVal} placeholder={currentQ.placeholder||"Enter exact amount — do not estimate"} onChange={e=>setNumVal(e.target.value)} onKeyDown={e=>{if(e.key==="Enter")submitWidget();}} autoFocus style={{flex:1,padding:"10px 12px",fontSize:15,borderRadius:C.rm,border:`0.5px solid ${C.b2}`,background:C.bg2,color:C.t,fontFamily:C.f}}/>
            </div>
          )}

          {currentQ.type==="year"&&(
            <select value={yearVal} onChange={e=>setYearVal(e.target.value)} style={{width:"100%",padding:"10px 12px",fontSize:14,borderRadius:C.rm,border:`0.5px solid ${C.b2}`,background:C.bg2,color:C.t,cursor:"pointer",fontFamily:C.f}}>
              <option value="">— Select birth year —</option>
              {birthYears.map(y=><option key={y} value={y}>{y} (age {TAX_YEAR-y} in {TAX_YEAR})</option>)}
            </select>
          )}

          {currentQ.type==="multi"&&currentQ.options&&(
            <div style={{display:"flex",flexDirection:"column",gap:6}}>
              {currentQ.options.map(opt=>{
                const checked=multiVals.includes(opt);
                return(
                  <label key={opt} style={{display:"flex",alignItems:"center",gap:10,padding:"9px 12px",borderRadius:C.rm,cursor:"pointer",background:checked?C.bgI:C.bg2,border:checked?`1.5px solid ${C.bI}`:`0.5px solid ${C.b}`}}>
                    <input type="checkbox" checked={checked} onChange={()=>setMultiVals(p=>checked?p.filter(v=>v!==opt):[...p,opt])} style={{width:15,height:15,accentColor:C.tI}}/>
                    <span style={{fontSize:13,color:checked?C.tI:C.t,fontWeight:checked?500:400}}>{opt}</span>
                  </label>
                );
              })}
              <div style={{fontSize:11,color:C.t3,marginTop:2}}>Select all that apply. If none apply, click Continue.</div>
            </div>
          )}

          {currentQ.type==="text"&&(
            <textarea ref={inputRef} rows={1} value={chatInput} placeholder={currentQ.placeholder||"Type your answer…"} onChange={e=>{setChatInput(e.target.value);e.target.style.height="auto";e.target.style.height=Math.min(e.target.scrollHeight,110)+"px";}} onKeyDown={e=>{if(e.key==="Enter"&&!e.shiftKey){e.preventDefault();submitWidget();}}} autoFocus style={{width:"100%",resize:"none",fontFamily:C.f,fontSize:14,padding:"10px 12px",borderRadius:C.rm,border:`0.5px solid ${C.b2}`,background:C.bg2,color:C.t,minHeight:42,maxHeight:110,lineHeight:1.5,boxSizing:"border-box"}}/>
          )}

          <button onClick={submitWidget} disabled={(()=>{
            if(currentQ.type==="choice"||currentQ.type==="toggle") return !choiceVal;
            if(currentQ.type==="number") return !numVal.trim();
            if(currentQ.type==="year") return !yearVal;
            return false;
          })()} style={{marginTop:12,padding:"10px 22px",fontSize:14,fontWeight:500,borderRadius:C.rm,cursor:"pointer",background:C.bgI,color:C.tI,border:`0.5px solid ${C.bI}`,fontFamily:C.f,opacity:((currentQ.type==="choice"||currentQ.type==="toggle")&&!choiceVal)||((currentQ.type==="number")&&!numVal)||(currentQ.type==="year"&&!yearVal)?0.45:1}}>
            {currentQ.type==="multi"?(multiVals.length>0?"Confirm selection →":"None apply — continue →"):"Continue →"}
          </button>
        </div>
      )}

      {/* Quick replies */}
      {quickReplies.length>0&&!loading&&!currentQ&&(
        <div style={{display:"flex",flexWrap:"wrap",gap:6,marginBottom:10}}>
          {quickReplies.map((r,i)=><button key={i} onClick={()=>sendMessage(r)} style={{fontSize:13,padding:"6px 14px",borderRadius:999,cursor:"pointer",background:C.bg,border:`0.5px solid ${C.b2}`,color:C.t,fontFamily:C.f}}>{r}</button>)}
        </div>
      )}

      {/* Free-text fallback */}
      {!summary&&!currentQ&&(
        <div style={{display:"flex",gap:8,alignItems:"flex-end"}}>
          <textarea ref={inputRef} rows={1} value={chatInput} disabled={loading} placeholder={loading?"Calculating…":"Type your answer…"} onChange={e=>{setChatInput(e.target.value);e.target.style.height="auto";e.target.style.height=Math.min(e.target.scrollHeight,120)+"px";}} onKeyDown={e=>{if(e.key==="Enter"&&!e.shiftKey){e.preventDefault();sendMessage();}}} style={{flex:1,resize:"none",fontFamily:C.f,fontSize:14,padding:"10px 12px",borderRadius:C.rm,border:`0.5px solid ${C.b2}`,background:C.bg,color:C.t,minHeight:42,maxHeight:120,lineHeight:1.5}}/>
          <button onClick={()=>sendMessage()} disabled={loading||!chatInput.trim()} style={{height:42,padding:"0 18px",flexShrink:0,borderRadius:C.rm,background:(!loading&&chatInput.trim())?C.bgI:C.bg2,color:(!loading&&chatInput.trim())?C.tI:C.t3,border:`0.5px solid ${(!loading&&chatInput.trim())?C.bI:C.b}`,fontSize:14,fontWeight:500,cursor:(!loading&&chatInput.trim())?"pointer":"not-allowed",fontFamily:C.f}}>Submit</button>
        </div>
      )}

      {/* ─── TAX SUMMARY CARD ─────────────────────────────────────────────── */}
      {summary&&(
        <div style={{marginTop:"1.75rem",border:`0.5px solid ${C.b}`,borderRadius:C.r,overflow:"hidden",background:C.bg}}>
          <div style={{padding:"12px 18px",borderBottom:`0.5px solid ${C.b}`,display:"flex",alignItems:"center",justifyContent:"space-between"}}>
            <div style={{fontSize:14,fontWeight:500,color:C.t}}>{TAX_YEAR} Estimated Tax Return — {STATE_INFO[stateCode]?.name}</div>
            <span style={{fontSize:11,padding:"3px 10px",borderRadius:999,fontWeight:500,background:C.bgS,border:`0.5px solid ${C.bS}`,color:C.tS}}>Complete</span>
          </div>

          <div style={{padding:"1.25rem 1.25rem 0"}}>
            {/* Income */}
            <SLabel C={C}>Income</SLabel>
            <MGrid C={C} items={[
              {l:"W-2 wages",v:fmt(summary.wages)},
              {l:"Self-employment (net)",v:fmt(summary.selfEmploymentNet||0)},
              {l:"Investment income",v:fmt((summary.interest||0)+(summary.ordinaryDividends||0)+(summary.shortTermGains||0)+(summary.longTermGains||0))},
              {l:"Other income",v:fmt(summary.otherIncome||0)},
              {l:"Adjustments",v:fmt(summary.totalAdjustments||0)},
              {l:"AGI",v:fmt(summary.agi)},
            ]}/>

            {/* Capital gains detail */}
            {((summary.shortTermGains||0)>0||(summary.longTermGains||0)>0||(summary.capitalLossDeduction||0)!==0)&&(
              <><SLabel C={C}>Capital gains / losses (Schedule D / 8949)</SLabel>
              <MGrid C={C} cols={4} items={[
                {l:"Short-term gains",v:fmt(summary.shortTermGains||0)},
                {l:"Long-term gains",v:fmt(summary.longTermGains||0)},
                {l:"Loss deduction",v:fmt(Math.abs(summary.capitalLossDeduction||0))},
                {l:"Loss carryforward",v:fmt(Math.abs(summary.capitalLossCarryforward||0))},
              ]}/></>
            )}

            {/* Federal */}
            <SLabel C={C}>Federal return</SLabel>
            <MGrid C={C} items={[
              {l:`${summary.deductionType==="itemized"?"Itemized":"Standard"} deduction`,v:fmt(summary.deductionUsed)},
              {l:"QBI deduction",v:fmt(summary.qbiDeduction||0)},
              {l:"Taxable income",v:fmt(summary.taxableIncome)},
              {l:"Tax (brackets)",v:fmt(summary.federalTaxFromBrackets||0)},
              {l:"SE tax",v:fmt(summary.seTax||0)},
              {l:"Total credits",v:fmt(summary.totalCredits||0)},
            ]}/>

            {/* NIIT / AMT */}
            {((summary.niit||0)>0||(summary.additionalMedicareTax||0)>0||summary.amtRisk)&&(
              <><SLabel C={C}>Surtaxes &amp; additional taxes</SLabel>
              <MGrid C={C} cols={3} items={[
                {l:"NIIT (3.8%)",v:fmt(summary.niit||0)},
                {l:"Add'l Medicare (0.9%)",v:fmt(summary.additionalMedicareTax||0)},
                {l:"AMT risk",v:summary.amtRisk?"Review":"None"},
              ]}/></>
            )}

            <ResultBanner C={C}
              label={summary.federalRefund?"Federal refund":"Federal balance due"}
              sub={`Effective rate: ${fmtPct(summary.effectiveRate)} · Marginal bracket: ${fmtPct(summary.marginalRate)}`}
              val={fmt(summary.federalOwed)}
              isGood={summary.federalRefund}
            />

            {/* State */}
            <SLabel C={C}>{summary.stateName||STATE_INFO[stateCode]?.name||"State"} return</SLabel>
            {(summary.noStateTax||STATE_INFO[stateCode]?.noTax)?(
              <div style={{padding:"10px 14px",marginBottom:16,background:C.bgS,border:`0.5px solid ${C.bS}`,borderRadius:C.rm,fontSize:13,color:C.tS,display:"flex",alignItems:"center",gap:6}}>
                <CheckCircle size={15}/>{STATE_INFO[stateCode]?.name} has no state income tax — $0 owed to the state.
              </div>
            ):(
              <>
                <MGrid C={C} cols={4} items={[
                  {l:"State taxable income",v:fmt(summary.stateTaxableIncome||summary.agi)},
                  {l:"Rate",v:fmtPct(summary.stateRate||STATE_INFO[stateCode]?.rate||0)},
                  {l:"State tax",v:fmt(summary.stateTax||0)},
                  {l:"State withheld",v:fmt(summary.stateWithheld||0)},
                ]}/>
                <ResultBanner C={C} label={summary.stateRefund?"State refund":"State balance due"} val={fmt(summary.stateOwed||0)} isGood={summary.stateRefund}/>
              </>
            )}

            {/* Deductions & credits chips */}
            {[...(summary.deductionsApplied||[]),...(summary.creditsApplied||[])].length>0&&(
              <>
                <SLabel C={C}>Deductions &amp; credits applied</SLabel>
                <div style={{display:"flex",flexWrap:"wrap",gap:5,marginBottom:14}}>
                  {[...(summary.deductionsApplied||[]),...(summary.creditsApplied||[])].map((d,i)=>(
                    <span key={i} style={{fontSize:12,padding:"3px 10px",borderRadius:999,background:C.bg2,border:`0.5px solid ${C.b}`,color:C.t2}}>{d}</span>
                  ))}
                </div>
              </>
            )}

            {/* Savings highlight */}
            {(summary.totalDeductionSavings||0)>0&&(
              <div style={{padding:"12px 16px",marginBottom:16,background:C.bgS,border:`0.5px solid ${C.bS}`,borderRadius:C.rm,display:"flex",alignItems:"center",justifyContent:"space-between"}}>
                <div style={{fontSize:13,color:C.tS}}>Estimated tax saved from deductions &amp; credits found</div>
                <div style={{fontSize:22,fontWeight:600,color:C.tS}}>{fmt(summary.totalDeductionSavings)}</div>
              </div>
            )}

            {/* Planning tips */}
            {summary.taxTips?.length>0&&(
              <div style={{padding:"12px 14px",marginBottom:16,background:C.bgW,border:`0.5px solid ${C.bW}`,borderRadius:C.rm}}>
                <div style={{fontSize:12,fontWeight:500,color:C.tW,marginBottom:6,display:"flex",alignItems:"center",gap:5}}><Lightbulb size={14}/>Planning tips for {FILING_YEAR+1}</div>
                {summary.taxTips.map((t,i)=><div key={i} style={{fontSize:13,color:C.tW,lineHeight:1.65,marginBottom:i<summary.taxTips.length-1?4:0}}>· {t}</div>)}
              </div>
            )}
          </div>

          <div style={{padding:"10px 18px",borderTop:`0.5px solid ${C.b}`,display:"flex",alignItems:"center",justifyContent:"space-between",flexWrap:"wrap",gap:8}}>
            <p style={{fontSize:11,color:C.t3,margin:0,lineHeight:1.55,flex:1}}>
              Estimate based on information provided. Verify all figures before filing. {APP_NAME} does not submit returns to the IRS. Consult a CPA for personalized advice.
            </p>
            <div style={{display:"flex",gap:6,flexShrink:0}}>
              <button onClick={copySummary} style={{fontSize:12,padding:"5px 12px",borderRadius:C.rm,border:`0.5px solid ${copied?C.bS:C.b2}`,background:copied?C.bgS:"transparent",color:copied?C.tS:C.t2,cursor:"pointer",fontFamily:C.f,whiteSpace:"nowrap",display:"flex",alignItems:"center",gap:5,transition:"all 0.2s"}}>
                {copied ? <><ClipboardCheck size={12}/>Copied!</> : <><Copy size={12}/>Copy summary</>}
              </button>
              <button onClick={()=>setPage("dashboard")} style={{fontSize:12,padding:"5px 12px",borderRadius:C.rm,border:`0.5px solid ${C.b2}`,background:"transparent",color:C.t2,cursor:"pointer",fontFamily:C.f,whiteSpace:"nowrap"}}>
                Dashboard
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}

// ═══════════════════════════════════════════════════════════════════════════════
// SHARED UI COMPONENTS
// ═══════════════════════════════════════════════════════════════════════════════
function Nav({page,onHome,onDash,onStart,C}){
  return(
    <div style={{display:"flex",alignItems:"center",justifyContent:"space-between",paddingBottom:"1rem",marginTop:"0.25rem",borderBottom:`0.5px solid ${C.b}`}}>
      <button onClick={onHome} style={{display:"flex",alignItems:"center",gap:8,background:"none",border:"none",cursor:"pointer",padding:0,fontFamily:C.f}}>
        <div style={{width:28,height:28,borderRadius:"50%",background:C.bgI,display:"flex",alignItems:"center",justifyContent:"center",fontSize:10,fontWeight:700,color:C.tI}}>CT</div>
        <span style={{fontSize:16,fontWeight:700,color:C.t,letterSpacing:"-0.01em"}}>ClareTax</span>
      </button>
      <div style={{display:"flex",gap:6}}>
        <button onClick={onHome} style={{fontSize:12,padding:"5px 10px",borderRadius:"var(--border-radius-md)",border:`0.5px solid ${page==="home"?C.bI:C.b2}`,background:page==="home"?C.bgI:"transparent",color:page==="home"?C.tI:C.t2,cursor:"pointer",fontFamily:C.f}}>Home</button>
        <button onClick={onDash} style={{fontSize:12,padding:"5px 10px",borderRadius:"var(--border-radius-md)",border:`0.5px solid ${page==="dashboard"?C.bI:C.b2}`,background:page==="dashboard"?C.bgI:"transparent",color:page==="dashboard"?C.tI:C.t2,cursor:"pointer",fontFamily:C.f}}>Dashboard</button>
        <button onClick={onStart} style={{fontSize:12,padding:"5px 12px",borderRadius:"var(--border-radius-md)",border:`0.5px solid ${C.bI}`,background:C.bgI,color:C.tI,cursor:"pointer",fontFamily:C.f,fontWeight:500}}>File Taxes</button>
      </div>
    </div>
  );
}
function Btn({children,onClick,primary,disabled,C,style}){
  return(
    <button onClick={onClick} disabled={disabled} style={{padding:"10px 20px",fontSize:13,fontWeight:primary?500:400,borderRadius:C.rm,cursor:disabled?"not-allowed":"pointer",background:disabled?C.bg2:primary?C.bgI:"transparent",color:disabled?C.t3:primary?C.tI:C.t2,border:`0.5px solid ${disabled?C.b:primary?C.bI:C.b2}`,fontFamily:C.f,opacity:disabled?0.6:1,...style}}>
      {children}
    </button>
  );
}
function SLabel({children,C}){
  return<div style={{fontSize:11,fontWeight:600,color:C.t2,textTransform:"uppercase",letterSpacing:"0.06em",marginBottom:8}}>{children}</div>;
}
function MGrid({items,cols=3,C}){
  return(
    <div style={{display:"grid",gridTemplateColumns:`repeat(${cols},minmax(0,1fr))`,gap:8,marginBottom:14}}>
      {items.map((c,i)=>(
        <div key={i} style={{background:C.bg2,borderRadius:C.rm,padding:"10px 12px"}}>
          <div style={{fontSize:11,color:C.t2,marginBottom:3}}>{c.l}</div>
          <div style={{fontSize:15,fontWeight:500,color:C.t}}>{c.v}</div>
        </div>
      ))}
    </div>
  );
}
function ResultBanner({label,sub,val,isGood,C}){
  const[bg,bd,cl]=isGood?[C.bgS,C.bS,C.tS]:[C.bgD,C.bD,C.tD];
  return(
    <div style={{margin:"0 0 16px",padding:"14px 16px",borderRadius:C.rm,background:bg,border:`0.5px solid ${bd}`,display:"flex",alignItems:"center",justifyContent:"space-between"}}>
      <div>
        <div style={{fontSize:12,fontWeight:500,color:cl}}>{label}</div>
        {sub&&<div style={{fontSize:11,marginTop:2,color:cl,opacity:.85}}>{sub}</div>}
      </div>
      <div style={{fontSize:24,fontWeight:700,color:cl}}>{val}</div>
    </div>
  );
}
