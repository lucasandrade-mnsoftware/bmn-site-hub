export { createZenClient, type ZenClientConfig } from "./client.ts";
export { ZenError } from "./errors.ts";
export type { Certidao } from "./schemas/cnd/certidao.ts";
export type { Cliente } from "./schemas/crm/cliente.ts";
export type { Categoria } from "./schemas/edoc/categoria.ts";
export type { Cte } from "./schemas/qdrive/cte.ts";
export type { Nfce } from "./schemas/qdrive/nfce.ts";
export type { Nfe } from "./schemas/qdrive/nfe.ts";
export type { NfseZen } from "./schemas/qdrive/nfse.ts";
export {
  createZen,
  type FiltroCertidoes,
  type FiltroCte,
  type FiltroDocumentos,
  type FiltroNfce,
  type FiltroNfe,
  type FiltroNfse,
} from "./zen.ts";
