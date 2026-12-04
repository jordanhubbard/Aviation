# Aviation Meta App

> Part of the [Aviation Monorepo](../../README.md)

The **Meta App** provides a unified dashboard interface that aggregates all aviation applications into a single multi-tab web interface. It uses the `@aviation/ui-framework` package to provide seamless navigation between applications.

## Overview

The Meta App serves as a central hub for the Aviation Suite, allowing users to:
- Access all aviation applications from a single interface
- Switch between applications using a tabbed interface
- View application status and quick links
- Navigate applications with keyboard shortcuts

## Features

- **Multi-Tab Interface**: Tab-based navigation for all aviation apps
- **Responsive Design**: Works on desktop and mobile devices
- **Keyboard Navigation**: Arrow keys, Home, End for quick navigation
- **Modern UI**: Beautiful gradient design with smooth animations
- **Hot Module Replacement**: Fast development with Vite HMR

## Applications

The Meta App links to pilot-facing applications in the deployed Aviation manifest. Aviation Chat is an internal API service, and G1000 Simulator remains in development; neither has a launcher card.

1. **⚠️ Accident Tracker** - Accident reports and classifications
2. **📋 Missions** - Mission management
3. **🗺️ Flight Planner** - VFR planning
4. **🎓 Flight School** - Booking and scheduling
5. **📊 ForeFlight Dashboard** - Logbook analysis
6. **📈 Flight Track Analyzer** - KML flight and touchdown analysis
7. **✈️ Flight Tracker** - Flight tracking
8. **🌤️ Weather Briefing** - Aviation weather
9. **🛫 Preflight Check** - Aircraft loading and pilot risk review

Meta App serves as the current navigation page for the pilot-facing apps.

## Quick Start

### Install Dependencies

```bash
cd apps/meta-app
make install
```

### Development Mode

```bash
make dev
```

The app will be available at `http://localhost:3100`

### Production Build

```bash
make build
```

## Project Structure

```
apps/meta-app/
├── src/
│   ├── App.tsx           # Main application component
│   ├── App.css           # Styling for the meta app
│   ├── main.tsx          # Entry point
│   └── index.css         # Global styles
├── index.html            # HTML template
├── package.json          # Dependencies
├── vite.config.ts        # Vite configuration
├── tsconfig.json         # TypeScript config
├── Makefile              # Build commands
└── README.md             # This file
```

## Architecture

### Multi-Tab Pattern

The Meta App uses the `@aviation/ui-framework` multi-tab components:

```typescript
import { TabNavigation, PaneContainer } from '@aviation/ui-framework';
import type { PaneConfig } from '@aviation/ui-framework';

const panes: PaneConfig[] = [
  {
    id: 'accident-tracker',
    title: 'Accident Tracker',
    icon: '⚠️',
    component: AccidentTrackerPane,
    order: 1,
  },
  // ... more panes
];
```

### Pane Components

Each application has a placeholder pane component that:
- Displays application name and description
- Provides a link to the standalone application
- Can be replaced with an embedded component in the future

### Chat with OpenClaw

Apps can embed the shared **ChatPanel** from `@aviation/ui-framework` (or `@aviation/ui-framework/chat`) so users can ask OpenClaw for in-context advice. Pass `appId`, `userId`, and `apiBaseUrl` (the aviation-chat proxy URL, e.g. `http://localhost:31416`). The proxy loads each app's **CLAUDE.md** and sends it to OpenClaw so answers are app-aware. See AGENTS.md "Chat with OpenClaw" for setup.

## Customization

### Adding a New Application

1. Create a pane component:

```typescript
function MyNewAppPane() {
  return (
    <div className="pane-content">
      <h1>My New App</h1>
      <p>Description of the app</p>
      <a href="http://localhost:3004" target="_blank">
        Open My New App →
      </a>
    </div>
  );
}
```

2. Add to the panes configuration:

```typescript
const aviationPanes: PaneConfig[] = [
  // ... existing panes
  {
    id: 'my-new-app',
    title: 'My New App',
    icon: '🚁',
    component: MyNewAppPane,
    order: 8,
  },
];
```

### Embedding Applications

To fully embed an application (instead of linking to it):

1. Export a pane component from the application
2. Import it in the Meta App
3. Replace the placeholder component

Example:

```typescript
// In your app
export function MyAppPane() {
  return <div>Full embedded app UI</div>;
}

// In meta-app
import { MyAppPane } from '@aviation/my-app/ui';
```

## Keyboard Shortcuts

