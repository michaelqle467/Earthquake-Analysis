import { defineConfig } from "vite";

export default defineConfig({
  // The site reads its data straight from the repo's data/ folder, one level up
  server: { fs: { allow: [".."] } }
});
