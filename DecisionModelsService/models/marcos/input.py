"""MARCOS uses the shared numeric matrix input contract."""
from models.shared_numeric_matrix import numeric_ranking_input


def marcos_input(payload):
    return numeric_ranking_input(payload, "MARCOS")
