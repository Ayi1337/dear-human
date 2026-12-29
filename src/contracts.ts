import { mkdirSync, writeFileSync } from "node:fs";
import { z } from "zod";
import { factsSchema, draftSchema, wrappedSchema, publishedSchema } from "./types.js";

const dir = new URL("../schema/", import.meta.url);
mkdirSync(dir, { recursive: true });
for (const [name, spec] of Object.entries({
  facts: factsSchema,
  draft: draftSchema,
  wrapped: wrappedSchema,
  public: publishedSchema,
})) {
  writeFileSync(new URL(name + ".schema.json", dir), JSON.stringify(z.toJSONSchema(spec), null, 2) + "\n");
}
