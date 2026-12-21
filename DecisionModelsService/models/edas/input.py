"""EDAS uses the shared numeric matrix input contract."""
from models.shared_numeric_matrix import (
    criterion_direction as _direction, expert_key, numeric_value as _value, numeric_ranking_input,
)


def criterion_direction(value):
    return _direction(value, "EDAS")


def numeric_value(value, criterion, field):
    return _value(value, criterion, field, "EDAS")


def edas_input(payload):
    return numeric_ranking_input(payload, "EDAS")
