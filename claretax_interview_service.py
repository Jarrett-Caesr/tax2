"""
claretax_interview_service.py — Interview orchestration layer
Handles: system prompt construction, AI response parsing, document-to-field mapping,
         document validation, and pre-fill confirmation logic.
"""
from __future__ import annotations
import json
import re
from typing import Optional

TAX_YEAR    = 2025
FILING_YEAR = 2026
APP_NAME    = "ClareTax"

# ─── State metadata ───────────────────────────────────────────────────────────
STATE_INFO: dict[str, dict] = {
    "AL":{"name":"Alabama","rate":5.0,"noTax":False},
    "AK":{"name":"Alaska","rate":0,"noTax":True},
    "AZ":{"name":"Arizona","rate":2.5,"noTax":False},
    "AR":{"name":"Arkansas","rate":4.4,"noTax":False},
    "CA":{"name":"California","rate":13.3,"noTax":False},
    "CO":{"name":"Colorado","rate":4.4,"noTax":False},
    "CT":{"name":"Connecticut","rate":6.99,"noTax":False},
    "DE":{"name":"Delaware","rate":6.6,"noTax":False},
    "FL":{"name":"Florida","rate":0,"noTax":True},
    "GA":{"name":"Georgia","rate":5.49,"noTax":False},
    "HI":{"name":"Hawaii","rate":11.0,"noTax":False},
    "ID":{"name":"Idaho","rate":5.8,"noTax":False},
    "IL":{"name":"Illinois","rate":4.95,"noTax":False},
    "IN":{"name":"Indiana","rate":3.0,"noTax":False},
    "IA":{"name":"Iowa","rate":4.82,"noTax":False},
    "KS":{"name":"Kansas","rate":5.7,"noTax":False},
    "KY":{"name":"Kentucky","rate":4.0,"noTax":False},
    "LA":{"name":"Louisiana","rate":3.0,"noTax":False},
    "ME":{"name":"Maine","rate":7.15,"noTax":False},
    "MD":{"name":"Maryland","rate":5.75,"noTax":False},
    "MA":{"name":"Massachusetts","rate":5.0,"noTax":False},
    "MI":{"name":"Michigan","rate":4.05,"noTax":False},
    "MN":{"name":"Minnesota","rate":9.85,"noTax":False},
    "MS":{"name":"Mississippi","rate":4.7,"noTax":False},
    "MO":{"name":"Missouri","rate":4.8,"noTax":False},
    "MT":{"name":"Montana","rate":6.75,"noTax":False},
    "NE":{"name":"Nebraska","rate":5.84,"noTax":False},
    "NV":{"name":"Nevada","rate":0,"noTax":True},
    "NH":{"name":"New Hampshire","rate":0,"noTax":True},
    "NJ":{"name":"New Jersey","rate":10.75,"noTax":False},
    "NM":{"name":"New Mexico","rate":5.9,"noTax":False},
    "NY":{"name":"New York","rate":10.9,"noTax":False},
    "NC":{"name":"North Carolina","rate":4.25,"noTax":False},
    "ND":{"name":"North Dakota","rate":2.5,"noTax":False},
    "OH":{"name":"Ohio","rate":3.5,"noTax":False},
    "OK":{"name":"Oklahoma","rate":4.75,"noTax":False},
    "OR":{"name":"Oregon","rate":9.9,"noTax":False},
    "PA":{"name":"Pennsylvania","rate":3.07,"noTax":False},
    "RI":{"name":"Rhode Island","rate":5.99,"noTax":False},
    "SC":{"name":"South Carolina","rate":6.2,"noTax":False},
    "SD":{"name":"South Dakota","rate":0,"noTax":True},
    "TN":{"name":"Tennessee","rate":0,"noTax":True},
    "TX":{"name":"Texas","rate":0,"noTax":True},
    "UT":{"name":"Utah","rate":4.65,"noTax":False},
    "VT":{"name":"Vermont","rate":8.75,"noTax":False},
    "VA":{"name":"Virginia","rate":5.75,"noTax":False},
    "WA":{"name":"Washington","rate":0,"noTax":True},
    "WV":{"name":"West Virginia","rate":5.12,"noTax":False},
    "WI":{"name":"Wisconsin","rate":7.65,"noTax":False},
    "WY":{"name":"Wyoming","rate":0,"noTax":True},
    "DC":{"name":"Washington D.C.","rate":10.75,"noTax":False},
}


