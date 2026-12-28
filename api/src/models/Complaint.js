import mongoose from 'mongoose';

const schema = new mongoose.Schema({
  profileId: { type: String, required: true, index: true },
  reason: { type: String, required: true },
  details: { type: String, default: '' },
  phone: { type: String, default: null }, // only if the person wants a call back
  status: { type: String, enum: ['open', 'resolved'], default: 'open' },
  outcome: { type: String, default: null },
  createdAt: { type: Date, default: Date.now },
  resolvedAt: { type: Date, default: null },
  purgeAt: { type: Date, required: true, index: { expireAfterSeconds: 0 } },
  isTestData: { type: Boolean, default: false },
}, { versionKey: false });
schema.index({ status: 1, _id: -1 });

export const Complaint = mongoose.models.Complaint || mongoose.model('Complaint', schema);
