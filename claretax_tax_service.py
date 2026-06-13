"""
claretax_tax_service.py — Complete 2025 Tax Calculation Engine
All arithmetic is deterministic and tested independently of the AI interview layer.
The FastAPI /api/v1/calculate endpoint calls calculate_full_return().
"""
from __future__ import annotations
from dataclasses import dataclass, field
from typing import Optional
import math

TAX_YEAR = 2025

# ─── 2025 Federal brackets ────────────────────────────────────────────────────
FEDERAL_BRACKETS: dict[str, list[tuple[float, float]]] = {
    "single": [(11925,.10),(48475,.12),(103350,.22),(197300,.24),(250525,.32),(626350,.35),(math.inf,.37)],
    "mfj":    [(23850,.10),(96950,.12),(206700,.22),(394600,.24),(501050,.32),(751600,.35),(math.inf,.37)],
    "mfs":    [(11925,.10),(48475,.12),(103350,.22),(197300,.24),(250525,.32),(626350,.35),(math.inf,.37)],
    "hoh":    [(17000,.10),(64850,.12),(103350,.22),(197300,.24),(250500,.32),(626350,.35),(math.inf,.37)],
    "qss":    [(23850,.10),(96950,.12),(206700,.22),(394600,.24),(501050,.32),(751600,.35),(math.inf,.37)],
}

# ─── 2025 LTCG brackets ───────────────────────────────────────────────────────
LTCG_BRACKETS: dict[str, list[tuple[float, float]]] = {
    "single": [(48350,.00),(533400,.15),(math.inf,.20)],
    "mfj":    [(96700,.00),(600050,.15),(math.inf,.20)],
    "mfs":    [(48350,.00),(300000,.15),(math.inf,.20)],
    "hoh":    [(64750,.00),(566700,.15),(math.inf,.20)],
    "qss":    [(96700,.00),(600050,.15),(math.inf,.20)],
}

# ─── 2025 Standard deductions ─────────────────────────────────────────────────
STANDARD_DEDUCTIONS: dict[str, float] = {
    "single": 15000, "mfj": 30000, "mfs": 15000, "hoh": 22500, "qss": 30000,
}

# Age 65+ / blind add-on per person
AGE_65_ADDON: dict[str, float] = {
    "single": 2000, "hoh": 2000, "mfj": 1600, "mfs": 1600, "qss": 1600,
}

SS_WAGE_BASE = 176_100   # 2025 Social Security wage base
AMT_EXEMPTION = {"single": 88_100, "mfj": 137_000, "mfs": 68_500, "hoh": 88_100, "qss": 137_000}
AMT_PHASEOUT  = {"single": 626_350, "mfj": 1_252_700, "mfs": 626_350, "hoh": 626_350, "qss": 1_252_700}


# ─── State tax rates (2025) ───────────────────────────────────────────────────
# Flat-rate states use exact rate; graduated states use effective-rate approach.
# For a production backend, replace with full graduated bracket tables per state.
STATE_CONFIG: dict[str, dict] = {
    "AL": {"rate": .050,  "flat": False, "no_tax": False},
    "AK": {"rate": 0,     "flat": True,  "no_tax": True},
    "AZ": {"rate": .025,  "flat": True,  "no_tax": False},
    "AR": {"rate": .044,  "flat": False, "no_tax": False},
    "CA": {"rate": .133,  "flat": False, "no_tax": False},
    "CO": {"rate": .044,  "flat": True,  "no_tax": False},
    "CT": {"rate": .0699, "flat": False, "no_tax": False},
    "DE": {"rate": .066,  "flat": False, "no_tax": False},
    "FL": {"rate": 0,     "flat": True,  "no_tax": True},
    "GA": {"rate": .0549, "flat": True,  "no_tax": False},
    "HI": {"rate": .110,  "flat": False, "no_tax": False},
    "ID": {"rate": .058,  "flat": True,  "no_tax": False},
    "IL": {"rate": .0495, "flat": True,  "no_tax": False},
    "IN": {"rate": .030,  "flat": True,  "no_tax": False},
    "IA": {"rate": .0482, "flat": True,  "no_tax": False},
    "KS": {"rate": .057,  "flat": False, "no_tax": False},
    "KY": {"rate": .040,  "flat": True,  "no_tax": False},
    "LA": {"rate": .030,  "flat": False, "no_tax": False},
    "ME": {"rate": .0715, "flat": False, "no_tax": False},
    "MD": {"rate": .0575, "flat": False, "no_tax": False},
    "MA": {"rate": .050,  "flat": True,  "no_tax": False},
    "MI": {"rate": .0405, "flat": True,  "no_tax": False},
    "MN": {"rate": .0985, "flat": False, "no_tax": False},
    "MS": {"rate": .047,  "flat": True,  "no_tax": False},
    "MO": {"rate": .048,  "flat": False, "no_tax": False},
    "MT": {"rate": .0675, "flat": False, "no_tax": False},
    "NE": {"rate": .0584, "flat": False, "no_tax": False},
    "NV": {"rate": 0,     "flat": True,  "no_tax": True},
    "NH": {"rate": 0,     "flat": True,  "no_tax": True},
    "NJ": {"rate": .1075, "flat": False, "no_tax": False},
    "NM": {"rate": .059,  "flat": False, "no_tax": False},
    "NY": {"rate": .109,  "flat": False, "no_tax": False},
    "NC": {"rate": .0425, "flat": True,  "no_tax": False},
    "ND": {"rate": .025,  "flat": False, "no_tax": False},
    "OH": {"rate": .035,  "flat": False, "no_tax": False},
    "OK": {"rate": .0475, "flat": False, "no_tax": False},
    "OR": {"rate": .099,  "flat": False, "no_tax": False},
    "PA": {"rate": .0307, "flat": True,  "no_tax": False},
    "RI": {"rate": .0599, "flat": False, "no_tax": False},
    "SC": {"rate": .062,  "flat": False, "no_tax": False},
    "SD": {"rate": 0,     "flat": True,  "no_tax": True},
    "TN": {"rate": 0,     "flat": True,  "no_tax": True},
    "TX": {"rate": 0,     "flat": True,  "no_tax": True},
    "UT": {"rate": .0465, "flat": True,  "no_tax": False},
    "VT": {"rate": .0875, "flat": False, "no_tax": False},
    "VA": {"rate": .0575, "flat": False, "no_tax": False},
    "WA": {"rate": 0,     "flat": True,  "no_tax": True},
    "WV": {"rate": .0512, "flat": False, "no_tax": False},
    "WI": {"rate": .0765, "flat": False, "no_tax": False},
    "WY": {"rate": 0,     "flat": True,  "no_tax": True},
    "DC": {"rate": .1075, "flat": False, "no_tax": False},
}


