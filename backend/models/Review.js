import mongoose from 'mongoose';

const userRef = { type: mongoose.Schema.Types.ObjectId, ref: 'User', required: true };

const reviewSchema = new mongoose.Schema(
  {
    ride: { type: mongoose.Schema.Types.ObjectId, ref: 'Ride', required: true },
    reviewer: userRef,
    reviewee: { ...userRef, index: true },
    rating: {
      type: Number,
      required: true,
      min: 1,
      max: 5,
      validate: { validator: Number.isInteger, message: 'Rating must be a whole number' },
    },
    comment: { type: String, required: true, trim: true, maxlength: 500 },
  },
  // Own collection: the shared database holds an older `reviews` collection with different indexes.
  { timestamps: true, collection: 'tripreviews' }
);

reviewSchema.index({ ride: 1, reviewer: 1, reviewee: 1 }, { unique: true });

export default mongoose.model('Review', reviewSchema);
