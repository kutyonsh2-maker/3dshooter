import { defineConfig } from 'vite'

export default defineConfig({
  server: {
    proxy: {
      // proxy socket.io websocket and http requests to backend
      '/socket.io': {
        target: 'http://localhost:4532',
        ws: true,
        changeOrigin: true
      }
    }
  }
})
