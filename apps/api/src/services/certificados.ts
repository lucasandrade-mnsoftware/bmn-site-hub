/**
 * Certificados digitais A1 (.pfx). No upload, a senha é conferida abrindo o certificado e
 * os metadados (titular, validade, impressão digital) são lidos; depois o .pfx e a senha
 * vão cifrados pelo cofre (Infisical) para `certificados_digitais`. Nada em claro no
 * banco, em log ou em mensagem de erro.
 */
import { X509Certificate } from "node:crypto";
import { createSecureContext, TLSSocket } from "node:tls";
import { certificadosDigitais, clientes, type Db, usuarios } from "@zen/db";
import type { CertificadoResumo, StatusCertificado } from "@zen/shared";
import { and, desc, eq, isNull } from "drizzle-orm";
import type { Cofre } from "./cofre.ts";

export class CertificadoInvalido extends Error {}

export type DadosCertificado = {
  titularDocumento: string | null;
  titularNome: string | null;
  emissor: string | null;
  numeroSerie: string;
  impressaoDigital: string;
  validoDe: string;
  validoAte: string;
};

const dia = (d: Date) => d.toISOString().slice(0, 10);

/**
 * CNPJ/CPF do titular. ICP-Brasil grava no subjectAltName (otherName): 2.16.76.1.3.3 é o
 * CNPJ do e-CNPJ; 2.16.76.1.3.1 traz nascimento (8 dígitos) + CPF do e-CPF. O Node não
 * decodifica otherName, então procura o OID no DER. Sem ele, tenta o "NOME:DOCUMENTO" do CN.
 */
export function documentoTitular(der: Buffer, cn: string | undefined): string | null {
  const depois = (oid: number[]) => {
    const i = der.indexOf(Buffer.from([0x06, oid.length, ...oid]));
    return i < 0
      ? null
      : der.subarray(i + 2 + oid.length, i + 2 + oid.length + 40).toString("latin1");
  };
  const cnpj = depois([0x60, 0x4c, 0x01, 0x03, 0x03])?.match(/\d{14}/)?.[0];
  if (cnpj) return cnpj;
  const cpf = depois([0x60, 0x4c, 0x01, 0x03, 0x01])
    ?.match(/\d{19}/)?.[0]
    ?.slice(8);
  if (cpf) return cpf;
  return cn?.match(/:(\d{14}|\d{11})$/)?.[1] ?? null;
}

/** Abre o .pfx com a senha e lê os dados do certificado. Senha errada → CertificadoInvalido. */
export function lerCertificado(pfx: Buffer, senha: string): DadosCertificado {
  let socket: TLSSocket;
  try {
    socket = new TLSSocket(null as never, {
      secureContext: createSecureContext({ pfx, passphrase: senha }),
    });
  } catch (e) {
    const msg = String((e as Error).message);
    if (/mac verify|bad decrypt|invalid password/i.test(msg)) {
      throw new CertificadoInvalido("Senha do certificado incorreta.");
    }
    if (/unsupported/i.test(msg)) {
      throw new CertificadoInvalido(
        "Formato de .pfx antigo (RC2/3DES), não suportado. Exporte de novo com AES.",
      );
    }
    throw new CertificadoInvalido("Arquivo não é um certificado .pfx válido.");
  }
  try {
    const c = socket.getCertificate();
    if (!c || !("raw" in c) || !c.raw) throw new CertificadoInvalido("Certificado sem dados.");
    const x = new X509Certificate(c.raw);
    const cn = typeof c.subject?.CN === "string" ? c.subject.CN : undefined;
    const emissor = c.issuer?.CN ?? c.issuer?.O;
    return {
      titularDocumento: documentoTitular(c.raw, cn),
      titularNome: cn?.replace(/:\d{11,14}$/, "").trim() || null,
      emissor: typeof emissor === "string" ? emissor : null,
      numeroSerie: x.serialNumber,
      impressaoDigital: x.fingerprint256.replaceAll(":", "").toLowerCase(),
      validoDe: dia(x.validFromDate),
      validoAte: dia(x.validToDate),
    };
  } finally {
    socket.destroy();
  }
}

/** Já cadastrado (mesma impressão digital). */
export class CertificadoRepetido extends Error {}

/**
 * Grava um certificado novo. O anterior ativo do mesmo dono vira "substituido" e a
 * validade vai para o cadastro do cliente.
 */
