import mongoose from 'mongoose';

const member = new mongoose.Schema({
  userId: { type: String, required: true },
  name: { type: String, required: true, maxlength: 40 }, // the name this person chose for this circle
  joinedAt: { type: Date, default: Date.now },
  checkedInAt: { type: Date, default: null },
}, { _id: false });

const schema = new mongoose.Schema({
  name: { type: String, required: true, maxlength: 40 },
  ownerId: { type: String, required: true },
  members: { type: [member], default: [] },
  inviteHash: { type: String, default: null, index: true }, // the invite code itself is never stored
  inviteExpiresAt: { type: Date, default: null },
  createdAt: { type: Date, default: Date.now },
  isTestData: { type: Boolean, default: false },
}, { versionKey: false });
schema.index({ 'members.userId': 1 });

export const Circle = mongoose.models.Circle || mongoose.model('Circle', schema);
