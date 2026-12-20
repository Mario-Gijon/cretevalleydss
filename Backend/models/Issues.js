import { Schema, model } from "mongoose";
import {
  ISSUE_DESCRIPTION_MAX_LENGTH,
  ISSUE_NAME_MAX_LENGTH,
} from "../modules/issues/shared/entityLimits.js";

const gisIntegrationSchema = new Schema({
  provider: { type: String, enum: ["cretevalley-gis"], required: true },
  publicationIds: { type: [String], required: true },
  alternatives: [{
    _id: false,
    alternative: { type: Schema.Types.ObjectId, ref: "Alternative", required: true },
    publicationId: { type: String, required: true },
    geometryId: { type: String, required: true },
    sourceName: { type: String, default: "" },
    projectId: { type: String, default: null },
    geometryType: { type: String, default: null },
    geometryRevision: { type: Number, default: null },
    geometryFingerprint: { type: String, default: null },
  }],
  criteria: [{
    _id: false,
    criterion: { type: Schema.Types.ObjectId, ref: "Criterion", required: true },
    publicationId: { type: String, required: true },
    gisCriterionId: { type: String, required: true },
    publicationIds: { type: [String], default: undefined },
    cellSources: [{
      _id: false,
      criterionId: { type: String, required: true },
      geometryId: { type: String, required: true },
      publicationId: { type: String, required: true },
      preparationFingerprint: { type: String, required: true },
      snapshotId: { type: String, required: true },
      projectId: { type: String, required: true },
      geometryRevision: { type: Number, required: true },
      geometryFingerprintFormat: { type: String, required: true },
      geometryFingerprint: { type: String, required: true },
      solarGeometryFingerprintFormat: { type: String, required: true },
      solarGeometryFingerprint: { type: String, required: true },
      executionFingerprint: { type: String, required: true },
      contentFingerprint: { type: String, required: true },
      compatibilitySha256: { type: String, required: true },
      productId: { type: String, required: true },
    }],
    sourceName: { type: String, default: "" },
    sourceDescription: { type: String, default: "" },
    unit: { type: String, default: "" },
    definitionVersion: { type: String, default: undefined },
    catalogVersion: { type: String, default: undefined },
    method: { type: String, default: undefined },
    evaluationMode: { type: String, enum: ["objective", "expert"], default: undefined },
    referenceOnly: { type: Boolean, default: false },
    autoEvaluation: { type: Boolean, default: false },
    reason: { type: String, default: null },
    eligibilityPolicyVersion: { type: String, default: null },
    values: [{
      _id: false,
      alternative: { type: Schema.Types.ObjectId, ref: "Alternative", required: true },
      value: { type: Number, default: null },
      referenceValue: { type: Number, default: null },
      evaluationValue: { type: Number, default: null },
      evaluationEligible: { type: Boolean, default: undefined },
      evaluationReason: { type: String, default: null },
      eligibilityPolicyId: { type: String, default: null },
      eligibilityPolicyVersion: { type: String, default: null },
      dataStatus: { type: String, default: null },
      representativeness: { type: Schema.Types.Mixed, default: null },
      comparability: { type: Schema.Types.Mixed, default: null },
      status: { type: String, required: true },
      unit: { type: String, default: "" },
      geometryId: { type: String, default: null },
      geometryRevision: { type: Number, default: undefined },
      geometryFingerprint: { type: String, default: undefined },
      publicationId: { type: String, default: undefined },
      publicationSchemaVersion: { type: String, default: undefined },
      preparationFingerprint: { type: String, default: undefined },
      provenance: { type: Schema.Types.Mixed, default: undefined },
      autoEvaluation: { type: Boolean, default: undefined },
      reason: { type: String, default: undefined },
    }],
  }],
}, { _id: false, minimize: false });

const issueSchema = new Schema(
  {
    inputContractVersion: {
      type: Number,
      enum: [2],
      default: undefined,
    },
    requiresAlternativeEvaluations: { type: Boolean, default: undefined },
    ownerId: {
      type: Schema.Types.ObjectId,
      ref: "User",
      required: true,
    },
    createdBy: {
      type: Schema.Types.ObjectId,
      ref: "User",
      required: true,
    },
    model: {
      type: Schema.Types.ObjectId,
      ref: "IssueModel",
      required: true,
    },
    apiModelKey: {
      type: String,
      required: true,
      trim: true,
    },
    apiEndpoint: {
      method: {
        type: String,
        trim: true,
      },
      path: {
        type: String,
        required: true,
        trim: true,
      },
    },
    name: {
      type: String,
      required: true,
      trim: true,
      maxlength: ISSUE_NAME_MAX_LENGTH,
    },
    isConsensus: {
      type: Boolean,
      default: false,
    },
    supportsConsensus: {
      type: Boolean,
      default: false,
    },
    simulateConsensus: {
      type: Boolean,
      default: false,
    },
    enableExperimentalLab: { type: Boolean, default: false },
    experimentalLabCapability: { type: Schema.Types.Mixed, default: null },
    criteriaWeightsStructureKey: {
      type: String,
      trim: true,
      default: null,
    },
    criteriaWeightingModel: {
      type: Schema.Types.ObjectId,
      ref: "IssueModel",
      default: null,
    },
    criteriaWeightingApiModelKey: {
      type: String,
      trim: true,
      default: null,
    },
    criteriaWeightingApiEndpoint: {
      method: {
        type: String,
        trim: true,
        default: null,
      },
      path: {
        type: String,
        trim: true,
        default: null,
      },
    },
    criteriaWeightingParameters: {
      type: Schema.Types.Mixed,
      default: {},
    },
    criteriaWeightingLevel: {
      type: String,
      enum: ["leaf", "parent"],
      default: "leaf",
    },
    criteriaWeightingSourceWeights: {
      type: Schema.Types.Mixed,
      default: null,
    },
    evaluationStructureKey: {
      type: String,
      trim: true,
      required: true,
    },
    consensusMaxPhases: {
      type: Number,
      default: null,
    },
    consensusThreshold: {
      type: Number,
      default: null,
    },
    description: {
      type: String,
      required: true,
      maxlength: ISSUE_DESCRIPTION_MAX_LENGTH,
    },
    active: {
      type: Boolean,
      default: true,
    },
    creationDate: {
      type: String,
      default: null,
    },
    closureDate: {
      type: String,
      default: null,
    },
    finishedAt: {
      type: Date,
      default: null,
    },
    modelParameters: {
      type: Schema.Types.Mixed,
      default: {},
    },
    currentStage: {
      type: String,
      enum: [
        "criteriaWeighting",
        "weightsFinished",
        "alternativeEvaluation",
        "finished",
      ],
      default: "criteriaWeighting",
    },
    consensusPhase: {
      type: Number,
      min: 0,
      default: 0,
    },
    gisIntegration: { type: gisIntegrationSchema, default: null },
  },
  {
    timestamps: true,
    minimize: false,
  }
);

export const Issue = model("Issue", issueSchema);
