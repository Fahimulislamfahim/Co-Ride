import {
  createCipheriv,
  createDecipheriv,
  createHash,
  createHmac,
  randomBytes,
  randomInt,
  timingSafeEqual,
} from 'node:crypto';
import mongoose from 'mongoose';
import Booking from '../models/Booking.js';
import Review from '../models/Review.js';
import Ride from '../models/Ride.js';
import {
  emitRideRequest,
  emitRideStatusUpdateLive,
  emitRidesUpdated,
} from '../sockets/socketServer.js';

const OTP_LIFETIME_MS = 5 * 60 * 1000;
const MAX_OTP_ATTEMPTS = 5;

const fail = (status, message) => Object.assign(new Error(message), { status });

const sendError = (res, error, fallback) => {
  if (error.status) return res.status(error.status).json({ message: error.message });
  console.error(fallback, error.message);
  return res.status(500).json({ message: fallback });
};

const getOtpSecret = () => {
  const secret = process.env.OTP_SECRET || process.env.JWT_SECRET;
  if (!secret) throw new Error('OTP_SECRET or JWT_SECRET must be configured');
  return secret;
};

const getOtpKey = () => createHash('sha256').update(getOtpSecret()).digest();

const hashOtp = (bookingId, otp) => createHmac('sha256', getOtpSecret())
  .update(`trip-otp:${bookingId}:${otp}`)
  .digest('hex');

const encryptOtp = (otp) => {
  const iv = randomBytes(12);
  const cipher = createCipheriv('aes-256-gcm', getOtpKey(), iv);
  const ciphertext = Buffer.concat([cipher.update(otp, 'utf8'), cipher.final()]);

  return {
    otpIv: iv.toString('hex'),
    otpCiphertext: ciphertext.toString('hex'),
    otpAuthTag: cipher.getAuthTag().toString('hex'),
  };
};

const decryptOtp = (booking) => {
  const decipher = createDecipheriv(
    'aes-256-gcm',
    getOtpKey(),
    Buffer.from(booking.otpIv, 'hex')
  );
  decipher.setAuthTag(Buffer.from(booking.otpAuthTag, 'hex'));
  return Buffer.concat([
    decipher.update(Buffer.from(booking.otpCiphertext, 'hex')),
    decipher.final(),
  ]).toString('utf8');
};

export const generateTripOTP = (bookingId) => {
  const otp = randomInt(0, 10000).toString().padStart(4, '0');
  return {
    otpHash: hashOtp(bookingId, otp),
    ...encryptOtp(otp),
    otpExpiresAt: new Date(Date.now() + OTP_LIFETIME_MS),
    otpAttempts: 0,
    otpVerifiedAt: null,
  };
};

const isValidObjectId = (id) => mongoose.Types.ObjectId.isValid(id);

const toPublicBooking = (booking) => ({
  _id: booking._id,
  ride: booking.ride?._id || booking.ride,
  passenger: booking.passenger,
  seats: booking.seats ?? 1,
  status: booking.status,
  otpExpiresAt: booking.otpExpiresAt,
  otpVerifiedAt: booking.otpVerifiedAt,
  createdAt: booking.createdAt,
});

// Where a booking sits in the history shown to users.
export const bookingState = (bookingStatus, rideStatus) => {
  if (bookingStatus === 'rejected') return 'rejected';
  if (rideStatus === 'cancelled') return 'cancelled';
  if (rideStatus === 'completed') return bookingStatus === 'accepted' ? 'completed' : 'cancelled';
  return bookingStatus === 'accepted' ? 'active' : 'pending';
};

export const requestSeatBooking = async (req, res) => {
  const { rideId } = req.body ?? {};
  const seats = Number(req.body?.seats ?? 1);

  if (!isValidObjectId(rideId)) {
    return res.status(400).json({ message: 'Invalid ride ID' });
  }
  if (!Number.isInteger(seats) || seats < 1 || seats > 8) {
    return res.status(400).json({ message: 'Seats must be a whole number between 1 and 8' });
  }

  try {
    let booking;
    let availableSeats;
    let matchedRide;
    // The booking and the seat hold succeed or fail together.
    await mongoose.connection.transaction(async (session) => {
      [booking] = await Booking.create(
        [{ ride: rideId, passenger: req.user._id, seats }],
        { session }
      );
      const ride = await Ride.findOneAndUpdate(
        {
          _id: rideId,
          driver: { $ne: req.user._id },
          status: 'scheduled',
          departureTime: { $gt: new Date() },
          availableSeats: { $gte: seats },
        },
        { $inc: { availableSeats: -seats } },
        { session, returnDocument: 'after' }
      );
      if (!ride) throw fail(409, 'This ride is no longer open or does not have enough seats');
      matchedRide = ride;
      availableSeats = ride.availableSeats;
    });

    emitRideRequest(matchedRide.driver.toString(), {
      passengerName: req.user.name || 'A passenger',
      seatsBooked: seats,
      routeTitle: `${matchedRide.origin?.name || 'Origin'} → ${matchedRide.destination?.name || 'Destination'}`,
      bookingId: booking._id.toString(),
      rideId: matchedRide._id.toString(),
    });
    emitRidesUpdated({ type: 'SEATS_UPDATED', rideId: matchedRide._id.toString() });

    return res.status(201).json({
      success: true,
      message: `Request sent for ${seats} seat${seats === 1 ? '' : 's'}. Waiting for the driver.`,
      booking: toPublicBooking(booking),
      availableSeats,
    });
  } catch (error) {
    if (error.code === 11000) {
      return res.status(409).json({ message: 'You have already requested this ride' });
    }
    return sendError(res, error, 'Could not request this seat');
  }
};

