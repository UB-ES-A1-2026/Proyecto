// QR de la pantalla del armario (US-05.07, #591; tarea #660). La librería qrcode (aprobada en #591)
// solo calcula los módulos; se dibujan como SVG con React, sin canvas ni dangerouslySetInnerHTML.
// Generado con asistencia de IA – revisado por Max, 14/12/2026
import { create } from 'qrcode';
import { useMemo } from 'react';

// Margen blanco alrededor, en módulos (el mínimo que piden los lectores).
const QUIET_ZONE = 4;

type QrCodeProps = {
  value: string;
  // Lo que lee un lector de pantalla en lugar del dibujo.
  label: string;
};

export function QrCode({ value, label }: QrCodeProps) {
  const { size, path } = useMemo(() => {
    const { modules } = create(value, { errorCorrectionLevel: 'M' });
    let d = '';
    for (let row = 0; row < modules.size; row += 1) {
      for (let col = 0; col < modules.size; col += 1) {
        if (modules.get(row, col)) d += `M${col + QUIET_ZONE} ${row + QUIET_ZONE}h1v1h-1z`;
      }
    }
    return { size: modules.size + QUIET_ZONE * 2, path: d };
  }, [value]);

  return (
    <svg
      className="qr-code"
      role="img"
      aria-label={label}
      viewBox={`0 0 ${size} ${size}`}
      shapeRendering="crispEdges"
    >
      <rect width={size} height={size} fill="#ffffff" />
      <path d={path} fill="#000000" />
    </svg>
  );
}
