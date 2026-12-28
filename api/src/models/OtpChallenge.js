import mongoose from 'mongoose';

// The phone number is never stored here, only a keyed hash of it.
const schema = new mongoose.Schema({
  phoneHash: { type: String, required: true, index: true },
  purpose: { type: String, enum: ['login', 'register', 'reset'], required: true },
  codeHash: { type: String, required: true },
  attempts: { type: Number, default: 0 },
  consumedAt: { type: Date, default: null },
  expiresAt: { type: Date, required: true },
  createdAt: { type: Date, default: Date.now },
  purgeAt: { type: Date, required: true, index: { expireAfterSeconds: 0 } },
});

export const OtpChallenge = mongoose.models.OtpChallenge || mongoose.model('OtpChallenge', schema);
