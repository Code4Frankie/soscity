import mongoose from 'mongoose';

const hours = new mongoose.Schema({ day: Number, open: String, close: String }, { _id: false });
const coverage = new mongoose.Schema({ city: String, citywide: Boolean, areas: [String] }, { _id: false });

const schema = new mongoose.Schema(
  {
    userId: { type: String, required: true, unique: true },
    // 'listing' = a government or public service added by an admin. It has no account; userId holds a made-up owner reference.
    kind: { type: String, enum: ['provider', 'listing'], default: 'provider' },
    displayName: { type: String, required: true, maxlength: 80 },
    accountType: { type: String, enum: ['corporate', 'artisan', null], default: null },
    description: { type: String, default: '', maxlength: 600 },
    categories: { type: [String], default: [] },
    coverage: { type: [coverage], default: [] },
    contactPhones: { type: [String], default: [] },
    contactEmail: { type: String, default: null },
    addressLine: { type: String, default: null },
    cacNumber: { type: String, default: null },
    availability: {
      is24Hours: { type: Boolean, default: false },
      emergencyCallouts: { type: Boolean, default: false },
      hours: { type: [hours], default: [] },
    },
    // draft -> pending_review (provider submits) -> verified | suspended (admin, Phase 3)
    status: { type: String, enum: ['draft', 'pending_review', 'verified', 'suspended'], default: 'draft', index: true },
    submittedAt: { type: Date, default: null },
    reviewReason: { type: String, default: null },
    verifiedAt: { type: Date, default: null },
    verifiedBy: { type: String, default: null },
    verificationMethod: { type: String, default: null },
    isTestData: { type: Boolean, default: false },
  },
  { timestamps: true, _id: true },
);

// Public search: verified entries by service and place.
schema.index({ status: 1, categories: 1 }); // MongoDB cannot index two lists (categories and coverage) together

export const ProviderProfile = mongoose.models.ProviderProfile || mongoose.model('ProviderProfile', schema);
