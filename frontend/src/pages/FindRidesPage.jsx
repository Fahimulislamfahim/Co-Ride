import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  AlertCircle,
  ArrowLeft,
  Calendar,
  CheckCircle2,
  ClipboardList,
  Loader2,
  MapPin,
  Navigation,
  Search,
  SlidersHorizontal,
  Users,
} from 'lucide-react';
import API from '../services/api';
import RideCard from '../components/RideCard';
import MapView from '../components/MapView';
import ErrorBoundary from '../components/ErrorBoundary';
import { useSocket } from '../context/SocketContext';
import { CAMPUS_HUBS } from '../components/campusHubs';
import {
  SORT_OPTIONS,
  TIME_WINDOWS,
  filterRidesByTime,
  todayInDhaka,
} from '../utils/rideFilters';
import '../styles/rides.css';

function FindRidesPage({ onBack, canBook, onOpenBookings }) {
  const today = todayInDhaka();
  const [form, setForm] = useState({ origin: '', destination: '', date: today, seats: 1 });
  const formRef = useRef(form);
  formRef.current = form;

  const [rides, setRides] = useState([]);
  const [selectedRide, setSelectedRide] = useState(null);
  const [filters, setFilters] = useState({ timeWindow: 'all', sortBy: 'earliest', maxFare: '' });
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState('');
  const [hasSearched, setHasSearched] = useState(false);
  const controllerRef = useRef(null);
  const [bookingFeedback, setBookingFeedback] = useState(null);
  const [requestingId, setRequestingId] = useState('');
  const socketCtx = useSocket();
  const ridesTick = socketCtx?.ridesTick ?? 0;

  useEffect(() => () => controllerRef.current?.abort(), []);

  const handleChange = (e) => setForm((prev) => ({ ...prev, [e.target.name]: e.target.value }));
  const handleFilter = (name, value) => setFilters((prev) => ({ ...prev, [name]: value }));

  const fetchRides = useCallback(async ({ silent = false } = {}) => {
    controllerRef.current?.abort();
    const controller = new AbortController();
    controllerRef.current = controller;

    const currentForm = formRef.current;
    if (!silent) {
      setLoading(true);
      setError('');
      setBookingFeedback(null);
    }

    try {
      const params = { seats: currentForm.seats };
      if (currentForm.origin.trim()) params.origin = currentForm.origin.trim();
      if (currentForm.destination.trim()) params.destination = currentForm.destination.trim();
      if (currentForm.date) params.date = currentForm.date;

      const res = await API.get('/rides/search', { params, signal: controller.signal });
      const foundRides = res.data.rides || [];
      setRides(foundRides);
      setSelectedRide((prev) => {
        if (prev) {
          const match = foundRides.find((r) => r._id === prev._id);
          if (match) return match;
        }
        return foundRides.length > 0 ? foundRides[0] : null;
      });
      setHasSearched(true);
    } catch (err) {
      if (err.code === 'ERR_CANCELED') return;
      if (!silent) {
        setRides([]);
        setSelectedRide(null);
        setHasSearched(true);
        setError(err.response?.data?.message || 'Could not search rides. Please try again.');
      }
    } finally {
      if (!silent && controllerRef.current === controller) setLoading(false);
    }
  }, []);

  // Auto-load on mount & auto-refresh when rides_updated arrives via Socket.IO
  useEffect(() => {
    fetchRides({ silent: ridesTick > 0 });
  }, [fetchRides, ridesTick]);

  const handleSearch = (e) => {
    e.preventDefault();
    fetchRides({ silent: false });
  };

  const handleRequestSeat = async (ride) => {
    setBookingFeedback(null);
    setRequestingId(ride._id);
    try {
      const res = await API.post('/bookings', { rideId: ride._id, seats: Number(form.seats) });
      setRides((current) => current.map((r) => (
        r._id === ride._id ? { ...r, availableSeats: res.data.availableSeats } : r
      )));
      setBookingFeedback({ type: 'success', text: res.data.message });
    } catch (err) {
      setBookingFeedback({ type: 'error', text: err.response?.data?.message || 'Could not request this seat' });
    } finally {
      setRequestingId('');
    }
  };

  const visibleRides = useMemo(() => filterRidesByTime(rides, filters), [rides, filters]);
  const filtersActive = filters.timeWindow !== 'all' || filters.maxFare !== '';

  const startPoint =
    selectedRide?.origin?.lat !== undefined && selectedRide?.origin?.lng !== undefined
      ? { title: selectedRide.origin.name, coordinates: [selectedRide.origin.lat, selectedRide.origin.lng] }
      : null;
  const endPoint =
    selectedRide?.destination?.lat !== undefined && selectedRide?.destination?.lng !== undefined
      ? { title: selectedRide.destination.name, coordinates: [selectedRide.destination.lat, selectedRide.destination.lng] }
      : null;

  return (
    <main className="rides_page">
      <section className="rides_shell">
        <header className="rides_header">
          <div className="rides_header_nav">
            <button type="button" onClick={onBack} className="back_button" aria-label="Go back">
              <ArrowLeft size={18} />
              <span>Back to Dashboard</span>
            </button>
            {canBook && onOpenBookings && (
              <button
                type="button"
                onClick={onOpenBookings}
                className="action_btn rides_bookings_switch_btn"
              >
                <ClipboardList size={16} />
                <span>My Bookings</span>
              </button>
            )}
          </div>
          <h1 className="rides_title">Find a Ride</h1>
          <p className="rides_subtitle">
            Search verified DIU drivers heading your way. Keep &quot;Any&quot; selected to see all rides.
          </p>
        </header>

        <form className="rides_search_form" onSubmit={handleSearch}>
          <div className="form_field">
            <label className="form_label" htmlFor="ride-origin">Pickup</label>
            <div className="input_with_icon">
              <MapPin size={16} className="field_icon" />
              <select
                id="ride-origin"
                name="origin"
                value={form.origin}
                onChange={handleChange}
                className="form_input form_select"
              >
                <option value="">Any pickup location</option>
                {CAMPUS_HUBS.map((hub) => (
                  <option key={hub.name} value={hub.name}>
                    {hub.name}
                  </option>
                ))}
              </select>
            </div>
          </div>

          <div className="form_field">
            <label className="form_label" htmlFor="ride-destination">Destination</label>
            <div className="input_with_icon">
              <Navigation size={16} className="field_icon" />
              <select
                id="ride-destination"
                name="destination"
                value={form.destination}
                onChange={handleChange}
                className="form_input form_select"
              >
                <option value="">Any destination</option>
                {CAMPUS_HUBS.map((hub) => (
                  <option key={hub.name} value={hub.name}>
                    {hub.name}
                  </option>
                ))}
              </select>
            </div>
          </div>

          <div className="form_field">
            <label className="form_label" htmlFor="ride-date">Date</label>
            <div className="input_with_icon">
              <Calendar size={16} className="field_icon" />
              <input
                id="ride-date"
                type="date"
                name="date"
                value={form.date}
                min={today}
                onChange={handleChange}
                className="form_input"
              />
            </div>
          </div>

          <div className="form_field">
            <label className="form_label" htmlFor="ride-seats">Seats needed</label>
            <div className="input_with_icon">
              <Users size={16} className="field_icon" />
              <select
                id="ride-seats"
                name="seats"
                value={form.seats}
                onChange={handleChange}
                className="form_input form_select"
              >
                {[1, 2, 3, 4].map((n) => (
                  <option key={n} value={n}>
                    {n} {n === 1 ? 'seat' : 'seats'}
                  </option>
                ))}
              </select>
            </div>
          </div>

          <button type="submit" className="save_profile_button rides_search_btn" disabled={loading}>
            {loading ? (
              <>
                <Loader2 size={17} className="btn_spinner" />
                <span>Searching...</span>
              </>
            ) : (
              <>
                <Search size={17} />
                <span>Search Rides</span>
              </>
            )}
          </button>
        </form>

        {error && (
          <div className="form_feedback feedback_error" role="alert">
            <AlertCircle size={16} />
            <span>{error}</span>
          </div>
        )}

        {bookingFeedback && (
          <div
            className={`form_feedback feedback_${bookingFeedback.type} booking_toast`}
            role={bookingFeedback.type === 'error' ? 'alert' : 'status'}
          >
            {bookingFeedback.type === 'error' ? <AlertCircle size={16} /> : <CheckCircle2 size={16} />}
            <span>{bookingFeedback.text}</span>
          </div>
        )}

        {hasSearched && !error && rides.length > 0 && (
          <div className="rides_filter_bar">
            <div className="rides_filter_label">
              <SlidersHorizontal size={16} />
              <span>Filter &amp; sort</span>
            </div>

            <div className="rides_time_chips" role="group" aria-label="Departure time">
              {TIME_WINDOWS.map((w) => (
                <button
                  key={w.id}
                  type="button"
                  className={`rides_chip_btn ${filters.timeWindow === w.id ? 'rides_chip_btn--active' : ''}`}
                  aria-pressed={filters.timeWindow === w.id}
                  title={w.hint}
                  onClick={() => handleFilter('timeWindow', w.id)}
                >
                  {w.label}
                </button>
              ))}
            </div>

            <div className="rides_filter_inputs">
              <label className="rides_inline_field">
                <span>Sort by</span>
                <select
                  value={filters.sortBy}
                  onChange={(e) => handleFilter('sortBy', e.target.value)}
                  className="form_input rides_compact_input"
                >
                  {SORT_OPTIONS.map((o) => (
                    <option key={o.id} value={o.id}>{o.label}</option>
                  ))}
                </select>
              </label>
              <label className="rides_inline_field">
                <span>Max fare (৳)</span>
                <input
                  type="number"
                  min="0"
                  inputMode="numeric"
                  value={filters.maxFare}
                  onChange={(e) => handleFilter('maxFare', e.target.value)}
                  placeholder="Any"
                  className="form_input rides_compact_input"
                />
              </label>
            </div>
          </div>
        )}

        <div className="rides_results" aria-live="polite">
          {hasSearched && !error && (
            <p className="rides_count">
              {visibleRides.length} {visibleRides.length === 1 ? 'ride' : 'rides'} found
              {filtersActive && rides.length !== visibleRides.length && ` (filtered from ${rides.length})`}
            </p>
          )}

          {selectedRide && (startPoint || endPoint) && (
            <div className="rides_map_preview_box" style={{ marginBottom: '1.25rem', border: '1px solid #e5e7eb', borderRadius: '12px', overflow: 'hidden' }}>
              <div style={{ padding: '0.6rem 1rem', background: '#f3f4f6', display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
                <span style={{ fontSize: '0.85rem', fontWeight: 600, color: '#374151' }}>
                  Route Map: {selectedRide.origin?.name} → {selectedRide.destination?.name}
                </span>
                <span style={{ fontSize: '0.75rem', color: '#047857', background: '#d1fae5', padding: '2px 8px', borderRadius: '9999px', fontWeight: 600 }}>
                  Interactive Leaflet Route
                </span>
              </div>
              <ErrorBoundary>
                <MapView start={startPoint} end={endPoint} height="260px" />
              </ErrorBoundary>
            </div>
          )}

          {visibleRides.map((ride) => (
            <RideCard
              key={ride._id}
              ride={ride}
              isSelected={selectedRide?._id === ride._id}
              onSelect={(r) => setSelectedRide(r)}
              onRequestSeat={canBook ? handleRequestSeat : undefined}
              seats={Number(form.seats)}
              requesting={requestingId === ride._id}
            />
          ))}

          {hasSearched && !error && rides.length === 0 && (
            <div className="rides_empty">
              <p>No rides match your search.</p>
              <span>Try another date, a nearby pickup point, or fewer seats.</span>
            </div>
          )}

          {hasSearched && !error && rides.length > 0 && visibleRides.length === 0 && (
            <div className="rides_empty">
              <p>No rides match these filters.</p>
              <span>Try a different time of day or a higher max fare.</span>
            </div>
          )}
        </div>
      </section>
    </main>
  );
}

export default FindRidesPage;