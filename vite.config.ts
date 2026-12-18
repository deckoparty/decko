import { defineConfig } from "vite";
import react from "@vitejs/plugin-react";
import path from "node:path";
import process from "node:process";

const host = process.env.TAURI_DEV_HOST;

export default defineConfig(() => ({
	plugins: [react()],
	define: {
		__DECKO_ACCOUNT_USAGE__: JSON.stringify(process.env.DECKO_PPT_USAGE_V1 === "1"),
		__DECKO_PRODUCT_SIGNALS__: JSON.stringify(process.env.DECKO_PPT_SIGNALS_V1 === "reviewed-direct-default-on-v1" &&
			process.env.DECKO_PPT_USAGE_V1 !== "1" && process.env.DECKO_CLOUD_SYNC_URL === "https://sync.decko.party"),
		__DECKO_CLOUD_READY__: JSON.stringify(process.env.DECKO_CLOUD_SYNC_URL === "https://sync.decko.party") },
	resolve: { alias: { "@": path.resolve(__dirname, "./src") } },
	clearScreen: false,
	build: { chunkSizeWarningLimit: 1600 },
	server: {
		// Tauri 가 고정 포트를 기다린다 — 포트가 차 있으면 다른 포트로 넘어가지 않고 실패해야 한다.
		port: 1424,
		strictPort: true,
		host: host || false,
		hmr: host ? { protocol: "ws", host, port: 1425 } : undefined,
		watch: { ignored: ["**/src-tauri/**"] },
	},
}));
