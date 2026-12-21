"""Deterministic English interpretation of the saved VIKOR evidence."""
from models.numeric_analysis_text import named


def names(items, markdown=False):
    labels = [(named(x) if markdown else x['name']) for x in sorted(items, key=lambda x: x['id'])]
    if len(labels) <= 1:
        return ''.join(labels)
    return (' and '.join(labels) if len(labels) == 2 else ', '.join(labels[:-1]) + ', and ' + labels[-1])


def weight_text(value):
    if 0 < value < .00005:
        return 'less than 0.01%'
    if .99995 < value < 1:
        return 'more than 99.99%'
    return f'{value:.2%}'.replace('.00%', '%')


def build_report(facts):
    if not facts['available']:
        return ('### Alternative evaluation\n\nThe stored VIKOR flows could not be verified. '
                'The recorded result remains available. No compromise or sensitivity is inferred.', [])

    items, criteria, comp = facts['items'], facts['criteria'], facts['compromise']
    cards, weighting, evaluation, limits = [], [], [], []

    def add(kind, title, text):
        if len(cards) < 3 and not any(c['kind'] == kind or c['text'] == text for c in cards):
            cards.append(dict(kind=kind, title=title, text=text))

    def best(key):
        ids = facts['shortfallLeaders'][key]
        return [x for x in items if x['id'] in ids]

    s_best, r_best = best('s'), best('r')
    s_ids, r_ids = {x['id'] for x in s_best}, {x['id'] for x in r_best}
    weighting.append('This execution used these criterion weights: ' + ', '.join(
        f"{named(c)} ({weight_text(c['weight'])})" for c in criteria) + '. A higher weight makes a shortfall on that criterion count more. '
        'For a cost, a lower value is better; for a benefit, a higher value is better.')
    general = ('This result balances two aims: doing well across the criteria and avoiding a large setback on any one of them. '
               'The first option in the ranking is not necessarily the only one worth considering.')
    if not s_ids or not r_ids:
        limits.append('The stored precision does not establish distinct S or R leaders.')
    elif s_ids != r_ids:
        def contrast(markdown=False):
            return (f"{names(s_best, markdown)} {'has' if len(s_best) == 1 else 'have'} the smallest overall shortfall, "
                    f"while {names(r_best, markdown)} {'has' if len(r_best) == 1 else 'have'} the smallest setback on their most challenging criterion.")
        add('shortfalls', 'Different strengths', contrast())
        evaluation.append(contrast(True) + ' In this case, looking across all criteria and focusing on the worst setback favor different options.')
    elif len(s_ids) < len(items):
        add('shortfalls', 'Shared shortfall advantage',
            f"{names(s_best)} {'has' if len(s_best) == 1 else 'have'} both the smallest overall shortfall and the smallest single setback.")
        evaluation.append(f"{names(s_best, True)} {'has' if len(s_best) == 1 else 'have'} both the smallest overall shortfall and the smallest single setback.")
    else:
        evaluation.append('Neither the overall shortfall nor the largest setback separates the alternatives.')

    if comp['status'] == 'verified':
        members = [x for x in items if x['id'] in comp['alternativeIds']]
        c1, c2 = comp['c1'], comp['c2']
        explanation = (
            'The first option did not pull far enough ahead on the combined measure to stand alone.'
            if not c1 else
            'The first option pulled ahead on the combined measure but did not lead on either underlying measure.'
            if not c2 else
            'The first option pulled far enough ahead and also led on at least one underlying measure.')
        add('compromise', 'Which options to consider',
            f"The compromise set contains {names(members)}. {explanation}")
        evaluation.append(f"VIKOR identifies {names(members, True)} as "
                          f"{'the compromise option' if len(members) == 1 else 'options to consider together'}. "
                          f"{explanation}" + (' This is not a claim that their scores are tied.' if len(members) > 1 else ''))
    elif comp.get('reason') == 'dss_flat_terms_extension':
        limits.append('A constant positive-weight criterion or an active flat range contributes zero under the DSS extension. '
                      'Weights and v are retained. The extension does not certify a 2004 compromise set.')
    elif comp.get('reason') == 'no_discrimination':
        limits.append('All Q values are equal. The evaluation does not establish a preferred alternative or compromise set.')
    else:
        limits.append('The saved evidence does not establish a verified compromise set under the 2004 conditions.')

    v = facts['v']
    evaluation.append(f"The recorded balance puts {weight_text(v)} of the emphasis on the overall shortfall "
                      'and the rest on the largest single setback.')
    leaders = facts.get('strategyLeaders', {})
    zero, one = leaders.get('zero', []), leaders.get('one', [])
    by_id = {x['id']: x for x in items}
    def leader_names(ids, markdown=False):
        return names([by_id[i] for i in ids], markdown)
    if zero and one and set(zero) != set(one):
        def change(markdown=False):
            return (f"Focusing only on the largest setback puts {leader_names(zero, markdown)} first. "
                    f"Focusing only on the overall shortfall puts {leader_names(one, markdown)} first.")
        add('strategy', 'The lead changes with the focus', change())
        evaluation.append(change(True) + ' This comparison keeps the criterion weights fixed.')
    elif zero and one:
        evaluation.append(f"The same options lead at both endpoints, {leader_names(zero, True)}. "
                          'This comparison holds the criterion weights fixed.')
    else:
        limits.append('At least one endpoint does not establish a distinct leader from the available evidence.')

    # Compare actual weighted criterion losses for the best recorded Q group.
    leaders_q = [x for x in items if x['rank'] == 1]
    other = next((x for x in items if x['rank'] != 1), None)
    clear_q = (other and (facts.get('nativeRankingVerified') or
                         abs(leaders_q[0]['q'] - other['q']) > 1e-10)) if leaders_q else False
    if len(leaders_q) == 1 and other and criteria and clear_q:
        lead = leaders_q[0]
        differences = [(a - b, j) for j, (a, b) in enumerate(zip(lead['weightedLosses'], other['weightedLosses']))]
        better = [(d, j) for d, j in differences if d < -1e-12]
        worse = [(d, j) for d, j in differences if d > 1e-12]
        if better and worse:
            _, b = min(better, key=lambda p: (p[0], criteria[p[1]]['id']))
            _, w = max(worse, key=lambda p: (p[0], criteria[p[1]]['id']))
            add('tradeoff', 'Criterion trade-off',
                f"{lead['name']} has a smaller weighted shortfall on {criteria[b]['name']} than {other['name']}, "
                f"while {other['name']} has a smaller one on {criteria[w]['name']}.")
            evaluation.append(f"Compared with {named(other)}, {named(lead)} has a smaller weighted shortfall on "
                f"{named(criteria[b])} and a larger one on {named(criteria[w])}. "
                'This contrast helps explain the trade-off but does not show that either criterion decided the ranking.')
    if facts.get('expertContrast'):
        general += '\n\n' + facts['expertContrast']
    limits.append('The ranges depend on the evaluated alternatives and recorded weights. '
                  'Finishing first and qualifying for the compromise set are different things. '
                  'The result does not establish future performance or expert agreement.')
    parts = ['### General analysis', general, '### Criteria weighting', *weighting,
             '### Alternative evaluation', *evaluation, '#### Scope and limits', *limits]
    return '\n\n'.join(parts), cards
