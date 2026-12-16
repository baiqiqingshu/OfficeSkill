import { defineConfig } from 'vite'

export default defineConfig({
  base: '/',
  resolve: {
    alias: {
      vue: 'vue/dist/vue.esm-bundler.js'
    }
  },
  define: {
    __VUE_OPTIONS_API__: true,
    __VUE_PROD_DEVTOOLS__: false,
    __VUE_PROD_HYDRATION_MISMATCH_DETAILS__: false
  },
  // 仅开发联调：`npx vite --port 5199` 时把后端接口转发到 `project_board preview --port 18999`（不影响 build）
  server: {
    proxy: {
      '/api': { target: process.env.FB_DEV_TARGET || 'http://127.0.0.1:18999', changeOrigin: false },
      '/custom': { target: process.env.FB_DEV_TARGET || 'http://127.0.0.1:18999', changeOrigin: false }
    }
  },
  build: {
    target: ['chrome80', 'edge79', 'firefox78'],
    chunkSizeWarningLimit: 4000
  }
})
