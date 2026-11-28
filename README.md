# KeyboardRoutes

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

MIT licensed.
