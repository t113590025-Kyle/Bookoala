import { defineConfig } from 'vite'
import vue from '@vitejs/plugin-vue'
import tailwindcss from '@tailwindcss/vite'

export default defineConfig({
  base: '/Bookoala/', // 這行極重要！讓 GitHub Pages 抓得到網頁資源
  plugins: [vue(), tailwindcss()],
})