# ─────────────────────────────────────────────────────────────────────────────
# INDIVIDUAL CALCULATION FUNCTIONS
# ─────────────────────────────────────────────────────────────────────────────

def _bracket_tax(income: float, brackets: list[tuple[float, float]]) -> float:
    """Apply a graduated bracket table to a given income amount."""
    if income <= 0:
        return 0.0
    tax, prev = 0.0, 0.0
    for limit, rate in brackets:
        if income <= prev:
            break
        taxable = min(income, limit) - prev
        tax += taxable * rate
        prev = limit
    return round(tax, 2)


def _marginal_rate(income: float, brackets: list[tuple[float, float]]) -> float:
    prev = 0.0
    for limit, rate in brackets:
        if income <= limit:
            return rate
        prev = limit
    return brackets[-1][1]


def calc_se_tax(net_se_income: float) -> dict:
    """
    Self-employment tax: 15.3% × 92.35% of net SE income.
    Social Security portion (12.4%) caps at SS_WAGE_BASE.
    Medicare portion (2.9%) is uncapped (plus 0.9% Additional Medicare separately).
    Returns se_tax and the 50% above-the-line deduction.
    """
    if net_se_income <= 0:
        return {"se_tax": 0.0, "se_deduction": 0.0}
    base = net_se_income * 0.9235
    ss   = min(base, SS_WAGE_BASE) * 0.124
    mc   = base * 0.029
    tax  = round(ss + mc, 2)
    return {"se_tax": tax, "se_deduction": round(tax * 0.5, 2)}


def calc_ss_taxable(ss_benefits: float, agi_before_ss: float, filing_status: str) -> float:
    """
    Up to 85% of Social Security benefits are taxable.
    Combined income = AGI (pre-SS) + 50% SS benefits.
    """
    if ss_benefits <= 0:
        return 0.0
    combined = agi_before_ss + ss_benefits * 0.5
    t1 = 32000 if filing_status == "mfj" else 25000
    t2 = 44000 if filing_status == "mfj" else 34000

    if combined <= t1:
        return 0.0
    elif combined <= t2:
        return round(min(ss_benefits * 0.50, (combined - t1) * 0.50), 2)
    else:
        tier1 = min(ss_benefits * 0.50, (t2 - t1) * 0.50)
        tier2 = min(ss_benefits * 0.35, (combined - t2) * 0.85)
        return round(min(ss_benefits * 0.85, tier1 + tier2), 2)


def calc_qbi(qbi: float, agi: float, filing_status: str, w2_wages: float = 0.0) -> float:
    """
    §199A QBI deduction: 20% of qualified business income.
    Phase-out thresholds (2025): $197,300 single / $394,600 MFJ.
    Above threshold: W-2 wage limitation (50% of W-2 wages).
    """
    if qbi <= 0:
        return 0.0
    threshold  = 394_600 if filing_status == "mfj" else 197_300
    phase_range = 100_000 if filing_status == "mfj" else 50_000
    base = qbi * 0.20

    if agi <= threshold:
        return round(base, 2)
    elif agi >= threshold + phase_range:
        return round(min(base, w2_wages * 0.50), 2)
    else:
        ratio = (agi - threshold) / phase_range
        w2_limit = w2_wages * 0.50
        reduction = (base - min(base, w2_limit)) * ratio
        return round(max(0, base - reduction), 2)


