<!-- traceforge:header:start -->
<p align="center"><img src=".github/assets/banner.svg" alt="KeyboardRoutes: Replays keyboard-only routes through menus, dialogs and forms, and keeps the focus trail that reproduces each regression." width="100%"></p>

<p align="center">
  <a href="https://github.com/traceforge-lab/keyboard-routes/actions/workflows/ci.yml"><img src="https://github.com/traceforge-lab/keyboard-routes/actions/workflows/ci.yml/badge.svg" alt="CI"></a>
  <a href="LICENSE"><img src="https://img.shields.io/badge/license-MIT-blue" alt="License: MIT"></a>
  <img src="https://img.shields.io/badge/Node.js-20%2B-339933?logo=nodedotjs&logoColor=white" alt="Node.js 20+">
  <a href="#install"><img src="https://img.shields.io/badge/Claude%20Code-plugin-D97757?logo=claude&logoColor=white" alt="Claude Code plugin"></a>
</p>

<p align="center"><a href="#how-it-works">How it works</a> · <a href="#install">Install</a> · <a href="#example">Example</a> · <a href="#routes">Routes</a> · <a href="#support">Support</a></p>
<!-- traceforge:header:end -->

A page can pass automated accessibility rules and still leave a keyboard user stuck in a modal, dropped on the page body after closing a dialog, or unable to reach the button that finishes a task. KeyboardRoutes replays tasks with Tab, Shift+Tab, Enter, Escape, and arrow keys only. It records every focus change and checks that the user reaches the goal, that dialogs keep focus while open, and that focus comes back when they close. Each failure comes with the key sequence that reproduces it and a screenshot.

## Results on the example

![Matrix of four routes on the accessible and the buggy page: the buggy page fails cancel-dialog with focus escaped and dialog-returns-focus with focus lost](docs/routes.svg)

With a mouse the two pages behave the same. On the keyboard, focus leaks out of the buggy dialog after one Tab, and closing it drops focus on the page body, so a keyboard user loses their place.

| Route | Accessible page | Buggy page |
| --- | --- | --- |
| account-menu | pass | pass |
| cancel-dialog | pass | `focus_escaped` after Tab |
| dialog-returns-focus | pass | `focus_lost` after Enter |
| contact-form | pass | pass |

## How it works

```mermaid
flowchart LR
    R[Route: tabTo, press, type,<br/>expectFocus, trap] --> K[Press one key]
    K --> F[Read document.activeElement:<br/>element, role, name, focus ring]
    F --> T[Append to focus trail]
    T --> C{Check}
    C -- focus on body after Enter/Escape --> L[focus_lost]
    C -- left the dialog during trap --> E[focus_escaped]
    C -- target never reached --> U[unreachable]
    C -- ok --> K
    L & E & U --> S[Screenshot + reproduce line<br/>Tab → Tab → Enter → Enter]
```

## Install

Use Node.js 20 or newer and Playwright with Chromium.

```sh
git clone https://github.com/traceforge-lab/keyboard-routes.git
cd keyboard-routes
npm install --no-save playwright
npx playwright install chromium
npm link
```

In Claude Code:

```text
/plugin marketplace add traceforge-lab/keyboard-routes
/plugin install keyboard-routes@traceforge-keyboard-routes
/reload-plugins
```

Run `/keyboard-routes:run path/to/routes.json`, or `/keyboard-routes:run` to draft routes for your app.

## Example

`examples/app` has an account menu, a cancel dialog, and a contact form. The buggy variant neither traps focus in the dialog nor returns it on close.

```sh
keyboard-routes examples/app/routes.json        # 4 routes pass
keyboard-routes examples/app/routes-buggy.json  # 2 routes fail
```

```json
{
  "route": "dialog-returns-focus",
  "status": "fail",
  "failure": {"kind": "focus_lost", "message": "focus moved to the document body after Enter (was on button#dismiss \"Voltar\")"},
  "reproduce": "/?variant=buggy: Tab → Tab → Enter → Enter",
  "trail": [
    {"key": "Tab", "focus": "button#menu-button \"Conta\""},
    {"key": "Tab", "focus": "button#open-dialog \"Cancelar encomenda\""},
    {"key": "Enter", "focus": "button#dismiss \"Voltar\""},
    {"key": "Enter", "focus": "(document body)"}
  ]
}
```

## Routes

