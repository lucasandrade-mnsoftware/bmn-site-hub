/**
 * Visão geral e lista de certidões, só com dados reais do banco: clientes ativos, notas
 * (NF-e, NFC-e e CT-e) dos últimos 12 meses, certidão federal mais recente de cada cliente
 * (Consulta CND) e parcelamentos ativos.
 */
import { clientes, cndFederais, type Db, documentosFiscais, nfseZen, parcelamentos } from "@zen/db";
import {
  type CertidaoCliente,
  type MesNotas,
  parcelamentoAtivo,
  type VisaoGeral,
} from "@zen/shared";
import { and, asc, eq, sql } from "drizzle-orm";

const hojeRecife = () =>
  new Intl.DateTimeFormat("en-CA", { timeZone: "America/Recife" }).format(new Date());

/** Clientes ativos com a certidão federal mais recente (null se nunca consultada). */
export async function listarCertidoesClientes(db: Db): Promise<CertidaoCliente[]> {
  const ultimas = db
    .selectDistinctOn([cndFederais.cliente], {
      cliente: cndFederais.cliente,
      id: cndFederais.id,
      situacao: cndFederais.situacao,
      tipo: cndFederais.tipo,
      validaAte: cndFederais.validaAte,
      temPdf: sql<boolean>`${cndFederais.pdf} is not null`.as("tem_pdf"),
      consultadaEm: cndFederais.consultadaEm,
    })
    .from(cndFederais)
    .orderBy(cndFederais.cliente, sql`${cndFederais.consultadaEm} desc`)
    .as("ultimas");
  const linhas = await db
    .select({
      cnpj: clientes.cnpj,
      nome: clientes.nome,
      regime: clientes.regimeTributario,
      id: ultimas.id,
      situacao: ultimas.situacao,
      tipo: ultimas.tipo,
      validaAte: ultimas.validaAte,
      temPdf: ultimas.temPdf,
      consultadaEm: ultimas.consultadaEm,
    })
    .from(clientes)
    .leftJoin(ultimas, eq(ultimas.cliente, clientes.cnpj))
    .where(eq(clientes.ativo, true))
    .orderBy(asc(clientes.nome));
  return linhas.map((l) => ({
    cnpj: l.cnpj,
    nome: l.nome,
    regime: l.regime,
    cnd:
      l.id === null || l.situacao === null || l.consultadaEm === null
        ? null
        : {
            id: l.id,
            situacao: l.situacao,
            tipo: l.tipo,
            validaAte: l.validaAte,
            temPdf: Boolean(l.temPdf),
            consultadaEm: new Date(l.consultadaEm).toISOString(),
          },
  }));
}

export async function visaoGeral(db: Db): Promise<VisaoGeral> {
  const hoje = hojeRecife();
  const inicio = new Date(`${hoje.slice(0, 7)}-01T12:00:00Z`);
  inicio.setUTCMonth(inicio.getUTCMonth() - 11);
  const desde = inicio.toISOString().slice(0, 10);

  const [notas, certidoes, parcs] = await Promise.all([
    // NF-e, NFC-e e CT-e (documentos_fiscais) + NFS-e do Zen (nfse_zen: prestada = saída,
    // tomada = entrada; intermediário fica de fora), só de clientes ativos e não canceladas.
    db
      .execute<MesNotas>(sql`
        select to_char(data, 'YYYY-MM') as mes,
               count(*)::int as quantidade,
               coalesce(sum(valor) filter (where not cancelada and lado = 'entrada'), 0)::float as entradas,
               coalesce(sum(valor) filter (where not cancelada and lado = 'saida'), 0)::float as saidas
        from (
          select d.data_emissao as data, d.valor, d.cancelada, d.movimento::text as lado
          from ${documentosFiscais} d join ${clientes} c on c.cnpj = d.cliente and c.ativo
          where d.data_emissao >= ${desde}
          union all
          select n.data_emissao, n.valor_liquido, n.cancelada,
                 case n.papel when 'prestador' then 'saida' when 'tomador' then 'entrada' end
          from ${nfseZen} n join ${clientes} c on c.cnpj = n.cliente and c.ativo
          where n.data_emissao >= ${desde} and n.papel in ('prestador', 'tomador')
        ) t
        group by 1 order by 1`)
      .then((r) => r.rows),
    listarCertidoesClientes(db),
    db
      .select({ cliente: parcelamentos.cliente, situacao: parcelamentos.situacao })
      .from(parcelamentos)
      .innerJoin(clientes, and(eq(clientes.cnpj, parcelamentos.cliente), eq(clientes.ativo, true))),
  ]);

  const ativos = parcs.filter((p) => parcelamentoAtivo(p.situacao));
  return {
    hoje,
    clientesAtivos: certidoes.length,
    notasPorMes: notas,
    certidoes,
    parcelamentosAtivos: ativos.length,
    clientesComParcelamento: new Set(ativos.map((p) => p.cliente)).size,
  };
}