def calc_student_loan_interest(paid: float, agi: float, filing_status: str) -> float:
    """$2,500 max; phase-out $85K–$100K single / $170K–$200K MFJ."""
    if paid <= 0:
        return 0.0
    ded = min(paid, 2500.0)
    ps  = 170_000 if filing_status == "mfj" else 85_000
    pe  = 200_000 if filing_status == "mfj" else 100_000
    if agi >= pe:
        return 0.0
    if agi > ps:
        ded *= 1 - (agi - ps) / (pe - ps)
    return round(max(0, ded), 2)


def calc_educator_deduction(is_educator: bool, expenses: float) -> float:
    """$300 above-the-line for K-12 educators with ≥900 hours."""
    return round(min(expenses, 300.0), 2) if is_educator else 0.0


def calc_salt_deduction(
    state_tax: float, local_tax: float, property_tax: float,
    agi: float, filing_status: str,
) -> dict:
    """
    2025 SALT cap (One Big Beautiful Bill Act §70001):
    $40,000 if AGI ≤ $500,000; phases to $10,000 at AGI = $530,000.
    MFS uses half the applicable cap.
    """
    total = state_tax + local_tax + property_tax
    if filing_status == "mfs":
        cap = 5_000.0
    elif agi <= 500_000:
        cap = 40_000.0
    elif agi >= 530_000:
        cap = 10_000.0
    else:
        ratio = (agi - 500_000) / 30_000
        cap = round(40_000 - ratio * 30_000, 2)
    return {
        "salt_deductible": round(min(total, cap), 2),
        "salt_cap": cap,
        "salt_total": round(total, 2),
    }


def calc_medical_deduction(expenses: float, agi: float) -> float:
    """Unreimbursed medical expenses > 7.5% of AGI."""
    return round(max(0, expenses - agi * 0.075), 2)


def calc_charitable_deduction(cash: float, noncash: float, agi: float) -> float:
    """Cash: 60% AGI limit. Non-cash: 30% AGI limit. Unused carries 5 years."""
    cash_ded    = min(cash, agi * 0.60)
    noncash_ded = min(noncash, agi * 0.30)
    return round(cash_ded + noncash_ded, 2)


def calc_standard_deduction(
    filing_status: str,
    taxpayer_age: int,
    spouse_age: Optional[int] = None,
) -> float:
    base = STANDARD_DEDUCTIONS.get(filing_status, 15_000)
    addon = AGE_65_ADDON.get(filing_status, 2_000)
    count = (1 if taxpayer_age >= 65 else 0) + (1 if spouse_age and spouse_age >= 65 else 0)
    return base + count * addon


def calc_ltcg_tax(
    ltcg: float, qualified_divs: float,
    taxable_income: float, ordinary_ti: float,
    filing_status: str,
) -> float:
    """
    LTCG and qualified dividends sit on top of ordinary income inside the brackets.
    Rate is 0%, 15%, or 20% depending on total taxable income position.
    """
    pref = ltcg + qualified_divs
    if pref <= 0:
        return 0.0
    brackets = LTCG_BRACKETS.get(filing_status, LTCG_BRACKETS["single"])
    tax, remaining, base = 0.0, pref, ordinary_ti
    for limit, rate in brackets:
        if base >= limit:
            continue
        space = limit - base
        at_rate = min(remaining, space)
        tax += at_rate * rate
        remaining -= at_rate
        base += at_rate
        if remaining <= 0:
            break
    return round(tax, 2)


def calc_niit(net_inv_income: float, agi: float, filing_status: str) -> float:
    """3.8% on lesser of NII or AGI over threshold ($200K/$250K MFJ)."""
    threshold = 250_000 if filing_status == "mfj" else 200_000
    if agi <= threshold:
        return 0.0
    return round(min(net_inv_income, agi - threshold) * 0.038, 2)


def calc_additional_medicare_tax(wages_and_se: float, filing_status: str) -> float:
    """0.9% on wages + SE income over $200K single / $250K MFJ."""
    threshold = 250_000 if filing_status == "mfj" else 200_000
    return round(max(0, wages_and_se - threshold) * 0.009, 2)


def calc_child_tax_credit(
    num_children: int, agi: float, filing_status: str, earned_income: float,
) -> dict:
    """
    CTC: $2,000/child under 17. Phase-out: $200K/$400K MFJ at $50/$1,000 excess.
    Additional CTC (refundable): 15% of earned income over $2,500, max $1,700/child.
    """
    if num_children <= 0:
        return {"ctc": 0.0, "additional_ctc": 0.0}
    threshold = 400_000 if filing_status == "mfj" else 200_000
    base = num_children * 2_000.0
    if agi > threshold:
        excess_thousands = math.ceil((agi - threshold) / 1_000)
        base = max(0, base - excess_thousands * 50)
    max_add = num_children * 1_700.0
    add_ctc = min(max_add, max(0.0, (earned_income - 2_500) * 0.15))
    # Additional CTC cannot exceed the CTC that wasn't offset by tax liability
    # (simplified — actual Form 8812 limits by tax liability; AI handles edge cases)
    return {"ctc": round(base, 2), "additional_ctc": round(add_ctc, 2)}


