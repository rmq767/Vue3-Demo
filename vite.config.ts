import { defineConfig } from "vite";
import vue from "@vitejs/plugin-vue";
import AutoImport from "unplugin-auto-import/vite";
import Components from "unplugin-vue-components/vite";
import { ElementPlusResolver } from "unplugin-vue-components/resolvers";
import { resolve } from "path";
import UnoCSS from "unocss/vite";
import cesium from "vite-plugin-cesium";
import vueJsx from "@vitejs/plugin-vue-jsx";

const INVALID_CHAR_REGEX = /[\u0000-\u001F"#$&*+,:;<=>?[\]^`{|}\u007F]/g;
const DRIVE_LETTER_REGEX = /^[a-z]:/i;

// https://vitejs.dev/config/
export default defineConfig({
  plugins: [
    vue(),
    AutoImport({
      resolvers: [ElementPlusResolver()],
    }),
    Components({
      resolvers: [ElementPlusResolver()],
    }),
    UnoCSS(),
    cesium(),
    vueJsx(),
  ],
  resolve: {
    // ↓路径别名
    alias: {
      "@": resolve(__dirname, "./src"),
    },
  },
  css: {
    preprocessorOptions: {
      scss: {
        // 使用 Dart Sass 现代 API，避免 legacy-js-api 弃用警告
        api: "modern-compiler",
      },
    },
  },
  base: "./",
  build: {
    outDir: "docs",
    // docs 里同时存放学习路线、课程笔记和 Cesium 静态资源，构建时不要清空
    emptyOutDir: false,
    rollupOptions: {
      input: {
        index: "index.html",
      },
      // 静态资源分类打包
      output: {
        chunkFileNames: "static/js/[name]-[hash].js",
        entryFileNames: "static/js/[name]-[hash].js",
        assetFileNames: "static/[ext]/[name]-[hash].[ext]",
        // TODO: 处理GitHub Pages 部署 _plugin-vue_export-helper.js 404
        // https://github.com/rollup/rollup/blob/master/src/utils/sanitizeFileName.ts
        sanitizeFileName(name: any) {
          const match = DRIVE_LETTER_REGEX.exec(name);
          const driveLetter = match ? match[0] : "";
          // A `:` is only allowed as part of a windows drive letter (ex: C:\foo)
          // Otherwise, avoid them because they can refer to NTFS alternate data streams.
          return (
            driveLetter +
            name.slice(driveLetter.length).replace(INVALID_CHAR_REGEX, "")
          );
        },
        manualChunks(id: any) {
          if (!id.includes("node_modules")) return;
          // pnpm 的真实包路径在 .pnpm 之后，取第二段 node_modules 的包名
          const match = id.match(/\/node_modules\/(?!\.pnpm)([^/]+)\//);
          return match?.[1] ?? "vendor";
        },
        // manualChunks(id) {
        //   if (id.includes('node_modules')) {
        //     return id.toString().split('node_modules/')[1].split('/')[0].toString()
        //   }
        // }
      },
    },
  },
  server: {
    open: true,
    port: 5198,
  },
});
