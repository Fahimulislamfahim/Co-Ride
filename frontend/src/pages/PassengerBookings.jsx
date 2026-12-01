import { useCallback, useEffect, useState } from 'react';
import API from '../services/api';

const formatDate = (date) => {
  const parsedDate = new Date(date);
  return Number.isNaN(parsedDate.getTime()) ? 'Not available' : parsedDate.toLocaleString();
};

const PassengerBookings = () => {
  const [rides, setRides] = useState([]);
  const [bookings, setBookings] = useState([]);
  const [loading, setLoading] = useState(true);
  const [refreshingBookings, setRefreshingBookings] = useState(false);
  const [error, setError] = useState('');
  const [bookingError, setBookingError] = useState('');
  const [message, setMessage] = useState('');
  const [requestingRideId, setRequestingRideId] = useState('');

  const refreshBookings = useCallback(async () => {
    setRefreshingBookings(true);
    setBookingError('');
    try {
      const response = await API.get('/bookings/my');
      setBookings(response.data.bookings || []);
    } catch (requestError) {
      setBookingError(requestError.response?.data?.message || 'Could not load your bookings');
    } finally {
      setRefreshingBookings(false);
    }
  }, []);

  useEffect(() => {
    let active = true;
    const load = async () => {
      setLoading(true);
      setError('');
      try {
        const [ridesResponse, bookingsResponse] = await Promise.all([
          API.get('/rides/available'),
          API.get('/bookings/my'),
        ]);
        if (active) {
          setRides(ridesResponse.data.rides || []);
          setBookings(bookingsResponse.data.bookings || []);
        }
      } catch (requestError) {
        if (active) setError(requestError.response?.data?.message || 'Could not load rides and bookings');
      } finally {
        if (active) setLoading(false);
      }
    };

    load();
    const intervalId = window.setInterval(() => {
      API.get('/bookings/my')
        .then((response) => {
          if (active) setBookings(response.data.bookings || []);
        })
        .catch((requestError) => {
          if (active) {
            setBookingError(requestError.response?.data?.message || 'Could not refresh your bookings');
          }
        });
    }, 30000);

    return () => {
      active = false;
      window.clearInterval(intervalId);
    };
  }, []);

  const handleBookingRequest = async (rideId) => {
    setRequestingRideId(rideId);
    setBookingError('');
    setMessage('');
    try {
      const response = await API.post('/bookings', { rideId });
      setMessage(response.data.message || 'Booking request sent');
      await refreshBookings();
    } catch (requestError) {
      setBookingError(requestError.response?.data?.message || 'Could not request this ride');
    } finally {
      setRequestingRideId('');
    }
  };

  const activeRideIds = new Set(
    bookings
      .filter((booking) => ['pending', 'accepted'].includes(booking.status))
      .map((booking) => booking.ride?._id || booking.ride)
  );

  return (
    <section className="passenger_bookings_card">
      <header className="published_rides_header">
        <div>
          <h2>Find a ride</h2>
          <p>Request a seat and check your booking status and boarding OTP here.</p>
        </div>
      </header>

      {loading && <p className="ride_status_message">Loading rides...</p>}
      {error && <p className="ride_status_message error_text" role="alert">{error}</p>}
      {bookingError && <p className="ride_status_message error_text" role="alert">{bookingError}</p>}
      {message && <p className="ride_status_message success_text" role="status">{message}</p>}
      {!loading && !error && rides.length === 0 && (
        <p className="ride_status_message">There are no upcoming rides with available seats.</p>
      )}
      {!loading && !error && rides.length > 0 && (
        <div className="passenger_ride_list">
          {rides.map((ride) => {
            const alreadyRequested = activeRideIds.has(ride._id);
            return (
              <article className="passenger_ride_item" key={ride._id}>
                <div>
                  <strong>{ride.origin} <span aria-hidden="true">→</span> {ride.destination}</strong>
                  <p>{formatDate(ride.departureDate)} · {ride.availableSeats} seat(s) available</p>
                  <p>Driver: {ride.driver?.name || 'Driver'}{ride.driver?.phone ? ` · ${ride.driver.phone}` : ''}</p>
                </div>
                <button
                  type="button"
                  className="ride_booking_accept"
                  onClick={() => handleBookingRequest(ride._id)}
                  disabled={alreadyRequested || requestingRideId === ride._id}
                >
                  {requestingRideId === ride._id ? 'Requesting...' : alreadyRequested ? 'Requested' : 'Request a seat'}
                </button>
              </article>
            );
          })}
        </div>
      )}

      <div className="passenger_my_bookings_header">
        <h3>My bookings</h3>
        <button type="button" className="otp_modal_cancel" onClick={refreshBookings} disabled={refreshingBookings}>
          {refreshingBookings ? 'Refreshing...' : 'Refresh'}
        </button>
      </div>
      {bookings.length === 0 && !loading && <p className="ride_booking_message">You have no booking requests yet.</p>}
      <div className="passenger_booking_list">
        {bookings.map((booking) => (
          <article className="passenger_booking_item" key={booking._id}>
            <div>
              <strong>{booking.ride?.origin || 'Ride'} <span aria-hidden="true">→</span> {booking.ride?.destination || ''}</strong>
              <p>{booking.ride?.departureDate ? formatDate(booking.ride.departureDate) : ''}</p>
              <p>Driver: {booking.ride?.driver?.name || 'Driver'}</p>
            </div>
            <span className={`ride_booking_status ride_booking_status--${booking.status}`}>{booking.status}</span>
            {booking.status === 'accepted' && booking.otp && (
              <div className="passenger_otp">
                <span>Boarding OTP</span>
                <strong aria-label="Your 4-digit boarding OTP">{booking.otp}</strong>
                <small>Expires at {formatDate(booking.otpExpiresAt)}. Share it with your driver when boarding.</small>
              </div>
            )}
            {booking.status === 'accepted' && booking.otpVerifiedAt && (
              <span className="passenger_verified" role="status">Verified with driver</span>
            )}
            {booking.status === 'accepted' && !booking.otp && !booking.otpVerifiedAt && (
              <span className="ride_booking_message">OTP unavailable or expired. Contact your driver.</span>
            )}
          </article>
        ))}
      </div>
    </section>
  );
};

export default PassengerBookings;
