// written by: Kim Seng Srun, Derek Oum
// tested by: Paulen Chhun
// debugged by: Sokhom Sidhisakdeh Chhin
/** @type {import('tailwindcss').Config} */
// Design tokens. Ink on cool paper; highlighter yellow ("mark") means one thing only:
// this story reaches you. The older pages use indigo-* classes, so indigo is remapped
// onto the ink scale and those pages pick up the same look without edits.
export default {
  content: ['./index.html', './src/**/*.{ts,tsx}'],
  theme: {
    extend: {
      colors: {
        ink: { DEFAULT: '#1A1F36', soft: '#3B4262', mute: '#5B6275' },
        paper: '#F5F6F8',
        rule: '#DDE1E8',
        mark: { DEFAULT: '#FFE14D', soft: '#FFF3B3', deep: '#C9A800' },
        indigo: {
          50: '#EEF0F6', 100: '#DFE2EE', 200: '#C3C8DC', 300: '#9CA3C2', 400: '#6E7699',
          500: '#3B4262', 600: '#1A1F36', 700: '#141830', 800: '#0F1226', 900: '#0A0C1A',
        },
      },
      fontFamily: {
        sans: ['"Schibsted Grotesk"', 'ui-sans-serif', 'system-ui', 'sans-serif'],
        serif: ['Newsreader', 'Georgia', 'serif'],
      },
      fontSize: {
        // A modular scale (ratio about 1.25) for headings; body stays at 15-16 px.
        display: ['3.6rem', { lineHeight: '1.02', letterSpacing: '-0.035em', fontWeight: '800' }],
        title: ['1.95rem', { lineHeight: '1.12', letterSpacing: '-0.02em', fontWeight: '750' }],
      },
    },
  },
  plugins: [],
};