export async function salvarCertificado(
  db: Db,
  cofre: Cofre,
  entrada: { pfx: Buffer; senha: string; cliente: string | null; usuarioId: number },
): Promise<number> {
  const dados = lerCertificado(entrada.pfx, entrada.senha);
  const [repetido] = await db
    .select({ id: certificadosDigitais.id })
    .from(certificadosDigitais)
    .where(eq(certificadosDigitais.impressaoDigital, dados.impressaoDigital));
  if (repetido) throw new CertificadoRepetido("Esse certificado já foi cadastrado.");

  // Cifra fora da transação (chamada externa).
  const [pfxCifrado, senhaCifrada] = await Promise.all([
    cofre.cifrar(entrada.pfx),
    cofre.cifrar(Buffer.from(entrada.senha, "utf8")),
  ]);

  return db.transaction(async (tx) => {
    const dono =
      entrada.cliente === null
        ? isNull(certificadosDigitais.cliente)
        : eq(certificadosDigitais.cliente, entrada.cliente);
    await tx
      .update(certificadosDigitais)
      .set({ status: "substituido" })
      .where(and(dono, eq(certificadosDigitais.status, "ativo")));
    const [linha] = await tx
      .insert(certificadosDigitais)
      .values({
        usuarioId: entrada.usuarioId,
        cliente: entrada.cliente,
        pfxCifrado,
        senhaCifrada,
        kmsKeyId: cofre.chave,
        ...dados,
      })
      .returning({ id: certificadosDigitais.id });
    if (entrada.cliente) {
      await tx
        .update(clientes)
        .set({ certificadoValidade: dados.validoAte })
        .where(eq(clientes.cnpj, entrada.cliente));
    }
    if (!linha) throw new Error("Falha ao gravar o certificado.");
    return linha.id;
  });
}

/** Status mostrado: um "ativo" que já venceu aparece como "vencido". */
function statusAtual(status: string, validoAte: string, hoje: string): StatusCertificado {
  return status === "ativo" && validoAte < hoje ? "vencido" : (status as StatusCertificado);
}

/** `cliente`: só os desse cliente (undefined = todos). */
export async function listarCertificados(db: Db, cliente?: string): Promise<CertificadoResumo[]> {
  const linhas = await db
    .select({
      id: certificadosDigitais.id,
      cliente: certificadosDigitais.cliente,
      clienteNome: clientes.nome,
      titularDocumento: certificadosDigitais.titularDocumento,
      titularNome: certificadosDigitais.titularNome,
      emissor: certificadosDigitais.emissor,
      validoDe: certificadosDigitais.validoDe,
      validoAte: certificadosDigitais.validoAte,
      status: certificadosDigitais.status,
      dataUpload: certificadosDigitais.dataUpload,
      enviadoPor: usuarios.nome,
    })
    .from(certificadosDigitais)
    .innerJoin(usuarios, eq(usuarios.id, certificadosDigitais.usuarioId))
    .leftJoin(clientes, eq(clientes.cnpj, certificadosDigitais.cliente))
    .where(cliente ? eq(certificadosDigitais.cliente, cliente) : undefined)
    .orderBy(desc(certificadosDigitais.dataUpload));
  const hoje = dia(new Date());
  return linhas.map((l) => ({
    ...l,
    status: statusAtual(l.status, l.validoAte, hoje),
    dataUpload: l.dataUpload.toISOString(),
  }));
}

/**
 * O certificado ativo de um dono, decifrado, para uso imediato (SEFAZ, Integra).
 * Não guarde nem registre o retorno. `cliente` nulo = certificado do escritório.
 */
export async function abrirCertificado(
  db: Db,
  cofre: Cofre,
  cliente: string | null,
): Promise<{ pfx: Buffer; senha: string } | null> {
  const [c] = await db
    .select()
    .from(certificadosDigitais)
    .where(
      and(
        cliente === null
          ? isNull(certificadosDigitais.cliente)
          : eq(certificadosDigitais.cliente, cliente),
        eq(certificadosDigitais.status, "ativo"),
      ),
    )
    .orderBy(desc(certificadosDigitais.dataUpload))
    .limit(1);
  if (!c) return null;
  const chave = c.kmsKeyId ?? undefined;
  const [pfx, senha] = await Promise.all([
    cofre.decifrar(c.pfxCifrado, chave),
    cofre.decifrar(c.senhaCifrada, chave),
  ]);
  return { pfx, senha: senha.toString("utf8") };
}