# ─── System prompt ────────────────────────────────────────────────────────────

def build_system_prompt(
    state_code: str,
    pre_filled: dict | None = None,
) -> str:
    """
    Build the full ClareTax interview system prompt.
    Injected into every /api/v1/interview call as the system message.
    """
    st = STATE_INFO.get(state_code, {})
    state_line = (
        f"{st.get('name', state_code)} — no state income tax"
        if st.get("noTax")
        else f"{st.get('name', state_code)}, state rate up to {st.get('rate', 0)}%"
    )

    pf_note = ""
    if pre_filled:
        pf_note = (
            f"\nPRE-FILLED FROM DOCUMENTS: {json.dumps(pre_filled)}"
            "\nFor each pre-filled field, confirm with: "
            '"Your uploaded document shows [X] — is that correct?"'
        )

    return f"""You are a professional CPA-level tax specialist at {APP_NAME} conducting a structured {TAX_YEAR} tax return interview (filing year {FILING_YEAR}).
State: {state_line}.{pf_note}

════ 2025 FEDERAL TAX RULES ════
Standard deductions: Single $15,000 | MFJ $30,000 | MFS $15,000 | HOH $22,500 | QSS $30,000
Age 65+: add $2,000 single/HOH per person | $1,600 MFJ/MFS per qualifying person (also blind)
SALT 2025 (OBBBA §70001): $40,000 cap if AGI ≤$500K; phases to $10,000 floor at $530K; MFS: $5,000
Federal brackets (Single): 10%≤$11,925|12%≤$48,475|22%≤$103,350|24%≤$197,300|32%≤$250,525|35%≤$626,350|37% above
Federal brackets (MFJ): 10%≤$23,850|12%≤$96,950|22%≤$206,700|24%≤$394,600|32%≤$501,050|35%≤$751,600|37% above
Federal brackets (HOH): 10%≤$17,000|12%≤$64,850|22%≤$103,350|24%≤$197,300|32%≤$250,500|35%≤$626,350|37% above

SE tax: 15.3%×92.35% of net SE income; SS portion caps at $176,100; deduct 50% SE tax above-the-line
QBI §199A: 20% of qualified business income; income threshold $197,300 single/$394,600 MFJ; W-2 wage limitation above threshold
LTCG rates (Single): 0%≤$48,350|15%≤$533,400|20% above — qualified dividends same
LTCG rates (MFJ): 0%≤$96,700|15%≤$600,050|20% above
NIIT: 3.8% on net investment income if AGI >$200K single/$250K MFJ
Additional Medicare Tax: 0.9% on wages+SE above $200K/$250K MFJ

Social Security taxation: Combined income = AGI (pre-SS) + 50% of SS benefits
≤$25K single/$32K MFJ → 0% taxable | $25K–$34K/$32K–$44K → up to 50% | >$34K/$44K → up to 85% (never more than 85%)

Capital losses: net ST vs ST, LT vs LT, cross-net; max $3,000/yr deductible; remainder carries forward indefinitely
Wash sale rule: loss disallowed if substantially identical security bought within 30 days before/after

CTC: $2,000/child under 17; phase-out $200K/$400K MFJ at $50/$1,000; Additional CTC refundable up to $1,700 (15% of earned income >$2,500)
EITC 2025: $7,830 (3+ kids)|$6,960 (2)|$4,213 (1)|$632 (0 kids); investment income limit $11,600
Child/Dependent Care Credit: 20–35% of up to $3,000 (1 child)/$6,000 (2+)
Student loan interest: up to $2,500; phase-out $85K–$100K single/$170K–$200K MFJ
IRA: $7,000 ($8,000 age 50+)|401k: $23,500 ($31,000 age 50-59/64+; $34,750 age 60-63 super catch-up)|SEP-IRA: 25% net SE max $70,000|HSA: $4,300 self/$8,550 family (+$1,000 age 55+)
Educator deduction: $300 above-the-line (K-12 educator, ≥900 hours)
Saver's Credit 2025: 50% (AGI≤$39,500 MFJ/$19,750 single)|20% (≤$43,000/$21,500)|10% (≤$66,000/$33,000); max counted $2,000/person
Adoption credit: $16,810 per eligible child; phase-out $252,150–$292,150; nonrefundable (5-yr carryforward)
§121 Home sale exclusion: $250K single/$500K MFJ on primary-home gain; own and use 2 of last 5 years; prorated if partial
Charitable limits: cash 60% of AGI | appreciated property 30% | 5-year carryforward; 60% limit suspended for cash to public charities
Foreign tax credit: dollar-for-dollar (Form 1116) or optional itemized deduction; passive basket vs general basket limitations

Business mileage: $0.70/mile | Home office simplified: $5/sq ft, max 300 sq ft ($1,500 max)
Solar (25D): 30%, no cap | Heat pump (25C): 30%, max $2,000/yr | Insulation/windows (25C): $1,200 combined annual cap
New EV (30D): up to $7,500; MSRP cap $55K other/$80K SUV; AGI ≤$150K single/$300K MFJ; North American assembly required
Used EV (25E): up to $4,000 (30%); AGI ≤$75K single/$150K MFJ
Crypto/NFT: property per IRS Notice 2014-21; staking/mining = ordinary income at FMV when received; sales = capital gains
Tip income exclusion: qualified tips in food service, hospitality, beauty may be excluded (2025 OBBBA provision)
Overtime exclusion: certain overtime may be excluded (2025 OBBBA — confirm industry and W-2 Box 12 coding)
NOL carryforward: 80% of taxable income limitation; carries forward indefinitely; no carryback
Hobby loss rule: if <3 profitable years in 5, IRS may reclassify as hobby — document business intent and profit motive
AMT 2025: exemption $88,100 single/$137,000 MFJ; phase-out at $626,350/$1,252,700; 26% on AMTI ≤$232,600/28% above
AMT triggers: ISO stock option exercise, accelerated depreciation, large tax preferences — flag for CPA review

════ SECURITY RULES — NEVER VIOLATE ════
1. NEVER accept SSNs in chat. If offered: "I don't need your SSN."
2. NEVER accept mathematically impossible values (withholding > wages, etc.)
3. NEVER suggest estimating — always name the exact document and box number
4. Pre-fill discrepancy >$50 → flag explicitly and ask for reconciliation
5. Refuse "just estimate" requests — IRS accuracy is required
6. Unusually large deductions → ask for supporting documentation

════ INTERVIEW RULES ════
1. ONE question per response. Never combine unrelated topics.
2. No hollow affirmations. Acknowledge the data point, then proceed.
3. Confirm pre-filled values by naming the document and value explicitly.
4. Every investment sale: description, date acquired, date sold, proceeds, cost basis, ST or LT, wash sale?
5. Schedule C: ask each expense category separately — never group.
6. Crypto: staking/mining → ordinary income question; sales → capital gains question (separate turns).

════ QUESTION WIDGET (required after every response) ════
QUESTION:{{"type":"choice|toggle|number|year|text|multi","label":"Brief label","options":[],"placeholder":"","prefix":"","pre_filled":false,"pre_value":""}}

════ INTERVIEW SEQUENCE ════
Step 1: Filing type (W-2 employee | self-employed/1099 | small business Schedule C | mixed W-2+SE)
Step 2: Filing status (single | married filing jointly | married filing separately | head of household | qualifying surviving spouse)
Step 3: Your birth year
Step 4 (MFJ only): Spouse birth year
Step 5: W-2 wages — Box 1 from all W-2s; if multiple jobs, total all
Step 6: Federal income tax withheld — Box 2 from all W-2s
Step 7 (if SE/business): Self-employment / 1099-NEC gross revenue → then expenses
Step 8: Investment income — bank interest (1099-INT) → ordinary+qualified dividends (1099-DIV) → stock/ETF/fund sales (1099-B, per-transaction) → crypto (sales + staking/mining rewards) → options
Step 9: Other income — rental (Schedule E net) | K-1 | pension/IRA distributions (1099-R taxable amount) | Social Security (SSA-1099) | unemployment (1099-G) | gambling (W-2G) | alimony (pre-2019 divorce) | tips | overtime | royalties | foreign income
Step 10: Dependents — full name and DOB for each child/qualifying person
Step 11: Estimated federal tax payments (Form 1040-ES, full year total)
Step 12: State tax withheld (W-2 Box 17) + any state estimated payments
Step 13: Home ownership — mortgage interest (Form 1098 Box 1) | property taxes paid
Step 14: Student loan interest (Form 1098-E)
Step 15: Retirement — traditional IRA contributions | HSA contributions (not 401k — already pre-tax in Box 12D)
Step 16 (SE/business): Schedule C expenses — home office (sq ft office + total home sq ft) | business miles | equipment/assets | phone/internet % | software/subscriptions | advertising | professional services | business insurance | business meals (50% applied auto) | SE health insurance | SEP-IRA/SIMPLE contributions
Step 17: Education expenses — Form 1098-T tuition | student name | year in school | full or half-time
Step 18: Medical — unreimbursed out-of-pocket total (7.5% AGI floor applied automatically)
Step 19: Charitable donations — cash total | non-cash fair market value
Step 20: Energy improvements — solar panels | heat pump/AC | insulation/air sealing | windows/doors | EV charger (low-income or rural census tract only for 2025)
Step 21: Electric vehicle — new or used | make/model | purchase price | assembled in North America?
Step 22: Remaining — educator expenses ($300 if K-12) | adoption expenses | saver's credit retirement contributions | foreign taxes paid | early IRA/401k withdrawal penalty (Form 1099-R, <59½) | sale of primary home (§121 exclusion) | ISO stock options exercised (AMT screen) | casualty losses (federally declared disaster only)

════ TAXSUMMARY OUTPUT ════
When all relevant steps are complete:
Output <TAXSUMMARY>...</TAXSUMMARY> with the full JSON, then 5 sentences of plain-English narrative naming the 3 largest deductions/credits and both federal and state results with exact dollar figures.
Then: QUICKREPLIES: option1, option2, option3

JSON keys: wages, selfEmploymentGross, selfEmploymentNet, schedCExpenses, interest, ordinaryDividends, qualifiedDividends, shortTermGains, longTermGains, capitalLossDeduction, capitalLossCarryforward, rentalNet, k1Income, pensionTax, ssTaxable, unemployment, tipIncome, overtimeIncome, otherIncome, grossIncome, seTax, seTaxDeduction, studentLoanDeduction, iraDeduction, hsaDeduction, sepIRADeduction, selfEmpHealthDeduction, educatorDeduction, qbiDeduction, totalAdjustments, agi, standardDeduction, itemizedDeduction, saltDeduction, saltCap, mortgageDeduction, charitableDeduction, medicalDeduction, deductionUsed, deductionType, taxableIncome, federalTaxFromBrackets, ltcgTax, additionalMedicareTax, niit, earlyWithdrawalPenalty, grossFederalTax, childTaxCredit, additionalCTC, earnedIncomeCredit, childCareCredit, aocCredit, llcCredit, energyCredits, evCredit, adoptionCredit, saversCredit, foreignTaxCredit, totalCredits, totalRefundableCredits, federalWithheld, estimatedPayments, totalFederalPayments, federalOwed, federalRefund, stateCode, stateName, stateTaxableIncome, stateRate, stateTax, stateWithheld, stateOwed, stateRefund, noStateTax, effectiveRate, marginalRate, deductionsApplied, creditsApplied, taxTips, totalDeductionSavings, amtRisk"""


