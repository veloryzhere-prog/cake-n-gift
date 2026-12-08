/** @type {import('tailwindcss').Config} */
export default {
  content: ['./index.html', './src/**/*.{js,ts,jsx,tsx}'],
  theme: {
    extend: {
      colors: {
        'brand-green': '#c4510b',
        'brand-green-50': '#fff1e8',
        'brand-orange': '#e23744',
        'brand-bg': '#ffffff',
        'brand-charcoal': '#242424',
        'brand-forest': '#222222',
        muted: '#68686c',
      },
      borderRadius: {
        lg: '0.75rem',
        xl: '1rem',
        '2xl': '1.25rem',
      },
      boxShadow: {
        'brand-sm': '0 4px 16px rgba(19, 47, 33, 0.055)',
        'brand-md': '0 14px 36px rgba(19, 47, 33, 0.11)',
      },
      fontFamily: {
        sans: ['Inter', 'system-ui', '-apple-system', 'sans-serif'],
      },
    },
  },
  plugins: [],
};
