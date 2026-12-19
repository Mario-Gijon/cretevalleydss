
import bcrypt from "bcryptjs";
import moment from "moment";
import { model, Schema } from "mongoose";





const userSchema = new Schema({
  name: {
    type: String,
    required: true,
  },
  university: {
    type: String,
    required: true,
  },
  email: {
    type: String,
    required: true,
    trim: true,
    unique: true,
  },
  password: {
    type: String,
    required: true,
  },
  role: {
    type: String,
    enum: ["user", "admin"],
    default: "user",
    index: true,
  },
  // Incremented whenever credentials or account state invalidate prior sessions.
  // Missing values on existing documents are treated as version 0.
  authVersion: {
    type: Number,
    default: 0,
    min: 0,
  },
  lastLoginAt: {
    type: Date,
    default: null,
  },
  // Retained for historical MongoDB documents. Signup and email changes issue no tokens.
  tokenConfirm: {
    type: String,
    default: null,
  },
  emailTokenConfirm: {
    type: String,
    default: null,
  },
  isDeleted: {
    type: Boolean,
    default: false,
    index: true,
  },
  deletedAt: {
    type: Date,
    default: null,
  },
  // Historical account activation flag, also used to disable access.
  accountConfirm: {
    type: Boolean,
    default: false,
  },
  accountCreation: {
    type: String,
    default: () => moment().format("D of MMMM, YYYY"),
  },
});

userSchema.pre("save", async function hashPasswordOnSave() {
  try {
    if (!this.isNew && !this.isModified("password")) {
      return;
    }

    const salt = await bcrypt.genSalt(10);
    this.password = await bcrypt.hash(this.password, salt);
  } catch (error) {
    console.error(error);
    throw new Error("Failed hashing password", { cause: error });
  }
});

userSchema.methods.comparePassword = async function comparePassword(candidatePassword) {
  try {
    return await bcrypt.compare(candidatePassword, this.password);
  } catch (error) {
    console.error(error);
    return false;
  }
};


export const User = model("User", userSchema);
