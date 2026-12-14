// Typed RPC client — the single aggregation point for all server actions.
//
// Normally this is the real client from `createActionClient`, which returns
// a proxy that POSTs `{action, args}` to `./actions`. Types come straight
// from `server/src/actions.ts` — no codegen. `import type { Actions }` is
// type-only by design: the client bundle never pulls in any server runtime
// (bun:sqlite, file APIs, etc.). With `verbatimModuleSyntax: true`,
// dropping `type` is a compile error.
//
// Verification exception: with `?fixture=1` in the URL, this factory
// returns the in-memory fake from `./fixture` instead, and the real client
// object is never constructed — fixture mode makes zero production API
// calls. Server actions and their contracts are unchanged either way.

import type { Actions } from "../../server/src/actions";
import {
  createActionClient,
  type ActionClient,
} from "@hatch/space-sdk/client";
import { createFixtureApi, FIXTURE_MODE } from "./fixture";

export const api: ActionClient<typeof Actions> = FIXTURE_MODE
  ? createFixtureApi()
  : createActionClient<typeof Actions>();

// Re-exported for convenience so client code can do
//
//     import { api, type ApiResponse } from "./api";
//     type Article = ApiResponse<typeof api, "listArticles">["articles"][number];
//
// They are also available directly from "@hatch/space-sdk/client".
export type { ApiRequest, ApiResponse } from "@hatch/space-sdk/client";
