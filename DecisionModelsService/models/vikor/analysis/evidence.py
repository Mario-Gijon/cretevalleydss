"""Read and validate VIKOR execution evidence without executing the model."""
from __future__ import annotations

import math
import hashlib
import json
from types import SimpleNamespace
from models.shared_numeric_analysis import expert_contrast

from .native_checks import verify_native

TOL = 1e-10


def finite(value):
    return isinstance(value, (int, float)) and not isinstance(value, bool) and math.isfinite(value)


def close(a, b):
    return math.isclose(a, b, rel_tol=TOL, abs_tol=TOL)


def ids_and_names(entries):
    if not isinstance(entries, list) or not entries:
        return None
    if any(not isinstance(e, dict) or not isinstance(e.get('id'), str) or not e['id'].strip()
           or not isinstance(e.get('name'), str) or not e['name'].strip() for e in entries):
        return None
    return entries if len({e['id'] for e in entries}) == len(entries) else None


def vector(rows, n):
    """pyDecision flow rows contain one-based input indices and values."""
    if not isinstance(rows, list) or len(rows) != n:
        return None
    result = {}
    for row in rows:
        if (not isinstance(row, list) or len(row) != 2 or not finite(row[0]) or int(row[0]) != row[0]
                or not 1 <= row[0] <= n or not finite(row[1])):
            return None
        result[int(row[0]) - 1] = float(row[1])
    return [result[i] for i in range(n)] if len(result) == n else None


def check_compromise(s, r, q, solution):
    """Compare the stored provider set to the 2004 conditions. Suppress ambiguity."""
    n = len(q)
    if n < 2 or not isinstance(solution, list):
        return {'status': 'unavailable', 'reason': 'solution_unavailable'}
    order = sorted(range(n), key=q.__getitem__)
    first, second = order[:2]
    threshold = 1 / (n - 1)
    gap = q[second] - q[first]
    if close(gap, 0) or (gap != threshold and close(gap, threshold)):
        return {'status': 'unavailable', 'reason': 'tie_or_boundary_policy'}
    c1 = gap >= threshold
    c2 = close(s[first], min(s)) or close(r[first], min(r))
    if c1 and not c2 and n > 2 and close(q[second], q[order[2]]):
        return {'status': 'unavailable', 'reason': 'tie_or_boundary_policy'}
    expected = ({first} if c1 and c2 else {first, second} if c1 else
                {i for i in order if q[i] - q[first] < threshold})
    supplied = vector_subset(solution, n)
    if supplied is None or any(not close(q[i], value) for i, value in supplied.items()):
        return {'status': 'unavailable', 'reason': 'invalid_provider_solution'}
    if set(supplied) != expected:
        return {'status': 'unavailable', 'reason': 'provider_compromise_discrepancy'}
    return {'status': 'verified', 'c1': c1, 'c2': c2, 'threshold': threshold,
            'indices': [i for i in order if i in expected]}


def vector_subset(rows, n):
    if not rows or len(rows) > n:
        return None
    result = {}
    for row in rows:
        if (not isinstance(row, list) or len(row) != 2 or not finite(row[0]) or int(row[0]) != row[0]
                or not 1 <= row[0] <= n or not finite(row[1]) or int(row[0]) - 1 in result):
            return None
        result[int(row[0]) - 1] = float(row[1])
    return result


