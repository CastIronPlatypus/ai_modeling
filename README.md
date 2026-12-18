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

## Accounts

- **Landing page:** visitors see a landing page with an overview of the app and a form to create an account or sign in.
- **Create account:** pick a username (3-24 letters, numbers, `_` or `-`) and a password (at least 8 characters). No email is needed.
- **Sessions:** sign-in uses an HttpOnly session cookie that lasts 30 days. Passwords are hashed with scrypt before they are saved.
- **Per-user data:** each account keeps its own models, gallery, chat history, theme, AI provider settings and API keys. New accounts start with an empty gallery.
- **Sign out:** use the account menu or Account settings.
- **Storage:** users, sessions, workspaces and API keys are saved in `data/forma.json` (gitignored). Set `FORMA_DATA_FILE` to use another path. Keep this file private because it holds saved API keys.
- `GET /api/auth/me` returns the signed-in user and workspace, or 401 when nobody is signed in.

## AI providers

Every chat message goes to the active AI model, with the current scene and conversation history. Forma has no keyword mode and does not force starter templates; the idea cards only send prompts to the model.

Each turn can run in several steps (up to 10). After every step the server applies the scene changes, streams a short progress message to the chat, and calls the model again with the updated scene and conversation. The turn ends when the model marks the work done, so large models can show progress while the scene builds up.

- **Scene queries and advanced modeling.** The model can run read-only scene queries (`find`, `bounds`, `overlaps`, `details`) and use the results on the next step. It can also apply boolean cut, union and intersect, merge parts, mirror across a plane, extrude 2D outlines, group and ungroup parts, bevel edges, and twist, taper or bend parts. Boolean, merge and mirror results are stored as baked mesh parts, so they render and export like other parts.
- **Viewport, screenshots, camera and animation.** The model can reposition your viewport, set a separate render camera, add Blender-style camera keyframes, set FPS and duration, and take a screenshot or render. Screenshots and renders are attached to the chat and shown back to the model on its next step, so it can inspect its own work.
- **Chat attachments.** Use the paperclip in the composer to attach up to four images or files. Images are sent to the model as images; text files are included in the prompt; other files are listed by name and size. Attachments stay visible in the chat.

- **Your own provider.** Open **Account settings → AI provider**. Each account saves its own keys and endpoint settings on the server:
  - **OpenAI** and **Anthropic:** paste a key and click **Save key**.
  - **OpenRouter:** paste a key and set the model name (default `openai/gpt-4o-mini`).
  - **Ollama:** runs models on your machine through Ollama's OpenAI-compatible API. Set the endpoint (default `http://127.0.0.1:11434/v1`) and model (default `llama3.2`). No API key is needed.
  - **Custom endpoint:** any OpenAI-compatible server. Set the endpoint URL (for example `https://example.com/v1`), model name and an optional API key.
  - Keys are never sent back to the browser. You can replace or remove a key at any time. Pick a provider, or leave **Auto** to use the first ready keyed provider or configured custom endpoint. If the selected provider has no key or endpoint yet, messages use the first ready provider. Ollama is only used when you pick it.
- **Optional server keys.** Copy `.env.example` to `.env` and set `OPENAI_API_KEY`, `ANTHROPIC_API_KEY` or `OPENROUTER_API_KEY` to provide a fallback key for all users. Optional: `OPENAI_MODEL`, `OPENAI_BASE_URL`, `ANTHROPIC_MODEL`, `OPENROUTER_MODEL`. A user's own key wins over the server key.
- The server sends the conversation and current scene to the model with a structured output schema and applies the returned operations. If the model call fails, the error appears in chat; there is no local fallback reply.
- If no provider is ready, chat asks you to add one in Account settings and the Copilot shows a notice.
- Custom endpoints and Ollama are called from the Forma server, so the server must be able to reach them. Only connect endpoints you trust.

`GET /api/chat?provider=<auto|openai|anthropic|openrouter|ollama|custom>` reports the active provider and available providers for the signed-in user. Chat requires a signed-in account.

## Studio controls

