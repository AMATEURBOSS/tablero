import react from '@vitejs/plugin-react'
import { defineConfig } from 'vite'

// base './' lets the site work under any GitHub Pages address.
export default defineConfig({ base: './', plugins: [react()] })
