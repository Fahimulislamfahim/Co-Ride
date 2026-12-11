import React from 'react';

const PushToast = ({ notifications, onDismiss }) => {
    if (!notifications || notifications.length === 0) return null;

    return (
        <div className="push_toast_container" aria-live="polite">
            {notifications.map((note) => (
                <div key={note.id} className="push_toast" role="status">
                    <div className="push_toast_body">
                        <div className="push_toast_header">
                            <span className="push_toast_dot" />
                            <p className="push_toast_title">
                                {note.title || 'Live Ride Update'}
                            </p>
                        </div>
                        <p className="push_toast_msg">{note.message}</p>
                        {note.otp && (
                            <p className="push_toast_otp">
                                Boarding OTP: <strong>{note.otp}</strong>
                            </p>
                        )}
                    </div>
                    <button
                        type="button"
                        onClick={() => onDismiss(note.id)}
                        className="push_toast_close"
                        aria-label="Dismiss notification"
                    >
                        ✕
                    </button>
                </div>
            ))}
        </div>
    );
};

export default PushToast;