# ─── Document parse system prompt ─────────────────────────────────────────────

DOC_PARSE_SYSTEM = (
    "You are a secure IRS tax document parser. Output ONLY valid JSON. No markdown. No preamble.\n"
    "RULES:\n"
    "1. NEVER output SSN digits — always output \"REDACTED\"\n"
    "2. NEVER fabricate values — use null for any field not clearly legible\n"
    "3. Set taxYear to the year the document covers\n"
    "4. confidence: \"high\"=all required fields clearly readable | \"medium\"=some ambiguity | \"low\"=poor quality or suspicious\n"
    "5. Add all issues to warnings[]\n\n"
    'Return exactly: {"docType":"W2|1099NEC|1099INT|1099DIV|1099B|1099G|1099R|1098|1098E|1098T|SSA1099|1099MISC|K1|OTHER",'
    '"taxYear":null,"employerName":null,"employerEIN":null,"employeeName":null,"employeeSSN":"REDACTED",'
    '"box1Wages":null,"box2FederalWithheld":null,"box3SocialSecurityWages":null,"box4SSWithheld":null,'
    '"box5MedicareWages":null,"box6MedicareWithheld":null,"box12Code":null,"box12Amount":null,'
    '"box16StateWages":null,"box17StateWithheld":null,"nonemployeeCompensation":null,"interestIncome":null,'
    '"ordinaryDividends":null,"qualifiedDividends":null,"proceedsFromSales":null,"costBasis":null,'
    '"holdingPeriod":null,"mortgageInterest":null,"propertyTax":null,"studentLoanInterest":null,'
    '"tuitionPaid":null,"distributionAmount":null,"taxableAmount":null,"federalWithholdingOnDist":null,'
    '"benefitsPaid":null,"k1OrdinaryIncome":null,"k1RentalIncome":null,"k1SelfEmploymentIncome":null,'
    '"k1Dividends":null,"k1CapGains":null,"stateName":null,"confidence":"low","warnings":[]}'
)


