/** @type {import('tailwindcss').Config} */
module.exports = {
  content: ["./app/**/*.{js,ts,jsx,tsx}", "./components/**/*.{js,ts,jsx,tsx}"],
  theme: {
    extend: {
      colors: {
        primary: "#0058be",
        surface: "#faf8ff",
        card: "#ffffff",
        muted: "#e2e7ff",
        border: "#c2c6d6",
        text: "#131b2e",
        subtle: "#424754",
        success: "#006b5f",
        danger: "#ba1a1a"
      },
      fontFamily: {
        sans: ["Inter", "sans-serif"],
        heading: ["Geist", "sans-serif"]
      }
    },
  },
  plugins: [],
};