- **Viewport:** drag to orbit, scroll to zoom, click a part to select it. Tools: Select (`V`), Move (`G`), Rotate (`R`), Scale (`S`). Shading modes: Studio, Clay, Blueprint wireframe. Grid toggle, fit-to-view, fullscreen.
- **Camera and animation panel:** the floating panel at the bottom of the viewport edits the scene render camera (position, target, FOV). The render camera shows as a compact wireframe with a small camera body. Click the body or the **Render camera** row in the Scene outliner to select it, then press `Delete` or use the row's delete button to remove it. **Show camera** in the Camera panel brings it back. **Set from view** copies the current viewport angle into the render camera. **View** looks through the render camera; **Render** downloads a PNG from the render camera at the current frame; **Screenshot** downloads a PNG of the viewport. The timeline scrubs frames, plays the animation, and stores camera keyframes with smooth or linear easing. Use **Add key / Update key** at a frame, set **FPS** and **Frames**, or **Clear** all keys. Camera and animation are saved with the model.
- **Inspector:** color swatches and custom color, material presets (Matte, Plastic, Metal, Glass, Glow), numeric position/rotation/scale, duplicate and delete.
- **Scene panel:** outliner, add-shape tray (box, sphere, cylinder, cone, torus, capsule, wedge).
- **History:** undo/redo buttons and `Cmd/Ctrl+Z` / `Shift+Cmd/Ctrl+Z`. `Delete`/`Backspace` removes the selected part or camera. `Esc` clears selection and closes panels.
- **Model gallery:** click the **forma** link in the top left to leave the studio and see all your models as 3D preview cards. Click a card to open that model. Click the big **New model** plus card to start a new empty model. Each card has a three-dot menu with **Open in studio** and **Delete**. Delete asks for confirmation and works on any model, including the last one. Click **forma** again (or press `Esc`) to go back to the studio. Each account can hold up to 24 models.
- **Side panels:** drag the divider next to the Scene panel or the AI Copilot panel to change its width. Double-click a divider to reset it. When a divider has focus, the left and right arrow keys resize the panel. Widths are saved in the browser.
- **Account:** the account button in the top bar shows the signed-in username, opens Account settings (AI keys, providers and theme) and signs out.
- **Theme:** System (follows the OS light/dark setting), Light or Dark. The landing page follows the system theme. The studio uses the account theme, set in the account menu or Account settings, or cycled with the theme icon in the top bar.
- **Export:** binary glTF (`.glb`), Wavefront OBJ (`.obj`), binary STL (`.stl`), ASCII Universal Scene Description (`.usda`), or scene JSON with parts, colors and transforms. OBJ and STL contain geometry only; USDA also keeps part colors.
- **Responsive:** on narrow screens the scene and copilot panels become drawers, toggled from the top bar. The landing page stacks into one column.

## MCP server

Forma ships an authenticated stdio MCP server in `mcp/server.ts`. It acts on your account, so you can ask an MCP client to build models, edit parts, query the scene, set the camera, animate it, and render PNGs.

1. Start Forma (`bun run dev` or `bun run start`).
2. Open **Account settings → MCP access**, create a token, and copy it. The token is shown once and stored hashed.
3. Run the server with `FORMA_TOKEN` set to that token:

```bash
FORMA_TOKEN=forma_... bun run mcp
```

Set `FORMA_URL` when Forma is not at `http://127.0.0.1:5173`. The server sends `Authorization: Bearer <token>` on every request; requests without a valid token are rejected with 401.

Example MCP client configuration (use the same token in your client's environment):

```json
{
  "mcpServers": {
    "forma": {
      "command": "bun",
      "args": ["run", "/absolute/path/to/forma/mcp/server.ts"],
      "env": {
        "FORMA_URL": "http://127.0.0.1:5173",
        "FORMA_TOKEN": "forma_..."
      }
    }
  }
}
```

Tools: `list_models`, `get_model`, `create_model`, `delete_model`, `apply_operations`, `query_scene`, `set_camera`, `set_animation`, `set_camera_keyframe`, `render_model`. `render_model` returns the PNG as an MCP image and saves it to `renders/<model>-frame-<n>.png` unless `output_path` is given. Revoke a token at any time in **Account settings → MCP access**.

The same account API is available over HTTP with a bearer token:

- `GET/POST /api/models`, `GET/PATCH/DELETE /api/models/:id`
- `POST /api/models/:id/operations` for scene operations and queries
- `GET/POST /api/models/:id/render?frame=<n>&width=<w>&height=<h>` for a server-rendered PNG that does not need a browser
- `GET/POST /api/account/tokens`, `DELETE /api/account/tokens/:id`

## Project layout

```
src/
  App.tsx                 session check and auth shell
  components/             Studio, Landing, Viewport, CameraPanel, TopBar, Sidebar, Copilot, Gallery, AccountModal, ShapeGlyph
  scene/                  types, operations, camera (keyframes and interpolation), presets, geometry (shared shape meshes)
  lib/                    accounts (shared account/workspace types and helpers), exporters (OBJ, STL, USDA), theme, download
  styles.css              design system and responsive layout
server/
  store.ts                JSON data file, users, sessions, workspaces, API keys and access tokens
  api.ts                  /api routes for auth, workspace, keys, models, chat, tokens and render
  chat.ts                 AI call, provider selection, client tool requests, attachments, errors
  render.ts               software PNG rasterizer for server-side camera renders
  schema.ts               structured AI output schema
server.ts                 production static server plus API
mcp/server.ts             authenticated stdio MCP server
vite.config.ts            dev server plus /api middleware
```

## Notes

- Workspace edits save to the server shortly after each change. A tab close also tries to flush pending changes.
- Every message is sent to the selected model. Keywords such as "delete" or "move" do not bypass the model.
