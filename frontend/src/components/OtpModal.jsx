import { useRef, useState } from 'react';
import API from '../services/api';

const OtpModal = ({ bookingId, onClose, onVerified }) => {
  const [otp, setOtp] = useState('');
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState('');
  const [success, setSuccess] = useState('');
  const submitting = useRef(false);

  const handleSubmit = async (event) => {
    event.preventDefault();
    if (submitting.current || otp.length !== 4) return;

    submitting.current = true;
    setLoading(true);
    setError('');
    setSuccess('');

    try {
      const response = await API.post(`/bookings/${bookingId}/verify-otp`, { otp });
      setSuccess(response.data.message || 'Passenger verified successfully');
      onVerified?.(response.data.booking);
    } catch (requestError) {
      setError(requestError.response?.data?.message || 'Could not verify OTP');
    } finally {
      submitting.current = false;
      setLoading(false);
    }
  };

  return (
    <div className="otp_modal_backdrop" onMouseDown={(event) => {
      if (event.target === event.currentTarget && !loading) onClose();
    }}>
      <section
        className="otp_modal"
        role="dialog"
        aria-modal="true"
        aria-labelledby="otp_modal_title"
      >
        <header className="otp_modal_header">
          <div>
            <h2 id="otp_modal_title">Verify passenger OTP</h2>
            <p>Ask the passenger for their 4-digit boarding code.</p>
          </div>
          <button type="button" className="otp_modal_close" onClick={onClose} disabled={loading} aria-label="Close OTP verification">
            ×
          </button>
        </header>

        {error && <p id="otp_modal_error" className="otp_modal_message otp_modal_error" role="alert">{error}</p>}
        {success && <p className="otp_modal_message otp_modal_success" role="status">{success}</p>}

        <form className="otp_modal_form" onSubmit={handleSubmit}>
          <label className="form_label" htmlFor="passenger-otp">4-digit OTP</label>
          <input
            id="passenger-otp"
            className="form_input otp_modal_input"
            type="text"
            inputMode="numeric"
            autoComplete="one-time-code"
            pattern="[0-9]{4}"
            maxLength={4}
            value={otp}
            onChange={(event) => setOtp(event.target.value.replace(/\D/g, '').slice(0, 4))}
            placeholder="0000"
            aria-describedby={error ? 'otp_modal_error' : undefined}
            disabled={loading || Boolean(success)}
            required
          />
          <div className="otp_modal_actions">
            <button type="button" className="otp_modal_cancel" onClick={onClose} disabled={loading}>
              Close
            </button>
            <button type="submit" className="auth_submit" disabled={loading || otp.length !== 4 || Boolean(success)}>
              {loading ? 'Verifying...' : success ? 'Verified' : 'Verify OTP'}
            </button>
          </div>
        </form>
      </section>
    </div>
  );
};

export default OtpModal;
