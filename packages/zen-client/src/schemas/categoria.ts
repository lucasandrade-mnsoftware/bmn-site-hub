import { z } from "zod";

const categoriaCrua = z.object({
  Codigo: z.string(),
  Descricao: z.string(),
  Atributos: z.array(z.string()),
  DeadFile: z.boolean(),
  get Categorias() {
    return z.array(categoriaCrua);
  },
});

type CategoriaCrua = z.output<typeof categoriaCrua>;

export type Categoria = {
  codigo: string;
  descricao: string;
  atributos: string[];
  arquivoMorto: boolean;
  filhas: Categoria[];
};

function mapearCategoria(c: CategoriaCrua): Categoria {
  return {
    codigo: c.Codigo,
    descricao: c.Descricao,
    atributos: c.Atributos,
    arquivoMorto: c.DeadFile,
    filhas: c.Categorias.map(mapearCategoria),
  };
}

export const categoriasSchema = z
  .array(categoriaCrua)
  .transform((lista) => lista.map(mapearCategoria));
