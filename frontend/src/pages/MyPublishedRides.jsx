import { useEffect, useState } from 'react';
import API from '../services/api';
import OtpModal from '../components/OtpModal';
import { useSocket } from '../context/SocketContext';

const statusLabels = {
  scheduled: 'Scheduled',
  en_route: 'En Route',
  'en-route': 'En Route',
  completed: 'Completed',
  cancelled: 'Cancelled',
};

const statusTransitions = {
  scheduled: ['scheduled', 'en_route', 'cancelled'],
  en_route: ['en_route', 'completed', 'cancelled'],
  completed: ['completed'],
  cancelled: ['cancelled'],
};

const formatDate = (date) => {
  const parsedDate = new Date(date);
  return Number.isNaN(parsedDate.getTime())
    ? 'Not available'
    : parsedDate.toLocaleDateString('en-BD', { timeZone: 'Asia/Dhaka', day: '2-digit', month: 'short', year: 'numeric' });
};

const formatTime = (date) => {
  const parsedDate = new Date(date);
  return Number.isNaN(parsedDate.getTime())
    ? 'Not available'
    : parsedDate.toLocaleTimeString('en-BD', { timeZone: 'Asia/Dhaka', hour: '2-digit', minute: '2-digit', hour12: true });
};

const formatLocation = (location) => {
  if (typeof location === 'string') return location;
  return location?.name || 'Location unavailable';
};

const formatFare = (fare) => {
  const amount = Number(fare);
  return Number.isFinite(amount) ? amount.toFixed(2) : 'Not available';
};

const getRideBookings = async (rideId) => {
  const response = await API.get(`/bookings/ride/${rideId}`);
  return response.data.bookings || [];
};

