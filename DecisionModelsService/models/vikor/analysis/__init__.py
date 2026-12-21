"""Optional, read-only VIKOR analysis for each execution."""
from .evidence import extract_vikor_evidence
from .report import build_report
from .visualizations import build_sections


def analyze_issue(context):
    facts = extract_vikor_evidence(context)
    interpretation, findings = build_report(facts)
    sections = build_sections(facts)
    facts.update(interpretationPresentation='verifiedMarkdownV1', interpretationFormat='vikor-report-v2',
                 interpretationScope='execution' if facts['available'] else 'stage',
                 keyFindingsVersion=1, keyFindings=findings)
    if facts['available']:
        facts['analysisCapabilities'] = ['affineStrategySensitivityV1', 'criterionWeightSensitivityV1']
        facts['affineSensitivity'] = {
            'version': 1, 'parameter': {'label': 'Strategy coefficient (v)', 'value': facts['v']},
            'metric': {'label': 'VIKOR index (Q)', 'name': 'Q', 'min': 0, 'max': 1, 'preference': 'lower'},
            'lines': [{**line, 'recorded': next(x['q'] for x in facts['items'] if x['id'] == line['id'])}
                      for line in facts['strategyLines']],
            'title': 'Strategy sensitivity',
            'description': 'Follow each alternative’s Q as the balance moves from the largest shortfall to the total shortfall.',
            'info': 'Criterion weights and the matrix stay fixed. Q is affine in v. Lower values rank ahead.',
        }
        facts['weightSensitivity'] = {'version': 1, 'transport': 'vikorWeightsV1',
            'metricLabel': 'VIKOR index (Q)', 'metricName': 'Q', 'preference': 'lower', 'recordedField': 'q',
            'fixedParameter': {'key': 'v', 'value': facts['v']}}
    return {'facts': facts, 'interpretation': interpretation, 'sections': sections,
            'visualizations': [v for section in sections for v in section['visualizations']]}
