import { defineConfig } from 'vite';

const frozen = !!process.env.FROZEN;

export default defineConfig({
  server: frozen ? { hmr: false, watch: { ignored: ['**/*'] } } : undefined,
});
