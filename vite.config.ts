import react from '@vitejs/plugin-react'
import { defineConfig } from 'vite'

// GitHub Pages는 https://<user>.github.io/<repo>/ 아래에서 서비스되므로
// 배포 빌드에서는 BASE_PATH(예: /schedule/)를 받는다. 로컬 개발은 '/'.
export default defineConfig({
  base: process.env.BASE_PATH || '/',
  plugins: [react()],
})
