import { User } from "../models/Users.js";
import { sendSuccess } from "../utils/common/responses.js";

const USER_ID_PATTERN = /^[a-f0-9]{24}$/i;

export const verifyGisReader = async (req, res) => {
  const userId = String(req.params?.userId || "");
  if (!USER_ID_PATTERN.test(userId)) {
    return res.status(404).json({ success: false, message: "DSS user not found." });
  }
  const user = await User.findOne({ _id: userId, isDeleted: { $ne: true } })
    .select("role")
    .lean();
  if (!user) {
    return res.status(404).json({ success: false, message: "DSS user not found." });
  }
  return sendSuccess(res, "DSS user verified.", {
    userId: String(user._id),
    role: user.role ?? "user",
  });
};
