import pytest

from app.money import format_pesos, parse_pesos, to_csv


@pytest.mark.parametrize("text,centavos", [
    ("5", 500), ("5.5", 550), ("5.50", 550), ("₱1,250.00", 125000), (" 0.10 ", 10), ("0", 0), ("12.30", 1230),
])
def test_parse_valid(text, centavos):
    assert parse_pesos(text) == centavos


@pytest.mark.parametrize("text", ["", "  ", "abc", "-5", "1.234", "NaN", "Infinity", None])
def test_parse_invalid(text):
    with pytest.raises(ValueError):
        parse_pesos(text)


def test_no_float_rounding():
    # 0.1 + 0.2 != 0.3 in floats; centavos keep it exact.
    assert parse_pesos("0.1") + parse_pesos("0.2") == parse_pesos("0.3")
    assert parse_pesos("19.99") * 3 == 5997


@pytest.mark.parametrize("centavos,text,csv", [
    (0, "₱0.00", "0.00"), (5, "₱0.05", "0.05"), (125050, "₱1,250.50", "1250.50"), (-2000, "-₱20.00", "-20.00"),
])
def test_format(centavos, text, csv):
    assert format_pesos(centavos) == text
    assert to_csv(centavos) == csv
    if centavos >= 0:
        assert parse_pesos(format_pesos(centavos)) == centavos
