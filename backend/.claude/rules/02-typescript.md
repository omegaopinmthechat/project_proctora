# 02 — TypeScript & Module System

**Status:** Enforced · **Applies to:** all `src/**/*.ts`

## Rule

- **Strict TypeScript everywhere.** `strict` is on in
  [`tsconfig.json`](../../tsconfig.json) and MUST stay on. Code MUST typecheck with
  `pnpm typecheck` before it is considered done.
- **No `any` and no `(req as any)`.** Do not silence the type system with `any`,
  blanket casts, or `@ts-ignore`. The one accepted exception is Prisma-generated
  files, which ship with `// @ts-nocheck` from the generator — never author new files
  with `@ts-nocheck`.
- **Type the Express request via declaration merging**, not casts. `req.visitor` and
  `req.user` are declared in [`src/types/http.d.ts`](../../src/types/http.d.ts).
  Extend that file when middleware needs to attach new request properties.
- **ESM, `NodeNext`.** The package is `"type": "module"`. Every relative import MUST
  use an explicit `.js` extension (e.g. `import { env } from "./config/env.js"`),
  even though the source file is `.ts`. This is required by `NodeNext` resolution.
- Prefer `import type { … }` for type-only imports so they are erased from output.
- Public functions and exported service/repository methods SHOULD have explicit
  return types.

## Why

- Strictness catches whole classes of bugs (null handling, wrong shapes) before
  runtime — critical for a system that touches auth-adjacent state.
- Declaration merging gives fully-typed `req.visitor`/`req.user` with zero casts, so
  the compiler enforces that middleware ran before a handler reads them.
- The `.js`-specifier rule is not optional under `NodeNext`; omitting it breaks the
  compiled output at runtime.

## How it's implemented

- [`tsconfig.json`](../../tsconfig.json): `target ES2022`, `module/moduleResolution
  NodeNext`, `strict: true`, `rootDir: src`, `outDir: dist`.
- [`tsconfig.build.json`](../../tsconfig.build.json): production build; excludes test
  files and `node_modules`/`dist`.
- TypeScript is **7.x** (the native `tsgo` port). Tooling that peer-depends on
  `typescript < 7` (e.g. `ts-jest`, `ts-node`) is incompatible — see
  [14-testing.md](14-testing.md) for why tests use `@swc/jest`.

## Do

```ts
import type { AnonymousVisitor } from "../generated/prisma/client.js";
export async function getConsent(visitor: AnonymousVisitor): Promise<EffectiveConsent> { … }
```

## Don't

```ts
const userId = (req as any).user.id;          // ❌ cast — use req.user via http.d.ts
import { env } from "./config/env";           // ❌ missing .js extension
function handler(req, res) { … }               // ❌ implicit any params
```
