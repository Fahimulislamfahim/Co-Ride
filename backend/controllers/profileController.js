import User from "../models/User.js";

const getId = (req) => req.user?._id || req.user?.id || req.userId;

export const getProfile = async (req, res) => {
  try {
    const user = await User.findById(getId(req)).select("-password");
    if (!user) {
      return res.status(404).json({ message: "User not found" });
    }
    res.json(user);
  } catch (error) {
    res.status(500).json({ message: "Server error" });
  }
};

export const updateProfile = async (req, res) => {
  try {
    // Email is the login identity and is not editable here. Only fields that were sent are changed.
    const { name, phone, emergencyContact } = req.body ?? {};
    const changes = Object.fromEntries(
      Object.entries({ name, phone, emergencyContact }).filter(([, value]) => value !== undefined)
    );
    const user = await User.findByIdAndUpdate(getId(req), changes, {
      returnDocument: "after",
      runValidators: true,
    }).select("-password");
    if (!user) {
      return res.status(404).json({ message: "User not found" });
    }
    res.json(user);
  } catch (error) {
    if (error.name === "ValidationError" || error.name === "CastError") {
      return res.status(400).json({ message: "Check the details: a name is required and fields must be text" });
    }
    res.status(500).json({ message: "Server error" });
  }
};