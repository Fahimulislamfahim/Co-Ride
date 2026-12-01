import express from 'express';
import { createTripReview, getUserReviews } from '../controllers/reviewController.js';
import { authorizeRoles, verifyToken } from '../middleware/authMiddleware.js';

const router = express.Router();

router.post('/', verifyToken, authorizeRoles('passenger', 'driver'), createTripReview);
router.get('/user/:userId', verifyToken, getUserReviews);

export default router;
