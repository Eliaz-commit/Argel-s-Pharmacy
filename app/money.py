"""The only place pesos are parsed and formatted. Amounts are integer centavos everywhere else."""
from decimal import Decimal, InvalidOperation

CENT = Decimal("0.01")


def parse_pesos(text):
    s = str(text if text is not None else "").replace("₱", "").replace(",", "").strip()
    if not s:
        raise ValueError("Please enter an amount.")
    try:
        d = Decimal(s)
    except InvalidOperation:
        raise ValueError(f"“{text}” is not an amount. Type numbers only, like 125.50.") from None
    if not d.is_finite():
        raise ValueError(f"“{text}” is not an amount. Type numbers only, like 125.50.")
    if d < 0:
        raise ValueError("The amount cannot be negative.")
    if d != d.quantize(CENT):
        raise ValueError("Use at most 2 digits after the decimal point, like 125.50.")
    return int(d * 100)


def _split(centavos):
    sign = "-" if centavos < 0 else ""
    pesos, cents = divmod(abs(int(centavos)), 100)
    return sign, pesos, cents


def format_pesos(centavos):
    sign, pesos, cents = _split(centavos)
    return f"{sign}₱{pesos:,}.{cents:02d}"


def to_csv(centavos):
    sign, pesos, cents = _split(centavos)
    return f"{sign}{pesos}.{cents:02d}"
