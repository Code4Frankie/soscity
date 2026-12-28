import mongoose from 'mongoose';

const position = new mongoose.Schema({ lat: Number, lng: Number, at: Date }, { _id: false });
const response = new mongoose.Schema({ userId: String, response: String, at: Date }, { _id: false });

const schema = new mongoose.Schema({
  userId: { type: String, required: true },
  circleIds: { type: [String], required: true, index: true },
  active: { type: Boolean, default: true },
  note: { type: String, default: '' },
  position: { type: position, default: null }, // latest point only: each update replaces the last, and ending the alert clears it
  texted: { type: Number, default: null }, // people texted; null until the texts have gone out
  emailed: { type: Number, default: 0 },
  responses: { type: [response], default: [] },
  createdAt: { type: Date, default: Date.now },
  endedAt: { type: Date, default: null },
  purgeAt: { type: Date, required: true, index: { expireAfterSeconds: 0 } },
  isTestData: { type: Boolean, default: false },
}, { versionKey: false });
// One live alert per person, even if the button is pressed twice at once.
schema.index({ userId: 1 }, { unique: true, partialFilterExpression: { active: true } });

export const CircleAlert = mongoose.models.CircleAlert || mongoose.model('CircleAlert', schema);
