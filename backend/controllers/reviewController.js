import mongoose from 'mongoose';
import Booking from '../models/Booking.js';
import Review from '../models/Review.js';
import User from '../models/User.js';

export const averageRating = (reviews) => {
  if (!reviews.length) return 0;
  const total = reviews.reduce((sum, review) => sum + review.rating, 0);
  return Math.round((total / reviews.length) * 10) / 10;
};

// Who this user may review for a booking (with its ride loaded), or null.
export const reviewTarget = ({ status, passenger, ride }, userId) => {
  if (status !== 'accepted' || ride?.status !== 'completed') return null;
  if (String(userId) === String(passenger)) return ride.driver;
  if (String(userId) === String(ride.driver)) return passenger;
  return null;
};

export const createTripReview = async (req, res) => {
  const { bookingId, rating, comment } = req.body ?? {};

  if (!mongoose.Types.ObjectId.isValid(bookingId)) {
    return res.status(400).json({ message: 'Invalid booking ID' });
  }
  if (!Number.isInteger(rating) || rating < 1 || rating > 5) {
    return res.status(400).json({ message: 'Rating must be a whole number from 1 to 5' });
  }
  const text = typeof comment === 'string' ? comment.trim() : '';
  if (!text || text.length > 500) {
    return res.status(400).json({ message: 'Write a review of 500 characters or fewer' });
  }

  try {
    const booking = await Booking.findById(bookingId).populate('ride');
    const reviewee = booking && reviewTarget(booking, req.user._id);
    if (!reviewee) {
      return res.status(403).json({ message: 'You can only review someone after a completed trip together' });
    }

    let review;
    // In one transaction, simultaneous reviews of a person retry instead of saving a stale average.
    await mongoose.connection.transaction(async (session) => {
      [review] = await Review.create(
        [{ ride: booking.ride._id, reviewer: req.user._id, reviewee, rating, comment: text }],
        { session }
      );
      const received = await Review.find({ reviewee }).select('rating').session(session).lean();
      await User.updateOne({ _id: reviewee }, { averageRating: averageRating(received) }, { session });
    });

    return res.status(201).json({ success: true, message: 'Review submitted', review });
  } catch (error) {
    if (error.code === 11000) {
      return res.status(409).json({ message: 'You have already reviewed this person for this trip' });
    }
    console.error('Create review error:', error.message);
    return res.status(500).json({ message: 'Could not submit your review' });
  }
};

export const getUserReviews = async (req, res) => {
  const { userId } = req.params;
  if (!mongoose.Types.ObjectId.isValid(userId)) {
    return res.status(400).json({ message: 'Invalid user ID' });
  }

  try {
    if (!await User.exists({ _id: userId })) {
      return res.status(404).json({ message: 'User not found' });
    }
    const reviews = await Review.find({ reviewee: userId })
      .sort({ createdAt: -1 })
      .populate('reviewer', 'name')
      .lean();

    return res.status(200).json({
      success: true,
      count: reviews.length,
      averageRating: averageRating(reviews),
      reviews,
    });
  } catch (error) {
    console.error('Get reviews error:', error.message);
    return res.status(500).json({ message: 'Could not load reviews' });
  }
};