```json
{
  "server": {"command": ["npm", "run", "dev"], "readyURL": "http://127.0.0.1:{port}/"},
  "baseURL": "http://127.0.0.1:{port}",
  "routes": [
    {
      "name": "cancel-dialog",
      "path": "/orders",
      "steps": [
        {"tabTo": "#open-dialog"},
        {"press": "Enter"},
        {"expectFocusWithin": "[role=dialog]"},
        {"trap": "[role=dialog]", "presses": 4},
        {"press": "Escape"},
        {"expectFocus": "#open-dialog"}
      ]
    }
  ]
}
```

| Step | Meaning |
| --- | --- |
| `tabTo` | Press Tab (or Shift+Tab with `"shift": true`) until focus matches the selector, up to `max` presses (25). Fails as `unreachable`. |
| `press` | Press a key such as `Enter`, `Space`, `Escape`, `ArrowDown`, optionally `times`. |
| `type` | Type text into the focused element. |
| `expectFocus`, `expectFocusWithin` | Focus must be on, or inside, the selector. Fails as `wrong_focus`. |
| `trap` | Press Tab then Shift+Tab `presses` times each (6); focus must stay inside the selector. Fails as `focus_escaped`. |
| `expectText` | `{"selector", "contains" or "equals"}`. |
| `expectVisible`, `expectHidden` | Visibility of a selector. |

Top-level options: `server` (`command`, `cwd`, `env`, `readyURL`, `timeoutMs`; the command gets a free port in `PORT`), `baseURL`, `viewport`, `settleMs` (wait after each key, 50), `allowFocusLoss`, and `requireVisibleFocus`.

Any key other than Tab or Shift+Tab that moves focus from an element to the document body fails the route as `focus_lost`. Focused elements without an outline or box shadow are listed as `no_visible_focus` warnings, or fail the route when `requireVisibleFocus` is set; a design that signals focus another way can leave it off.

The command prints the JSON report, writes `report.json` and a screenshot per failed route, and returns 0 when every route passes, 1 when a route fails, and 2 when the routes cannot run.

## Contribute

`python docs/make_charts.py` reruns the example and rebuilds the figure in `docs/`. Run `npm test`. Browser tests are skipped when Playwright is not installed. Use `claude plugin validate .` to check the marketplace metadata.

<!-- traceforge:footer:start -->

## Project layout

| Path | Contents |
| --- | --- |
| [`.claude-plugin/`](.claude-plugin) | Claude Code marketplace manifest |
| [`.github/`](.github) | CI workflows, issue and pull request templates |
| [`bin/`](bin) | Command-line entry point |
| [`docs/`](docs) | Guides, README figures and the script that rebuilds them |
| [`examples/`](examples) | Runnable examples and fixtures used in this README |
| [`plugins/keyboard-routes/`](plugins/keyboard-routes) | Claude Code plugin: manifest, skills, and its README |
| [`src/`](src) | Library and command-line source |
| [`test/`](test) | Test suite |
| [`package.json`](package.json) | Node.js package metadata |

## Support

Questions, bugs and ideas are welcome in English or Portuguese.

- 🐞 [Report a bug or request a feature](https://github.com/traceforge-lab/keyboard-routes/issues/new/choose)
- 🤝 [Contributing guide](CONTRIBUTING.md) · [Code of conduct](CODE_OF_CONDUCT.md)
- 🔒 [Security policy](SECURITY.md). Report vulnerabilities privately; never in a public issue.

## More from TraceForge Lab

| Project | What it does |
| --- | --- |
| [**LocaleFrame**](https://github.com/traceforge-lab/locale-frame) | Finds translated text that is clipped or overflows on screen and traces it back to its translation key. |
| [**OfflineJourney**](https://github.com/traceforge-lab/offline-journey) | Replays a web journey that loses and recovers the network, and checks drafts, queues and server state at every step. |
| [**ProofGate**](https://github.com/traceforge-lab/proof-gate) | Stops Claude Code from claiming tests pass or a bug is fixed unless a check ran after the last edit and succeeded. |
| [**VerifyStamp**](https://github.com/traceforge-lab/verify-stamp) | Shows which verification results still apply to the code in your Git worktree, and marks the rest stale. |
| [**SourceLedger**](https://github.com/traceforge-lab/source-ledger) | Keeps each claim tied to its source file, page and excerpt, and lists the claims to review when a source changes. |

→ [All TraceForge Lab projects](https://github.com/traceforge-lab)

## License

Released under the [MIT](LICENSE) license.

---

<p align="center"><sub>Maintained by <a href="https://github.com/traceforge-lab">TraceForge Lab</a> · KeyboardRoutes</sub></p>
<!-- traceforge:footer:end -->