- **Arrow Left/Right**: Navigate between tabs
- **Home**: Jump to first tab
- **End**: Jump to last tab
- **Tab**: Focus navigation

## Development

### Hot Module Replacement

Vite provides instant HMR during development. Changes to components update immediately without full page reload.

### TypeScript

The Meta App is fully typed with TypeScript. Run type checking:

```bash
npm run build  # TypeScript compilation is part of build
```

## Deployment

### Docker

```bash
docker build -t aviation-meta-app .
docker run -p 3100:3100 aviation-meta-app
```

### Environment Variables

| Variable | Description | Default |
|----------|-------------|---------|
| `PORT` | Server port | 3100 |

## Future Enhancements

- [ ] Embedded iframes for each application
- [ ] Application status indicators
- [ ] Recent applications list
- [ ] Favorites/pinned applications
- [ ] Search across all applications
- [ ] Notifications from applications
- [ ] Shared authentication state
- [ ] Dark/light theme toggle

## Tech Stack

- **React 18**: UI framework
- **TypeScript**: Type safety
- **Vite**: Build tool and dev server
- **@aviation/ui-framework**: Multi-tab components
- **CSS**: Custom styling with gradients and animations

## Contributing

See [Aviation monorepo CONTRIBUTING.md](../../CONTRIBUTING.md) for general guidelines.

## License

MIT License — see [LICENSE](../../LICENSE)

## Service API gateway

The launcher remains at `/`. Other services and external callers can use:

- `GET /api/v1/services` — namespaces, direct APIs, MCP tools and compatibility policy.
- `GET /api/v1/openapi.json` — public OpenAPI description.
- `/api/v1/<namespace>/<service-path>` — stable edge routing; preserve the native API prefix.
- `/mcp` — Streamable HTTP MCP, with `v1.<namespace>.request` tools and catalog resources.

For example, POST flight planning JSON to
`https://meta-app.jordanhubbard.net/api/v1/planning/api/plan`.
MCP callers use `v1.planning.request` with `path: "/api/plan"`, `method: "POST"`,
a JSON string `body`, and an explicit `Content-Type: application/json` header.
Use the `weather` namespace for weather-briefing APIs; the planner's additional
weather/terrain APIs remain under `planning`. Direct service URLs continue working.

See [the gateway contract](gateway.md) for upstream bindings, compatibility
adapters, caller authentication, cookie isolation, limits and streaming.
All deployed app hostnames can also use Meta App as their ingress, preserving
existing URLs and sessions while sharing private provider bindings. Live WebSockets
use the same routes. See the [central ingress rollout](../../deploy/README.md#central-ingress-rollout)
for deployment and rollback.
The gateway does not add data providers or make pending NOTAM access available.


## In-page chat

Open chat in the launcher or tabs view to use the shared protected ChatPanel.
Only Send submits a message. Closing/reopening retains the current page's draft;
reload or page close loses the local conversation and starts a distinct anonymous
page scope. Secure browser session support (HTTPS or localhost) is required.
The page identifier separates conversations and does not authenticate a user.

The public `@aviation/ui-framework/chat` entry owns request admission, bounded
local state, uncertain-send recovery and cancellation settlement. The app uses
same-origin `POST /api/v1/chat/chat` through the registered `chat` gateway; it
does not select a provider or hold a provider credential. Existing server-side
Aviation Chat configuration, downstream authorization and temporary history
policy apply. Availability failures keep the protected draft and require an
explicit recovery decision before another send.

`pnpm --filter @aviation/meta-app run test:chat-browser` qualifies actual built
launcher/tabs at desktop and 320px mobile widths with a disposable loopback
upstream and the real gateway. Retained screenshots/accessibility/traffic and
normal owned browser cleanup support this controlled consumer scope; real
provider/account/runtime, native Mac, independent review and deployed acceptance
remain separately gated under #645. No ordinary provider is called by the test.

Shared Explain and Feedback controls occupy the normal-flow Aviation tools
landmark above the launcher/tabs content. The document body keeps a column layout
so the toolbar and application each retain their full width; dialogs keep their
existing explicit actions and selected context.

### Narrow aviation-data source provenance

The hosted aviation-data-panel wraps long provider/source identifiers throughout
its existing shadow tree, including provenance outside record articles. Literal
values remain complete; wide tables keep their own scrolling. The maintained
browser test uses320px and a long synthetic provenance label. Its private output
directory and predecessor-script options are qualification controls only; a
predecessor cannot qualify the current asset. Registered service operations,
credentials, request limits, polling and transport behavior remain unchanged.
