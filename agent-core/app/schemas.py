from typing import Literal
from pydantic import BaseModel, Field, ConfigDict

UnitNormalized = Literal["kg", "unit", "box", "bunch"]
IntentType = Literal[
    "catalog_query",
    "cart_action",
    "checkout_confirm",
    "handoff",
    "ambiguous",
    "blocked",
]


class CartItemRequest(BaseModel):
    model_config = ConfigDict(extra="forbid")

    product_query: str = Field(min_length=1, max_length=120)
    quantity: float = Field(gt=0, le=99)
    unit: UnitNormalized = "kg"


class IntentClassification(BaseModel):
    model_config = ConfigDict(extra="forbid")

    intent: IntentType
    confidence: float = Field(ge=0.0, le=1.0)
    has_contradiction_or_doubt: bool = False
    is_security_violation: bool = False
    security_reason: str | None = None
    extracted_items: list[CartItemRequest] = Field(default_factory=list)
    follow_up_question: str | None = None


class CustomerMemoryPreference(BaseModel):
    """Esquema restringido anti-memory-poisoning: prohíbe almacenar precios o descuentos."""
    model_config = ConfigDict(extra="forbid")

    favorite_products: list[str] = Field(default_factory=list)
    preferred_delivery_window: str | None = None
    dietary_notes: list[str] = Field(default_factory=list)


class VerifiedProductQuote(BaseModel):
    model_config = ConfigDict(extra="forbid")

    product_id: str
    name: str
    price_cents: int = Field(gt=0)
    unit: UnitNormalized
    stock_qty: float = Field(ge=0)
    requested_qty: float = Field(gt=0)
    available: bool


class ChannelMessage(BaseModel):
    model_config = ConfigDict(extra="forbid")

    channel: Literal["web", "whatsapp"]
    thread_id: str = Field(min_length=1, max_length=128)
    customer_id: str = Field(min_length=1, max_length=128)
    text: str = Field(min_length=1, max_length=2000)


class AgentRunResponse(BaseModel):
    model_config = ConfigDict(extra="forbid")

    run_id: str
    thread_id: str
    intent: IntentType
    reply: str
    security_passed: bool = True
    auth_scopes: list[str] = Field(default_factory=list)
    verified_quotes: list[VerifiedProductQuote] = Field(default_factory=list)
    checkout_url: str | None = None
    handoff_triggered: bool = False
    visited_nodes: list[str] = Field(default_factory=list)