def calc_eitc(
    earned_income: float, filing_status: str,
    num_children: int, agi: float,
) -> float:
    """
    Earned Income Tax Credit — 2025 parameters.
    Investment income disqualifier: > $11,600.
    """
    investment_income = max(0.0, agi - earned_income)
    if investment_income > 11_600:
        return 0.0
    if earned_income <= 0:
        return 0.0

    params = {
        0: {"max": 632,   "rate": 0.0765, "pio_s": 10_620,  "pio_m": 17_490,  "poe_s": 18_591,  "poe_m": 25_461},
        1: {"max": 4213,  "rate": 0.3400, "pio_s": 23_511,  "pio_m": 30_480,  "poe_s": 49_084,  "poe_m": 56_053},
        2: {"max": 6960,  "rate": 0.4000, "pio_s": 23_511,  "pio_m": 30_480,  "poe_s": 55_768,  "poe_m": 62_737},
        3: {"max": 7830,  "rate": 0.4500, "pio_s": 23_511,  "pio_m": 30_480,  "poe_s": 59_899,  "poe_m": 66_868},
    }
    k = min(num_children, 3)
    p = params[k]
    is_mfj = filing_status == "mfj"
    credit = min(earned_income * p["rate"], p["max"])
    start  = p["pio_m"] if is_mfj else p["pio_s"]
    end    = p["poe_m"] if is_mfj else p["poe_s"]
    comp   = max(agi, earned_income)
    if comp > start:
        credit = max(0.0, credit - (comp - start) * p["rate"])
    if comp >= end:
        return 0.0
    return round(credit, 2)


