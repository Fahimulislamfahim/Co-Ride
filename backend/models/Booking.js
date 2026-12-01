import mongoose from 'mongoose';

const bookingSchema = new mongoose.Schema(
  {
    ride: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'Ride',
      required: true,
    },
    passenger: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'User',
      required: true,
    },
    status: {
      type: String,
      enum: ['pending', 'accepted', 'rejected'],
      default: 'pending',
    },
    otpHash: {
      type: String,
      select: false,
    },
    otpIv: {
      type: String,
      select: false,
    },
    otpCiphertext: {
      type: String,
      select: false,
    },
    otpAuthTag: {
      type: String,
      select: false,
    },
    otpExpiresAt: {
      type: Date,
    },
    otpAttempts: {
      type: Number,
      default: 0,
      min: 0,
    },
    otpVerifiedAt: {
      type: Date,
      default: null,
    },
  },
  { timestamps: true }
);

bookingSchema.index({ ride: 1, passenger: 1, status: 1 });

const Booking = mongoose.model('Booking', bookingSchema);
export default Booking;
