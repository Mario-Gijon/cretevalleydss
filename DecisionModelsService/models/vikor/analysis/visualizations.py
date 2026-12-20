"""Use the shared bar renderer with separate VIKOR measures."""


def build_sections(facts):
    if not facts['available']:
        return []
    items = facts['items']
    def chart(key, title, description, series):
        return {'key': key, 'type': 'bar', 'title': title, 'description': description,
                'orientation': 'horizontal', 'xAxis': {'label': 'Value'}, 'yAxis': {'label': 'Alternative'},
                'valueAxis': {'min': 0, 'max': 1},
                'data': {'categories': [x['name'] for x in items], 'categoryIds': [x['id'] for x in items],
                         'series': [{'key': field, 'label': name, 'values': [x[field] for x in items]}
                                    for field, name in series]}}
    return [
        {'id': 'vikor-flows', 'title': 'Group utility and regret', 'order': 0,
         'description': 'Lower values indicate smaller weighted disadvantages.',
         'visualizations': [chart('vikor-s-r', 'S and R', 'S sums weighted disadvantages. R is the largest weighted disadvantage.', [('s', 'S'), ('r', 'R')])]},
        {'id': 'vikor-index', 'title': 'Compromise index', 'order': 1,
         'description': 'Lower Q is preferred. The official score is 1−Q.',
         'visualizations': [chart('vikor-q', 'VIKOR index (Q)', 'Q combines normalized S and R using the recorded v.', [('q', 'Q')])]},
    ]
