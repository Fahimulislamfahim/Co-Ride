import test from 'node:test';
import assert from 'node:assert/strict';
import { bookingState } from '../controllers/bookingController.js';
import { averageRating, reviewTarget } from '../controllers/reviewController.js';

test('booking history state follows the booking and the ride', () => {
  assert.equal(bookingState('pending', 'scheduled'), 'pending');
  assert.equal(bookingState('accepted', 'en_route'), 'active');
  assert.equal(bookingState('accepted', 'completed'), 'completed');
  assert.equal(bookingState('pending', 'completed'), 'cancelled');
  assert.equal(bookingState('accepted', 'cancelled'), 'cancelled');
  assert.equal(bookingState('rejected', 'completed'), 'rejected');
});

test('only the two people on a completed, accepted trip can review each other', () => {
  const booking = { status: 'accepted', passenger: 'p', ride: { status: 'completed', driver: 'd' } };
  assert.equal(reviewTarget(booking, 'p'), 'd');
  assert.equal(reviewTarget(booking, 'd'), 'p');
  assert.equal(reviewTarget(booking, 'stranger'), null);
  assert.equal(reviewTarget({ ...booking, status: 'pending' }, 'p'), null);
  assert.equal(reviewTarget({ ...booking, ride: { status: 'scheduled', driver: 'd' } }, 'p'), null);
});

test('average rating is rounded to one decimal and is 0 without reviews', () => {
  assert.equal(averageRating([]), 0);
  assert.equal(averageRating([{ rating: 5 }, { rating: 4 }, { rating: 4 }]), 4.3);
});
