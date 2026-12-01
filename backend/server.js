import dns from "dns";
dns.setServers(["8.8.8.8", "8.8.4.4"])
import express from 'express';
import dotenv from 'dotenv';
import cors from 'cors';
import connectDB from './config/db.js';
import authRoutes from './routes/authRoutes.js';
import adminRoutes from './routes/adminRoutes.js';
import rideRoutes from './routes/rideRoutes.js';
import profileRoutes from './routes/profileRoutes.js';
import rideSearchRoutes from './routes/rideSearchRoutes.js';
import bookingRoutes from './routes/bookingRoutes.js';
import reviewRoutes from './routes/reviewRoutes.js';
dotenv.config();


connectDB();

const app = express();


app.use(cors());
app.use(express.json());

app.use('/api/auth', authRoutes);
app.use('/api/admin', adminRoutes); 
app.use('/api/rides', rideSearchRoutes);
app.use('/api/rides', rideRoutes);
app.use('/api/profile', profileRoutes);
app.use('/api/bookings', bookingRoutes);
app.use('/api/reviews', reviewRoutes);
app.get('/', (req, res) => {
  res.send('CoRide API is running...');
});

// Keeps stack traces and file paths out of error responses, e.g. for malformed JSON.
app.use((err, req, res, next) => {
  const status = err.status || 500;
  if (status >= 500) console.error(err);
  res.status(status).json({ message: status >= 500 ? 'Something went wrong' : 'Invalid request' });
});

const PORT = process.env.PORT || 5000;
app.listen(PORT, () => {
  console.log(`Server running on port ${PORT}`);
});
