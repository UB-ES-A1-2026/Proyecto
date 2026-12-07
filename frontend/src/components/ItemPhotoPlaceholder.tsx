// Generado con asistencia de IA (Claude) – revisado por Alex Matos, 07/12/2026
import type { ReactNode } from 'react';
import { categoryIcon } from '../utils/categoryIcons';
import { Icon } from './Icon';

type ItemPhotoPlaceholderProps = {
  // Nombre de la categoría del objeto. Sin él (la API no lo manda) sale el icono genérico de imagen.
  categoryName?: string;
  // Tamaño del icono. Sin él, el que fije el contenedor con --icon-size.
  size?: string;
  // Texto bajo el icono (la ficha del objeto). Sin texto, el marcador se anuncia como «Sin foto».
  children?: ReactNode;
  className?: string;
};

// US-03.07: el marcador de un objeto sin foto, el mismo en toda la app: el icono de su categoría
// sobre un fondo suave del color de la app. Rellena el contenedor de la foto.
export function ItemPhotoPlaceholder({
  categoryName,
  size,
  children,
  className,
}: ItemPhotoPlaceholderProps) {
  const classes = className ? `item-photo-placeholder ${className}` : 'item-photo-placeholder';
  const icon = <Icon name={categoryName ? categoryIcon(categoryName) : 'image'} size={size} />;

  if (children) {
    return (
      <div className={classes}>
        {icon}
        {children}
      </div>
    );
  }

  return (
    <div className={classes} role="img" aria-label="Sin foto">
      {icon}
    </div>
  );
}
