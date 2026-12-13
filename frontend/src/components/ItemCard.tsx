import type { ReactNode } from 'react';
import { Link } from 'react-router';
import { formatDistance } from '../services/deliveryService';
import type { SearchItem } from '../services/searchService';
import { categoryIcon } from '../utils/categoryIcons';
import { FavoriteButton } from './FavoriteButton';
import { Icon } from './Icon';

const priceFormatter = new Intl.NumberFormat('es-ES', { style: 'currency', currency: 'EUR' });

// El perfil público (US-01.4) lista objetos sin categoría ni distancia: la tarjeta sirve para los dos.
type CardItem = Omit<SearchItem, 'category' | 'distanceKm'> & {
  category?: SearchItem['category'];
  distanceKm?: SearchItem['distanceKm'];
};

// Distancia al barrio elegido en los filtros (US-03.08, #629): «en este barrio» si es el mismo
// (0 km) y «a 2,2 km» si no, con espacios duros para que no se parta. Generado con asistencia de IA
// (Claude) – revisado por Kai Oliveros, 13/12/2026.
const NO_BREAK_SPACE = '\u00a0';

function distanceLabel(distanceKm: number): string {
  if (distanceKm === 0) return 'en este barrio';
  return `a ${formatDistance(distanceKm)}`.replaceAll(' ', NO_BREAK_SPACE);
}

type ItemCardProps = {
  item: CardItem;
  headingLevel?: 'h2' | 'h3';
  // Sin corazón en los objetos propios (US-02.06): en el perfil propio son todos suyos.
  favorite?: boolean;
  // «Mis favoritos» (US-02.07) pone su propio corazón, que quita el objeto de la lista.
  heart?: ReactNode;
  // Pausado (US-02.07): sale con «Pausado» y sin enlace, porque su ficha solo la ve su dueño.
  paused?: boolean;
};

// Tarjeta de objeto del inicio y de la búsqueda. El enlace está en el título y se estira por CSS
// a toda la tarjeta, para que su nombre accesible siga siendo solo el título del objeto.
export function ItemCard({
  item,
  headingLevel: Heading = 'h2',
  favorite = true,
  heart,
  paused = false,
}: ItemCardProps) {
  return (
    <li
      className={`search-result-card card item-card ${paused ? 'item-card-paused' : 'card-hover'}`}
    >
      <div className="item-card-media">
        {item.photo ? (
          <img src={item.photo} alt={item.title} loading="lazy" />
        ) : (
          <div className="item-card-no-photo" role="img" aria-label="Sin foto">
            <Icon name={item.category ? categoryIcon(item.category.name) : 'image'} size="3rem" />
          </div>
        )}
      </div>
      {heart ?? (favorite && <FavoriteButton itemId={item.id} className="item-card-favorite" />)}
      <div className="item-card-body">
        <Heading className="item-card-title">
          {paused ? (
            item.title
          ) : (
            <Link to={`/objetos/${item.id}`} className="item-card-link">
              {item.title}
            </Link>
          )}
        </Heading>
        {paused && (
          <p className="item-card-status">
            <span className="badge badge-warning">
              <Icon name="pause" />
              Pausado
            </span>
          </p>
        )}
        <p className="item-card-price">{priceFormatter.format(Number(item.dailyPrice))} / día</p>
        {typeof item.distanceKm === 'number' ? (
          // Con distancia, la categoría baja a otra línea para que quepa.
          <>
            <p className="item-card-meta">
              <Icon name="location_on" size="1rem" />
              <span>{`${item.neighborhood} · ${distanceLabel(item.distanceKm)}`}</span>
            </p>
            {item.category && (
              <p className="item-card-meta item-card-category">{item.category.name}</p>
            )}
          </>
        ) : (
          <p className="item-card-meta">
            <Icon name="location_on" size="1rem" />
            <span>
              {item.category ? `${item.neighborhood} · ${item.category.name}` : item.neighborhood}
            </span>
          </p>
        )}
        {paused && <p className="item-card-paused-hint">Ahora no se puede alquilar.</p>}
      </div>
    </li>
  );
}

type ItemGridSkeletonProps = {
  count: number;
};

// Cuadrícula de tarjetas vacías mientras llegan los objetos.
export function ItemGridSkeleton({ count }: ItemGridSkeletonProps) {
  return (
    <ul className="item-grid" aria-hidden="true">
      {Array.from({ length: count }, (_, index) => (
        <li className="card item-card" key={index}>
          <div className="skeleton item-card-media" />
          <div className="item-card-body">
            <div className="skeleton item-card-skeleton-line" />
            <div className="skeleton item-card-skeleton-line item-card-skeleton-short" />
          </div>
        </li>
      ))}
    </ul>
  );
}
