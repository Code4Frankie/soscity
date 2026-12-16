import mongoose from 'mongoose';

const schema = new mongoose.Schema(
  {
    name: { type: String, required: true, trim: true, maxlength: 80 },
    slug: { type: String, required: true, unique: true, lowercase: true, trim: true },
    parentSlug: { type: String, default: null },
    active: { type: Boolean, default: true },
    isTestData: { type: Boolean, default: false },
  },
  { timestamps: true },
);

export const Category = mongoose.models.Category || mongoose.model('Category', schema);
