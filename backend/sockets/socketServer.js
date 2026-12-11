import jwt from 'jsonwebtoken';

let ioInstance = null;


export const initSocketServer = (io) => {
    ioInstance = io;


    io.use((socket, next) => {
        const token = socket.handshake.auth?.token;
        if (token) {
            try {
                const decoded = jwt.verify(token, process.env.JWT_SECRET);
                socket.userId = decoded.id || decoded._id;
            } catch {

            }
        }
        next();
    });

    io.on('connection', (socket) => {
        if (socket.userId) {
            socket.join(`user_${socket.userId}`);
        }


        socket.on('register_user', (userId) => {
            if (userId) {
                socket.join(`user_${userId}`);
            }
        });


        socket.on('join_ride', (rideId) => {
            if (rideId) {
                socket.join(`ride_${rideId}`);
            }
        });

        socket.on('disconnect', () => { });
    });
};


export const emitRideRequest = (driverId, payload) => {
    if (!ioInstance || !driverId) return;
    ioInstance.to(`user_${driverId}`).emit('ride_request', {
        type: 'RIDE_REQUEST',
        title: 'New Seat Booking Request',
        message: `${payload.passengerName} requested ${payload.seatsBooked} seat(s) for ${payload.routeTitle}.`,
        bookingId: payload.bookingId,
        rideId: payload.rideId,
        timestamp: new Date().toISOString(),
    });
};


export const emitRideStatusUpdateLive = ({ passengerIds = [], rideId, status, message, extra = {} }) => {
    if (!ioInstance) return;

    const eventPayload = {
        type: 'RIDE_STATUS_UPDATE',
        rideId,
        status,
        message,
        ...extra,
        timestamp: new Date().toISOString(),
    };


    passengerIds.forEach((pid) => {
        if (pid) {
            ioInstance.to(`user_${pid}`).emit('ride_status_update_live', eventPayload);
        }
    });


    if (rideId) {
        ioInstance.to(`ride_${rideId}`).emit('ride_status_update_live', eventPayload);
    }
};

export const emitRidesUpdated = (payload = {}) => {
    if (!ioInstance) return;
    ioInstance.emit('rides_updated', {
        ...payload,
        timestamp: new Date().toISOString(),
    });
};