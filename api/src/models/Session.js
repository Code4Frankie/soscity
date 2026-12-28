import mongoose from 'mongoose';

// Refresh tokens are stored only as hashes.
const schema = new mongoose.Schema({
  userId: { type: String, required: true, index: true },
  tokenHash: { type: String, required: true, unique: true },
  expiresAt: { type: Date, required: true, index: { expireAfterSeconds: 0 } },
  replacedBy: { type: String, default: null }, // the session issued when this one was renewed
  revokedAt: { type: Date, default: null },
  createdAt: { type: Date, default: Date.now },
});

export const Session = mongoose.models.Session || mongoose.model('Session', schema);
