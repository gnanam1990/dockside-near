# Ask tab screenshots

Taken by `apps/web/e2e/ask-shots.spec.ts` on the local simulated stack in replay mode (no model key), at 375×812
and 1280×800. Every name, organization, account and trade in them is synthetic.

- `before/`: the Ask tab on `main` at b2eb49a.
- `after/`: the answer-first layout (ADR-0033, update 2026-12-18), plus dark mode.

File names are `<role>-ask-<question>-<width>.jpg`. Questions: `next` "What should I do next?", `payment` "Where is
my payment?", `blocked` "Why is release blocked?", `inspection` "Did the inspection pass?", `empty` before asking.
The spec takes every role, question and width; a representative subset is committed to keep the repository small.

To take them again:

```sh
pnpm run build && pnpm run contract:build   # from the repository root: workspace packages and the escrow wasm
cd apps/web && pnpm exec vite build
DOCKSIDE_UI_SHOTS=../../docs/ui/after pnpm exec playwright test e2e/ask-shots.spec.ts
```
