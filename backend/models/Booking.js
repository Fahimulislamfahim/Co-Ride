import mongoose from 'mongoose';

const bookingSchema = new mongoose.Schema(
  {
    ride: { type: mongoose.Schema.Types.ObjectId, ref: 'Ride', required: true },
    passenger: { type: mongoose.Schema.Types.ObjectId, ref: 'User', required: true, index: true },
    seats: { type: Number, required: true, min: 1, max: 8, default: 1 },
    status: {
      type: String,
      enum: ['pending', 'accepted', 'rejected', 'boarded', 'completed', 'cancelled'],
      default: 'pending',
    },
    otpHash: { type: String, select: false },
    otpIv: { type: String, select: false },
    otpCiphertext: { type: String, select: false },
    otpAuthTag: { type: String, select: false },
    otpExpiresAt: { type: Date },
    otpAttempts: { type: Number, default: 0, min: 0 },
    otpVerifiedAt: { type: Date, default: null },
  },

  { timestamps: true, collection: 'seatbookings' }
);


bookingSchema.index({ ride: 1, passenger: 1 }, { unique: true });

const Booking = mongoose.model('Booking', bookingSchema);
export default Booking;
