import { useEffect, useMemo, useState } from 'react';
import { CircleMarker, MapContainer, Marker, Polyline, Popup, TileLayer, useMap } from 'react-leaflet';
import L from 'leaflet';
import markerIcon2x from 'leaflet/dist/images/marker-icon-2x.png';
import markerIcon from 'leaflet/dist/images/marker-icon.png';
import markerShadow from 'leaflet/dist/images/marker-shadow.png';

delete L.Icon.Default.prototype._getIconUrl;
L.Icon.Default.mergeOptions({
  iconRetinaUrl: markerIcon2x,
  iconUrl: markerIcon,
  shadowUrl: markerShadow,
});

const DIU_CAMPUS_CENTER = [23.8767, 90.3202];

const RouteBoundsUpdater = ({ routePoints, startCoords, endCoords }) => {
  const map = useMap();

  const [startLat, startLng] = startCoords ?? [];
  const [endLat, endLng] = endCoords ?? [];
  const pointCount = routePoints.length;

  useEffect(() => {
    if (pointCount >= 2) {
      map.fitBounds(L.latLngBounds(routePoints), { padding: [45, 45], maxZoom: 15 });
    } else if (startLat !== undefined && startLng !== undefined) {
      map.setView([startLat, startLng], 15);
    } else if (endLat !== undefined && endLng !== undefined) {
      map.setView([endLat, endLng], 15);
    } else {
      map.setView(DIU_CAMPUS_CENTER, 14);
    }
  }, [pointCount, startLat, startLng, endLat, endLng, routePoints, map]);

  return null;
};

const AnimatedRouteDot = ({ points }) => {
  const [pos, setPos] = useState(null);

  const segments = useMemo(() => {
    if (!points || points.length < 2) return null;
    const segs = [];
    let total = 0;
    for (let i = 0; i < points.length - 1; i += 1) {
      const [lat1, lng1] = points[i];
      const [lat2, lng2] = points[i + 1];
      const dist = Math.hypot(lat2 - lat1, lng2 - lng1);
      if (dist > 0) {
        segs.push({ lat1, lng1, lat2, lng2, dist, startDist: total });
        total += dist;
      }
    }
    return total > 0 ? { segs, total } : null;
  }, [points]);

  useEffect(() => {
    if (!segments) {
      setPos(null);
      return undefined;
    }

    let frameId;
    const durationMs = 3600;
    const startTime = performance.now();

    const tick = (now) => {
      const progress = ((now - startTime) % durationMs) / durationMs;
      const targetDist = progress * segments.total;

      const seg =
        segments.segs.find((s) => targetDist <= s.startDist + s.dist)
        || segments.segs[segments.segs.length - 1];
      const localT = seg.dist > 0 ? (targetDist - seg.startDist) / seg.dist : 0;

      setPos([
        seg.lat1 + (seg.lat2 - seg.lat1) * localT,
        seg.lng1 + (seg.lng2 - seg.lng1) * localT,
      ]);

      frameId = requestAnimationFrame(tick);
    };

    frameId = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(frameId);
  }, [segments]);

  if (!pos) return null;

  return (
    <CircleMarker
      center={pos}
      radius={6}
      pathOptions={{
        color: '#ffffff',
        weight: 2,
        fillColor: '#10b981',
        fillOpacity: 1,
      }}
    />
  );
};

const MapView = ({ start, end, height = '300px' }) => {
  const hasStart = start?.coordinates?.length === 2;
  const hasEnd = end?.coordinates?.length === 2;
  const [startLat, startLng] = start?.coordinates ?? [];
  const [endLat, endLng] = end?.coordinates ?? [];

  const [roadRoute, setRoadRoute] = useState([]);
  const [routeMeta, setRouteMeta] = useState(null);

  useEffect(() => {
    if (startLat === undefined || startLng === undefined || endLat === undefined || endLng === undefined) {
      setRoadRoute([]);
      setRouteMeta(null);
      return undefined;
    }

    const controller = new AbortController();
    const fallbackLine = [[startLat, startLng], [endLat, endLng]];
    setRoadRoute(fallbackLine);
    setRouteMeta(null);

    const url = `https://router.project-osrm.org/route/v1/driving/${startLng},${startLat};${endLng},${endLat}?overview=full&geometries=geojson`;

    fetch(url, { signal: controller.signal })
      .then((res) => {
        if (!res.ok) throw new Error('OSRM request failed');
        return res.json();
      })
      .then((data) => {
        const route = data?.routes?.[0];
        const coords = route?.geometry?.coordinates;
        if (Array.isArray(coords) && coords.length >= 2) {
          setRoadRoute(coords.map(([lng, lat]) => [lat, lng]));
          setRouteMeta({
            km: (route.distance / 1000).toFixed(1),
            mins: Math.max(1, Math.round(route.duration / 60)),
          });
        }
      })
      .catch((err) => {
        if (err.name !== 'AbortError') {
          setRoadRoute(fallbackLine);
        }
      });

    return () => controller.abort();
  }, [startLat, startLng, endLat, endLng]);

  const activeRoute = hasStart && hasEnd ? roadRoute : [];

  return (
    <div className="ride_map" style={{ height }}>
      <MapContainer center={DIU_CAMPUS_CENTER} zoom={14} scrollWheelZoom style={{ height: '100%', width: '100%' }}>
        <TileLayer
          attribution='&copy; <a href="https://www.openstreetmap.org/copyright">OpenStreetMap</a>'
          url="https://{s}.tile.openstreetmap.org/{z}/{x}/{y}.png"
        />
        {hasStart && (
          <Marker position={start.coordinates}>
            <Popup><strong>Pickup:</strong> {start.title}</Popup>
          </Marker>
        )}
        {hasEnd && (
          <Marker position={end.coordinates}>
            <Popup><strong>Destination:</strong> {end.title}</Popup>
          </Marker>
        )}
        {activeRoute.length >= 2 && (
          <>
            <Polyline
              positions={activeRoute}
              pathOptions={{ color: '#059669', weight: 7, opacity: 0.32 }}
            />
            <Polyline
              positions={activeRoute}
              pathOptions={{
                color: '#34d399',
                weight: 4,
                opacity: 0.95,
                dashArray: '10, 14',
                className: 'animated_route_flow',
              }}
            />
            <AnimatedRouteDot points={activeRoute} />
          </>
        )}
        <RouteBoundsUpdater
          routePoints={activeRoute}
          startCoords={hasStart ? start.coordinates : null}
          endCoords={hasEnd ? end.coordinates : null}
        />
      </MapContainer>
      {routeMeta && (
        <div className="ride_map_badge">
          {routeMeta.km} km · ~{routeMeta.mins} min drive
        </div>
      )}
    </div>
  );
};

export default MapView;
