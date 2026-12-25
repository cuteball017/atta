import type { Config } from "tailwindcss";

// Tailwind is available but the app styles primarily with CSS Modules. Color
// tokens live in src/app/globals.css as CSS variables and are mirrored here so
// utility classes can reference them too.
const config: Config = {
  content: [
    "./src/pages/**/*.{js,ts,jsx,tsx,mdx}",
    "./src/components/**/*.{js,ts,jsx,tsx,mdx}",
    "./src/app/**/*.{js,ts,jsx,tsx,mdx}",
  ],
  theme: {
    extend: {
      colors: {
        primary: "#F2506E",
        "primary-deep": "#D63A5A",
        tint: "#FFE3E9",
        "tint-light": "#FFF1F4",
        bg: "#FFF8F9",
        ink: "#2A2126",
        muted: "#A99AA0",
        line: "#F2E0E5",
      },
    },
  },
  plugins: [],
};
export default config;
