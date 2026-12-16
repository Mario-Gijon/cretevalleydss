"""Optional model metadata; generated models never infer objective support."""
from typing import Literal
from pydantic import BaseModel, ConfigDict, field_validator, model_validator


class ObjectiveNumericConstraints(BaseModel):
    model_config = ConfigDict(extra="forbid", strict=True)
    finite: Literal[True]
    sign: Literal["any", "nonNegative", "positive", "modelValidation"]

    @field_validator("finite", mode="before")
    @classmethod
    def require_true(cls, value):
        if value is not True:
            raise ValueError("Finite values must be required")
        return value


class ObjectiveValueCapabilities(BaseModel):
    model_config = ConfigDict(extra="forbid", strict=True)
    version: Literal[1]
    inputContractVersions: list[Literal[2]]
    representations: list[Literal["physicalNumeric"]]
    evaluationStructureKeys: list[str]
    supportsMixed: bool
    numericConstraints: ObjectiveNumericConstraints
    missingDataPolicy: Literal["reject"]
    constantPolicy: Literal["modelValidation", "reject"]
    tiePolicy: Literal["modelValidation", "reject"]
    executionEnabled: bool

    @field_validator("version", mode="before")
    @classmethod
    def require_integer_version(cls, value):
        if type(value) is not int:
            raise ValueError("Capability version must be an integer")
        return value

    @field_validator("inputContractVersions", mode="before")
    @classmethod
    def require_integer_versions(cls, value):
        if not isinstance(value, list) or any(type(item) is not int for item in value):
            raise ValueError("Input contract versions must be integers")
        return value

    @model_validator(mode="after")
    def validate_lists(self):
        if self.inputContractVersions != [2] or self.representations != ["physicalNumeric"]:
            raise ValueError("Unsupported objective input contract")
        keys = self.evaluationStructureKeys
        if not keys or len(set(keys)) != len(keys) or any(not k or k != k.strip() for k in keys):
            raise ValueError("Invalid objective evaluation structures")
        return self
