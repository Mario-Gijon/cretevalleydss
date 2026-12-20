"""Deterministic English text based only on the saved execution."""
import re


def label(value):
    return re.sub(r'([!-/:-@\[-\x60{-~])', r'\\\1', ' '.join(str(value).split()))


def names(items):
    return ', '.join(item['name'] for item in sorted(items, key=lambda x: x['id']))


def build_report(facts):
    cards = []
    def add(kind, title, text):
        cards.append({'kind': kind, 'title': title, 'text': text})

    if not facts['available']:
        add('flows', 'S and R unavailable', 'The saved execution does not provide verified group utility and individual regret values.')
        add('commitment', 'Compromise unverified', 'The saved evidence does not establish a compromise set.')
        add('strategy', 'Sensitivity unavailable', 'The saved evidence cannot support a verified change in v.')
        return '### Alternative evaluation\n\nThe stored VIKOR flows could not be verified. No compromise or sensitivity is inferred.', cards

    items = facts['items']
    s_min, r_min = min(x['s'] for x in items), min(x['r'] for x in items)
    s_best = [x for x in items if x['s'] == s_min]
    r_best = [x for x in items if x['r'] == r_min]
    s_ids, r_ids = {x['id'] for x in s_best}, {x['id'] for x in r_best}
    if s_ids == r_ids:
        text = f"{names(s_best)} {'minimizes' if len(s_best) == 1 else 'minimize'} both S and R."
    else:
        text = f"{names(s_best)} {'has' if len(s_best) == 1 else 'have'} the lowest S, while {names(r_best)} {'has' if len(r_best) == 1 else 'have'} the lowest R."
    add('balance', 'Group utility and individual regret', text)
    comp = facts['compromise']
    if comp['status'] == 'verified':
        selected = [x for x in items if x['id'] in comp['alternativeIds']]
        add('compromise', 'Compromise conditions',
            f"The verified compromise set contains {names(selected)}. "
            f"The advantage condition {'passes' if comp['c1'] else 'fails'} and the stability condition {'passes' if comp['c2'] else 'fails'}.")
    else:
        if comp['reason'] == 'dss_flat_terms_extension':
            add('compromise', 'DSS flat-term extension', 'A flat active term contributes zero. The DSS extension does not establish a normative 2004 compromise set.')
        else:
            reason = 'The provider returned a different set from the 2004 conditions.' if comp['reason'] == 'provider_compromise_discrepancy' else 'The stored set could not be verified under the 2004 conditions.'
            add('compromise', 'Compromise unverified', reason)
    v = facts['v']
    add('strategy', 'Strategy coefficient',
        f"At v = {v:.6g}, Q weights normalized S at {v:.1%} and normalized R at {1-v:.1%}.")
    narrative = ["### Alternative evaluation", "Smaller S indicates less aggregate weighted disadvantage. Smaller R indicates a smaller worst weighted disadvantage. Q combines their normalized ranges, with smaller Q preferred. The official score is 1−Q.",
                 label(cards[0]['text']), label(cards[1]['text']), label(cards[2]['text'])]
    return '\n\n'.join(narrative), cards
