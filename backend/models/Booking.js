import mongoose from 'mongoose';

const bookingSchema = new mongoose.Schema(
  {
    ride: { type: mongoose.Schema.Types.ObjectId, ref: 'Ride', required: true },
    passenger: { type: mongoose.Schema.Types.ObjectId, ref: 'User', required: true, index: true },
    seats: { type: Number, required: true, min: 1, max: 8 },
    status: {
      type: String,
      enum: ['pending', 'accepted', 'rejected', 'boarded', 'completed', 'cancelled'],
      default: 'pending',
    },
    otp: {
      type: String,
      default: null,
    },
    otpVerified: {
      type: Boolean,
      default: false,
    },
  },
  // Own collection: the shared database holds an older `bookings` collection with different indexes.
  { timestamps: true, collection: 'seatbookings' }
);

// One request per passenger per ride, also when two requests arrive at once.
bookingSchema.index({ ride: 1, passenger: 1 }, { unique: true });

const Booking = mongoose.model('Booking', bookingSchema);
export default Booking;
