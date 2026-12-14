// Form-field metadata for the save actions (autofill / input hints),
// generated from the server action schemas as before.

import { actionFields } from "@hatch/space-sdk/fields" with { type: "macro" };
import type { Actions } from "../../../server/src/actions";

export const FIELDS = actionFields<typeof Actions>();
