export default {
  distDir: process.env.CORPOS_PREVIEW === "1" ? ".next-preview" : ".next",
  serverExternalPackages: ["@electric-sql/pglite"],
  devIndicators: false,
  poweredByHeader: false,
};
