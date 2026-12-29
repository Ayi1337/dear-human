import { mkdirSync, writeFileSync } from "node:fs";
import { z } from "zod";
import { factsSchema, draftSchema, wrappedSchema } from "./types.js";

const dir = new URL("../schema/", import.meta.url);
mkdirSync(dir, { recursive: true });
for (const [name, spec] of Object.entries({
  facts: factsSchema,
  draft: draftSchema,
  wrapped: wrappedSchema,
})) {
  writeFileSync(new URL(name + ".schema.json", dir), JSON.stringify(z.toJSONSchema(spec), null, 2) + "\n");
}
