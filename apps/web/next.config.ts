import type { NextConfig } from 'next';

const nextConfig: NextConfig = {
  // @rota/shared ships TypeScript source (no build step), so Next compiles it.
  transpilePackages: ['@rota/shared'],
  turbopack: {
    rules: {
      '*.css': { loaders: ['@tailwindcss/turbopack'], as: '*.css' },
    },
  },
};

export default nextConfig;