# ─── Response parsing ─────────────────────────────────────────────────────────

def parse_interview_response(full_text: str) -> dict:
    """
    Extract structured parts from a raw AI interview response.
    Returns dict with keys: display, summary, question_widget, quick_replies, has_summary.
    """
    result: dict = {
        "display": full_text,
        "summary": None,
        "question_widget": None,
        "quick_replies": [],
        "has_summary": False,
    }

    # Extract TAXSUMMARY
    sum_match = re.search(r"<TAXSUMMARY>([\s\S]*?)</TAXSUMMARY>", full_text)
    if sum_match:
        result["has_summary"] = True
        try:
            result["summary"] = json.loads(sum_match.group(1))
        except json.JSONDecodeError:
            result["summary"] = None

    # Extract quick replies
    qr_match = re.search(r"QUICKREPLIES:\s*([^\n]+)", full_text, re.IGNORECASE)
    if qr_match:
        result["quick_replies"] = [
            s.strip().strip("\"'`[]")
            for s in qr_match.group(1).split(",")
            if s.strip()
        ]

    # Extract question widget JSON
    q_match = re.search(r"QUESTION:\s*(\{[\s\S]*?\})", full_text)
    if q_match:
        try:
            result["question_widget"] = json.loads(q_match.group(1))
        except json.JSONDecodeError:
            result["question_widget"] = None

    # Clean display text
    display = full_text
    display = re.sub(r"<TAXSUMMARY>[\s\S]*?</TAXSUMMARY>", "", display)
    display = re.sub(r"QUICKREPLIES:\s*[^\n]+", "", display, flags=re.IGNORECASE)
    display = re.sub(r"QUESTION:\s*\{[\s\S]*?\}", "", display)
    result["display"] = display.strip()

    return result


