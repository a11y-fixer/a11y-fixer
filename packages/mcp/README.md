# @a11y-fixer/mcp

An [MCP](https://modelcontextprotocol.io) (stdio) server that lets coding agents
(Claude Code, Cursor, …) use a11y-fixer from inside the editor — scanning for
WCAG violations and proposing fixes while you write code, instead of waiting for
the GitHub Action on a PR.

**Read-and-suggest only.** This server never signs or warrants anything. It can
scan, propose alt text, and read conformance/queue state; it has no tool that
approves, decides, or signs. The backend still judges and signs.

## Tools

| Tool | What it does | Backend? |
| --- | --- | --- |
| `scan_file` | Scan one file for accessibility violations | no |
| `scan_repo` | Scan a directory (`jsx` default, `html`/`url` opt-in) | no |
| `propose_alt_text` | Propose alt text for missing-alt images (gated by the veto floor), as a **suggestion** | AI key |
| `check_conformance_status` | Read the signed-ledger conformance status | yes |
| `list_approval_queue` | Read the semantic-proposal approval queue | yes |

`scan_*` and `propose_alt_text` run fully in-process. `check_conformance_status`
and `list_approval_queue` call the a11y-fixer app's token-authenticated read API.

## Configuration

```jsonc
{
  "mcpServers": {
    "a11y-fixer": {
      "command": "npx",
      "args": ["-y", "@a11y-fixer/mcp"],
      "env": {
        // Only for check_conformance_status / list_approval_queue:
        "A11Y_API_URL": "https://app.a11y-fixer.com",
        "A11Y_API_TOKEN": "a11y_pat_…",          // mint in the dashboard → Tokens
        "A11Y_INSTALLATION_ID": "12345",          // default installation for reads

        // Only for propose_alt_text (BYOK):
        "ANTHROPIC_API_KEY": "sk-ant-…"           // or A11Y_AI_API_KEY + A11Y_AI_PROVIDER
      }
    }
  }
}
```

- **Scanning needs no configuration.** The default `jsx` mode uses ESLint and
  never launches a browser. `html`/`url` modes require `puppeteer`
  (`npm i puppeteer @axe-core/puppeteer`).
- **`propose_alt_text`** needs an AI key (`A11Y_AI_API_KEY`, or a provider-native
  key such as `ANTHROPIC_API_KEY`). Without one it returns an honest "unavailable"
  message — it never guesses alt text. Provider selection follows
  `A11Y_AI_PROVIDER` (`anthropic` | `openai` | `google`) and `A11Y_AI_MODEL`.
- **Read tools** need `A11Y_API_URL` + `A11Y_API_TOKEN`. Mint a personal access
  token in the dashboard (`/dashboard/tokens`); it inherits your installation
  visibility and is read-only.

## License

MIT.
