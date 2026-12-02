// written by: Kim Seng Srun
// tested by: Paulen Chhun
// debugged by: Derek Oum
import { useEffect, useRef, useState, type ClipboardEvent, type KeyboardEvent } from 'react';

const LENGTH = 6;

/**
 * Six boxes for the verification code (Section 10.2, Change 3):
 *  - the cursor starts in the first box
 *  - typing moves to the next box, Backspace moves back
 *  - pasting a whole code, or the phone autofilling it, fills every box
 *  - onComplete fires by itself after the 6th digit, so there is no "Verify" click
 *
 * To clear it (for example after a wrong code), change its `key` prop.
 */
export function CodeInput({ onComplete, disabled = false }: { onComplete: (code: string) => void; disabled?: boolean }) {
  const [digits, setDigits] = useState<string[]>(Array(LENGTH).fill(''));
  const refs = useRef<(HTMLInputElement | null)[]>([]);

  useEffect(() => {
    refs.current[0]?.focus();
  }, []);

  function update(next: string[]) {
    setDigits(next);
    if (next.every((d) => d !== '')) onComplete(next.join(''));
  }

  function handleChange(i: number, value: string) {
    let typed = value.replace(/\D/g, '');
    // Typing next to the digit already in the box gives two digits: keep the new one.
    if (typed.length === 2 && digits[i] && typed.includes(digits[i])) typed = typed.replace(digits[i], '');
    // Several digits at once (phone code autofill, or keys typed faster than focus moves):
    // fill this box and the ones after it, as paste does.
    const next = [...digits];
    if (!typed) next[i] = '';
    for (let k = 0; k < typed.length && i + k < LENGTH; k++) next[i + k] = typed[k];
    update(next);
    if (typed) refs.current[Math.min(i + typed.length, LENGTH - 1)]?.focus();
  }

  function handleKeyDown(i: number, e: KeyboardEvent<HTMLInputElement>) {
    if (e.key === 'Backspace' && !digits[i] && i > 0) {
      refs.current[i - 1]?.focus();
    } else if (e.key === 'ArrowLeft' && i > 0) {
      refs.current[i - 1]?.focus();
    } else if (e.key === 'ArrowRight' && i < LENGTH - 1) {
      refs.current[i + 1]?.focus();
    }
  }

  function handlePaste(e: ClipboardEvent<HTMLInputElement>) {
    const pasted = e.clipboardData.getData('text').replace(/\D/g, '').slice(0, LENGTH);
    if (!pasted) return;
    e.preventDefault();
    const next = Array(LENGTH).fill('').map((_, i) => pasted[i] ?? '');
    update(next);
    refs.current[Math.min(pasted.length, LENGTH - 1)]?.focus();
  }

  return (
    <div className="flex justify-center gap-2" role="group" aria-label="6-digit code">
      {digits.map((d, i) => (
        <input
          key={i}
          ref={(el) => {
            refs.current[i] = el;
          }}
          value={d}
          onChange={(e) => handleChange(i, e.target.value)}
          onKeyDown={(e) => handleKeyDown(i, e)}
          onPaste={handlePaste}
          onFocus={(e) => e.target.select()}
          disabled={disabled}
          inputMode="numeric"
          autoComplete={i === 0 ? 'one-time-code' : 'off'}
          maxLength={LENGTH}
          aria-label={`Digit ${i + 1}`}
          className="h-12 w-10 rounded-lg border border-slate-300 text-center text-lg font-semibold text-slate-900 focus:border-indigo-500 focus:outline-none focus:ring-2 focus:ring-indigo-500/20 disabled:bg-slate-50 sm:h-14 sm:w-12"
        />
      ))}
    </div>
  );
}
