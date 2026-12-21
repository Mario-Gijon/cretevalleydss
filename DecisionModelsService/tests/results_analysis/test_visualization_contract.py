from copy import deepcopy

import pytest

from services.results_analysis.contracts import normalize_analysis_result
from services.results_analysis.visualization_contract import descriptor, validate_descriptor


AXIS = [{"key": "a", "label": "A"}]
SERIES = [{"key": "s", "label": "Series", "values": [1]}]
DATA = {
    "bar": {"categories": ["A"], "series": SERIES},
    "line": {"x": [1], "series": SERIES},
    "radar": {"axes": AXIS, "series": SERIES},
    "scatter": {"series": [{"key": "s", "label": "Series", "points": [{"x": 1, "y": 2}]}]},
    "pie": {"items": [{"key": "a", "label": "A", "value": 1}]},
    "heatmap": {"rows": AXIS, "columns": AXIS, "values": [[1]]},
    "image": {"format": "svg", "content": "<svg xmlns='http://www.w3.org/2000/svg'/>"},
}


def plugin(kind="heatmap"):
    return descriptor(key="new-plugin-profile", stage="alternativeEvaluation", type=kind,
        title="Profile", description="Compare recorded values.", data=deepcopy(DATA[kind]),
        scale={"kind": "sequential", "min": 0, "max": 2})


@pytest.mark.parametrize("kind", DATA)
def test_shared_descriptor_accepts_supported_plugin_types(kind):
    d = plugin(kind)
    result = normalize_analysis_result({"sections": [{"id": "profile", "visualizations": [d]}]})
    assert result["sections"][0]["visualizations"][0] == d
    assert validate_descriptor(d) is not d


@pytest.mark.parametrize("field,value", [
    ("id", "other"), ("stage", []), ("type", "unknown"), ("description", "Profile"),
    ("scale", {"kind": "unknown"}), ("scale", {"kind": "score", "min": 2, "max": 1}),
    ("scale", {"kind": "score", "displayDecimals": -1}),
    ("controls", [{}]), ("info", {"details": 1}),
    ("data", {"rows": AXIS, "columns": AXIS, "values": [[float("nan")]]}),
    ("data", {"rows": [], "columns": [], "values": [[1]]}),
])
def test_shared_descriptor_rejects_invalid_contract(field, value):
    with pytest.raises(ValueError):
        validate_descriptor({**plugin(), field: value})


@pytest.mark.parametrize("kind", DATA)
def test_shared_descriptor_rejects_invalid_data_for_each_type(kind):
    with pytest.raises(ValueError):
        validate_descriptor({**plugin(kind), "data": {}})


def test_series_control_is_validated_against_the_chart():
    d = plugin("bar")
    d["data"]["series"].append({"key": "t", "label": "Other", "values": [2]})
    d["controls"] = [{"kind": "seriesVisibility", "label": "Visible series"}]
    assert validate_descriptor(d) == d
    for bad in ([{"kind": "unknown"}], [{"kind": "seriesVisibility", "label": ""}], d["controls"] * 2):
        with pytest.raises(ValueError):
            validate_descriptor({**d, "controls": bad})
    with pytest.raises(ValueError):
        validate_descriptor({**plugin("bar"), "controls": d["controls"]})
