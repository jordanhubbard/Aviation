"""Shared aircraft-library identity normalization; no IO or application setup."""
import re


def icao(value: str):
    value = value.strip().upper()
    if not re.fullmatch(r"[A-Z0-9]{2,4}", value):
        raise ValueError("ICAO type designator must contain 2 to 4 letters/digits")
    return value


def tail(value: str):
    value = value.strip().upper()
    if not re.fullmatch(r"[A-Z0-9][A-Z0-9-]{0,11}", value):
        raise ValueError("Invalid aircraft registration")
    return value
