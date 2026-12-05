import React, { createContext, useContext, useEffect, useState, useCallback } from 'react';
import { io } from 'socket.io-client';
import PushToast from '../components/PushToast';

const SocketContext = createContext(null);

const SOCKET_URL = import.meta.env.VITE_API_URL?.replace('/api', '') || 'http://localhost:5000';

export const SocketProvider = ({ children }) => {
    const [socket, setSocket] = useState(null);
    const [notifications, setNotifications] = useState([]);

    const dismissNotification = useCallback((id) => {
        setNotifications((prev) => prev.filter((item) => item.id !== id));
    }, []);

    const pushToast = useCallback((payload) => {
        const id = `${Date.now()}_${Math.random().toString(36).slice(2, 7)}`;
        setNotifications((prev) => [{ id, ...payload }, ...prev]);

        // Auto-dismiss toast after 7 seconds
        setTimeout(() => {
            setNotifications((prev) => prev.filter((item) => item.id !== id));
        }, 7000);
    }, []);

    useEffect(() => {
        const token = localStorage.getItem('token');
        const storedUser = localStorage.getItem('user');
        const parsedUser = storedUser ? JSON.parse(storedUser) : null;
        const userId = parsedUser?._id || parsedUser?.id;

        if (!token || !userId) return;

        const newSocket = io(SOCKET_URL, {
            auth: { token },
        });

        newSocket.on('connect', () => {
            newSocket.emit('register_user', userId);
        });

        // Listen for ii. Ride Request (for Drivers)
        newSocket.on('ride_request', (data) => {
            pushToast({
                title: data.title || 'New Booking Request',
                message: data.message,
            });
        });

        // Listen for iii. Ride Status Update Live (for Passengers)
        newSocket.on('ride_status_update_live', (data) => {
            pushToast({
                title: `Ride ${data.status?.toUpperCase()}`,
                message: data.message,
                otp: data.otp || null,
            });
        });

        setSocket(newSocket);

        return () => {
            newSocket.disconnect();
        };
    }, [pushToast]);

    return (
        <SocketContext.Provider value={{ socket, pushToast }}>
            {children}
            <PushToast notifications={notifications} onDismiss={dismissNotification} />
        </SocketContext.Provider>
    );
};

export const useSocket = () => useContext(SocketContext);