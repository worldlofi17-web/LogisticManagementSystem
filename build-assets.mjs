import { copyFileSync } from "node:fs";

// Vercel serves public assets separately from the Express function.
copyFileSync("node_modules/lucide/dist/umd/lucide.min.js", "public/icons.js");
copyFileSync(
  "node_modules/@fontsource-variable/inter/files/inter-latin-wght-normal.woff2",
  "public/font.woff2",
);
