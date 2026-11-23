import type { NextConfig } from "next";

const nextConfig: NextConfig = {
  /* config options here */
  cacheComponents: true,
  // Endereços antigos: as notas agora ficam em /notas/{nfse,nfe,cte}.
  async redirects() {
    return [
      { source: "/nfse", destination: "/notas/nfse", permanent: false },
      { source: "/notas", destination: "/notas/nfse", permanent: false },
    ];
  },
  partialPrefetching: true,
  turbopack: {
    rules: {
      "*.css": {
        loaders: ["@tailwindcss/turbopack"],
        as: "*.css",
      },
    },
  },
};

export default nextConfig;
