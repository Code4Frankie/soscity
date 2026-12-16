import mongoose from 'mongoose';

// Audit entries hold opaque references and counts only: no names, phones, ids or free text.
const schema = new mongoose.Schema(
  {
    at: { type: Date, default: Date.now, index: true },
    actorRole: { type: String, enum: ['anonymous', 'customer', 'provider', 'admin', 'system'], required: true },
    actorRef: { type: String },
    action: { type: String, required: true, index: true },
    targetType: { type: String },
    targetRef: { type: String },
    ipHash: { type: String },
    requestId: { type: String },
    meta: { type: mongoose.Schema.Types.Mixed },
    isTestData: { type: Boolean, default: false },
  },
  { versionKey: false },
);

export const AuditLog = mongoose.models.AuditLog || mongoose.model('AuditLog', schema);
