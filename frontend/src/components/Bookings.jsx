import { useEffect, useState } from 'react';
import API from '../services/api';
import { formatDeparture } from '../utils/rideFilters';
import { useSocket } from '../context/SocketContext';

const STATES = {
  pending: 'Pending',
  active: 'Active',
  completed: 'Completed',
  rejected: 'Rejected',
  cancelled: 'Cancelled',
};

function ReviewForm({ booking, onDone }) {
  const [rating, setRating] = useState('');
  const [comment, setComment] = useState('');
  const [sending, setSending] = useState(false);
  const [error, setError] = useState('');

  const submit = async (event) => {
    event.preventDefault();
    setSending(true);
    setError('');
    try {
      const res = await API.post('/reviews', { bookingId: booking._id, rating: Number(rating), comment });
      onDone(res.data.message);
    } catch (err) {
      setError(err.response?.data?.message || 'Could not submit your review');
      setSending(false);
    }
  };

  return (
    <form className="review_form" onSubmit={submit}>
      <label className="form_label" htmlFor={`rating-${booking._id}`}>Rate {booking.person.name}</label>
      <select
        id={`rating-${booking._id}`}
        className="form_input"
        value={rating}
        onChange={(event) => setRating(event.target.value)}
        required
      >
        <option value="" disabled>Select a rating</option>
        {[5, 4, 3, 2, 1].map((n) => <option key={n} value={n}>{n} {n === 1 ? 'star' : 'stars'}</option>)}
      </select>
      <label className="form_label" htmlFor={`comment-${booking._id}`}>Your review</label>
      <textarea
        id={`comment-${booking._id}`}
        className="form_input"
        rows={3}
        maxLength={500}
        value={comment}
        onChange={(event) => setComment(event.target.value)}
        required
      />
      {error && <p className="ride_status_message error_text" role="alert">{error}</p>}
      <button type="submit" className="save_profile_button" disabled={sending}>
        {sending ? 'Submitting...' : 'Submit review'}
      </button>
    </form>
  );
}

// mode "passenger": my booking history. mode "driver": requests on my rides.
function Bookings({ mode, refreshKey = 0, onChange }) {
  const url = mode === 'driver' ? '/bookings/requests' : '/bookings/my';
  const [bookings, setBookings] = useState(null);
  const [loadError, setLoadError] = useState('');
  const [feedback, setFeedback] = useState(null);
  const [busyId, setBusyId] = useState('');
  const [reload, setReload] = useState(0);
  const socketCtx = useSocket();
  const bookingsTick = socketCtx?.bookingsTick ?? 0;

  useEffect(() => {
    let active = true;
    API.get(url)
      .then((res) => {
        if (!active) return;
        setBookings(res.data.bookings);
        setLoadError('');
      })
      .catch((err) => {
        if (active) setLoadError(err.response?.data?.message || 'Could not load bookings');
      });
    return () => { active = false; };
  }, [url, refreshKey, reload, bookingsTick]);

  const respond = async (bookingId, status) => {
    setBusyId(bookingId);
    setFeedback(null);
    try {
      const res = await API.patch(`/bookings/${bookingId}/respond`, { status });
      setFeedback({ type: 'success', text: res.data.message });
      setReload((n) => n + 1);
      onChange?.();
    } catch (err) {
      setFeedback({ type: 'error', text: err.response?.data?.message || 'Could not respond to this request' });
    } finally {
      setBusyId('');
      setReload((n) => n + 1);
    }
  };

  const reviewDone = (text) => {
    setFeedback({ type: 'success', text });
    setReload((n) => n + 1);
  };

  const renderBooking = (booking) => {
    const { day, time } = formatDeparture(booking.ride.departureTime);
    return (
      <article className="published_ride_item" key={booking._id}>
        <div className="booking_top">
          <strong>{booking.ride.origin?.name} → {booking.ride.destination?.name}</strong>
          <span className={`ride_status_badge booking_${booking.state}`}>{STATES[booking.state]}</span>
        </div>
        <p className="booking_meta">
          {mode === 'driver' ? 'Passenger' : 'Driver'}: {booking.person.name}
          {' · '}{day} {time}
          {' · '}{booking.seats} seat{booking.seats === 1 ? '' : 's'}
          {' · '}৳{booking.ride.farePerSeat} per seat
        </p>

        {mode === 'driver' && booking.state === 'pending' && (
          <div className="booking_actions">
            <button type="button" className="save_profile_button" disabled={busyId === booking._id} onClick={() => respond(booking._id, 'accepted')}>
              Accept
            </button>
            <button type="button" className="cancel_ride_button" disabled={busyId === booking._id} onClick={() => respond(booking._id, 'rejected')}>
              Reject
            </button>
          </div>
        )}

        {mode === 'passenger' && booking.state === 'active' && (
          <div className="passenger_otp_box" role="status">
            {booking.otpVerifiedAt ? (
              <span className="otp_verified_badge">Boarding verified</span>
            ) : booking.otp ? (
              <>
                <span className="passenger_otp_label">Your boarding OTP</span>
                <strong className="passenger_otp_code">{booking.otp}</strong>
              </>
            ) : (
              <span className="passenger_otp_label">OTP expired or unavailable</span>
            )}
          </div>
        )}

        {booking.state === 'completed' && (booking.reviewed
          ? <p className="booking_meta">You reviewed {booking.person.name}.</p>
          : <ReviewForm booking={booking} onDone={reviewDone} />)}
      </article>
    );
  };

  return (
    <section className="published_rides_card">
      <header className="published_rides_header">
        <div>
          <h2>{mode === 'driver' ? 'Booking requests' : 'My bookings'}</h2>
          <p>{mode === 'driver' ? 'Accept or reject seat requests on your rides.' : 'Your seat requests and past trips.'}</p>
        </div>
        <button type="button" className="back_button" onClick={() => setReload((n) => n + 1)}>Refresh</button>
      </header>

      {feedback && (
        <p className={`ride_status_message ${feedback.type}_text`} role={feedback.type === 'error' ? 'alert' : 'status'}>
          {feedback.text}
        </p>
      )}
      {loadError && <p className="ride_status_message error_text" role="alert">{loadError}</p>}
      {!loadError && bookings === null && <p className="ride_status_message">Loading...</p>}
      {!loadError && bookings?.length === 0 && (
        <p className="ride_status_message">
          {mode === 'driver' ? 'No booking requests yet.' : 'No bookings yet. Request a seat from Find a Ride.'}
        </p>
      )}

      {!loadError && Object.entries(STATES).map(([state, label]) => {
        const group = (bookings || []).filter((booking) => booking.state === state);
        return group.length > 0 && (
          <div className="published_rides_list" key={state}>
            <h3 className="booking_group_title">{label} ({group.length})</h3>
            {group.map(renderBooking)}
          </div>
        );
      })}
    </section>
  );
}

export default Bookings;
