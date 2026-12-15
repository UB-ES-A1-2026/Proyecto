// Mapa de la búsqueda (US-03.04, #659): Leaflet con teselas de OpenStreetMap (ADR 0005) y un pin por
// barrio con el número de objetos. Se carga aparte (React.lazy) para no meter Leaflet en el resto de
// la web. Generado con asistencia de IA (Claude) – pendiente de revisar por Kai.
import { divIcon, latLngBounds } from 'leaflet';
import 'leaflet/dist/leaflet.css';
import { useEffect, useMemo, useRef } from 'react';
import { MapContainer, Marker, TileLayer, useMap } from 'react-leaflet';
import type { MapPin } from '../services/searchService';
import {
  BARCELONA_CENTER,
  DEFAULT_ZOOM,
  MAX_FIT_ZOOM,
  pinLabel,
  TILE_ATTRIBUTION,
  TILE_ERRORS_BEFORE_GIVING_UP,
  TILE_URL,
} from '../utils/searchMap';

type SearchMapProps = {
  pins: MapPin[];
  selected: string | null;
  onSelect: (neighborhood: string) => void;
  // Las teselas no han cargado ninguna vez (sin conexión o OpenStreetMap caído).
  onTilesError: () => void;
};

// Encuadra el mapa para que se vean todos los pins cada vez que cambian.
function FitToPins({ pins }: { pins: MapPin[] }) {
  const map = useMap();
  const points = JSON.stringify(pins.map((pin) => [pin.lat, pin.lng]));
  useEffect(() => {
    const coordinates = JSON.parse(points) as [number, number][];
    if (coordinates.length === 0) {
      map.setView(BARCELONA_CENTER, DEFAULT_ZOOM);
    } else {
      map.fitBounds(latLngBounds(coordinates), { padding: [40, 40], maxZoom: MAX_FIT_ZOOM });
    }
  }, [map, points]);
  return null;
}

function PinMarker({
  pin,
  selected,
  onSelect,
}: {
  pin: MapPin;
  selected: boolean;
  onSelect: (neighborhood: string) => void;
}) {
  // En el HTML del icono solo va el número; el nombre del barrio va en el título.
  const icon = useMemo(
    () =>
      divIcon({
        className: 'search-map-pin-wrapper',
        html: `<span class="search-map-pin${selected ? ' is-selected' : ''}">${pin.count}</span>`,
        iconSize: [40, 40],
        iconAnchor: [20, 20],
      }),
    [pin.count, selected],
  );
  return (
    <Marker
      position={[pin.lat, pin.lng]}
      icon={icon}
      title={pinLabel(pin)}
      alt={pinLabel(pin)}
      keyboard
      eventHandlers={{ click: () => onSelect(pin.neighborhood) }}
    />
  );
}

export default function SearchMap({ pins, selected, onSelect, onTilesError }: SearchMapProps) {
  const tiles = useRef({ loaded: 0, failed: 0 });
  return (
    <MapContainer
      className="search-map-canvas"
      center={BARCELONA_CENTER}
      zoom={DEFAULT_ZOOM}
      scrollWheelZoom={false}
    >
      <TileLayer
        url={TILE_URL}
        attribution={TILE_ATTRIBUTION}
        eventHandlers={{
          tileload: () => {
            tiles.current.loaded += 1;
          },
          tileerror: () => {
            tiles.current.failed += 1;
            if (
              tiles.current.loaded === 0 &&
              tiles.current.failed === TILE_ERRORS_BEFORE_GIVING_UP
            ) {
              onTilesError();
            }
          },
        }}
      />
      <FitToPins pins={pins} />
      {pins.map((pin) => (
        <PinMarker
          key={pin.neighborhood}
          pin={pin}
          selected={pin.neighborhood === selected}
          onSelect={onSelect}
        />
      ))}
    </MapContainer>
  );
}
