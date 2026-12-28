import mongoose from 'mongoose';

// Daily tallies, such as texts sent today. Keys hold a purpose, an opaque id and a date, never a phone number.
const schema = new mongoose.Schema({
  key: { type: String, required: true, unique: true },
  count: { type: Number, default: 0 },
  purgeAt: { type: Date, required: true, index: { expireAfterSeconds: 0 } },
}, { versionKey: false });

export const Counter = mongoose.models.Counter || mongoose.model('Counter', schema);