def extract_vikor_evidence(context):
    rounds = [r for r in context.get('rounds', []) if isinstance(r, dict) and isinstance(r.get('phase'), int)]
    if not rounds:
        return {'sourcePhase': None, 'available': False, 'reason': 'execution_unavailable', 'items': []}
    entry = max(rounds, key=lambda r: r['phase'])
    phase = entry['phase']
    execution = entry.get('execution') or {}
    result = execution.get('result') or {}
    raw = result.get('rawOutput') or {}
    standard = result.get('standardResult') or {}
    input_data = execution.get('input') or {}
    input_context = input_data.get('context') or {}
    alternatives = ids_and_names(input_context.get('alternatives'))
    criteria = ids_and_names(input_context.get('criteria'))
    base = {'sourcePhase': phase, 'available': False, 'reason': 'required_execution_evidence_unavailable',
            'items': [], 'criteria': [], 'v': None, 'attemptId': execution.get('attemptId'),
            'normalization': 'linear_observed_range', 'providerVersion': None, 'compromise': {'status': 'unavailable', 'reason': 'evidence_unavailable'}}
    if not alternatives or not criteria or len(alternatives) < 2:
        return base
    n, m = len(alternatives), len(criteria)
    ranked = standard.get('rankedAlternatives')
    if not isinstance(ranked, list) or len(ranked) != n or any(not isinstance(x, dict) or not isinstance(x.get('alternativeId'), str) for x in ranked):
        return base
    by_id = {x.get('alternativeId'): x for x in ranked}
    if set(by_id) != {a['id'] for a in alternatives} or any(
            by_id[a['id']].get('name') != a['name'] for a in alternatives):
        return base
    directions = [{'benefit': 'max', 'max': 'max', 'cost': 'min', 'min': 'min'}.get(str(c.get('type')).lower()) for c in criteria]
    params = input_data.get('modelParameters') or {}
    weights = params.get('weights')
    v = raw.get('v')
    if (None in directions or not isinstance(weights, dict) or any(not finite(weights.get(c['id'])) for c in criteria)
            or not finite(v) or not 0 <= v <= 1
            or ('v' in params and (not finite(params['v']) or not close(params['v'], v)))):
        return base
    weights = [float(weights[c['id']]) for c in criteria]
    if any(w < 0 for w in weights) or not close(sum(weights), 1):
        return base
    matrix = raw.get('collective_matrix')
    used = raw.get('matrix_used')
    used_weights = raw.get('weights_used')
    if (not isinstance(matrix, list) or len(matrix) != n or any(not isinstance(row, list) or len(row) != m
            or not all(finite(x) for x in row) for row in matrix)):
        return base
    # clean_matrix retains varying columns, or all columns if every column is constant.
    varying = [j for j in range(m) if any(row[j] != matrix[0][j] for row in matrix[1:])] or list(range(m))
    if used == matrix:
        retained = list(range(m))
    elif used == [[row[j] for j in varying] for row in matrix]:
        retained = varying
    else:
        return base
    if (not isinstance(used_weights, list) or len(used_weights) != len(retained)
            or any(not finite(w) or not close(w, weights[j]) for w, j in zip(used_weights, retained))):
        return base
    base.update(v=v, criteria=[{'id': c['id'], 'name': c['name'], 'direction': d, 'weight': w}
                                for c, d, w in zip(criteria, directions, weights)])
    s, r, q = (vector(raw.get(field), n) for field in ('flow_s', 'flow_r', 'flow_q'))
    if s is None or r is None or q is None:
        base['reason'] = 'non_finite_or_missing_flows'
        return base
    raw_scores = raw.get('collective_scores')
    if (not isinstance(raw_scores, list) or len(raw_scores) != n
            or any(not finite(score) or not close(score, 1 - qi) for score, qi in zip(raw_scores, q))):
        base['reason'] = 'execution_evidence_discrepancy'
        return base
    ds, dr = max(s) - min(s), max(r) - min(r)
    ranking_evidence = raw.get('vikorRanking')
    exact = None
    if ranking_evidence is not None:
        exact = verify_native(raw, matrix, weights, directions, v, [a['id'] for a in alternatives])
        if exact is None:
            base['reason'] = 'ranking_or_compromise_discrepancy'
            return base
    # Validate stored flows against the stored matrix and their Q/score identity.
    # This is an integrity check of frozen evidence and never calls the model.
    cols = [[row[j] for row in used] for j in range(len(retained))]
    flat_active = (any(all(row[j] == matrix[0][j] for row in matrix[1:]) and weights[j] > 0 for j in range(m))
                   or (v > 0 and ds == 0) or (v < 1 and dr == 0))
    if exact:
        flat_active = exact['flat']
    if flat_active and raw.get('solution') != []:
        base['reason'] = 'unverified_flat_term_policy'
        return base
    if not exact and not ((v > 0 and ds) or (v < 1 and dr)):
        base['reason'] = 'no_discriminating_active_term'
        return base
    for i, row in enumerate(used):
        losses = [(w * ((max(col) - x) if directions[j] == 'max' else (x - min(col))) / (max(col) - min(col))
                   if max(col) != min(col) else 0)
                  for x, w, col, j in zip(row, used_weights, cols, retained)]
        score = by_id[alternatives[i]['id']].get('score')
        expected_q = ((v * (s[i] - min(s)) / ds if ds and v else 0)
                      + ((1 - v) * (r[i] - min(r)) / dr if dr and v < 1 else 0))
        if exact:
            expected_q = float(exact['q'][i])
        if (not close(s[i], sum(losses)) or not close(r[i], max(losses)) or not close(q[i], expected_q)
                or not finite(score) or not close(score, 1 - q[i]) or not -TOL <= q[i] <= 1 + TOL):
            base['reason'] = 'execution_evidence_discrepancy'
            return base
    order = raw.get('collective_ranking')
    ranks = ranking_evidence.get('ranks') if isinstance(ranking_evidence, dict) and ranking_evidence.get('version') == 1 else None
    expected_ranks = ranks if isinstance(ranks, list) and len(ranks) == n else None
    if ranking_evidence is not None and (expected_ranks is None or any(
            isinstance(rank, bool) or not isinstance(rank, int) or rank < 1 for rank in expected_ranks)):
        base['reason'] = 'ranking_discrepancy'
        return base
    if (not isinstance(order, list) or len(order) != n or any(isinstance(i, bool) or not isinstance(i, int) for i in order)
            or set(order) != set(range(n)) or any(q[a] > q[b] and not close(q[a], q[b]) for a, b in zip(order, order[1:]))
            or any(by_id[alternatives[i]['id']].get('rank') != (expected_ranks[i] if expected_ranks else rank)
                   for rank, i in enumerate(order, 1))):
        base['reason'] = 'ranking_discrepancy'
        return base
    if flat_active:
        check = {'status': 'unavailable', 'reason': 'dss_flat_terms_extension'}
    elif exact is not None:
        check = ({'status': 'verified', 'c1': exact['c1'], 'c2': exact['c2'],
                  'threshold': float(exact['threshold']), 'indices': exact['members']}
                 if exact['members'] else {'status': 'unavailable', 'reason': 'no_discrimination'
                     if len(set(exact['q'])) == 1 else 'tie_or_boundary_policy'})
    else:
        check = check_compromise(s, r, q, raw.get('solution'))
    base['method'] = 'dss_flat_terms_extension' if flat_active else 'vikor_2004'
    base['flatCriteriaActive'] = any(all(row[j] == matrix[0][j] for row in matrix[1:])
                                     and weights[j] > 0 for j in range(m))
    base['normalizationRanges'] = {'s': ds, 'r': dr}
    if check['status'] == 'verified':
        check['alternativeIds'] = [alternatives[i]['id'] for i in check.pop('indices')]
    ranks = expected_ranks or list(range(1, n + 1))
    criteria_data = base['criteria']
    all_cols = list(zip(*matrix))
    def losses(row):
        return [w * ((max(col) - value) if d == 'max' else (value - min(col))) / (max(col) - min(col))
                if max(col) != min(col) else 0
                for value, w, d, col in zip(row, weights, directions, all_cols)]
    # A comparison reference describes the units and reference set, not a save token.
    reference = hashlib.sha256(json.dumps(
        [[a['id'] for a in alternatives], [c['id'] for c in criteria], directions, matrix, weights],
        separators=(',', ':'), allow_nan=False).encode()).hexdigest()
    contrast = None
    if isinstance(input_data.get('evaluations'), list):
        try:
            contrast = expert_contrast({'request': SimpleNamespace(
                context=input_context, evaluations=input_data['evaluations'])})
        except AttributeError:
            # An incomplete historical expert record cannot support a contrast.
            pass
    def endpoint_leaders(values):
        smallest = min(values)
        if len(set(values)) < 2:
            return []
        # Legacy floats cannot establish a tie at the precision boundary.
        if not exact and any(x != smallest and close(x, smallest) for x in values):
            return []
        return [alternatives[i]['id'] for i, value in enumerate(values) if value == smallest]
    def shortfall_leaders(values):
        smallest = min(values)
        if not exact and any(value != smallest and close(value, smallest) for value in values):
            return []
        return [alternatives[i]['id'] for i, value in enumerate(values) if value == smallest]
    base.update(available=True, reason=None, compromise=check, comparisonReference=reference,
                nativeRankingVerified=exact is not None,
                expertContrast=contrast,
                items=[{'id': alternatives[i]['id'], 'name': alternatives[i]['name'], 'rank': ranks[i],
                        's': s[i], 'r': r[i], 'q': q[i], 'score': 1 - q[i],
                        'weightedLosses': [float(x) for x in exact['losses'][i]] if exact else losses(matrix[i])}
                       for i in order],
                strategyLines=[{'id': alternatives[i]['id'], 'name': alternatives[i]['name'],
                    'atZero': float(exact['nr'][i]) if exact else (r[i] - min(r)) / dr if dr else 0,
                    'atOne': float(exact['ns'][i]) if exact else (s[i] - min(s)) / ds if ds else 0}
                    for i in range(n)],
                strategyLeaders={'zero': endpoint_leaders(exact['nr'] if exact else r),
                                 'one': endpoint_leaders(exact['ns'] if exact else s)},
                shortfallLeaders={'s': shortfall_leaders(exact['s'] if exact else s),
                                  'r': shortfall_leaders(exact['r'] if exact else r)})
    return base
