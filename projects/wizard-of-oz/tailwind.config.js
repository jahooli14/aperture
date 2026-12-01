/** @type {import('tailwindcss').Config} */
export default {
  content: [
    "./index.html",
    "./src/**/*.{js,ts,jsx,tsx}",
  ],
  theme: {
    extend: {
      fontFamily: {
        serif: ['"Fraunces"', 'Georgia', 'Cambria', '"Times New Roman"', 'serif'],
        sans: ['"Plus Jakarta Sans"', '-apple-system', 'BlinkMacSystemFont', 'sans-serif'],
      },
      colors: {
        primary: {
          50: '#FDF5F0',
          100: '#FAE8DD',
          200: '#F4CEB8',
          300: '#EBA985',
          400: '#DE8154',
          500: '#C8663B',
          600: '#B0522B',
          700: '#914122',
          800: '#75351D',
          900: '#5E2C1A',
        },
        linen: {
          50: '#FAF7F2',
          100: '#F3EDE3',
          200: '#E8DFD1',
          300: '#D8CBB8',
          400: '#BFB09A',
        },
        ink: {
          400: '#9A8F82',
          500: '#6E655B',
          700: '#3D3730',
          900: '#1F1C18',
        },
        sage: {
          50: '#F3F7F4',
          100: '#E3EDE5',
          200: '#C5DAC9',
          500: '#5E8066',
          600: '#4A6951',
          700: '#3B5441',
        },
        gold: {
          50: '#FCF8EC',
          100: '#F8EED1',
          200: '#F0DAA0',
          500: '#C9902C',
          600: '#A8751E',
        },
      },
      boxShadow: {
        soft: '0 2px 12px rgba(31, 28, 24, 0.05)',
        card: '0 6px 24px rgba(31, 28, 24, 0.06)',
        elevated: '0 14px 36px rgba(31, 28, 24, 0.10)',
        warm: '0 8px 24px rgba(176, 82, 43, 0.22)',
      },
    },
  },
  plugins: [],
}
