"""Versioned descriptors for the shared analytical renderers."""
import hashlib
import json

from services.results_analysis.visualization_contract import descriptor


def build_sections(facts):
    if not facts['available']:
        return []
    items = facts['items']

    def chart(key, title, description, series, method, reference):
        return descriptor(
            key=key, stage='alternativeEvaluation', type='bar', title=title, description=description,
            orientation='horizontal', xAxis={'label': 'Value', 'min': 0, 'max': 1},
            yAxis={'label': 'Alternative'},
            scale={'kind': 'sequential', 'min': 0, 'max': 1, 'displayDecimals': 2,
                   'comparison': {'method': method, 'reference': reference}},
            info={'details': 'The values depend on the evaluated alternatives and recorded criterion weights.'},
            controls=[{'kind': 'seriesVisibility', 'label': 'Visible measures'}] if len(series) > 1 else [],
            data={'categories': [x['name'] for x in items], 'categoryIds': [x['id'] for x in items],
                  'series': [{'key': field, 'label': name, 'values': [x[field] for x in items]}
                             for field, name in series]})

    reference = facts['comparisonReference']
    q_reference = hashlib.sha256(json.dumps([reference, facts['v']], separators=(',', ':')).encode()).hexdigest()
    flows = chart('vikor-s-r', 'S and R', 'Compare total and largest weighted shortfalls. Shorter bars show smaller disadvantages.',
                  [('s', 'S'), ('r', 'R')], 'weighted-shortfall-v1', reference)
    index = chart('vikor-q', 'VIKOR index (Q)', 'Compare Q at the recorded balance. Lower Q ranks ahead.',
                  [('q', 'Q')], 'vikor-index-v1', q_reference)
    return [{'id': 'vikor-flows', 'title': 'Group utility and regret', 'order': 0, 'visualizations': [flows]},
            {'id': 'vikor-index', 'title': 'Compromise index', 'order': 1, 'visualizations': [index]}]
