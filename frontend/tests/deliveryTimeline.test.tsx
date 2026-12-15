import { render, screen, within } from '@testing-library/react';
import { describe, expect, it } from 'vitest';
import { DeliveryTimeline } from '../src/components/DeliveryTimeline';

function items() {
  return within(screen.getByRole('list', { name: 'Estado de la entrega' })).getAllByRole(
    'listitem',
  );
}

describe('DeliveryTimeline', () => {
  it('es una lista ordenada con los cuatro pasos', () => {
    render(<DeliveryTimeline current="no_rider" />);

    const steps = items();
    expect(steps).toHaveLength(4);
    expect(screen.getByRole('list').tagName).toBe('OL');
    expect(steps[0]).toHaveTextContent('Buscando rider');
    expect(steps[1]).toHaveTextContent('Sin rider');
    expect(steps[2]).toHaveTextContent('Otra entrega');
    expect(steps[3]).toHaveTextContent('Elegida');
  });

  it('marca el paso actual con aria-current y los demás, no', () => {
    render(<DeliveryTimeline current="no_rider" />);

    const steps = items();
    expect(steps[1]).toHaveAttribute('aria-current', 'step');
    expect(steps.filter((step) => step.hasAttribute('aria-current'))).toHaveLength(1);
  });

  it('dice el estado de cada paso con texto oculto para el lector de pantalla', () => {
    render(<DeliveryTimeline current="no_rider" />);

    const steps = items();
    expect(steps[0]).toHaveTextContent(': completado');
    expect(steps[1]).toHaveTextContent(': paso actual');
    expect(steps[2]).toHaveTextContent(': pendiente');
    expect(steps[3]).toHaveTextContent(': pendiente');
    expect(steps[1]).toHaveClass('is-current');
  });

  it('enseña las horas que faltan junto a «Sin rider»', () => {
    render(<DeliveryTimeline current="no_rider" hoursLeft={18} />);

    expect(items()[1]).toHaveTextContent('Sin rider · 18 h');
  });

  it('no enseña horas si no se dan', () => {
    render(<DeliveryTimeline current="no_rider" hoursLeft={null} />);

    expect(items()[1]).not.toHaveTextContent('h');
  });

  it('da una etiqueta corta a los pasos que se acortan en pantallas estrechas', () => {
    render(<DeliveryTimeline current="no_rider" />);

    expect(screen.getByText('Rider')).toHaveAttribute('aria-hidden', 'true');
    expect(screen.getByText('Otra')).toHaveAttribute('aria-hidden', 'true');
    // «Sin rider» y «Elegida» ya son cortas.
    expect(screen.getAllByText('Sin rider')).toHaveLength(1);
    expect(screen.getAllByText('Elegida')).toHaveLength(1);
  });

  it('en «Otra entrega» completa los dos primeros pasos', () => {
    render(<DeliveryTimeline current="offered" hoursLeft={18} />);

    const steps = items();
    expect(steps[0]).toHaveClass('is-done');
    expect(steps[1]).toHaveClass('is-done');
    expect(steps[2]).toHaveClass('is-current');
    expect(steps[2]).toHaveAttribute('aria-current', 'step');
    expect(steps[3]).toHaveClass('is-upcoming');
  });

  it('en «Elegida» completa todos y deja el último como final', () => {
    render(<DeliveryTimeline current="chosen" />);

    const steps = items();
    expect(steps.slice(0, 3).every((step) => step.classList.contains('is-done'))).toBe(true);
    expect(steps[3]).toHaveClass('is-final');
    expect(steps[3]).toHaveTextContent(': completado');
  });

  it('en «Buscando rider» solo el primero es el actual', () => {
    render(<DeliveryTimeline current="searching" />);

    expect(items()[0]).toHaveAttribute('aria-current', 'step');
  });

  it('con failed acaba en «Sin elegir», el paso fallido', () => {
    render(<DeliveryTimeline current="offered" failed hoursLeft={3} />);

    const steps = items();
    expect(steps).toHaveLength(3);
    expect(steps[0]).toHaveClass('is-done');
    expect(steps[1]).toHaveClass('is-done');
    expect(steps[2]).toHaveClass('is-failed');
    expect(steps[2]).toHaveTextContent('Sin elegir');
    expect(steps[2]).toHaveTextContent(': no se eligió ninguna entrega');
    expect(steps.some((step) => step.hasAttribute('aria-current'))).toBe(false);
    // Las horas ya no tienen sentido.
    expect(steps[1]).not.toHaveTextContent('3 h');
  });
});
