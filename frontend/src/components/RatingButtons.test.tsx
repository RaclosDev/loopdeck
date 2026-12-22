import { render, screen, fireEvent } from '@testing-library/react';
import { describe, it, expect, vi } from 'vitest';
import RatingButtons from './RatingButtons';

describe('RatingButtons Component', () => {
  const mockIntervals = {
    1: '10m',
    2: '3h',
    3: '3d',
    4: '7d',
  };

  it('does not render if intervals are null', () => {
    const { container } = render(<RatingButtons intervals={null} onRate={() => {}} />);
    expect(container.firstChild).toBeNull();
  });

  it('renders correctly with given intervals', () => {
    render(<RatingButtons intervals={mockIntervals} onRate={() => {}} />);

    expect(screen.getByText('10 min')).toBeInTheDocument();
    expect(screen.getByText('3 h')).toBeInTheDocument();
    expect(screen.getByText('3 d')).toBeInTheDocument();
    expect(screen.getByText('7 d')).toBeInTheDocument();
  });

  it('calls onRate with correct rating when clicked', () => {
    const onRateMock = vi.fn();
    render(<RatingButtons intervals={mockIntervals} onRate={onRateMock} />);

    const goodButton = screen.getByText('3 d').closest('button');
    fireEvent.click(goodButton!);

    expect(onRateMock).toHaveBeenCalledWith(3);
  });

  it('opens the custom scheduling control', () => {
    const onCustomSchedule = vi.fn();
    render(
      <RatingButtons
        compact
        intervals={mockIntervals}
        onRate={() => {}}
        onCustomSchedule={onCustomSchedule}
      />,
    );

    fireEvent.click(
      screen.getByRole('button', { name: 'Elegir otro momento para repasar esta tarjeta' }),
    );

    expect(onCustomSchedule).toHaveBeenCalledOnce();
  });

  it('disables buttons when disabled prop is true', () => {
    render(<RatingButtons intervals={mockIntervals} onRate={() => {}} disabled={true} />);
    const buttons = screen.getAllByRole('button');
    buttons.forEach((button) => {
      expect(button).toBeDisabled();
    });
  });
});