export const respondToBookingRequest = async (req, res) => {
  const { bookingId } = req.params;
  const { status } = req.body ?? {};

  if (!isValidObjectId(bookingId)) {
    return res.status(400).json({ message: 'Invalid booking ID' });
  }
  if (!['accepted', 'rejected'].includes(status)) {
    return res.status(400).json({ message: 'Status must be accepted or rejected' });
  }

  try {
    let updatedBooking;
    let matchedRide;
    await mongoose.connection.transaction(async (session) => {
      const booking = await Booking.findById(bookingId).session(session);
      const ride = booking
        && await Ride.findOne({ _id: booking.ride, driver: req.user._id }).session(session);
      if (!ride) throw fail(404, 'Booking request not found');
      if (booking.status !== 'pending') throw fail(409, 'This request has already been answered');
      if (['completed', 'cancelled'].includes(ride.status)) {
        throw fail(409, `This ride is already ${ride.status}`);
      }

      booking.status = status;
      if (status === 'accepted') {
        Object.assign(booking, generateTripOTP(booking._id.toString()));
      }
      await booking.save({ session });
      updatedBooking = booking;
      matchedRide = ride;

      if (status === 'rejected') {
        await Ride.updateOne(
          { _id: ride._id },
          { $inc: { availableSeats: booking.seats ?? 1 } },
          { session }
        );
      }
    });

    const plainOtp = status === 'accepted' ? decryptOtp(updatedBooking) : null;
    emitRideStatusUpdateLive({
      passengerIds: [updatedBooking.passenger.toString()],
      rideId: matchedRide._id.toString(),
      status: status === 'accepted' ? 'booking_accepted' : 'booking_rejected',
      message: status === 'accepted'
        ? `Your seat request for ${matchedRide.origin?.name} → ${matchedRide.destination?.name} was accepted!`
        : `Your seat request for ${matchedRide.origin?.name} → ${matchedRide.destination?.name} was declined.`,
      extra: { bookingId: updatedBooking._id.toString(), otp: plainOtp },
    });
    if (status === 'rejected') {
      emitRidesUpdated({ type: 'SEATS_UPDATED', rideId: matchedRide._id.toString() });
    }

    return res.status(200).json({
      success: true,
      message: status === 'accepted'
        ? 'Booking accepted. The passenger can view their OTP in My Bookings.'
        : 'Booking request rejected',
      booking: toPublicBooking(updatedBooking),
    });
  } catch (error) {
    return sendError(res, error, 'Could not respond to this request');
  }
};

export const getRideBookings = async (req, res) => {
  const { rideId } = req.params;
  if (!isValidObjectId(rideId)) {
    return res.status(400).json({ message: 'Invalid ride ID' });
  }

  try {
    const ride = await Ride.findOne({ _id: rideId, driver: req.user._id }).select('_id');
    if (!ride) return res.status(404).json({ message: 'Ride not found' });

    const bookings = await Booking.find({ ride: ride._id })
      .populate('passenger', 'name email studentId phone')
      .sort({ createdAt: -1 })
      .lean();

    return res.status(200).json({
      success: true,
      bookings: bookings.map(toPublicBooking),
    });
  } catch (error) {
    return res.status(500).json({ message: 'Could not fetch ride bookings' });
  }
};

const listBookings = async (userId, filter, { includeOtp = false } = {}) => {
  let query = Booking.find(filter)
    .sort({ createdAt: -1 })
    .populate('passenger', 'name')
    .populate({
      path: 'ride',
      select: 'driver origin destination departureTime farePerSeat status',
      populate: { path: 'driver', select: 'name phone vehicle' },
    });

  if (includeOtp) {
    query = query.select('+otpIv +otpCiphertext +otpAuthTag');
  }

  const found = await query.lean();
  const bookings = found.filter((booking) => booking.ride?.driver && booking.passenger);

  const reviews = await Review.find({
    reviewer: userId,
    ride: { $in: bookings.map((booking) => booking.ride._id) },
  }).lean();
  const reviewed = new Set(reviews.map((review) => `${review.ride}:${review.reviewee}`));

  return bookings.map((booking) => {
    const { _id, seats, status, ride, passenger, otpExpiresAt, otpVerifiedAt } = booking;
    const person = String(ride.driver._id) === String(userId) ? passenger : ride.driver;
    const item = {
      _id,
      seats: seats ?? 1,
      status,
      state: bookingState(status, ride.status),
      ride,
      person,
      otpExpiresAt,
      otpVerifiedAt,
      reviewed: reviewed.has(`${ride._id}:${person._id}`),
    };

    if (
      includeOtp
      && status === 'accepted'
      && !otpVerifiedAt
      && otpExpiresAt > new Date()
      && booking.otpIv
      && booking.otpCiphertext
      && booking.otpAuthTag
    ) {
      item.otp = decryptOtp(booking);
    }

    return item;
  });
};

