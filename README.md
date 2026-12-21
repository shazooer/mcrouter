# MCRouter-web

Motorcycle twisty-road router for North Texas, based on BRouter-Web. Bundles custom motorcycle `.brf` profiles and the North Texas route collection so friends can use it directly from GitHub Pages.

## Enable GitHub Pages
1. In the GitHub repo: **Settings → Pages → Source: GitHub Actions**.
2. Push to `main` (or run **Actions → Deploy MCRouter-web to GitHub Pages → Run workflow**).
3. The workflow builds the static site, copies `profiles/` into the deployed artifact, and publishes it.

## Add or update a `.brf` profile
1. Commit the `.brf` file to `profiles/` on `main`.
2. Add its name (without extension) to the `BR.conf.profiles` array in `config.js` and `config.template.js`.
3. Push; the workflow rebuilds and deploys automatically.
4. On GitHub Pages the app uses `https://brouter.de/brouter` for routing (zero server cost) and loads profiles from the relative `./profiles/` path, so it works under a repository subpath.

## Self-hosted router (optional)
To use your own `brouter-server` (or a Cloudflare Tunnel endpoint), edit the `else` branch in `config.js`:
- set `BR.conf.host` to your endpoint, e.g. `https://your-tunnel.example.com`
- keep or change `BR.conf.profilesUrl` as needed

## Install on Android
1. Open the GitHub Pages URL in Chrome on Android.
2. Tap the menu → **Add to Home Screen** (or use the install prompt).
3. Launch from the home screen for a fullscreen app-like experience.

Local development:
```
npm install
npm run build
node serve-brouter-web.js 8000
```
Then open `http://127.0.0.1:8000/`.
