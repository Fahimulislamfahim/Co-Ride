import express from 'express';
import {
  getDriverBookingRequests,
  getPassengerBookings,
  getRideBookings,
  requestSeatBooking,
  respondToBookingRequest,
  verifyTripOtp,
} from '../controllers/bookingController.js';
import { authorizeRoles, verifyToken } from '../middleware/authMiddleware.js';

const router = express.Router();

router.post('/', verifyToken, authorizeRoles('passenger'), requestSeatBooking);
router.get('/my', verifyToken, authorizeRoles('passenger'), getPassengerBookings);
router.get('/requests', verifyToken, authorizeRoles('driver'), getDriverBookingRequests);
router.get('/ride/:rideId', verifyToken, authorizeRoles('driver'), getRideBookings);
router.patch('/:bookingId/respond', verifyToken, authorizeRoles('driver'), respondToBookingRequest);
router.post('/:id/verify-otp', verifyToken, authorizeRoles('driver'), verifyTripOtp);

export default router;