export const getPassengerBookings = async (req, res) => {
  try {
    const bookings = await listBookings(
      req.user._id,
      { passenger: req.user._id },
      { includeOtp: true }
    );
    return res.status(200).json({ success: true, bookings });
  } catch (error) {
    return sendError(res, error, 'Could not load your bookings');
  }
};

export const getDriverBookingRequests = async (req, res) => {
  try {
    const rideIds = await Ride.find({ driver: req.user._id }).distinct('_id');
    const bookings = await listBookings(req.user._id, { ride: { $in: rideIds } });
    return res.status(200).json({ success: true, bookings });
  } catch (error) {
    return sendError(res, error, 'Could not load booking requests');
  }
};

export const verifyTripOtp = async (req, res) => {
  const { id } = req.params;
  const { otp } = req.body ?? {};
  if (!isValidObjectId(id)) return res.status(400).json({ message: 'Invalid booking ID' });
  if (typeof otp !== 'string' || !/^\d{4}$/.test(otp)) {
    return res.status(400).json({ message: 'Enter the 4-digit passenger OTP' });
  }

  try {
    const booking = await Booking.findById(id).select('+otpHash');
    if (!booking) return res.status(404).json({ message: 'Booking not found' });

    const ride = await Ride.findOne({ _id: booking.ride, driver: req.user._id }).select('status');
    if (!ride) return res.status(404).json({ message: 'Booking not found' });
    if (booking.status !== 'accepted') {
      return res.status(409).json({ message: 'Only accepted bookings can be OTP verified' });
    }
    if (ride.status !== 'scheduled') {
      return res.status(409).json({ message: 'OTP can only be verified before the ride starts' });
    }
    if (booking.otpVerifiedAt) {
      return res.status(409).json({ message: 'This passenger has already been verified' });
    }
    if (!booking.otpExpiresAt || booking.otpExpiresAt <= new Date()) {
      return res.status(410).json({ message: 'OTP has expired' });
    }
    if (booking.otpAttempts >= MAX_OTP_ATTEMPTS) {
      return res.status(429).json({ message: 'Maximum OTP attempts reached' });
    }

    const attemptedBooking = await Booking.findOneAndUpdate(
      {
        _id: booking._id,
        status: 'accepted',
        otpVerifiedAt: null,
        otpAttempts: { $lt: MAX_OTP_ATTEMPTS },
        otpExpiresAt: { $gt: new Date() },
      },
      { $inc: { otpAttempts: 1 } },
      { returnDocument: 'after' }
    ).select('+otpHash');

    if (!attemptedBooking) {
      const latestBooking = await Booking.findById(id);
      if (latestBooking?.otpVerifiedAt) {
        return res.status(409).json({ message: 'This passenger has already been verified' });
      }
      if (latestBooking?.otpAttempts >= MAX_OTP_ATTEMPTS) {
        return res.status(429).json({ message: 'Maximum OTP attempts reached' });
      }
      return res.status(410).json({ message: 'OTP has expired' });
    }

    const expectedHash = Buffer.from(attemptedBooking.otpHash || '', 'hex');
    const submittedHash = Buffer.from(hashOtp(id, otp), 'hex');
    if (expectedHash.length !== submittedHash.length || !timingSafeEqual(expectedHash, submittedHash)) {
      if (attemptedBooking.otpAttempts >= MAX_OTP_ATTEMPTS) {
        return res.status(429).json({ message: 'Maximum OTP attempts reached' });
      }
      return res.status(400).json({ message: 'Incorrect OTP' });
    }

    const verifiedBooking = await Booking.findOneAndUpdate(
      { _id: id, status: 'accepted', otpVerifiedAt: null },
      {
        $set: {
          otpVerifiedAt: new Date(),
          otpHash: null,
          otpIv: null,
          otpCiphertext: null,
          otpAuthTag: null,
        },
      },
      { returnDocument: 'after' }
    );
    if (!verifiedBooking) {
      return res.status(409).json({ message: 'This passenger has already been verified' });
    }

    return res.status(200).json({
      success: true,
      message: 'Passenger verified successfully',
      booking: toPublicBooking(verifiedBooking),
    });
  } catch (error) {
    return res.status(500).json({ message: 'Could not verify trip OTP' });
  }
};
