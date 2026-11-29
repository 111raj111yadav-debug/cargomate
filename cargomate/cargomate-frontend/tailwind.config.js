/** @type {import('tailwindcss').Config} */
export default {
  content: [
    "./index.html",
    "./src/**/*.{js,ts,jsx,tsx}",
  ],
  theme: {
    extend: {
      colors: {
        cargomate: {
          orange: "#f97316",
          ember: "#ea580c",
          red: "#dc2626",
          navy: "#1e3a8a",
          sky: "#1d4ed8",
        },
      },
      boxShadow: {
        glow: "0 10px 24px rgba(249, 115, 22, 0.35)",
        card: "0 10px 26px rgba(15, 23, 42, 0.08)",
        modal: "0 30px 60px rgba(15, 23, 42, 0.35)",
      },
      borderRadius: {
        pill: "999px",
        modal: "22px",
      },
    },
  },
  plugins: [],
}
