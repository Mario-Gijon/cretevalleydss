"""Deterministic English interpretation of the saved VIKOR evidence."""
from models.numeric_analysis_text import label, named


def names(items, markdown=False):
    return ', '.join((named(x) if markdown else x['name']) for x in sorted(items, key=lambda x: x['id']))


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
    weighting.append('The recorded criterion weights are ' + ', '.join(
        f"{named(c)} {c['weight']:.6g}" for c in criteria) + '. Each criterion contributes its weighted '
        'disadvantage relative to the observed best and worst values, with the direction reversed for costs.')
    evaluation.append('S adds these weighted disadvantages. R takes the largest one. Lower values are preferred for both. '
                      'Q combines their observed ranges using the recorded strategy coefficient. '
                      'Lower Q is preferred, while the stored display score is 1−Q.')
    if not s_ids or not r_ids:
        limits.append('The stored precision does not establish distinct S or R leaders.')
    elif s_ids != r_ids:
        text = f"{names(s_best)} {'has' if len(s_best) == 1 else 'have'} the lowest S, while {names(r_best)} {'has' if len(r_best) == 1 else 'have'} the lowest R."
        add('shortfalls', 'Overall and individual shortfalls', text)
        evaluation.append(f"{names(s_best, True)} {'has' if len(s_best) == 1 else 'have'} the lowest total weighted shortfall, "
                          f"while {names(r_best, True)} {'has' if len(r_best) == 1 else 'have'} the smallest worst weighted shortfall. "
                          'The two measures favor different options under the recorded weights.')
    elif len(s_ids) < len(items):
        add('shortfalls', 'Shared shortfall advantage',
            f"{names(s_best)} {'minimizes' if len(s_best) == 1 else 'minimize'} both total and worst weighted shortfall.")
        evaluation.append(f"{names(s_best, True)} {'minimizes' if len(s_best) == 1 else 'minimize'} both S and R.")
    else:
        evaluation.append('The recorded S and R values do not distinguish the alternatives.')

    if comp['status'] == 'verified':
        members = [x for x in items if x['id'] in comp['alternativeIds']]
        c1, c2 = comp['c1'], comp['c2']
        text = (f"The compromise set contains {names(members)}. "
                f"The advantage condition {'passes' if c1 else 'fails'} and the stability condition {'passes' if c2 else 'fails'}.")
        add('compromise', 'Compromise conditions', text)
        evaluation.append(f"Under the 2004 conditions, the required Q advantage is 1/(n−1), here {comp['threshold']:.6g}. "
            f"The advantage condition {'passes' if c1 else 'fails'}. The stability condition "
            f"{'passes' if c2 else 'fails'} because the first Q option "
            f"{'also minimizes S or R' if c2 else 'does not minimize S or R'}. "
            f"The verified compromise set contains {names(members, True)}.")
    elif comp.get('reason') == 'dss_flat_terms_extension':
        limits.append('A constant positive-weight criterion or an active flat range contributes zero under the DSS extension. '
                      'Weights and v are retained. The extension does not certify a 2004 compromise set.')
    elif comp.get('reason') == 'no_discrimination':
        limits.append('All Q values are equal. The evaluation does not establish a preferred alternative or compromise set.')
    else:
        limits.append('The saved evidence does not establish a verified compromise set under the 2004 conditions.')

    v = facts['v']
    evaluation.append(f"At v = {v:.6g}, normalized S has weight {v:.1%} and normalized R has weight {1-v:.1%}. "
                      'The coefficient changes the balance of these two measures while criterion weights stay fixed.')
    leaders = facts.get('strategyLeaders', {})
    zero, one = leaders.get('zero', []), leaders.get('one', [])
    by_id = {x['id']: x for x in items}
    def leader_names(ids, markdown=False):
        return names([by_id[i] for i in ids], markdown)
    if zero and one and set(zero) != set(one):
        add('strategy', 'Different leaders at the endpoints',
            f"At v = 0, {leader_names(zero)} {'leads' if len(zero) == 1 else 'share the lead'}. "
            f"At v = 1, {leader_names(one)} {'leads' if len(one) == 1 else 'share the lead'}.")
        evaluation.append(f"At v = 0, {leader_names(zero, True)} {'leads' if len(zero) == 1 else 'lead'} on R. At v = 1, "
            f"{leader_names(one, True)} {'leads' if len(one) == 1 else 'lead'} on S. "
            'These endpoints hold the matrix and weights fixed. The lines show calculated values between them.')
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
                'These differences enter S. The largest weighted shortfall determines R for each option.')
    if facts.get('expertContrast'):
        weighting.append(facts['expertContrast'])
    limits.append('The ranges depend on the evaluated alternatives and recorded weights. '
                  'A leading Q and membership in the compromise set describe different checks. '
                  'The result does not establish future performance or expert agreement.')
    parts = ['### Alternative evaluation', *evaluation[:1], '#### Criteria weighting', *weighting,
             '#### Trade-offs and sensitivity', *evaluation[1:], '#### Scope and limits', *limits]
    return '\n\n'.join(parts), cards