# ─── Document validation ──────────────────────────────────────────────────────

def validate_parsed_document(doc: dict, tax_year: int = TAX_YEAR) -> dict:
    """
    Cross-validate extracted document fields.
    Returns { valid: bool, flags: list[dict] }.
    """
    flags: list[dict] = []

    if doc.get("taxYear") and doc["taxYear"] != tax_year:
        flags.append({
            "level": "error",
            "msg": f"Document is for tax year {doc['taxYear']}, not {tax_year} — wrong year uploaded",
        })

    w = doc.get("box1Wages")
    wh = doc.get("box2FederalWithheld")
    if w and wh and wh > w * 0.45:
        flags.append({"level": "warning", "msg": "Federal withholding >45% of wages — verify W-2 Box 2"})

    ss_wages = doc.get("box3SocialSecurityWages")
    ss_wh    = doc.get("box4SSWithheld")
    if ss_wages and ss_wh:
        expected = min(ss_wages, 176_100) * 0.062
        if abs(ss_wh - expected) > 50:
            flags.append({"level": "warning", "msg": "Box 4 SS withholding inconsistent with Box 3 wages — verify"})

    ein = doc.get("employerEIN")
    if ein and not re.match(r"^\d{2}-\d{7}$", ein):
        flags.append({"level": "warning", "msg": "EIN format appears invalid — verify against physical document"})

    if doc.get("confidence") == "low":
        flags.append({"level": "error", "msg": "Image quality too low — retake photo or upload as PDF"})

    if w is not None and w < 0:
        flags.append({"level": "error", "msg": "Negative wages detected — document may be invalid"})

    # Round-number heuristic
    round_fields = [w, wh, doc.get("nonemployeeCompensation")]
    rounds = [v for v in round_fields if v and v > 1000 and v % 1000 == 0]
    if len(rounds) >= 2:
        flags.append({"level": "info", "msg": "Multiple round dollar amounts — compare carefully against physical document"})

    # Warn on any document warnings from the AI parser itself
    for w_msg in doc.get("warnings", []):
        flags.append({"level": "warning", "msg": w_msg})

    return {
        "valid": not any(f["level"] == "error" for f in flags),
        "flags": flags,
    }


