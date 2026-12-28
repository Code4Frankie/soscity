import mongoose from 'mongoose';

const position = new mongoose.Schema({ lat: Number, lng: Number }, { _id: false });

// Holds a customer's number and place for as long as the job needs it, then deletes itself (purgeAt).
const schema = new mongoose.Schema({
  tokenHash: { type: String, required: true, unique: true }, // the tracking code itself is never stored
  status: { type: String, enum: ['open', 'accepted', 'completed', 'cancelled'], default: 'open' },
  category: { type: String, required: true },
  city: { type: String, required: true },
  area: { type: String, required: true },
  landmark: { type: String, default: null },
  position: { type: position, default: null }, // one point, only when the customer taps "use my location"
  name: { type: String, default: null },
  phone: { type: String, required: true },
  details: { type: String, default: '' },
  customerId: { type: String, default: null, index: true },
  targetProfileId: { type: String, default: null }, // set when the customer chose one provider
  profileId: { type: String, default: null, index: true }, // the provider who accepted
  releasedBy: { type: [String], default: [] }, // providers who accepted and then could not come
  alerted: { type: Number, default: 0 }, // providers reached by text or email
  createdAt: { type: Date, default: Date.now },
  acceptedAt: { type: Date, default: null },
  closedAt: { type: Date, default: null },
  purgeAt: { type: Date, required: true, index: { expireAfterSeconds: 0 } },
  isTestData: { type: Boolean, default: false },
}, { versionKey: false });
schema.index({ status: 1, city: 1, category: 1, createdAt: -1 });
schema.index({ phone: 1, status: 1 });

export const ServiceRequest = mongoose.models.ServiceRequest || mongoose.model('ServiceRequest', schema);
