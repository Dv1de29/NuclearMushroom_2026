# Local Caddy Root CA Certificate

To make the Android dev client trust your local Caddy HTTPS reverse proxy (`https://10.0.2.2`):

1. Start the Docker stack so Caddy initializes its local CA:
   ```bash
   docker compose up -d
   ```
2. Export Caddy's local root CA certificate into `nuclearMushroom/certs/caddy-root.crt`:
   - macOS / Linux / Git Bash:
     ```bash
     ./scripts/export-caddy-cert.sh
     ```
   - Windows PowerShell:
     ```powershell
     docker compose cp caddy:/data/caddy/pki/authorities/local/root.crt nuclearMushroom/certs/caddy-root.crt
     ```
3. Regenerate the native Android config and rebuild the dev client:
   ```bash
   cd nuclearMushroom
   npm run prebuild
   npm run android
   ```

The Expo config plugin (`plugins/withCaddyNetworkSecurityConfig.js`) automatically embeds `caddy-root.crt` as `@raw/caddy_root` and wires `android:networkSecurityConfig="@xml/network_security_config"` without manual edits to `android/`. If `caddy-root.crt` is not present, the plugin safely no-ops. `*.crt` files in this folder are gitignored because each machine's local Caddy CA is unique.
