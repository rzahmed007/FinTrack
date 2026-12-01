/** @type {import('tailwindcss').Config} */
module.exports = {
  content: [
    './app/**/*.{js,jsx,ts,tsx}',
    './src/**/*.{js,jsx,ts,tsx}',
  ],
  presets: [require('nativewind/preset')],
  darkMode: 'class',
  theme: {
    extend: {
      fontFamily: {
        sans: ['Manrope_400Regular'],
        medium: ['Manrope_500Medium'],
        semibold: ['Manrope_600SemiBold'],
        bold: ['Manrope_700Bold'],
        extrabold: ['Manrope_800ExtraBold'],
      },
      colors: {
        light: {
          background: '#FFFFFF',
          primary: '#000000',
          surface: '#F7F7F7',
          card: '#FFFFFF',
          text: '#171717',
          secondary: '#737373',
          border: '#E5E5E5',
        },
        dark: {
          background: '#0A0A0A',
          primary: '#FFFFFF',
          surface: '#171717',
          card: '#171717',
          text: '#FFFFFF',
          secondary: '#A3A3A3',
          border: '#303030',
        },
      },
      borderRadius: {
        card: '24px',
        pill: '9999px',
      },
    },
  },
  plugins: [],
};
