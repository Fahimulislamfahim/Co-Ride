import express from 'express';
import {
  getDriverBookingRequests,
  getPassengerBookings,
  requestSeatBooking,
  respondToBookingRequest,
} from '../controllers/bookingController.js';
import { authorizeRoles, verifyToken } from '../middleware/authMiddleware.js';

const router = express.Router();

router.post('/', verifyToken, authorizeRoles('passenger'), requestSeatBooking);
router.get('/my', verifyToken, authorizeRoles('passenger'), getPassengerBookings);
router.get('/requests', verifyToken, authorizeRoles('driver'), getDriverBookingRequests);
router.patch('/:bookingId/respond', verifyToken, authorizeRoles('driver'), respondToBookingRequest);

export default router;
