import tailwindcss from "@tailwindcss/vite";
import react from "@vitejs/plugin-react";
import { defineConfig } from "vite";

export default defineConfig({
  plugins: [react(), tailwindcss()],
  // The tiler is most of the bundle (about 600 kB before gzip); raise the warning above it.
  build: { chunkSizeWarningLimit: 800 },
});
