"""ARAS uses the shared numeric matrix input contract."""
from models.shared_numeric_matrix import numeric_ranking_input


def aras_input(payload):
    return numeric_ranking_input(payload, "ARAS")
