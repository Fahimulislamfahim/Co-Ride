import React from 'react';

const PushToast = ({ notifications, onDismiss }) => {
    if (!notifications || notifications.length === 0) return null;

    return (
        <div className="fixed bottom-5 right-5 z-50 flex flex-col gap-3 max-w-sm w-full pointer-events-none">
            {notifications.map((note) => (
                <div
                    key={note.id}
                    className="pointer-events-auto bg-slate-900/95 backdrop-blur border border-emerald-500/40 text-white rounded-xl p-4 shadow-2xl flex items-start justify-between gap-3 animate-fade-in"
                >
                    <div className="space-y-1">
                        <div className="flex items-center gap-2">
                            <span className="h-2 w-2 rounded-full bg-emerald-400 animate-ping" />
                            <p className="text-sm font-semibold text-emerald-400">
                                {note.title || 'Live Ride Update'}
                            </p>
                        </div>
                        <p className="text-xs text-slate-300 leading-relaxed">{note.message}</p>
                        {note.otp && (
                            <p className="text-xs font-mono text-amber-300 bg-amber-500/15 px-2 py-0.5 rounded inline-block mt-1">
                                Boarding OTP: <strong>{note.otp}</strong>
                            </p>
                        )}
                    </div>
                    <button
                        onClick={() => onDismiss(note.id)}
                        className="text-slate-400 hover:text-white text-xs font-bold px-1.5 py-0.5"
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