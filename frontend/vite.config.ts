import { defineConfig } from "vite"
import react from "@vitejs/plugin-react"
import { VitePWA } from "vite-plugin-pwa"
import viteCompression from 'vite-plugin-compression';
import path from "path"

const pwaOptions = {
  registerType: "autoUpdate" as const,
  includeAssets: ["favicon.ico", "apple-touch-icon.png", "mask-icon.svg", "Logo.png"],
  manifest: {
    name: "N&N - Nudge & Nurture",
    short_name: "NN&N",
    description: "Nudge & Nurture Application",
    theme_color: "#ffffff",
    background_color: "#ffffff",
    display: "standalone" as const,
    orientation: "portrait" as const,
    scope: "/",
    start_url: "/",
    icons: [
      { src: "Logo.png", sizes: "192x192", type: "image/png" as const, purpose: "any" as const },
      { src: "Logo.png", sizes: "512x512", type: "image/png" as const, purpose: "any" as const },
      { src: "Logo.png", sizes: "512x512", type: "image/png" as const, purpose: "maskable" as const }
    ]
  },
  workbox: {
    globPatterns: ["**/*.{js,css,html,ico,png,svg,woff2}"],
    navigateFallback: "/index.html",
    // Allow all paths so /dashboard, /dashboard/hr, etc. get index.html (SPA)
    navigateFallbackAllowlist: [/^\//],
    navigateFallbackDenylist: [/^\/api\//, /\/registerSW\.js$/, /\/workbox-/, /\/sw\.js$/, /\/dev-sw\.js$/, /\.\w+$/],
    runtimeCaching: [
      {
        urlPattern: /^https:\/\/api\./i,
        handler: "NetworkFirst" as const,
        options: {
          cacheName: "api-cache",
          expiration: { maxEntries: 50, maxAgeSeconds: 60 * 60 * 24 },
          cacheableResponse: { statuses: [0, 200] }
        }
      }
    ]
  }
};

// In dev, strip manifest link so the browser doesn't show "Install" (PWA). Build keeps it.
function noPwaInDev(): import("vite").Plugin {
  return {
    name: "no-pwa-in-dev",
    transformIndexHtml: {
      order: "pre" as const,
      handler(html: string, ctx: { server?: unknown }) {
        if (ctx.server) {
          return html.replace(/<link[^>]*\brel=["']manifest["'][^>]*>\s*/i, "");
        }
        return html;
      },
    },
  };
}

// In dev, ensure SPA routes (e.g. /dashboard, /login) serve index.html so the app loads.
function spaFallback(): import("vite").Plugin {
  return {
    name: "spa-fallback",
    configureServer(server) {
      const handler = (req: { url?: string; method?: string }, res: { writableEnded?: boolean }, next: () => void) => {
        const pathname = (req.url ?? "").split("?")[0];
        const isViteInternal =
          pathname.startsWith("/@") ||
          pathname.startsWith("/node_modules/") ||
          pathname.startsWith("/src/") ||
          pathname.startsWith("/assets/");
        const hasExtension = /\.[a-zA-Z0-9]+$/.test(pathname);
        if (
          req.method === "GET" &&
          !res.writableEnded &&
          !isViteInternal &&
          !hasExtension
        ) {
          req.url = "/index.html" + (req.url?.includes("?") ? "?" + req.url.split("?")[1] : "");
        }
        next();
      };
      // Run first so /dashboard etc. are rewritten to /index.html before other middlewares
      (server.middlewares as any).stack.unshift({ route: "", handle: handler });
    },
  };
}

export default defineConfig(({ command }) => ({
  plugins: [
    react(),
    viteCompression(),
    noPwaInDev(),
    command === "serve" ? spaFallback() : null,
    // PWA only in production build. Dev server: no service worker, so /dashboard and all routes load normally.
    ...(command === "build" ? [VitePWA(pwaOptions)] : []),
  ].filter(Boolean),
  resolve: {
    alias: {
      "@": path.resolve(__dirname, "./src")
    }
  },
  build: {
    // Enable code splitting
    rollupOptions: {
      output: {
        manualChunks: {
          // Vendor chunks
          'react-vendor': ['react', 'react-dom', 'react-router-dom'],
          'ui-vendor': [
            '@radix-ui/react-dialog',
            '@radix-ui/react-dropdown-menu',
            '@radix-ui/react-label',
            '@radix-ui/react-slot',
            '@radix-ui/react-tabs'
          ],
          'dnd-vendor': [
            '@dnd-kit/core',
            '@dnd-kit/sortable',
            '@dnd-kit/utilities'
          ],
          'icons-vendor': ['lucide-react'],
          // Feature chunks (each dashboard lazy-loads its own chunk for faster /dashboard/hr etc.)
          'management': [
            './src/pages/ManageMentors',
            './src/pages/ManageMentees',
            './src/pages/ManagePrograms'
          ]
        },
        // Optimize chunk file names
        chunkFileNames: 'assets/js/[name]-[hash].js',
        entryFileNames: 'assets/js/[name]-[hash].js',
        assetFileNames: 'assets/[ext]/[name]-[hash].[ext]'
      }
    },
    // Optimize build performance
    target: 'esnext',
    minify: 'esbuild',
    cssMinify: true,
    // Increase chunk size warning limit
    chunkSizeWarningLimit: 1000,
    // Source maps for production debugging (can be disabled for smaller builds)
    sourcemap: false
  },
  // Optimize dev server (different port to avoid cached SW / issues on 5173)
  server: {
    port: 5174,
    strictPort: false,
    hmr: {
      overlay: true
    }
  },
  // Optimize dependencies pre-bundling
  optimizeDeps: {
    include: [
      'react',
      'react-dom',
      'react-router-dom',
      'lucide-react'
    ],
    exclude: []
  }
}))
