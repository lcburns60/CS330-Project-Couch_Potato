import react from "@vitejs/plugin-react";
import {defineConfig} from "vite";

// https://vite.dev/config/
export default defineConfig({
    plugins: [react()],
    server: {
        //screams at us if we leave a port running in the background
        //that prevents the frontend from using port 5173
        port: 5173,
        strictPort: true // error out instead of silently picking another port
    }
});
