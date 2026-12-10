// Generado con asistencia de IA (Claude) – revisado por Alex Matos, 07/12/2026
// Las fotos del mosaico se generaron con IA (Higgsfield) para el proyecto; son decorativas.
import { useState } from 'react';
import { Icon, type IconName } from './Icon';
import hero1 from '../assets/hero/hero-1.webp';
import hero1x2 from '../assets/hero/hero-1@2x.webp';
import hero2 from '../assets/hero/hero-2.webp';
import hero2x2 from '../assets/hero/hero-2@2x.webp';
import hero3 from '../assets/hero/hero-3.webp';
import hero3x2 from '../assets/hero/hero-3@2x.webp';
import hero4 from '../assets/hero/hero-4.webp';
import hero4x2 from '../assets/hero/hero-4@2x.webp';
import hero5 from '../assets/hero/hero-5.webp';
import hero5x2 from '../assets/hero/hero-5@2x.webp';
import hero6 from '../assets/hero/hero-6.webp';
import hero6x2 from '../assets/hero/hero-6@2x.webp';

interface HeroTile {
  icon: IconName;
  src: string;
  src2x: string;
  // En móvil solo se ve una tira de tres (taladro, bici y cámara).
  inStrip: boolean;
}

const HERO_TILES: HeroTile[] = [
  { icon: 'build', src: hero1, src2x: hero1x2, inStrip: true },
  { icon: 'directions_bike', src: hero2, src2x: hero2x2, inStrip: true },
  { icon: 'celebration', src: hero3, src2x: hero3x2, inStrip: false },
  { icon: 'photo_camera', src: hero4, src2x: hero4x2, inStrip: true },
  { icon: 'yard', src: hero5, src2x: hero5x2, inStrip: false },
  { icon: 'devices', src: hero6, src2x: hero6x2, inStrip: false },
];

function Tile({ tile }: { tile: HeroTile }) {
  const [failed, setFailed] = useState(false);
  const classes = [
    'home-hero-tile',
    tile.inStrip ? 'home-hero-tile-strip' : '',
    failed ? 'is-fallback' : '',
  ]
    .filter(Boolean)
    .join(' ');

  return (
    <span className={classes}>
      {failed ? (
        <Icon name={tile.icon} />
      ) : (
        <>
          <img
            className="home-hero-photo"
            src={tile.src}
            srcSet={`${tile.src} 480w, ${tile.src2x} 960w`}
            sizes="(max-width: 900px) 30vw, 160px"
            alt=""
            width={480}
            height={480}
            decoding="async"
            onError={() => setFailed(true)}
          />
          <span className="home-hero-chip">
            <Icon name={tile.icon} />
          </span>
        </>
      )}
    </span>
  );
}

// Mosaico decorativo de la cabecera de la portada (US-03.06, #532): no se pulsa y los
// lectores de pantalla lo ignoran.
export function HeroMosaic() {
  return (
    <div className="home-hero-art" aria-hidden="true">
      {HERO_TILES.map((tile) => (
        <Tile tile={tile} key={tile.icon} />
      ))}
    </div>
  );
}
