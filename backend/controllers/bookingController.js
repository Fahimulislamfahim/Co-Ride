import mongoose from 'mongoose';
import Booking from '../models/Booking.js';
import Review from '../models/Review.js';
import Ride from '../models/Ride.js';

const fail = (status, message) => Object.assign(new Error(message), { status });

const sendError = (res, error, fallback) => {
  if (error.status) return res.status(error.status).json({ message: error.message });
  console.error(fallback, error.message);
  return res.status(500).json({ message: fallback });
};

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

  if (!mongoose.Types.ObjectId.isValid(rideId)) {
    return res.status(400).json({ message: 'Invalid ride ID' });
  }
  if (!Number.isInteger(seats) || seats < 1 || seats > 8) {
    return res.status(400).json({ message: 'Seats must be a whole number between 1 and 8' });
  }

  try {
    let booking;
    let availableSeats;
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
      availableSeats = ride.availableSeats;
    });

    return res.status(201).json({
      success: true,
      message: `Request sent for ${seats} seat${seats === 1 ? '' : 's'}. Waiting for the driver.`,
      booking,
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

  if (!mongoose.Types.ObjectId.isValid(bookingId)) {
    return res.status(400).json({ message: 'Invalid booking ID' });
  }
  if (!['accepted', 'rejected'].includes(status)) {
    return res.status(400).json({ message: 'Status must be accepted or rejected' });
  }

  try {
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
      await booking.save({ session });
      if (status === 'rejected') {
        await Ride.updateOne({ _id: ride._id }, { $inc: { availableSeats: booking.seats } }, { session });
      }
    });

    return res.status(200).json({ success: true, message: `Booking request ${status}` });
  } catch (error) {
    return sendError(res, error, 'Could not respond to this request');
  }
};

const listBookings = async (userId, filter) => {
  const found = await Booking.find(filter)
    .sort({ createdAt: -1 })
    .populate('passenger', 'name')
    .populate({
      path: 'ride',
      select: 'driver origin destination departureTime farePerSeat status',
      populate: { path: 'driver', select: 'name' },
    })
    .lean();
  const bookings = found.filter((booking) => booking.ride?.driver && booking.passenger);

  const reviews = await Review.find({
    reviewer: userId,
    ride: { $in: bookings.map((booking) => booking.ride._id) },
  }).lean();
  const reviewed = new Set(reviews.map((review) => `${review.ride}:${review.reviewee}`));

  return bookings.map(({ _id, seats, status, ride, passenger }) => {
    const person = String(ride.driver._id) === String(userId) ? passenger : ride.driver;
    return {
      _id,
      seats,
      state: bookingState(status, ride.status),
      ride,
      person,
      reviewed: reviewed.has(`${ride._id}:${person._id}`),
    };
  });
};

export const getPassengerBookings = async (req, res) => {
  try {
    const bookings = await listBookings(req.user._id, { passenger: req.user._id });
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
