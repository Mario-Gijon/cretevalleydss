from __future__ import annotations

from typing import Any

from .core import build_core_facts
from .interpretation import build_interpretation
from .key_findings import build_key_findings
from .report_evidence import extract_report_evidence
from .visualizations import build_visualization_sections, build_visualizations


def analyze_issue(context: dict[str, Any]) -> dict[str, Any]:
    """Build deterministic issue-level Results Analysis for numerical TOPSIS."""
    facts = build_core_facts(context)
    evidence = extract_report_evidence(context, facts)
    visualizations = build_visualizations(facts)
    return {
        "facts": {**facts, "interpretationFormat": "topsis-report-v1", "keyFindings": build_key_findings(facts, evidence)},
        "interpretation": build_interpretation(facts, evidence),
        "visualizations": visualizations,
        "sections": build_visualization_sections(facts),
    }


__all__ = ["analyze_issue"]
