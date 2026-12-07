import { Fragment, useEffect } from "react";
import { CircleMarker, MapContainer, Polyline, TileLayer, Tooltip, useMap } from "react-leaflet";
import "leaflet/dist/leaflet.css";
import { colorOf, segLabel } from "@/lib/segments";

function Fit({ points }) {
  const map = useMap();
  useEffect(() => {
    if (!points.length) return;
    if (points.length === 1) map.setView(points[0], 16);
    else map.fitBounds(points, { padding: [36, 36], maxZoom: 17 });
  }, [map, JSON.stringify(points)]); // eslint-disable-line react-hooks/exhaustive-deps
  return null;
}

/* The area on a real map: the selected road as a chain of 100 m segment dots coloured by condition,
   other roads of the area as small white dots. */
export default function SegmentMap({ area, roadName, selectedId, onSelectSegment, onSelectRoad }) {
  const road = area.roads.find((r) => r.road === roadName) || area.roads[0];
  const fitTo = road.segments.map((s) => [s.lat, s.lng]);
  return (
    <div className="relative isolate h-[400px] overflow-hidden rounded-[20px] bg-[#eaf0eb]">
      <MapContainer center={fitTo[0] || [18.52, 73.85]} zoom={15} scrollWheelZoom={false} className="h-full w-full">
        <TileLayer
          url="https://{s}.basemaps.cartocdn.com/light_all/{z}/{x}/{y}{r}.png"
          attribution="&copy; OpenStreetMap contributors &copy; CARTO"
        />
        <Fit points={fitTo} />
        {area.roads.filter((r) => r.road !== road.road).map((r) => (
          <Fragment key={r.road}>
            {r.segments.length > 1 && (
              <Polyline positions={r.segments.map((s) => [s.lat, s.lng])} pathOptions={{ color: "#9fb3a6", weight: 3, opacity: 0.5 }}
                eventHandlers={{ click: () => onSelectRoad(r.road) }} />
            )}
            {r.segments.map((s) => (
              <CircleMarker key={s.id} center={[s.lat, s.lng]} radius={4}
                pathOptions={{ color: "#9fb3a6", weight: 1.5, fillColor: "#fff", fillOpacity: 1 }}
                eventHandlers={{ click: () => onSelectRoad(r.road) }}>
                <Tooltip direction="top" offset={[0, -4]}>{r.road}</Tooltip>
              </CircleMarker>
            ))}
          </Fragment>
        ))}
        {road.segments.length > 1 && (
          <Polyline positions={fitTo} pathOptions={{ color: "#1f3d2e", weight: 10, opacity: 0.12, lineCap: "round" }} />
        )}
        {road.segments.map((s) => {
          const on = s.id === selectedId;
          return (
            <CircleMarker key={s.id} center={[s.lat, s.lng]} radius={on ? 10 : 7}
              pathOptions={{ color: on ? "#1f3d2e" : "#fff", weight: on ? 3 : 2, fillColor: colorOf(s.current), fillOpacity: 1 }}
              eventHandlers={{ click: () => onSelectSegment(s.id) }}>
              <Tooltip direction="top" offset={[0, -6]}>
                <b>{Math.round(s.current)}/100</b> · {segLabel(s, road.segments)}
                {typeof s.rate === "number" ? <><br />{s.rate > 0 ? "+" : ""}{s.rate.toFixed(1)} pts/month</> : null}
              </Tooltip>
            </CircleMarker>
          );
        })}
      </MapContainer>
    </div>
  );
}
