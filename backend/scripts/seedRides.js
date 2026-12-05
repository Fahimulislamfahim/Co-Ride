
import dns from 'dns';
dns.setServers(['8.8.8.8', '8.8.4.4']);
import dotenv from 'dotenv';
import bcrypt from 'bcryptjs';
import mongoose from 'mongoose';
import connectDB from '../config/db.js';
import User from '../models/User.js';
import Ride from '../models/Ride.js';
import Booking from '../models/Booking.js';
import { CAMPUS_HUBS } from '../../frontend/src/components/campusHubs.js';

dotenv.config();

const DAY_MS = 24 * 60 * 60 * 1000;

const todayDhaka = new Intl.DateTimeFormat('en-CA', { timeZone: 'Asia/Dhaka' }).format(new Date());
const tomorrow = new Date(new Date(`${todayDhaka}T00:00:00+06:00`).getTime() + DAY_MS);
const at = (dayOffset, hour, minute = 0) =>
  new Date(tomorrow.getTime() + dayOffset * DAY_MS + (hour * 60 + minute) * 60 * 1000);

const DEMO_DRIVERS = [
  { key: 'rafi',  name: 'Rafi Ahmed',     studentId: 'DEMO-D01', email: 'demo.rafi@diu.edu.bd',  vehicle: { type: 'motorcycle', model: 'Yamaha FZS V3',   registrationPlate: 'DHAKA METRO-LA 12-3456' }, averageRating: 4.8, tripCount: 42 },
  { key: 'tania', name: 'Tania Islam',    studentId: 'DEMO-D02', email: 'demo.tania@diu.edu.bd', vehicle: { type: 'car',        model: 'Toyota Axio',     registrationPlate: 'DHAKA METRO-GA 22-7788' }, averageRating: 4.9, tripCount: 67 },
  { key: 'sabbir', name: 'Sabbir Hossain', studentId: 'DEMO-D03', email: 'demo.sabbir@diu.edu.bd', vehicle: { type: 'car',       model: 'Honda Vezel',     registrationPlate: 'DHAKA METRO-CHA 15-9021' }, averageRating: 4.5, tripCount: 18 },
  { key: 'nusrat', name: 'Nusrat Jahan',   studentId: 'DEMO-D04', email: 'demo.nusrat@diu.edu.bd', vehicle: { type: 'motorcycle', model: 'Honda CB Hornet', registrationPlate: 'DHAKA METRO-HA 31-4410' }, averageRating: 0,   tripCount: 0 },
];

// Same names as the app's dropdowns, so searching by location finds the demo rides.
const place = (name) => {
  const hub = CAMPUS_HUBS.find((item) => item.name === name);
  if (!hub) throw new Error(`Unknown location: ${name}`);
  return { name, lat: hub.coords[0], lng: hub.coords[1] };
};
const CAMPUS = place('DIU Permanent Campus (Ashulia)');
const KHAGAN = place('Khagan Bazar');
const MIRPUR = place('Mirpur 10 Golchattar');
const UTTARA = place('Uttara House Building');
const DHANMONDI = place('Dhanmondi 27');
const ASHULIA = place('Ashulia Bus Stand');

// [driverKey, origin, destination, departure, totalSeats, availableSeats, farePerSeat]
const RIDES = [
  ['rafi',   KHAGAN,    CAMPUS, at(0, 7, 30),  2, 2, 40],
  ['tania',  MIRPUR,    CAMPUS, at(0, 7, 45),  4, 3, 90],
  ['sabbir', UTTARA,    CAMPUS, at(0, 8, 15),  4, 1, 110],
  ['nusrat', ASHULIA,   CAMPUS, at(0, 9, 0),   1, 1, 35],
  ['tania',  CAMPUS,    MIRPUR, at(0, 16, 30), 4, 4, 90],
  ['rafi',   CAMPUS,    KHAGAN, at(0, 17, 15), 2, 1, 40],
  ['sabbir', CAMPUS,    UTTARA, at(0, 18, 0),  4, 3, 110],
  ['tania',  DHANMONDI, CAMPUS, at(1, 7, 0),   4, 4, 120],
  ['rafi',   MIRPUR,    CAMPUS, at(1, 8, 0),   2, 2, 60],
  ['nusrat', CAMPUS,    ASHULIA, at(1, 21, 30), 1, 1, 35],
];

const seed = async () => {
  await connectDB();

  const passwordHash = await bcrypt.hash('Demo@1234', 10);
  const driverIds = {};

  for (const d of DEMO_DRIVERS) {
    const doc = await User.findOneAndUpdate(
      { email: d.email },
      {
        name: d.name,
        studentId: d.studentId,
        email: d.email,
        password: passwordHash,
        role: 'driver',
        vehicle: d.vehicle,
        verificationStatus: 'approved',
        isVerified: true,
        averageRating: d.averageRating,
        tripCount: d.tripCount,
      },
      { upsert: true, returnDocument: 'after', setDefaultsOnInsert: true, runValidators: true }
    );
    driverIds[d.key] = doc._id;
  }

 
  const oldRides = await Ride.find({ driver: { $in: Object.values(driverIds) } }).distinct('_id');
  await Booking.deleteMany({ ride: { $in: oldRides } });
  await Ride.deleteMany({ _id: { $in: oldRides } });

  const created = await Ride.insertMany(
    RIDES.map(([key, origin, destination, departureTime, totalSeats, availableSeats, farePerSeat]) => ({
      driver: driverIds[key],
      origin,
      destination,
      departureTime,
      departureDate: departureTime,
      totalSeats,
      availableSeats,
      farePerSeat,
      splitFare: farePerSeat,
      status: 'scheduled',
    }))
  );

  console.log(`Seeded ${DEMO_DRIVERS.length} demo drivers and ${created.length} rides.`);
  console.log('Demo driver login: demo.rafi@diu.edu.bd / Demo@1234 (same password for all demo drivers)');
  await mongoose.disconnect();
};

seed().catch(async (err) => {
  console.error('Seeding failed:', err.message);
  await mongoose.disconnect();
  process.exit(1);
});
