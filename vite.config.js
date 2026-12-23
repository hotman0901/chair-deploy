import { defineConfig } from 'vite';
import { roomMiddleware } from './src/room-server.js';

export default defineConfig({
  base: './',
  plugins: [{
    name: 'chair-rooms',
    configureServer(server) {
      server.middlewares.use(roomMiddleware());
    },
    configurePreviewServer(server) {
      server.middlewares.use(roomMiddleware());
    },
  }],
});
