import { defineConfig, minimal2023Preset } from '@vite-pwa/assets-generator/config';

// Master terracotta gouache artwork lives in assets/app-icon-source.png.
export default defineConfig({
  preset: {
    ...minimal2023Preset,
    apple: { ...minimal2023Preset.apple, padding: 0, resizeOptions: { background: '#CC8D5A' } },
    maskable: { ...minimal2023Preset.maskable, padding: 0.14, resizeOptions: { background: '#CC8D5A' } },
  },
  images: ['assets/app-icon-source.png'],
});