def calc_child_care_credit(expenses: float, num_kids: int, agi: float) -> float:
    """
    Child and Dependent Care Credit: 20–35% of up to $3,000 (1 child) or $6,000 (2+).
    Rate phases from 35% at ≤$15K AGI to 20% at >$43K.
    """
    if expenses <= 0 or num_kids <= 0:
        return 0.0
    max_exp = 3_000.0 if num_kids == 1 else 6_000.0
    exp = min(expenses, max_exp)
    rate = 0.35 - max(0, (agi - 15_000) // 2_000) * 0.01
    rate = max(0.20, rate)
    return round(exp * rate, 2)


def calc_aoc_credit(tuition: float, agi: float, filing_status: str,
                     is_first_four: bool, is_half_time: bool) -> float:
    """
    American Opportunity Credit: 100% of first $2K + 25% of next $2K = $2,500 max.
    40% refundable (up to $1,000). Phase-out: $80K–$90K single / $160K–$180K MFJ.
    """
    if not is_first_four or not is_half_time or tuition <= 0:
        return 0.0
    ps = 160_000 if filing_status == "mfj" else 80_000
    pe = 180_000 if filing_status == "mfj" else 90_000
    if agi >= pe:
        return 0.0
    credit = min(tuition, 2_000) + min(max(tuition - 2_000, 0), 2_000) * 0.25
    credit = min(credit, 2_500)
    if agi > ps:
        credit *= 1 - (agi - ps) / (pe - ps)
    return round(max(0, credit), 2)


def calc_llc_credit(tuition: float, agi: float, filing_status: str) -> float:
    """Lifetime Learning Credit: 20% of up to $10K. Phase-out $80K–$90K/$160K–$180K."""
    if tuition <= 0:
        return 0.0
    ps = 160_000 if filing_status == "mfj" else 80_000
    pe = 180_000 if filing_status == "mfj" else 90_000
    if agi >= pe:
        return 0.0
    credit = min(tuition * 0.20, 2_000.0)
    if agi > ps:
        credit *= 1 - (agi - ps) / (pe - ps)
    return round(max(0, credit), 2)


def calc_energy_credits(
    solar: float, heat_pump: float, insulation_windows: float,
    ev_charger: float, charger_rural: bool,
) -> dict:
    """
    25D Solar: 30%, no cap.
    25C Heat pump: 30%, max $2,000/yr.
    25C Insulation + windows: 30%, max $1,200 combined annual cap.
    30C EV charger: 30%, max $1,000 — only eligible in low-income/rural census tracts (2025).
    """
    solar_c   = round(solar * 0.30, 2)
    hp_c      = round(min(heat_pump * 0.30, 2_000), 2)
    ins_c     = round(min(insulation_windows * 0.30, 1_200), 2)
    ev_c      = round(min(ev_charger * 0.30, 1_000), 2) if charger_rural else 0.0
    total     = solar_c + hp_c + ins_c + ev_c
    return {"solar": solar_c, "heat_pump": hp_c, "insulation_windows": ins_c,
            "ev_charger": ev_c, "total": round(total, 2)}


def calc_ev_credit(
    price: float, is_new: bool, north_american: bool,
    agi: float, filing_status: str, msrp: Optional[float] = None,
) -> float:
    """
    30D New EV: up to $7,500. Income caps: $150K/$300K MFJ. MSRP caps applied.
    25E Used EV: 30% of price up to $4,000. Income caps: $75K/$150K MFJ.
    """
    if is_new:
        inc_cap = 300_000 if filing_status == "mfj" else 150_000
        if agi > inc_cap or not north_american:
            return 0.0
        # MSRP cap check (using price as proxy if msrp not provided; SUV limit $80K)
        effective = msrp if msrp else price
        if effective > 80_000:   # Conservative — use higher cap as default
            return 0.0
        return 7_500.0
    else:
        inc_cap = 150_000 if filing_status == "mfj" else 75_000
        if agi > inc_cap:
            return 0.0
        return round(min(price * 0.30, 4_000), 2)


def calc_savers_credit(contributions: float, agi: float, filing_status: str) -> float:
    """
    Retirement Savings Contributions Credit (Form 8880), 2025.
    Max contribution counted: $2,000/person.
    """
    limits = {
        "mfj": [(39_500, 0.50), (43_000, 0.20), (66_000, 0.10)],
        "hoh": [(29_625, 0.50), (32_250, 0.20), (49_500, 0.10)],
    }
    default = [(19_750, 0.50), (21_500, 0.20), (33_000, 0.10)]
    tiers = limits.get(filing_status, default)
    rate = 0.0
    for limit, r in tiers:
        if agi <= limit:
            rate = r
            break
    if rate == 0.0:
        return 0.0
    return round(min(contributions, 2_000) * rate, 2)


def calc_adoption_credit(expenses: float, agi: float) -> float:
    """
    $16,810 max per eligible child (2025). Phase-out: $252,150–$292,150 AGI.
    Nonrefundable; unused credit carries forward 5 years.
    """
    if expenses <= 0:
        return 0.0
    credit = min(expenses, 16_810.0)
    ps, pe = 252_150.0, 292_150.0
    if agi >= pe:
        return 0.0
    if agi > ps:
        credit *= 1 - (agi - ps) / (pe - ps)
    return round(max(0, credit), 2)


def calc_state_tax(agi: float, state_code: str) -> dict:
    """
    State income tax calculation.
    Flat-rate states: exact rate × AGI.
    Graduated states: effective rate ≈ 70% of top rate × AGI (conservative approximation).
    For production: replace with full graduated bracket tables per state.
    """
    cfg = STATE_CONFIG.get(state_code)
    if not cfg or cfg["no_tax"]:
        return {"tax": 0.0, "rate": 0.0, "no_tax": True}
    if cfg["flat"]:
        tax = round(agi * cfg["rate"], 2)
        return {"tax": tax, "rate": cfg["rate"], "no_tax": False}
    # Graduated: approximate with 70% of top rate
    effective = cfg["rate"] * 0.70
    tax = round(agi * effective, 2)
    return {"tax": tax, "rate": cfg["rate"], "no_tax": False}


def screen_amt(
    taxable_income: float, filing_status: str,
    iso_spread: float = 0.0, large_depreciation: float = 0.0,
) -> bool:
    """
    Screen for Alternative Minimum Tax risk.
    Returns True if taxpayer should review Form 6251.
    Triggers: ISO exercise, income near AMT exemption phase-out, large preferences.
    """
    if iso_spread > 0:
        return True
    exemption = AMT_EXEMPTION.get(filing_status, 88_100)
    phaseout  = AMT_PHASEOUT.get(filing_status, 626_350)
    # AMT applies when ordinary income + preferences exceed exemption threshold
    if taxable_income + iso_spread > phaseout:
        return True
    if large_depreciation > 50_000:
        return True
    return False


# ─────────────────────────────────────────────────────────────────────────────
# MASTER CALCULATION FUNCTION
# ─────────────────────────────────────────────────────────────────────────────

def calculate_full_return(inp) -> dict:
    """
    Accepts a TaxCalculationInput (or dict) and returns a complete tax result dict.
    This is the authoritative calculator; its output overrides AI arithmetic
    when the FastAPI backend is in use.
    """
    # Support dict input for flexibility
    if isinstance(inp, dict):
        from claretax_schemas import TaxCalculationInput
        inp = TaxCalculationInput(**inp)

    fs  = inp.filing_status.lower()
    age = TAX_YEAR - inp.taxpayer_birth_year
    spa = (TAX_YEAR - inp.spouse_birth_year) if inp.spouse_birth_year else None

    # ── SE tax ────────────────────────────────────────────────────────────────
    se = calc_se_tax(inp.self_employment_net)
    se_tax        = se["se_tax"]
    se_deduction  = se["se_deduction"]

    # ── Social Security taxable ───────────────────────────────────────────────
    agi_pre_ss = (
        inp.wages + inp.self_employment_net - se_deduction
        + inp.interest + inp.ordinary_dividends
        + inp.short_term_gains + inp.long_term_gains
        + inp.rental_net + inp.k1_income + inp.pension_taxable
        + inp.unemployment + inp.other_income + inp.tip_income + inp.overtime_income
        + inp.capital_loss_deduction  # negative value
    )
    ss_taxable = calc_ss_taxable(inp.ss_benefits, agi_pre_ss, fs)

    # ── Gross income ──────────────────────────────────────────────────────────
    gross_income = (
        inp.wages + inp.self_employment_net
        + inp.interest + inp.ordinary_dividends
        + inp.short_term_gains + inp.long_term_gains
        + inp.capital_loss_deduction  # max -3000
        + inp.rental_net + inp.k1_income + inp.pension_taxable
        + ss_taxable + inp.unemployment + inp.other_income
        + inp.tip_income + inp.overtime_income
    )

    # ── Above-the-line adjustments ────────────────────────────────────────────
    sli    = calc_student_loan_interest(inp.student_loan_interest, gross_income - se_deduction, fs)
    edu    = calc_educator_deduction(True, inp.educator_expenses) if inp.educator_expenses else 0.0
    adj    = se_deduction + inp.ira_deduction + inp.hsa_deduction + inp.sep_ira_deduction + inp.self_emp_health + sli + edu
    agi    = max(0.0, gross_income - adj)

    # ── QBI deduction ─────────────────────────────────────────────────────────
    qbi_ded = calc_qbi(inp.self_employment_net, agi, fs, w2_wages=inp.wages)

    # ── Standard vs itemized ──────────────────────────────────────────────────
    std_ded = calc_standard_deduction(fs, age, spa)
    salt    = calc_salt_deduction(inp.state_income_tax_paid, inp.local_taxes, inp.property_taxes, agi, fs)
    mort    = inp.mortgage_interest
    med     = calc_medical_deduction(inp.medical_expenses, agi)
    char    = calc_charitable_deduction(inp.charitable_cash, inp.charitable_noncash, agi)
    item_ded = salt["salt_deductible"] + mort + med + char

    if item_ded > std_ded:
        deduction_used = item_ded
        deduction_type = "itemized"
    else:
        deduction_used = std_ded
        deduction_type = "standard"

    taxable_income = max(0.0, agi - deduction_used - qbi_ded)

    # ── Ordinary income tax (excludes LTCG/QD) ───────────────────────────────
    pref_income     = inp.long_term_gains + inp.qualified_dividends
    ordinary_ti     = max(0.0, taxable_income - pref_income)
    fed_ordinary    = _bracket_tax(ordinary_ti, FEDERAL_BRACKETS.get(fs, FEDERAL_BRACKETS["single"]))
    ltcg_tax        = calc_ltcg_tax(inp.long_term_gains, inp.qualified_dividends, taxable_income, ordinary_ti, fs)

    # ── Surtaxes ──────────────────────────────────────────────────────────────
    net_inv_income  = inp.interest + inp.ordinary_dividends + inp.short_term_gains + inp.long_term_gains + inp.rental_net
    niit            = calc_niit(net_inv_income, agi, fs)
    addl_mc         = calc_additional_medicare_tax(inp.wages + inp.self_employment_net, fs)

    gross_fed_tax   = round(fed_ordinary + ltcg_tax + se_tax + niit + addl_mc, 2)

    # ── Credits ───────────────────────────────────────────────────────────────
    earned_income   = inp.wages + inp.self_employment_net + inp.tip_income + inp.overtime_income
    ctc_result      = calc_child_tax_credit(inp.num_children_under17, agi, fs, earned_income)
    ctc             = ctc_result["ctc"]
    add_ctc         = ctc_result["additional_ctc"]
    eitc            = calc_eitc(earned_income, fs, inp.num_children_under17, agi)
    care_c          = calc_child_care_credit(inp.child_care_expenses, inp.num_qualifying_dependents, agi)
    aoc_c           = calc_aoc_credit(inp.tuition_paid, agi, fs, inp.is_first_four_years, inp.is_half_time)
    llc_c           = calc_llc_credit(inp.tuition_paid, agi, fs) if not inp.is_first_four_years else 0.0
    energy_r        = calc_energy_credits(inp.solar_cost, inp.heat_pump_cost,
                                           inp.insulation_windows_cost,
                                           inp.ev_charger_cost, inp.ev_charger_rural_eligible)
    ev_c            = calc_ev_credit(inp.ev_purchase_price, inp.ev_is_new, inp.ev_north_american, agi, fs)
    adopt_c         = calc_adoption_credit(inp.adoption_expenses, agi)
    savers_c        = calc_savers_credit(inp.retirement_contributions_savers, agi, fs)
    foreign_c       = min(inp.foreign_taxes_paid, gross_fed_tax)   # simplified — Form 1116 limits

    nonrefundable   = ctc + care_c + aoc_c * 0.60 + llc_c + energy_r["total"] + ev_c + adopt_c + savers_c + foreign_c
    refundable      = add_ctc + eitc + aoc_c * 0.40
    total_credits   = round(nonrefundable + refundable, 2)
    total_refund_c  = round(refundable, 2)

    # Credits can't reduce tax below zero (nonrefundable portion)
    net_nonref = max(0.0, gross_fed_tax - se_tax - nonrefundable)  # simplified ordering
    federal_tax_after_credits = round(max(0.0, gross_fed_tax - total_credits + total_refund_c), 2)

    # ── Federal payments & result ─────────────────────────────────────────────
    total_fed_payments = round(inp.federal_withheld + inp.estimated_payments, 2)
    balance = round(federal_tax_after_credits - total_fed_payments - refundable, 2)
    federal_refund = balance < 0
    federal_owed   = abs(balance)

    # ── State ─────────────────────────────────────────────────────────────────
    st_result  = calc_state_tax(agi, inp.state_code)
    state_tax  = st_result["tax"]
    state_bal  = round(state_tax - inp.state_withheld, 2)
    state_refund = state_bal < 0

    # ── Effective / marginal rates ────────────────────────────────────────────
    effective_rate = round((federal_tax_after_credits / agi * 100), 2) if agi > 0 else 0.0
    marg_rate      = round(_marginal_rate(taxable_income, FEDERAL_BRACKETS.get(fs, FEDERAL_BRACKETS["single"])) * 100, 1)

    # ── AMT screen ────────────────────────────────────────────────────────────
    amt_risk = screen_amt(taxable_income, fs, inp.iso_spread)

    # ── Deductions / credits applied labels ──────────────────────────────────
    deductions_applied = []
    if deduction_type == "itemized":
        if salt["salt_deductible"] > 0:   deductions_applied.append(f"SALT ${round(salt['salt_deductible']):,}")
        if mort > 0:                       deductions_applied.append(f"Mortgage interest ${round(mort):,}")
        if char > 0:                       deductions_applied.append(f"Charitable ${round(char):,}")
        if med > 0:                        deductions_applied.append(f"Medical ${round(med):,}")
    else:
        deductions_applied.append(f"Standard deduction ${round(std_ded):,}")
    if qbi_ded > 0:        deductions_applied.append(f"QBI §199A ${round(qbi_ded):,}")
    if sli > 0:            deductions_applied.append(f"Student loan interest ${round(sli):,}")
    if se_deduction > 0:   deductions_applied.append(f"SE tax deduction ${round(se_deduction):,}")
    if inp.ira_deduction > 0:     deductions_applied.append(f"IRA ${round(inp.ira_deduction):,}")
    if inp.hsa_deduction > 0:     deductions_applied.append(f"HSA ${round(inp.hsa_deduction):,}")
    if inp.sep_ira_deduction > 0: deductions_applied.append(f"SEP-IRA ${round(inp.sep_ira_deduction):,}")
    if inp.self_emp_health > 0:   deductions_applied.append(f"SE health ins. ${round(inp.self_emp_health):,}")
    if edu > 0:            deductions_applied.append(f"Educator $300")

    credits_applied = []
    if ctc > 0:              credits_applied.append(f"Child Tax Credit ${round(ctc):,}")
    if add_ctc > 0:          credits_applied.append(f"Additional CTC ${round(add_ctc):,}")
    if eitc > 0:             credits_applied.append(f"EITC ${round(eitc):,}")
    if care_c > 0:           credits_applied.append(f"Child/Dependent Care ${round(care_c):,}")
    if aoc_c > 0:            credits_applied.append(f"American Opportunity ${round(aoc_c):,}")
    if llc_c > 0:            credits_applied.append(f"Lifetime Learning ${round(llc_c):,}")
    if energy_r["total"] > 0: credits_applied.append(f"Energy credits ${round(energy_r['total']):,}")
    if ev_c > 0:             credits_applied.append(f"EV credit ${round(ev_c):,}")
    if adopt_c > 0:          credits_applied.append(f"Adoption credit ${round(adopt_c):,}")
    if savers_c > 0:         credits_applied.append(f"Saver's credit ${round(savers_c):,}")
    if foreign_c > 0:        credits_applied.append(f"Foreign tax credit ${round(foreign_c):,}")

    # ── Tax saving estimate (vs no deductions/credits) ────────────────────────
    tax_no_ded = _bracket_tax(max(0, agi), FEDERAL_BRACKETS.get(fs, FEDERAL_BRACKETS["single"]))
    total_deduction_savings = round(max(0, tax_no_ded - federal_tax_after_credits), 2)

    # ── Planning tips ─────────────────────────────────────────────────────────
    tips = []
    if inp.ira_deduction == 0 and agi < 150_000:
        tips.append("Consider a traditional IRA contribution to reduce next year's AGI by up to $7,000 ($8,000 if 50+).")
    if inp.hsa_deduction == 0:
        tips.append("If you have a high-deductible health plan, an HSA contribution is fully deductible ($4,300 self / $8,550 family).")
    if deduction_type == "standard" and item_ded > std_ded * 0.85:
        tips.append("Your itemized deductions are close to the standard deduction — consider bunching charitable donations in alternate years to exceed the threshold.")
    if inp.self_employment_net > 0 and inp.sep_ira_deduction == 0:
        tips.append("As a self-employed person, a SEP-IRA contribution can shelter up to 25% of net SE income (max $70,000).")
    if agi > 150_000 and inp.ira_deduction == 0:
        tips.append("Above traditional IRA deduction limits — consider a backdoor Roth IRA conversion strategy.")
    if (inp.short_term_gains > 0 and inp.long_term_gains == 0):
        tips.append("Short-term gains are taxed as ordinary income. Holding investments >1 year qualifies them for lower long-term capital gains rates.")
    if amt_risk:
        tips.append("AMT risk detected — review Form 6251 with a CPA, especially if you exercised incentive stock options this year.")

    # ── Capital loss carryforward ─────────────────────────────────────────────
    raw_loss = abs(min(0, inp.short_term_gains + inp.long_term_gains))
    carryforward = max(0.0, raw_loss - 3_000.0)

    STATE_NAMES = {k: v.get("name", k) for k, v in {
        "AL":"Alabama","AK":"Alaska","AZ":"Arizona","AR":"Arkansas","CA":"California",
        "CO":"Colorado","CT":"Connecticut","DE":"Delaware","FL":"Florida","GA":"Georgia",
        "HI":"Hawaii","ID":"Idaho","IL":"Illinois","IN":"Indiana","IA":"Iowa","KS":"Kansas",
        "KY":"Kentucky","LA":"Louisiana","ME":"Maine","MD":"Maryland","MA":"Massachusetts",
        "MI":"Michigan","MN":"Minnesota","MS":"Mississippi","MO":"Missouri","MT":"Montana",
        "NE":"Nebraska","NV":"Nevada","NH":"New Hampshire","NJ":"New Jersey","NM":"New Mexico",
        "NY":"New York","NC":"North Carolina","ND":"North Dakota","OH":"Ohio","OK":"Oklahoma",
        "OR":"Oregon","PA":"Pennsylvania","RI":"Rhode Island","SC":"South Carolina","SD":"South Dakota",
        "TN":"Tennessee","TX":"Texas","UT":"Utah","VT":"Vermont","VA":"Virginia","WA":"Washington",
        "WV":"West Virginia","WI":"Wisconsin","WY":"Wyoming","DC":"Washington D.C.",
    }.items() if isinstance(v, str)} if False else {}  # replaced below

    STATE_NAMES_MAP = {
        "AL":"Alabama","AK":"Alaska","AZ":"Arizona","AR":"Arkansas","CA":"California",
        "CO":"Colorado","CT":"Connecticut","DE":"Delaware","FL":"Florida","GA":"Georgia",
        "HI":"Hawaii","ID":"Idaho","IL":"Illinois","IN":"Indiana","IA":"Iowa","KS":"Kansas",
        "KY":"Kentucky","LA":"Louisiana","ME":"Maine","MD":"Maryland","MA":"Massachusetts",
        "MI":"Michigan","MN":"Minnesota","MS":"Mississippi","MO":"Missouri","MT":"Montana",
        "NE":"Nebraska","NV":"Nevada","NH":"New Hampshire","NJ":"New Jersey","NM":"New Mexico",
        "NY":"New York","NC":"North Carolina","ND":"North Dakota","OH":"Ohio","OK":"Oklahoma",
        "OR":"Oregon","PA":"Pennsylvania","RI":"Rhode Island","SC":"South Carolina","SD":"South Dakota",
        "TN":"Tennessee","TX":"Texas","UT":"Utah","VT":"Vermont","VA":"Virginia","WA":"Washington",
        "WV":"West Virginia","WI":"Wisconsin","WY":"Wyoming","DC":"Washington D.C.",
    }

    return {
        "grossIncome": round(gross_income, 2),
        "seTax": se_tax,
        "seTaxDeduction": se_deduction,
        "qbiDeduction": qbi_ded,
        "totalAdjustments": round(adj, 2),
        "agi": round(agi, 2),
        "ssTaxable": ss_taxable,
        "standardDeduction": round(std_ded, 2),
        "itemizedDeduction": round(item_ded, 2),
        "saltDeduction": salt["salt_deductible"],
        "saltCap": salt["salt_cap"],
        "mortgageDeduction": round(mort, 2),
        "charitableDeduction": round(char, 2),
        "medicalDeduction": round(med, 2),
        "studentLoanDeduction": round(sli, 2),
        "educatorDeduction": round(edu, 2),
        "deductionUsed": round(deduction_used, 2),
        "deductionType": deduction_type,
        "taxableIncome": round(taxable_income, 2),
        "federalTaxFromBrackets": round(fed_ordinary, 2),
        "ltcgTax": ltcg_tax,
        "niit": niit,
        "additionalMedicareTax": addl_mc,
        "grossFederalTax": gross_fed_tax,
        "childTaxCredit": ctc,
        "additionalCTC": add_ctc,
        "earnedIncomeCredit": eitc,
        "childCareCredit": care_c,
        "aocCredit": aoc_c,
        "llcCredit": llc_c,
        "energyCredits": energy_r["total"],
        "evCredit": ev_c,
        "adoptionCredit": adopt_c,
        "saversCredit": savers_c,
        "foreignTaxCredit": round(foreign_c, 2),
        "totalCredits": total_credits,
        "totalRefundableCredits": total_refund_c,
        "federalWithheld": inp.federal_withheld,
        "estimatedPayments": inp.estimated_payments,
        "totalFederalPayments": total_fed_payments,
        "federalOwed": round(federal_owed, 2),
        "federalRefund": federal_refund,
        "stateCode": inp.state_code,
        "stateName": STATE_NAMES_MAP.get(inp.state_code, inp.state_code),
        "stateTaxableIncome": round(agi, 2),
        "stateRate": round(st_result["rate"] * 100, 2),
        "stateTax": state_tax,
        "stateWithheld": inp.state_withheld,
        "stateOwed": round(abs(state_bal), 2),
        "stateRefund": state_refund,
        "noStateTax": st_result["no_tax"],
        "effectiveRate": effective_rate,
        "marginalRate": marg_rate,
        "amtRisk": amt_risk,
        "capitalLossCarryforward": round(carryforward, 2),
        "deductionsApplied": deductions_applied,
        "creditsApplied": credits_applied,
        "taxTips": tips,
        "totalDeductionSavings": total_deduction_savings,
    }
