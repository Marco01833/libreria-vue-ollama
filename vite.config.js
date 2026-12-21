import { defineConfig } from 'vite'
import vue from '@vitejs/plugin-vue'

// Proxy de desarrollo: /ollama -> puente local (quita el prefijo /ollama)
export default defineConfig({
  plugins: [vue()],
  server: {
    //host: '0.0.0.0',
    proxy: {
      '/ollama': {
        target: 'http://127.0.0.1:11435',
        changeOrigin: true,
        rewrite: (path) => path.replace(/^\/ollama/, ''),
      },
    },
  },
})
