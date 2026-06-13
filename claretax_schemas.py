"""
claretax_schemas.py — Pydantic request/response models for ClareTax API
"""
from __future__ import annotations
from typing import Optional, List, Any
from pydantic import BaseModel, Field


# ─── Shared ───────────────────────────────────────────────────────────────────

class Message(BaseModel):
    role: str                    # "user" | "assistant"
    content: Any                 # str or list of content blocks (for doc upload turns)


# ─── Interview endpoint (/api/v1/interview) ────────────────────────────────────

class InterviewRequest(BaseModel):
    messages: List[Message]
    state_code: str = ""
    pre_filled_fields: dict = {}
    max_tokens: int = 1400


class InterviewResponse(BaseModel):
    content: str                 # Full AI response text (widgets + narrative)
    step_complete: bool = False  # True when TAXSUMMARY is present


# ─── Document parse endpoint (/api/v1/documents/parse) ───────────────────────

class ParseDocumentRequest(BaseModel):
    data: str                    # base64-encoded file
    mime_type: str               # "application/pdf" | "image/jpeg" | etc.
    filename: str = "document"


class ParsedDocument(BaseModel):
    docType: Optional[str]       = None
    taxYear: Optional[int]       = None
    employerName: Optional[str]  = None
    employerEIN: Optional[str]   = None
    employeeName: Optional[str]  = None
    employeeSSN: str             = "REDACTED"
    box1Wages: Optional[float]   = None
    box2FederalWithheld: Optional[float] = None
    box3SocialSecurityWages: Optional[float] = None
    box4SSWithheld: Optional[float] = None
    box5MedicareWages: Optional[float] = None
    box6MedicareWithheld: Optional[float] = None
    box12Code: Optional[str]     = None
    box12Amount: Optional[float] = None
    box16StateWages: Optional[float] = None
    box17StateWithheld: Optional[float] = None
    nonemployeeCompensation: Optional[float] = None
    interestIncome: Optional[float] = None
    ordinaryDividends: Optional[float] = None
    qualifiedDividends: Optional[float] = None
    proceedsFromSales: Optional[float] = None
    costBasis: Optional[float]   = None
    holdingPeriod: Optional[str] = None   # "short" | "long"
    mortgageInterest: Optional[float] = None
    propertyTax: Optional[float] = None
    studentLoanInterest: Optional[float] = None
    tuitionPaid: Optional[float] = None
    distributionAmount: Optional[float] = None
    taxableAmount: Optional[float] = None
    federalWithholdingOnDist: Optional[float] = None
    benefitsPaid: Optional[float] = None
    k1OrdinaryIncome: Optional[float] = None
    k1RentalIncome: Optional[float] = None
    k1SelfEmploymentIncome: Optional[float] = None
    k1Dividends: Optional[float] = None
    k1CapGains: Optional[float]  = None
    stateName: Optional[str]     = None
    confidence: str              = "low"
    warnings: List[str]          = []


class ValidationFlag(BaseModel):
    level: str    # "error" | "warning" | "info"
    msg: str


class ParseDocumentResponse(BaseModel):
    parsed: ParsedDocument
    validation: dict             # { valid: bool, flags: List[ValidationFlag] }
    pre_filled_fields: dict      # Mapped interview fields from document


# ─── Tax calculation endpoint (/api/v1/calculate) ────────────────────────────

class TaxCalculationInput(BaseModel):
    filing_status: str           # single|mfj|mfs|hoh|qss
    taxpayer_birth_year: int
    spouse_birth_year: Optional[int] = None
    state_code: str = ""

    # Income
    wages: float = 0
    self_employment_gross: float = 0
    self_employment_net: float = 0
    interest: float = 0
    ordinary_dividends: float = 0
    qualified_dividends: float = 0
    short_term_gains: float = 0
    long_term_gains: float = 0
    capital_loss_deduction: float = 0     # negative or zero
    rental_net: float = 0
    k1_income: float = 0
    pension_taxable: float = 0
    ss_benefits: float = 0
    unemployment: float = 0
    other_income: float = 0
    tip_income: float = 0
    overtime_income: float = 0

    # Deductions (above-the-line)
    student_loan_interest: float = 0
    ira_deduction: float = 0
    hsa_deduction: float = 0
    sep_ira_deduction: float = 0
    self_emp_health: float = 0
    educator_expenses: float = 0

    # Itemized deduction inputs
    mortgage_interest: float = 0
    property_taxes: float = 0
    state_income_tax_paid: float = 0
    local_taxes: float = 0
    charitable_cash: float = 0
    charitable_noncash: float = 0
    medical_expenses: float = 0

    # Credits inputs
    num_children_under17: int = 0
    num_qualifying_dependents: int = 0
    child_care_expenses: float = 0
    tuition_paid: float = 0
    is_first_four_years: bool = False
    is_half_time: bool = False
    solar_cost: float = 0
    heat_pump_cost: float = 0
    insulation_windows_cost: float = 0
    ev_charger_cost: float = 0
    ev_charger_rural_eligible: bool = False
    ev_purchase_price: float = 0
    ev_is_new: bool = True
    ev_north_american: bool = False
    retirement_contributions_savers: float = 0
    adoption_expenses: float = 0
    foreign_taxes_paid: float = 0

    # Payments
    federal_withheld: float = 0
    state_withheld: float = 0
    estimated_payments: float = 0

    # ISO / other
    iso_exercised: bool = False
    iso_spread: float = 0


class TaxCalculationResult(BaseModel):
    # Income
    gross_income: float
    se_tax: float
    se_tax_deduction: float
    qbi_deduction: float
    total_adjustments: float
    agi: float
    ss_taxable: float

    # Deductions
    standard_deduction: float
    itemized_deduction: float
    salt_deduction: float
    salt_cap: float
    deduction_used: float
    deduction_type: str          # "standard" | "itemized"
    taxable_income: float

    # Federal tax
    federal_tax_from_brackets: float
    ltcg_tax: float
    niit: float
    additional_medicare_tax: float
    early_withdrawal_penalty: float = 0
    gross_federal_tax: float

    # Credits
    child_tax_credit: float
    additional_ctc: float
    earned_income_credit: float
    child_care_credit: float
    aoc_credit: float
    llc_credit: float
    energy_credits: float
    ev_credit: float
    adoption_credit: float
    savers_credit: float
    foreign_tax_credit: float
    total_credits: float
    total_refundable_credits: float

    # Federal result
    federal_withheld: float
    estimated_payments: float
    total_federal_payments: float
    federal_owed: float
    federal_refund: bool

    # State
    state_code: str
    state_name: str
    state_taxable_income: float
    state_rate: float
    state_tax: float
    state_withheld: float
    state_owed: float
    state_refund: bool
    no_state_tax: bool

    # Rates
    effective_rate: float
    marginal_rate: float

    # Flags
    amt_risk: bool
    capital_loss_carryforward: float
    deductions_applied: List[str]
    credits_applied: List[str]
    tax_tips: List[str]
    total_deduction_savings: float
