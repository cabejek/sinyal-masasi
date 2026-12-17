import { defineConfig, loadEnv } from 'vite';
import { tanstackStart } from '@tanstack/react-start/plugin/vite';
import tailwindcss from '@tailwindcss/vite';
import tsconfigPaths from 'vite-tsconfig-paths';
import react from '@vitejs/plugin-react';
import { nitro } from 'nitro/vite';

export default defineConfig(({ mode }) => {
  // .env.local anahtarlarını yalnızca sunucu çalışma ortamına yükle; VITE_ öneki olmadan istemciye açılmaz.
  Object.assign(process.env, loadEnv(mode, process.cwd(), ''));
  return {
    plugins: [tailwindcss(), tsconfigPaths(), tanstackStart(), react(), nitro({ serverDir: 'server' })],
    server: { host: '0.0.0.0', port: 8080 },
  };
});
