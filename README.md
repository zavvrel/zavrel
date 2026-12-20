# Zavrel

The home page is a gift site. Thornbrawl lives at `/game/` and runs independently in the browser. Neither frontend needs a build step.

## Local development

Run `python -m http.server 8000 --bind 127.0.0.1` from the repository root and open [Thornbrawl](http://127.0.0.1:8000/game/). Serve the files over HTTP so the browser can resolve the native modules. Append `#touch=1` to show mobile controls or `#seed=123` to repeat a seed.

The static server shows fallback content on the home page. Vercel proxies saved content and images to the separate Flask service and redirects the editor there. See the [backend guide](backend/README.md) for service configuration and deployment.

## Game code

- `game/index.html` and `game/style.css` define the interface.
- `game/main.js` runs the simulation, coordinates screens and saves a local checkpoint at each wave boundary.
- `game/core/` contains rendering, meshes, sound, key bindings, theme and storage.
- `game/data/` defines brawlers, enemies, maps and upgrades.
- `game/systems/` contains enemy behavior, combat calculations, wave composition and card selection.
- `game/ui/` renders menus, the leaderboard and HUD details.

The checkpoint replays the start of the saved wave. It keeps the build, resources, score and queued enemies. It rebuilds the arena, requeues surviving enemies and resets temporary effects. Finishing or quitting clears the checkpoint.

## Tests

Use Node 24 and an installed Google Chrome. From the repository root run `npm ci --prefix tests` and `npm test --prefix tests`. The browser tests use local files and isolated browser storage. For just the rules run `node --test tests/rules.test.mjs`.

In a Python virtual environment run `python -m pip install -r backend/requirements.txt` and `python -m pytest backend -q`. The tests use temporary data.

## Deployment

Open a PR against `main` to get a Vercel preview. Merging to `main` deploys the static site and game. Check `/game/` and the home page on the production domain. Backend releases are separate. The design chooser in `designs.html` is a local reference excluded from production.
