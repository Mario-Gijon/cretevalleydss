import re


def label(value):
    return re.sub(r"([!-/:-@\[-\x60{-~])", r"\\\1", " ".join(str(value).split()))


def named(item):
    return "**" + label(item["name"]) + "**"
