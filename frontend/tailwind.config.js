/** @type {import('tailwindcss').Config} */
export default {
  content: [
    "./index.html",
    "./src/**/*.{js,ts,jsx,tsx}",
  ],
  theme: {
    extend: {
      fontFamily: {
        sans: ['Inter', 'system-ui', '-apple-system', 'sans-serif'],
        display: ['Plus Jakarta Sans', 'Inter', 'system-ui', 'sans-serif'],
      },
      colors: {
        raksha: {
          cream: '#FFF9F5',
          white: '#FFFFFF',
          peach: '#FCE9DD',
          light: '#F6B17A',
          orange: '#F28C45',
          dark: '#E87532',
          ink: '#202124',
          muted: '#737373',
          border: '#F0E5DD',
        },
        risk: {
          low: '#16A34A',
          moderate: '#EAB308',
          high: '#EA580C',
          critical: '#DC2626',
        },
      },
      boxShadow: {
        soft: '0 8px 30px -8px rgba(242, 140, 69, 0.14), 0 4px 12px -4px rgba(32, 33, 36, 0.05)',
        card: '0 4px 20px -4px rgba(32, 33, 36, 0.06), 0 1px 4px rgba(240, 229, 221, 0.8)',
      },
    },
  },
  plugins: [],
};
