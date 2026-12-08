const mongoose = require("mongoose");
const bcrypt = require("bcrypt");

const userSchema = new mongoose.Schema(
  {
    name: {
      type: String,
      required: [true, "Name is required"],
      trim: true,
      maxlength: 80,
    },
    email: {
      type: String,
      required: [true, "Email is required"],
      unique: true,
      lowercase: true,
      trim: true,
    },
    phone: {
      type: String,
      trim: true,
      sparse: true,
      unique: true,
      match: [/^\d{10}$/, "Please provide a valid 10-digit phone number"],
    },
    // public profile: bookgram.app/@username (private until the reader turns it on)
    username: {
      type: String,
      trim: true,
      lowercase: true,
      unique: true,
      sparse: true,
      match: [/^[a-z0-9_.]{3,24}$/, "Username can use 3–24 letters, numbers, dots and underscores"],
    },
    isPublic: { type: Boolean, default: false },
    bio: { type: String, trim: true, maxlength: 160, default: "" },
    readingGoal: { type: Number, min: 0, max: 1000, default: 0 }, // books this year
    password: {
      type: String,
      required: [true, "Password is required"],
      select: false,
      minlength: 8,
    },
  },
  { timestamps: true }
);

userSchema.pre("save", async function hashPassword() {
  if (!this.isModified("password")) return;
  this.password = await bcrypt.hash(this.password, 10);
});

userSchema.methods.comparePassword = function comparePassword(candidatePassword) {
  return bcrypt.compare(candidatePassword, this.password);
};

userSchema.methods.toSafeObject = function toSafeObject() {
  return {
    id: this._id.toString(),
    name: this.name,
    email: this.email,
    phone: this.phone || null,
    username: this.username || null,
    isPublic: this.isPublic,
    bio: this.bio,
    readingGoal: this.readingGoal,
    createdAt: this.createdAt,
  };
};

module.exports = mongoose.model("User", userSchema);
