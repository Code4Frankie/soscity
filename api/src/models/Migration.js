import mongoose from 'mongoose';

const schema = new mongoose.Schema({
  name: { type: String, required: true, unique: true },
  appliedAt: { type: Date, default: Date.now },
});

export const Migration = mongoose.models.Migration || mongoose.model('Migration', schema);
