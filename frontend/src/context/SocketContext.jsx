import React, { createContext, useContext, useEffect, useState, useCallback } from 'react';
import { io } from 'socket.io-client';
import PushToast from '../components/PushToast';

const SocketContext = createContext(null);

const SOCKET_URL = import.meta.env.VITE_API_URL?.replace('/api', '') || 'http://localhost:5000';

export const SocketProvider = ({ children }) => {
    const [socket, setSocket] = useState(null);
    const [notifications, setNotifications] = useState([]);
    const [authVersion, setAuthVersion] = useState(0);
    const [hasNewBookingRequest, setHasNewBookingRequest] = useState(false);
    const [ridesTick, setRidesTick] = useState(0);
    const [bookingsTick, setBookingsTick] = useState(0);

    const dismissNotification = useCallback((id) => {
        setNotifications((prev) => prev.filter((item) => item.id !== id));
    }, []);

    const clearBookingBadge = useCallback(() => {
        setHasNewBookingRequest(false);
    }, []);

    const pushToast = useCallback((payload) => {
        const id = `${Date.now()}_${Math.random().toString(36).slice(2, 7)}`;
        setNotifications((prev) => [{ id, ...payload }, ...prev]);

        setTimeout(() => {
            setNotifications((prev) => prev.filter((item) => item.id !== id));
        }, 7000);
    }, []);

    // Reconnect whenever login/logout updates localStorage
    useEffect(() => {
        const onAuthChanged = () => setAuthVersion((v) => v + 1);
        window.addEventListener('auth-changed', onAuthChanged);
        window.addEventListener('storage', onAuthChanged);
        return () => {
            window.removeEventListener('auth-changed', onAuthChanged);
            window.removeEventListener('storage', onAuthChanged);
        };
    }, []);

    useEffect(() => {
        const token = localStorage.getItem('token');
        const storedUser = localStorage.getItem('user');
        const parsedUser = storedUser ? JSON.parse(storedUser) : null;
        const userId = parsedUser?._id || parsedUser?.id;

        if (!token || !userId) {
            setSocket(null);
            return undefined;
        }

        const newSocket = io(SOCKET_URL, {
            auth: { token },
        });

        newSocket.on('connect', () => {
            newSocket.emit('register_user', userId);
        });

        // For Drivers: new seat request from a passenger
        newSocket.on('ride_request', (data) => {
            setHasNewBookingRequest(true);
            setBookingsTick((t) => t + 1);
            setRidesTick((t) => t + 1);
            pushToast({
                title: data.title || 'New Booking Request',
                message: data.message,
            });
        });

        // For Passengers: booking accepted/rejected or ride status updated
        newSocket.on('ride_status_update_live', (data) => {
            setBookingsTick((t) => t + 1);
            setRidesTick((t) => t + 1);
            pushToast({
                title: data.status ? `Update: ${data.status.replace(/_/g, ' ')}` : 'Live Ride Update',
                message: data.message,
                otp: data.otp || null,
            });
        });

        // For Find Rides & Driver Rides: seat count or ride list changed
        newSocket.on('rides_updated', () => {
            setRidesTick((t) => t + 1);
        });

        setSocket(newSocket);

        return () => {
            newSocket.disconnect();
        };
    }, [pushToast, authVersion]);

    return (
        <SocketContext.Provider
            value={{
                socket,
                pushToast,
                hasNewBookingRequest,
                clearBookingBadge,
                ridesTick,
                bookingsTick,
            }}
        >
            {children}
            <PushToast notifications={notifications} onDismiss={dismissNotification} />
        </SocketContext.Provider>
    );
};

export const useSocket = () => useContext(SocketContext);
