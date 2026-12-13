import { fireEvent, render, screen } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import CustomReviewScheduleDialog from './CustomReviewScheduleDialog';

describe('CustomReviewScheduleDialog', () => {
  beforeEach(() => {
    vi.useFakeTimers({ toFake: ['Date'] });
    // Domingo 13 de diciembre de 2026, 10:00.
    vi.setSystemTime(new Date(2026, 11, 13, 10, 0));
  });
  afterEach(() => vi.useRealTimers());

  it('schedules a selected quick interval and closes the dialog', () => {
    const onOpenChange = vi.fn();
    const onSchedule = vi.fn();
    render(<CustomReviewScheduleDialog open onOpenChange={onOpenChange} onSchedule={onSchedule} />);

    fireEvent.click(screen.getByRole('button', { name: /^1 semana/ }));

    expect(onOpenChange).toHaveBeenCalledWith(false);
    expect(onSchedule).toHaveBeenCalledWith(10080);
  });

  it('shows under each shortcut when the card comes back', () => {
    render(<CustomReviewScheduleDialog open onOpenChange={() => {}} onSchedule={() => {}} />);

    expect(screen.getByRole('button', { name: /^1 hora/ })).toHaveTextContent('hoy, 11:00');
    expect(screen.getByRole('button', { name: /^3 días/ })).toHaveTextContent('mié, 16 dic');
  });

  it('converts a custom amount to minutes and says when it comes back', () => {
    const onSchedule = vi.fn();
    render(<CustomReviewScheduleDialog open onOpenChange={() => {}} onSchedule={onSchedule} />);

    fireEvent.change(screen.getByLabelText('Cantidad'), { target: { value: '3' } });
    fireEvent.click(screen.getByRole('button', { name: 'horas' }));

    expect(screen.getByText(/Vuelve/)).toHaveTextContent('Vuelve hoy a las 13:00');
    fireEvent.click(screen.getByRole('button', { name: 'Programar repaso' }));
    expect(onSchedule).toHaveBeenCalledWith(180);
  });

  it('steps the amount with the buttons and schedules with Enter', () => {
    const onSchedule = vi.fn();
    render(<CustomReviewScheduleDialog open onOpenChange={() => {}} onSchedule={onSchedule} />);

    fireEvent.click(screen.getByRole('button', { name: 'Uno más' }));
    fireEvent.click(screen.getByRole('button', { name: 'Uno más' }));
    expect(screen.getByLabelText('Cantidad')).toHaveValue('3');
    expect(screen.getByText(/Vuelve/)).toHaveTextContent('Vuelve el miércoles 16 de diciembre');

    fireEvent.submit(screen.getByLabelText('Cantidad'));
    expect(onSchedule).toHaveBeenCalledWith(4320);
  });

  it('keeps the button off for an empty amount', () => {
    render(<CustomReviewScheduleDialog open onOpenChange={() => {}} onSchedule={() => {}} />);

    fireEvent.change(screen.getByLabelText('Cantidad'), { target: { value: '' } });

    expect(screen.getByRole('button', { name: 'Programar repaso' })).toBeDisabled();
    expect(screen.getByText('Escribe un número entre 1 y 3650.')).toBeInTheDocument();
  });
});
