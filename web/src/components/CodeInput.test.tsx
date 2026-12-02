// written by: Derek Oum, Paulen Chhun
// tested by: Kim Seng Srun
// debugged by: Likheng Yeo
import { fireEvent, render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { describe, expect, it, vi } from 'vitest';
import { CodeInput } from './CodeInput';

const boxes = () => screen.getAllByRole('textbox');

// The six-box verification code input (Section 10.2, Change 3).
describe('CodeInput', () => {
  it('UT-21: the cursor starts in the first box and moves on as digits are typed', async () => {
    render(<CodeInput onComplete={() => {}} />);
    expect(boxes()[0]).toHaveFocus();
    await userEvent.keyboard('12');
    expect(boxes()[0]).toHaveValue('1');
    expect(boxes()[1]).toHaveValue('2');
    expect(boxes()[2]).toHaveFocus();
  });

  it('UT-21: the sixth digit submits by itself, once, with the whole code', async () => {
    const onComplete = vi.fn();
    render(<CodeInput onComplete={onComplete} />);
    await userEvent.keyboard('482913');
    expect(onComplete).toHaveBeenCalledTimes(1);
    expect(onComplete).toHaveBeenCalledWith('482913');
  });

  it('UT-21: pasting a code fills every box, ignoring spaces and dashes', async () => {
    const onComplete = vi.fn();
    render(<CodeInput onComplete={onComplete} />);
    await userEvent.paste('482-913');
    expect(boxes().map((b) => (b as HTMLInputElement).value).join('')).toBe('482913');
    expect(onComplete).toHaveBeenCalledWith('482913');
  });

  it('UT-21: a phone autofilling the code into one box fills all six (regression, PR #10)', () => {
    const onComplete = vi.fn();
    render(<CodeInput onComplete={onComplete} />);
    // Autofill puts the whole code into the first box in one change event.
    fireEvent.change(boxes()[0], { target: { value: '482913' } });
    expect(boxes().map((b) => (b as HTMLInputElement).value)).toEqual(['4', '8', '2', '9', '1', '3']);
    expect(onComplete).toHaveBeenCalledWith('482913');
  });

  it('UT-21: Backspace in an empty box goes back to the one before', async () => {
    render(<CodeInput onComplete={() => {}} />);
    await userEvent.keyboard('12');
    expect(boxes()[2]).toHaveFocus();
    await userEvent.keyboard('{Backspace}');
    expect(boxes()[1]).toHaveFocus();
  });

  it('letters are ignored', async () => {
    render(<CodeInput onComplete={() => {}} />);
    await userEvent.keyboard('a');
    expect(boxes()[0]).toHaveValue('');
    expect(boxes()[0]).toHaveFocus();
  });
});
