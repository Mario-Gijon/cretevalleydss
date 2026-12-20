"""Optional, read-only VIKOR analysis for each execution."""
from .evidence import extract_vikor_evidence
from .report import build_report
from .visualizations import build_sections


def analyze_issue(context):
    facts = extract_vikor_evidence(context)
    interpretation, findings = build_report(facts)
    sections = build_sections(facts)
    return {'facts': {**facts, 'keyFindings': findings}, 'interpretation': interpretation,
            'sections': sections, 'visualizations': [v for section in sections for v in section['visualizations']]}
