import { defineConfig } from 'vite';
import react from '@vitejs/plugin-react';
import tailwindcss from '@tailwindcss/vite';

// GitHub Pages base-path safety:
// - CUSTOM_DOMAIN=true            -> '/'
// - GITHUB_REPOSITORY=owner/repo  -> '/repo/'
// - local dev                     -> '/'
function resolveBase(): string {
  if (process.env.CUSTOM_DOMAIN === 'true') return '/';
  const repo = process.env.GITHUB_REPOSITORY;
  if (repo && repo.includes('/')) return `/${repo.split('/')[1]}/`;
  return '/';
}

export default defineConfig({
  base: resolveBase(),
  plugins: [react(), tailwindcss()],
  build: {
    chunkSizeWarningLimit: 900,
  },
});
