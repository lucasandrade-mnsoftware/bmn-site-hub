import type { z } from "zod";
import { documentoBaseSchema, mapearDocumento } from "./documento.ts";

export const nfceSchema = documentoBaseSchema.transform(mapearDocumento);

export type Nfce = z.output<typeof nfceSchema>;