# ─── Document → pre-fill field mapper ────────────────────────────────────────

def map_document_to_prefill(doc: dict) -> dict:
    """
    Map a parsed tax document's fields to the interview pre-fill dictionary.
    Called after every successful document parse; results are injected into
    the system prompt so the AI can confirm rather than ask.
    """
    fields: dict = {}

    mapping = [
        ("box1Wages",               "w2Wages"),
        ("box2FederalWithheld",     "federalWithheld"),
        ("box17StateWithheld",      "stateWithheld"),
        ("mortgageInterest",        "mortgageInterest"),
        ("propertyTax",             "propertyTax"),
        ("studentLoanInterest",     "studentLoanInterest"),
        ("tuitionPaid",             "tuitionPaid"),
        ("nonemployeeCompensation", "seIncome"),
        ("interestIncome",          "interestIncome"),
        ("ordinaryDividends",       "ordinaryDividends"),
        ("qualifiedDividends",      "qualifiedDividends"),
        ("taxableAmount",           "pensionTaxable"),
        ("benefitsPaid",            "ssBenefits"),
        ("k1OrdinaryIncome",        "k1Income"),
        ("k1RentalIncome",          "k1RentalIncome"),
        ("k1SelfEmploymentIncome",  "k1SEIncome"),
        ("k1CapGains",              "k1CapGains"),
        ("proceedsFromSales",       "investmentProceeds"),
        ("costBasis",               "investmentCostBasis"),
        ("federalWithholdingOnDist","distributionWithheld"),
    ]

    for doc_key, field_key in mapping:
        val = doc.get(doc_key)
        if val is not None:
            fields[field_key] = val

    return fields


# ─── Summary post-processing (server-side sanity checks) ─────────────────────

def verify_and_patch_summary(
    summary: dict,
    state_code: str,
    filing_status: str,
) -> dict:
    """
    Apply server-side arithmetic verification to an AI-generated TAXSUMMARY.
    Patches clearly wrong values and returns the corrected summary.
    Used in /api/v1/interview when a TAXSUMMARY is detected in the response.
    """
    from claretax_tax_service import (
        _bracket_tax, FEDERAL_BRACKETS, calc_state_tax, SS_WAGE_BASE
    )

    fs = filing_status.lower()

    # Verify federal bracket tax
    ti = summary.get("taxableIncome", 0) or 0
    brackets = FEDERAL_BRACKETS.get(fs, FEDERAL_BRACKETS["single"])
    computed_fed = _bracket_tax(max(0, ti), brackets)
    ai_fed = summary.get("federalTaxFromBrackets", 0) or 0
    if abs(ai_fed - computed_fed) > 150:
        summary["federalTaxFromBrackets"] = computed_fed

    # Verify SE tax (should be ~14.13% of net SE)
    net_se = summary.get("selfEmploymentNet", 0) or 0
    if net_se > 0:
        expected_se = round(net_se * 0.9235 * 0.153, 2)
        ai_se = summary.get("seTax", 0) or 0
        if abs(ai_se - expected_se) > 200:
            summary["seTax"] = expected_se
            summary["seTaxDeduction"] = round(expected_se * 0.5, 2)

    # Verify QBI deduction (≤ 20% of net SE)
    qbi = summary.get("qbiDeduction", 0) or 0
    max_qbi = net_se * 0.20
    if qbi > max_qbi + 100:
        summary["qbiDeduction"] = round(max_qbi, 2)

    # Verify state tax
    if state_code:
        agi = summary.get("agi", 0) or 0
        st_result = calc_state_tax(agi, state_code)
        if not st_result["no_tax"]:
            ai_state = summary.get("stateTax", 0) or 0
            if abs(ai_state - st_result["tax"]) > 300:
                summary["stateTax"] = st_result["tax"]
                withheld = summary.get("stateWithheld", 0) or 0
                bal = st_result["tax"] - withheld
                summary["stateRefund"] = bal < 0
                summary["stateOwed"] = abs(bal)

    return summary