const MyPublishedRides = ({ refreshKey = 0, onStatusChange }) => {
  const [rides, setRides] = useState([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [updatingRideId, setUpdatingRideId] = useState('');
  const [updateError, setUpdateError] = useState('');
  const [cancelingRideId, setCancelingRideId] = useState('');
  const [successMessage, setSuccessMessage] = useState('');
  const [bookingsByRide, setBookingsByRide] = useState({});
  const [bookingErrors, setBookingErrors] = useState({});
  const [loadingBookingRides, setLoadingBookingRides] = useState([]);
  const [bookingActionId, setBookingActionId] = useState('');
  const [otpBooking, setOtpBooking] = useState(null);
  const socketCtx = useSocket();
  const bookingsTick = socketCtx?.bookingsTick ?? 0;
  const ridesTick = socketCtx?.ridesTick ?? 0;

  useEffect(() => {
    let isActive = true;
    const fetchRides = async () => {
      if (rides.length === 0) setLoading(true);
      setError('');

      try {
        const response = await API.get('/rides/my');
        const publishedRides = response.data.rides || [];
        if (isActive) {
          setRides(publishedRides);
          setLoadingBookingRides(publishedRides.map((ride) => ride._id));
        }

        const results = await Promise.all(publishedRides.map(async (ride) => {
          try {
            return { rideId: ride._id, bookings: await getRideBookings(ride._id) };
          } catch (requestError) {
            return {
              rideId: ride._id,
              error: requestError.response?.data?.message || 'Could not load booking requests',
            };
          }
        }));
        if (isActive) {
          setBookingsByRide(Object.fromEntries(results.map((result) => [result.rideId, result.bookings || []])));
          setBookingErrors(Object.fromEntries(results.filter((result) => result.error).map((result) => [result.rideId, result.error])));
          setLoadingBookingRides([]);
        }
      } catch (requestError) {
        if (isActive) {
          setError(requestError.response?.data?.message || 'Could not load published rides');
        }
      } finally {
        if (isActive) setLoading(false);
      }
    };

    fetchRides();

    return () => {
      isActive = false;
    };
  }, [refreshKey, bookingsTick, ridesTick]);

  const refreshRideBookings = async (rideId) => {
    setLoadingBookingRides((current) => [...new Set([...current, rideId])]);
    setBookingErrors((current) => ({ ...current, [rideId]: '' }));
    try {
      const bookings = await getRideBookings(rideId);
      setBookingsByRide((current) => ({ ...current, [rideId]: bookings }));
    } catch (requestError) {
      setBookingErrors((current) => ({
        ...current,
        [rideId]: requestError.response?.data?.message || 'Could not refresh booking requests',
      }));
    } finally {
      setLoadingBookingRides((current) => current.filter((id) => id !== rideId));
    }
  };

  const handleBookingResponse = async (booking, status) => {
    setBookingActionId(booking._id);
    setUpdateError('');
    setSuccessMessage('');
    try {
      const response = await API.patch(`/bookings/${booking._id}/respond`, { status });
      setSuccessMessage(response.data.message);
      if (status === 'rejected') {
        setRides((currentRides) => currentRides.map((ride) => (
          String(ride._id) === String(booking.ride)
            ? { ...ride, availableSeats: ride.availableSeats + (booking.seats ?? 1) }
            : ride
        )));
      }
      await refreshRideBookings(booking.ride);
    } catch (requestError) {
      setUpdateError(requestError.response?.data?.message || 'Could not update booking');
    } finally {
      setBookingActionId('');
    }
  };

  const handleStatusChange = async (rideId, status) => {
    setUpdatingRideId(rideId);
    setUpdateError('');
    setSuccessMessage('');

    try {
      const response = await API.patch(`/rides/${rideId}/status`, { status });
      setRides((currentRides) => currentRides.map((ride) => (
        ride._id === rideId ? { ...ride, status: response.data.ride.status } : ride
      )));
      setSuccessMessage(response.data.message);
      onStatusChange?.();
    } catch (requestError) {
      setUpdateError(requestError.response?.data?.message || 'Could not update ride status');
    } finally {
      setUpdatingRideId('');
    }
  };

  const handleCancelRide = async (rideId) => {
    if (!window.confirm('Are you sure you want to cancel this ride?')) return;

    setCancelingRideId(rideId);
    setUpdateError('');
    setSuccessMessage('');

    try {
      const response = await API.patch(`/rides/${rideId}/status`, { status: 'cancelled' });
      setRides((currentRides) => currentRides.map((ride) => (
        ride._id === rideId ? { ...ride, status: response.data.ride.status } : ride
      )));
      setSuccessMessage('Ride cancelled successfully');
      onStatusChange?.();
    } catch (requestError) {
      setUpdateError(requestError.response?.data?.message || 'Could not cancel ride');
    } finally {
      setCancelingRideId('');
    }
  };

  const handleOtpVerified = (verifiedBooking) => {
    if (!verifiedBooking) return;
    setBookingsByRide((current) => ({
      ...current,
      [verifiedBooking.ride]: (current[verifiedBooking.ride] || []).map((booking) => (
        booking._id === verifiedBooking._id
          ? { ...booking, otpVerifiedAt: verifiedBooking.otpVerifiedAt }
          : booking
      )),
    }));
  };

  return (
    <section className="published_rides_card">
      <header className="published_rides_header">
        <div>
          <h2>My published rides</h2>
          <p>Active and past rides created from your driver account.</p>
        </div>
        {!loading && !error && <span className="ride_count">{rides.length} ride{rides.length === 1 ? '' : 's'}</span>}
      </header>

      {loading && <p className="ride_status_message">Loading your published rides...</p>}
      {error && <p className="ride_status_message error_text" role="alert">{error}</p>}
      {updateError && <p className="ride_status_message error_text" role="alert">{updateError}</p>}
      {successMessage && <p className="ride_status_message success_text" role="status">{successMessage}</p>}
      {!loading && !error && rides.length === 0 && (
        <p className="ride_status_message">You have not published any rides yet.</p>
      )}

      {!loading && !error && rides.length > 0 && (
        <div className="published_rides_list">
          {rides.map((ride) => {
            const currentStatus = ride.status === 'en-route' ? 'en_route' : ride.status || 'scheduled';
            const status = statusLabels[currentStatus] || 'Scheduled';
            const statusClass = currentStatus;
            const availableTransitions = statusTransitions[currentStatus] || ['scheduled'];
            const rideBookings = bookingsByRide[ride._id] || [];
            const acceptedBookings = rideBookings.filter((booking) => booking.status === 'accepted');
            const canStartRide = acceptedBookings.length > 0
              && acceptedBookings.every((booking) => Boolean(booking.otpVerifiedAt));

            return (
              <article className="published_ride_item" key={ride._id}>
                <div className="published_ride_route">
                  <div>
                    <span className="ride_detail_label">Origin</span>
                    <strong>{formatLocation(ride.origin)}</strong>
                  </div>
                  <span className="route_arrow" aria-hidden="true">→</span>
                  <div>
                    <span className="ride_detail_label">Destination</span>
                    <strong>{formatLocation(ride.destination)}</strong>
                  </div>
                  <span className={`ride_status_badge ride_status_${statusClass}`}>{status}</span>
                </div>

                <dl className="published_ride_details">
                  <div><dt>Departure date</dt><dd>{formatDate(ride.departureDate ?? ride.departureTime)}</dd></div>
                  <div><dt>Departure time</dt><dd>{formatTime(ride.departureTime)}</dd></div>
                  <div><dt>Available seats</dt><dd>{ride.availableSeats}</dd></div>
                  <div><dt>Total seats</dt><dd>{ride.totalSeats ?? ride.availableSeats}</dd></div>
                  <div><dt>Split fare</dt><dd>{formatFare(ride.splitFare ?? ride.farePerSeat)}</dd></div>
                </dl>
                <div className="ride_status_controls">
                  <label className="ride_status_control_label" htmlFor={`ride-status-${ride._id}`}>
                    Update status
                  </label>
                  <select
                    id={`ride-status-${ride._id}`}
                    className="form_input ride_status_select"
                    value={currentStatus}
                    onChange={(event) => handleStatusChange(ride._id, event.target.value)}
                    disabled={updatingRideId === ride._id || availableTransitions.length === 1}
                  >
                    {availableTransitions.map((nextStatus) => (
                      <option key={nextStatus} value={nextStatus} disabled={nextStatus === 'en_route' && !canStartRide}>
                        {statusLabels[nextStatus]}
                      </option>
                    ))}
                  </select>
                  {updatingRideId === ride._id && <span className="ride_update_loading">Updating...</span>}
                  {!['completed', 'cancelled'].includes(currentStatus) && (
                    <button
                      type="button"
                      className="cancel_ride_button"
                      onClick={() => handleCancelRide(ride._id)}
                      disabled={cancelingRideId === ride._id || updatingRideId === ride._id}
                    >
                      {cancelingRideId === ride._id ? 'Cancelling...' : 'Cancel ride'}
                    </button>
                  )}
                </div>
                {currentStatus === 'scheduled' && !canStartRide && (
                  <p className="ride_start_hint">
                    Accept a passenger booking and verify every accepted passenger before starting this ride.
                  </p>
                )}

                <section className="ride_booking_section" aria-label={`Bookings for ride from ${formatLocation(ride.origin)} to ${formatLocation(ride.destination)}`}>
                  <h3>Passenger booking requests</h3>
                  {loadingBookingRides.includes(ride._id) && <p className="ride_booking_message">Loading bookings...</p>}
                  {bookingErrors[ride._id] && <p className="ride_booking_message error_text" role="alert">{bookingErrors[ride._id]}</p>}
                  {!loadingBookingRides.includes(ride._id) && !bookingErrors[ride._id] && rideBookings.length === 0 && (
                    <p className="ride_booking_message">No booking requests yet.</p>
                  )}
                  {rideBookings.map((booking) => (
                    <article className="ride_booking_item" key={booking._id}>
                      <div className="ride_booking_identity">
                        <strong>{booking.passenger?.name || 'Passenger'}</strong>
                        <span>{booking.passenger?.studentId || booking.passenger?.email}</span>
                        {booking.passenger?.phone && <span>{booking.passenger.phone}</span>}
                      </div>
                      <span className={`ride_booking_status ride_booking_status--${booking.status}`}>
                        {booking.status}
                      </span>
                      {booking.status === 'pending' && (
                        <div className="ride_booking_actions">
                          <button
                            type="button"
                            className="ride_booking_accept"
                            onClick={() => handleBookingResponse(booking, 'accepted')}
                            disabled={bookingActionId === booking._id}
                          >
                            {bookingActionId === booking._id ? 'Updating...' : 'Accept'}
                          </button>
                          <button
                            type="button"
                            className="ride_booking_reject"
                            onClick={() => handleBookingResponse(booking, 'rejected')}
                            disabled={bookingActionId === booking._id}
                          >
                            Reject
                          </button>
                        </div>
                      )}
                      {booking.status === 'accepted' && (
                        booking.otpVerifiedAt ? (
                          <span className="passenger_verified" role="status">Passenger verified</span>
                        ) : (
                          <button
                            type="button"
                            className="ride_booking_verify"
                            onClick={() => setOtpBooking(booking)}
                          >
                            Verify OTP
                          </button>
                        )
                      )}
                    </article>
                  ))}
                </section>
              </article>
            );
          })}
        </div>
      )}
      {otpBooking && (
        <OtpModal
          bookingId={otpBooking._id}
          onClose={() => setOtpBooking(null)}
          onVerified={handleOtpVerified}
        />
      )}
    </section>
  );
};

export default MyPublishedRides;
