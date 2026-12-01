import express from 'express';
import {
  createBooking,
  getMyBookings,
  getRideBookings,
  respondToBooking,
  verifyTripOtp,
} from '../controllers/bookingController.js';
import { authorizeRoles, verifyToken } from '../middleware/authMiddleware.js';

const router = express.Router();

router.post('/', verifyToken, authorizeRoles('passenger'), createBooking);
router.get('/my', verifyToken, authorizeRoles('passenger'), getMyBookings);
router.get('/ride/:rideId', verifyToken, authorizeRoles('driver'), getRideBookings);
router.patch('/:id/respond', verifyToken, authorizeRoles('driver'), respondToBooking);
router.post('/:id/verify-otp', verifyToken, authorizeRoles('driver'), verifyTripOtp);

export default router;
