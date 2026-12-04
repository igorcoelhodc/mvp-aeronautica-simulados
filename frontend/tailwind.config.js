/** @type {import('tailwindcss').Config} */
module.exports = {
  content: [
    './**/*.html',
    './js/**/*.js',
  ],
  theme: {
    extend: {
      colors: {
        primary: '#1E88E5',
        secondary: '#00E5FF',
        accent: '#FF6D00',
        cloud: '#FAFAFA',
        carbon: '#2C3E50',
      },
      fontFamily: {
        poppins: ['Poppins', 'sans-serif'],
        inter: ['Inter', 'sans-serif'],
      },
      boxShadow: {
        glass: '0 8px 32px 0 rgba(30, 136, 229, 0.1)',
        glow: '0 0 20px rgba(255, 109, 0, 0.4)',
      },
    },
  },
  plugins: [],
};
