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
import Ride from '../models/Ride.js';

const OTP_LIFETIME_MS = 5 * 60 * 1000;
const MAX_OTP_ATTEMPTS = 5;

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
  status: booking.status,
  otpExpiresAt: booking.otpExpiresAt,
  otpVerifiedAt: booking.otpVerifiedAt,
  createdAt: booking.createdAt,
});

export const createBooking = async (req, res) => {
  const { rideId } = req.body;
  if (!isValidObjectId(rideId)) {
    return res.status(400).json({ message: 'Invalid ride ID' });
  }

  try {
    const ride = await Ride.findById(rideId);
    if (
      !ride
      || ride.status !== 'scheduled'
      || ride.availableSeats < 1
      || ride.departureDate <= new Date()
    ) {
      return res.status(404).json({ message: 'Ride is unavailable for booking' });
    }
    if (ride.driver.equals(req.user._id)) {
      return res.status(400).json({ message: 'You cannot book your own ride' });
    }

    const existingBooking = await Booking.findOne({
      ride: ride._id,
      passenger: req.user._id,
      status: { $in: ['pending', 'accepted'] },
    });
    if (existingBooking) {
      return res.status(409).json({ message: 'You already have an active booking for this ride' });
    }

    const booking = await Booking.create({
      ride: ride._id,
      passenger: req.user._id,
    });
    return res.status(201).json({
      success: true,
      message: 'Booking request sent',
      booking: toPublicBooking(booking),
    });
  } catch (error) {
    return res.status(500).json({ message: 'Could not create booking request' });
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

export const getMyBookings = async (req, res) => {
  try {
    const bookings = await Booking.find({ passenger: req.user._id })
      .select('+otpIv +otpCiphertext +otpAuthTag')
      .populate({
        path: 'ride',
        populate: { path: 'driver', select: 'name phone vehicle' },
      })
      .sort({ createdAt: -1 })
      .lean();

    const passengerBookings = bookings.map((booking) => {
      const result = toPublicBooking(booking);
      result.ride = booking.ride;
      if (
        booking.status === 'accepted'
        && !booking.otpVerifiedAt
        && booking.otpExpiresAt > new Date()
        && booking.otpIv
        && booking.otpCiphertext
        && booking.otpAuthTag
      ) {
        result.otp = decryptOtp(booking);
      }
      return result;
    });

    return res.status(200).json({ success: true, bookings: passengerBookings });
  } catch (error) {
    return res.status(500).json({ message: 'Could not fetch your bookings' });
  }
};

export const respondToBooking = async (req, res) => {
  const { id } = req.params;
  const { status } = req.body;
  if (!isValidObjectId(id)) return res.status(400).json({ message: 'Invalid booking ID' });
  if (!['accepted', 'rejected'].includes(status)) {
    return res.status(400).json({ message: 'Status must be accepted or rejected' });
  }

  try {
    const booking = await Booking.findById(id).populate('ride');
    if (!booking || !booking.ride || !booking.ride.driver.equals(req.user._id)) {
      return res.status(404).json({ message: 'Booking not found' });
    }
    if (booking.status !== 'pending') {
      return res.status(409).json({ message: 'Only pending bookings can be responded to' });
    }

    if (status === 'rejected') {
      const rejectedBooking = await Booking.findOneAndUpdate(
        { _id: booking._id, status: 'pending' },
        { $set: { status: 'rejected' } },
        { new: true }
      );
      if (!rejectedBooking) {
        return res.status(409).json({ message: 'Booking has already been updated' });
      }
      return res.status(200).json({
        success: true,
        message: 'Booking rejected',
        booking: toPublicBooking(rejectedBooking),
      });
    }

    const ride = await Ride.findOneAndUpdate(
      { _id: booking.ride._id, status: 'scheduled', availableSeats: { $gt: 0 } },
      { $inc: { availableSeats: -1 } },
      { new: true }
    );
    if (!ride) return res.status(409).json({ message: 'No seats are available for this ride' });

    let acceptedBooking;
    try {
      const otpData = generateTripOTP(booking._id.toString());
      acceptedBooking = await Booking.findOneAndUpdate(
        { _id: booking._id, status: 'pending' },
        { $set: { status: 'accepted', ...otpData } },
        { new: true }
      );
    } catch (error) {
      await Ride.updateOne({ _id: ride._id }, { $inc: { availableSeats: 1 } });
      throw error;
    }

    if (!acceptedBooking) {
      await Ride.updateOne({ _id: ride._id }, { $inc: { availableSeats: 1 } });
      return res.status(409).json({ message: 'Booking has already been updated' });
    }

    return res.status(200).json({
      success: true,
      message: 'Booking accepted. The passenger can view their OTP in My Bookings.',
      booking: toPublicBooking(acceptedBooking),
    });
  } catch (error) {
    return res.status(500).json({ message: 'Could not update booking' });
  }
};

export const verifyTripOtp = async (req, res) => {
  const { id } = req.params;
  const { otp } = req.body;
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
      { new: true }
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
      { new: true }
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
