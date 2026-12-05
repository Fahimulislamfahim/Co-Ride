import { useEffect, useState } from 'react';
import {
  AlertTriangle,
  CheckCircle2,
  MapPin,
  Phone,
  Send,
  ShieldAlert,
  X,
} from 'lucide-react';
import API from '../services/api';

export default function EmergencyAlertModal({ user, onClose, onOpenProfile }) {
  const [contact, setContact] = useState(user?.emergencyContact || { name: '', phone: '' });
  const [coords, setCoords] = useState(null);
  const [gpsStatus, setGpsStatus] = useState('locating'); // 'locating' | 'ready' | 'unavailable'
  const [gpsError, setGpsError] = useState('');
  const [customMessage, setCustomMessage] = useState('');
  const [messageEdited, setMessageEdited] = useState(false);
  const [confirmed, setConfirmed] = useState(false);

  // Load latest emergency contact from profile
  useEffect(() => {
    let active = true;
    API.get('/profile')
      .then((res) => {
        if (active && res.data?.emergencyContact) {
          setContact(res.data.emergencyContact);
        }
      })
      .catch(() => {});
    return () => {
      active = false;
    };
  }, []);

  // Real-time GPS tracking via browser Geolocation API
  useEffect(() => {
    if (!navigator.geolocation) {
      setGpsStatus('unavailable');
      setGpsError('GPS is not supported on this browser.');
      return undefined;
    }

    const onSuccess = (pos) => {
      setCoords({
        lat: pos.coords.latitude.toFixed(6),
        lng: pos.coords.longitude.toFixed(6),
        accuracy: Math.round(pos.coords.accuracy || 0),
      });
      setGpsStatus('ready');
      setGpsError('');
    };

    const onError = () => {
      setGpsStatus('unavailable');
      setGpsError('Location permission denied or unavailable.');
    };

    navigator.geolocation.getCurrentPosition(onSuccess, onError, {
      enableHighAccuracy: true,
      timeout: 8000,
    });

    const watchId = navigator.geolocation.watchPosition(onSuccess, onError, {
      enableHighAccuracy: true,
      maximumAge: 5000,
    });

    return () => navigator.geolocation.clearWatch(watchId);
  }, []);

  const locationLink = coords
    ? `https://maps.google.com/?q=${coords.lat},${coords.lng}`
    : 'GPS location pending...';

  const defaultMessage = `EMERGENCY ALERT from ${user?.name || 'CoRide User'}: I have an emergency during my CoRide trip and need immediate help! My live GPS location: ${locationLink}`;
  const activeMessage = messageEdited ? customMessage : defaultMessage;

  const hasContact = Boolean(contact?.name?.trim() || contact?.phone?.trim());

  return (
    <div
      className="otp_modal_backdrop"
      onMouseDown={(e) => {
        if (e.target === e.currentTarget) onClose();
      }}
    >
      <section
        className="otp_modal sos_modal"
        role="dialog"
        aria-modal="true"
        aria-labelledby="sos_modal_title"
      >
        <header className="otp_modal_header">
          <div>
            <h2 id="sos_modal_title" className="sos_modal_title">
              <ShieldAlert size={20} color="#dc2626" />
              <span>Emergency SOS Alert</span>
            </h2>
            <p>Share your live GPS location with your emergency contact.</p>
          </div>
          <button
            type="button"
            className="otp_modal_close"
            onClick={onClose}
            aria-label="Close emergency dialog"
          >
            <X size={18} />
          </button>
        </header>

        {/* Emergency Contact Info */}
        <div className="sos_info_box">
          <div className="sos_info_row">
            <Phone size={15} color="#059669" />
            <div>
              <span className="sos_info_label">Emergency Contact</span>
              {hasContact ? (
                <strong className="sos_info_value">
                  {contact.name || 'Saved Contact'} — {contact.phone || 'No phone number'}
                </strong>
              ) : (
                <div className="sos_missing_contact">
                  <span>No emergency contact added in your profile yet.</span>
                  {onOpenProfile && (
                    <button
                      type="button"
                      className="sos_link_btn"
                      onClick={() => {
                        onClose();
                        onOpenProfile();
                      }}
                    >
                      Add in Profile
                    </button>
                  )}
                </div>
              )}
            </div>
          </div>

          {/* Live GPS Status */}
          <div className="sos_info_row">
            <MapPin size={15} color={gpsStatus === 'ready' ? '#059669' : '#d97706'} />
            <div>
              <span className="sos_info_label">Real-Time GPS Location</span>
              {gpsStatus === 'ready' && coords ? (
                <strong className="sos_info_value">
                  {coords.lat}, {coords.lng} (±{coords.accuracy}m)
                </strong>
              ) : gpsStatus === 'locating' ? (
                <span className="sos_gps_pending">Acquiring live GPS coordinates...</span>
              ) : (
                <span className="sos_gps_error">{gpsError}</span>
              )}
            </div>
          </div>
        </div>

        {/* Emergency Text Message Preview */}
        {!confirmed ? (
          <>
            <div className="sos_msg_wrap">
              <label className="form_label" htmlFor="sos-message-box">
                Emergency Text Message
              </label>
              <textarea
                id="sos-message-box"
                className="form_input sos_textarea"
                rows={4}
                value={activeMessage}
                onChange={(e) => {
                  setMessageEdited(true);
                  setCustomMessage(e.target.value);
                }}
              />
            </div>

            <div className="sos_confirm_banner" role="alert">
              <AlertTriangle size={16} />
              <span>
                Are you sure you want to send this emergency alert with your live GPS location?
              </span>
            </div>

            <div className="otp_modal_actions">
              <button type="button" className="otp_modal_cancel" onClick={onClose}>
                Cancel
              </button>
              <button
                type="button"
                className="sos_send_btn"
                onClick={() => setConfirmed(true)}
              >
                <Send size={15} />
                <span>Confirm &amp; Send Alert</span>
              </button>
            </div>
          </>
        ) : (
          <div className="sos_sent_box" role="status">
            <CheckCircle2 size={28} color="#059669" />
            <h3>Emergency Alert Confirmed</h3>
            <p>
              Your emergency message and live GPS coordinates have been prepared for{' '}
              <strong>{contact.name || contact.phone || 'your emergency contact'}</strong>.
            </p>
            <div className="sos_sent_preview">{activeMessage}</div>
            <div className="otp_modal_actions">
              <button type="button" className="auth_submit" onClick={onClose}>
                Done
              </button>
            </div>
          </div>
        )}
      </section>
    </div>
  );
}
