import mongoose from 'mongoose';

const schema = new mongoose.Schema(
  {
    phone: { type: String, unique: true, sparse: true },
    email: { type: String, unique: true, sparse: true, lowercase: true, trim: true },
    passwordHash: { type: String },
    role: { type: String, enum: ['customer', 'provider', 'admin'], required: true, index: true },
    accountType: { type: String, enum: ['corporate', 'artisan', null], default: null },
    status: { type: String, enum: ['active', 'suspended'], default: 'active' },
    failedLogins: { type: Number, default: 0 },
    lockedUntil: { type: Date, default: null },
    tokenVersion: { type: Number, default: 0 },
    mustChangePassword: { type: Boolean, default: false },
    phoneVerifiedAt: { type: Date },
    emailVerifiedAt: { type: Date },
    contactPhone: { type: String }, // typed by someone who signs in by email: never checked, never used to sign in
    isTestData: { type: Boolean, default: false },
  },
  { timestamps: true },
);

export const User = mongoose.models.User || mongoose.model('User', schema);
