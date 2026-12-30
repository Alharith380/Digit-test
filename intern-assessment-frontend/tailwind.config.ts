import type { Config } from "tailwindcss";

export default {
  content: ["./app/**/*.{ts,tsx}", "./components/**/*.{ts,tsx}"],
  theme: {
    extend: {
      colors: {
        primary: { DEFAULT: "#115e59", foreground: "#fff" },
        secondary: { DEFAULT: "#ccfbf1", foreground: "#134e4a" },
        destructive: { DEFAULT: "#b91c1c", foreground: "#fff" },
        accent: { DEFAULT: "#f0fdfa", foreground: "#134e4a" },
        card: { DEFAULT: "#fff", foreground: "#0f172a" },
        background: "#fff",
        foreground: "#0f172a",
        input: "#d6d3d1",
        ring: "#0f766e",
        "muted-foreground": "#64748b",
      },
    },
  },
  plugins: [],
} satisfies Config;
