# Forma — AI 3D Studio

A chat-driven 3D modeling web app. Describe a model or an edit in the copilot panel, and the scene updates live. Built with React 19, Vite, TypeScript, Three.js, React Three Fiber, and the Vercel AI SDK.

## Run

```bash
bun install
bun run dev        # http://127.0.0.1:5173
```

Production build:

```bash
bun run build
bun run start      # http://127.0.0.1:3000 (set PORT to change it)
```

Type check: `bun run typecheck`.

## AI modes

- **Local demo engine (default, no key needed).** Builds 9 starter models (rocket, cabin, robot, car, planet, snowman, chair, table, mug), adds primitives, recolors and re-materials parts, moves/rotates/scales, duplicates and deletes. It is deterministic and handles common phrasing, but it is not a general-purpose model.
- **Cloud AI (optional).** Copy `.env.example` to `.env` and set `OPENAI_API_KEY` or `ANTHROPIC_API_KEY`. Optional: `OPENAI_MODEL`, `OPENAI_BASE_URL`, `ANTHROPIC_MODEL`. The server sends the conversation and current scene to the model with a structured output schema, applies the returned operations, and falls back to the local engine if the call fails. Keys stay on the server.

`GET /api/chat` reports the active mode (`local` or `ai`) and the available providers.

Each account can pick an AI provider in **Account settings**: Auto (server default), Local demo engine, OpenAI or Anthropic. Cloud choices are enabled only when the server has the matching key. The choice is sent with each chat request; if the chosen provider is unavailable, the server uses the local engine.

## Studio controls

- **Viewport:** drag to orbit, scroll to zoom, click a part to select it. Tools: Select (`V`), Move (`G`), Rotate (`R`), Scale (`S`). Shading modes: Studio, Clay, Blueprint wireframe. Grid toggle, fit-to-view, fullscreen.
- **Inspector:** color swatches and custom color, material presets (Matte, Plastic, Metal, Glass, Glow), numeric position/rotation/scale, duplicate and delete.
- **Scene panel:** outliner, add-shape tray (box, sphere, cylinder, cone, torus, capsule, wedge).
- **History:** undo/redo buttons and `Cmd/Ctrl+Z` / `Shift+Cmd/Ctrl+Z`. `Delete`/`Backspace` removes the selected part. `Esc` clears selection and closes panels.
- **Model gallery:** click the **forma** link in the top left to leave the studio and see all your models as 3D preview cards. Click a card to open that model in the studio. Click the big **New model** plus card to start a new empty model in the studio. Click **forma** again (or press `Esc`) to go back to the studio. Each account can hold up to 24 models.
- **Accounts:** the account button in the top bar switches between local accounts, opens account settings and shows the theme control. **Account settings** lets you create an account, edit its profile, choose its AI provider and set its theme. Each account keeps its own models, chat history, theme and AI provider in this browser. Accounts have no password and do not sync between browsers.
- **Theme:** System (follows the OS light/dark setting), Light or Dark. Set it per account in the account menu or account settings, or click the theme icon in the top bar to cycle.
- **Export:** binary glTF (`.glb`) for Blender, web and AR, or scene JSON with parts, colors and transforms.
- **Responsive:** on narrow screens the scene and copilot panels become drawers, toggled from the top bar.

## Project layout

```
src/
  App.tsx                 studio state, history, chat, export, shortcuts
  components/             Viewport, TopBar, Sidebar, Copilot, Gallery, AccountModal, ShapeGlyph
  scene/                  types, presets, operations, localEngine
  lib/                    accounts, theme, download helpers
  styles.css              design system and responsive layout
server/
  schema.ts               structured AI output schema
  chat.ts                 AI call, fallback, request sanitization
server.ts                 production static server
vite.config.ts            dev server plus /api/chat middleware
```

## Notes

- Accounts, models, scenes and chat history are saved in browser `localStorage` under `forma.accounts.v1`. The first visit creates a local Guest account with the starter rocket. Reloading restores the active account and model.
- Without a cloud key, freeform prompts outside the local engine's vocabulary get a short explanation and suggested prompts.
