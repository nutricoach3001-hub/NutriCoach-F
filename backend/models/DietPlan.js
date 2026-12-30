import mongoose from 'mongoose';

const DietPlanRowSchema = new mongoose.Schema({
  time: { type: String, default: '' },
  meal: { type: String, default: '' },
  foodItem: { type: String, default: '' },
  suggestedQuantity: { type: String, default: '' }
}, { _id: false });

const DietPlanSchema = new mongoose.Schema({
  client: { type: mongoose.Schema.Types.ObjectId, ref: 'Client', default: null },
  coach: { type: mongoose.Schema.Types.ObjectId, ref: 'Coach', required: true },
  title: { type: String, default: '' },
  rows: { type: [DietPlanRowSchema], default: [] },
  hydration: { type: String, default: '' },
  caution: { type: String, default: '' },
  principles: { type: [String], default: [] },
  // Legacy text-based plan fields preserved for backward compatibility
  beginner: { type: String, default: '' },
  intermediate: { type: String, default: '' },
  advanced: { type: String, default: '' },
  weightLoss: { type: String, default: '' },
  approved: { type: Boolean, default: true },
  fileUrl: {
    secure_url: { type: String, default: null },
    public_id: { type: String, default: null }
  }
}, { timestamps: true });

// Ensure at most one independent diet plan per client
DietPlanSchema.index(
  { client: 1 },
  { unique: true, partialFilterExpression: { client: { $type: 'objectId' } } }
);

// Transform to string URL in JSON response for frontend compatibility
DietPlanSchema.set('toJSON', {
  transform: (doc, ret) => {
    if (ret.fileUrl && ret.fileUrl.secure_url) {
      ret.fileUrl = ret.fileUrl.secure_url;
    } else {
      ret.fileUrl = null;
    }
    return ret;
  }
});

export default mongoose.model('DietPlan', DietPlanSchema);
