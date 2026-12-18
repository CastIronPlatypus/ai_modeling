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

`GET /api/chat` reports the active mode (`local` or `ai`).

## Studio controls

- **Viewport:** drag to orbit, scroll to zoom, click a part to select it. Tools: Select (`V`), Move (`G`), Rotate (`R`), Scale (`S`). Shading modes: Studio, Clay, Blueprint wireframe. Grid toggle, fit-to-view, fullscreen.
- **Inspector:** color swatches and custom color, material presets (Matte, Plastic, Metal, Glass, Glow), numeric position/rotation/scale, duplicate and delete.
- **Scene panel:** outliner, add-shape tray (box, sphere, cylinder, cone, torus, capsule, wedge).
- **History:** undo/redo buttons and `Cmd/Ctrl+Z` / `Shift+Cmd/Ctrl+Z`. `Delete`/`Backspace` removes the selected part. `Esc` clears selection and closes panels.
- **Export:** binary glTF (`.glb`) for Blender, web and AR, or scene JSON with parts, colors and transforms.
- **Responsive:** on narrow screens the scene and copilot panels become drawers, toggled from the top bar.

## Project layout

```
src/
  App.tsx                 studio state, history, chat, export, shortcuts
  components/             Viewport, TopBar, Sidebar, Copilot, ShapeGlyph
  scene/                  types, presets, operations, localEngine
  lib/                    download helpers
  styles.css              design system and responsive layout
server/
  schema.ts               structured AI output schema
  chat.ts                 AI call, fallback, request sanitization
server.ts                 production static server
vite.config.ts            dev server plus /api/chat middleware
```

## Notes

- The scene is not persisted; reloading starts from the starter rocket.
- Without a cloud key, freeform prompts outside the local engine's vocabulary get a short explanation and suggested prompts.
