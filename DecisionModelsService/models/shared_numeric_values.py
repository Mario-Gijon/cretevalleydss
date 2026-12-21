"""Exact decimal values shared by numeric decision models."""
from fractions import Fraction
import math
from numbers import Real


def number(value, field="value"):
    if isinstance(value, bool) or not isinstance(value, Real) or not math.isfinite(value):
        raise ValueError(f"{field} must be a finite number")
    return value if isinstance(value, Fraction) else Fraction(str(value))


def ratio(value):
    return f"{value.numerator}/{value.denominator}"


def collective_exact(matrices):
    rows = list(matrices.values())
    if not rows or not rows[0] or not rows[0][0] or any(
        len(x) != len(rows[0]) or any(len(r) != len(rows[0][0]) for r in x) for x in rows
    ):
        raise ValueError("Equally sized expert matrices are required")
    return [[sum(number(x[i][j]) for x in rows) / len(rows) for j in range(len(rows[0][0]))]
            for i in range(len(rows[0]))]
