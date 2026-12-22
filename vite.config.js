import { defineConfig } from 'vite';
import react from '@vitejs/plugin-react';

export default defineConfig({
  plugins: [react()],
  base: './',
  build: { rollupOptions: { input: ['index.html', 'regarder.html'] } }, // l'appli + la page web des amis // chemins relatifs : nécessaire pour charger dist/ depuis Electron
  server: { host: '127.0.0.1', port: 5173, strictPort: true },
});
