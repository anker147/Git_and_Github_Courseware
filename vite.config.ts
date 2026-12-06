import { defineConfig } from 'vite'
import react from '@vitejs/plugin-react'
import tailwindcss from '@tailwindcss/vite'
import { viteSingleFile } from 'vite-plugin-singlefile'

// 产物是单个 HTML：课堂电脑双击就能打开，不需要服务器，也不访问网络。
export default defineConfig({
  base: './',
  plugins: [react(), tailwindcss(), viteSingleFile({ removeViteModuleLoader: true })],
  build: {
    target: 'es2022',
    chunkSizeWarningLimit: 5000,
  },
})
