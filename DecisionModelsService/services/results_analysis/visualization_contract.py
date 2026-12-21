"""Versioned analytical descriptors. Legacy visualizations remain untouched."""
from copy import deepcopy
import json
import math

STAGES = {"criteriaWeighting", "alternativeEvaluation"}
TYPES = {"bar", "line", "scatter", "pie", "radar", "heatmap", "image"}


def validate_descriptor(value):
    if not isinstance(value, dict) or type(value.get("descriptorVersion")) is not int or value["descriptorVersion"] != 1:
        raise ValueError("Unsupported visualization descriptor")
    try:
        json.dumps(value, allow_nan=False)
    except (ValueError, TypeError) as error:
        raise ValueError("Visualization must contain finite JSON values") from error
    for key in ("id", "key", "title", "description"):
        if not isinstance(value.get(key), str) or not value[key].strip():
            raise ValueError(f"Visualization requires {key}")
    if value["id"] != value["key"]:
        raise ValueError("Visualization ID must match its rendering key")
    if value["title"].strip() == value["description"].strip():
        raise ValueError("Visualization description must explain its title")
    if (not isinstance(value.get("stage"), str) or value["stage"] not in STAGES
            or not isinstance(value.get("type"), str) or value["type"] not in TYPES or not isinstance(value.get("data"), dict)):
        raise ValueError("Invalid visualization stage, type or data")
    if not isinstance(value.get("controls"), list) or not isinstance(value.get("scale"), dict):
        raise ValueError("Visualization requires controls and scale semantics")
    scale = value["scale"]
    if not isinstance(scale.get("kind"), str) or not scale["kind"]:
        raise ValueError("Visualization requires a scale kind")
    if "info" in value and value["info"] is not None and not isinstance(value["info"], dict):
        raise ValueError("Invalid visualization info")
    if value.get("info") and "details" in value["info"] and not isinstance(value["info"]["details"], str):
        raise ValueError("Invalid visualization information text")
    if any(not isinstance(control, dict) or not isinstance(control.get("kind"), str) or not control["kind"].strip()
           for control in value["controls"]):
        raise ValueError("Invalid visualization controls")
    if len(value["controls"]) > 1 or any(control["kind"] != "seriesVisibility"
            or value["type"] not in {"bar", "line", "radar", "scatter"}
            or ("label" in control and (not isinstance(control["label"], str) or not control["label"].strip()))
            for control in value["controls"]):
        raise ValueError("Unsupported visualization control")
    if scale["kind"] not in {"score", "sequential", "diverging", "ordinal", "categorical"}:
        raise ValueError("Unsupported visualization scale")
    if any(k in scale and (isinstance(scale[k], bool) or not isinstance(scale[k], (int, float))
                           or not math.isfinite(scale[k])) for k in ("min", "max")):
        raise ValueError("Invalid visualization scale bounds")
    if "min" in scale and "max" in scale and scale["min"] >= scale["max"]:
        raise ValueError("Invalid visualization scale range")
    if "displayDecimals" in scale and (type(scale["displayDecimals"]) is not int or not 0 <= scale["displayDecimals"] <= 12):
        raise ValueError("Invalid visualization display precision")
    if "comparison" in scale:
        comparison = scale["comparison"]
        if (not isinstance(comparison, dict) or set(comparison) != {"method", "reference"}
                or not isinstance(comparison["method"], str) or not comparison["method"].strip()
                or not isinstance(comparison["reference"], str) or not comparison["reference"].strip()
                or "min" not in scale or "max" not in scale):
            raise ValueError("Invalid visualization comparison reference")
    data = value["data"]
    if value["controls"] and (not isinstance(data.get("series"), list) or len(data["series"]) < 2):
        raise ValueError("Series visibility requires at least two series")
    def labeled(items):
        return (isinstance(items, list) and all(isinstance(item, dict) and isinstance(item.get("key"), str)
            and item["key"].strip() and isinstance(item.get("label"), str) and item["label"].strip() for item in items)
            and len({item["key"] for item in items}) == len(items))
    def numeric(v):
        return v is None or (type(v) in (int, float) and math.isfinite(v))
    def series_for(axis):
        series = data.get("series")
        return (isinstance(axis, list) and bool(axis) and labeled(series) and bool(series)
            and all(isinstance(s.get("values"), list) and len(s["values"]) == len(axis)
                    and all(numeric(v) for v in s["values"]) for s in series))
    if value["type"] == "heatmap":
        rows, columns, cells = (data.get(k) for k in ("rows", "columns", "values"))
        if (not labeled(rows) or not rows or not labeled(columns) or not columns or not isinstance(cells, list)
                or len(cells) != len(rows) or any(not isinstance(row, list) or len(row) != len(columns)
                    or not all(numeric(v) for v in row) for row in cells)):
            raise ValueError("Invalid heatmap dimensions")
    if value["type"] == "bar":
        categories = data.get("categories")
        if not series_for(categories) or not all(isinstance(c, str) and c.strip() for c in categories):
            raise ValueError("Invalid bar dimensions")
    if value["type"] == "line":
        axis = data.get("x")
        if not series_for(axis) or not all(isinstance(v, str) or type(v) in (int, float) and math.isfinite(v) for v in axis):
            raise ValueError("Invalid line dimensions")
    if value["type"] == "radar" and (not labeled(data.get("axes")) or not series_for(data.get("axes"))):
        raise ValueError("Invalid radar dimensions")
    if value["type"] == "scatter":
        series = data.get("series")
        if (not labeled(series) or not series or any(not isinstance(s.get("points"), list) or not s["points"]
                or any(not isinstance(p, dict) or type(p.get("x")) not in (int, float)
                    or type(p.get("y")) not in (int, float) or not math.isfinite(p["x"])
                    or not math.isfinite(p["y"]) for p in s["points"]) for s in series)):
            raise ValueError("Invalid scatter points")
    if value["type"] == "pie":
        items = data.get("items")
        if not labeled(items) or not items or any(type(i.get("value")) not in (int, float)
                or not math.isfinite(i["value"]) or i["value"] < 0 for i in items):
            raise ValueError("Invalid pie values")
    if value["type"] == "image" and (data.get("format") != "svg" or not isinstance(data.get("content"), str)
            or not data["content"].strip()):
        raise ValueError("Invalid image content")
    return deepcopy(value)


def descriptor(*, key, stage, type, title, description, data, scale, controls=None, info=None, **presentation):
    return validate_descriptor(dict(descriptorVersion=1, id=key, key=key, stage=stage, type=type,
        title=title, description=description, data=data, scale=scale,
        controls=[] if controls is None else controls, info=info, **presentation))
