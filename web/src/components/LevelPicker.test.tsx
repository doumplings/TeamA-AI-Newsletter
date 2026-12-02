// written by: Derek Oum, Paulen Chhun
// tested by: Kim Seng Srun
// debugged by: Sokhom Sidhisakdeh Chhin
import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { describe, expect, it, vi } from 'vitest';
import { LevelPicker } from './LevelPicker';

// Three buttons instead of a slider for the importance threshold (Section 10.2, Change 6).
describe('LevelPicker', () => {
  it('UT-22: shows the chosen threshold and reports a new one in one click', async () => {
    const onChange = vi.fn();
    render(<LevelPicker name="Threshold" value="high" onChange={onChange} />);
    const radios = screen.getAllByRole('radio');
    expect(radios).toHaveLength(3);
    expect(radios.filter((r) => r.getAttribute('aria-checked') === 'true')).toHaveLength(1);
    await userEvent.click(radios[2]);
    expect(onChange).toHaveBeenCalledWith('low');
  });

  it('UT-22: a channel can fall back to the default level, which names it', async () => {
    const onChange = vi.fn();
    render(<LevelPicker name="Channel level" value="medium" onChange={onChange} allowDefault defaultLevel="high" />);
    const def = screen.getAllByRole('radio')[0];
    expect(def).toHaveTextContent(/Default/);
    await userEvent.click(def);
    expect(onChange).toHaveBeenCalledWith(null);
  });
});
