/**
 * Dias sem expediente bancário no Brasil, para prorrogar vencimentos (ex.: DAS do Simples:
 * "quando não houver expediente bancário no dia 20, o recolhimento deverá ser efetuado até
 * o dia útil imediatamente posterior" — Manual do PGMEI, Receita Federal).
 *
 * Feriados nacionais fixos (Lei 662/1949, Lei 6.802/1980 e Lei 14.759/2023 para 20/11) e
 * os dias sem expediente bancário ligados à Páscoa: segunda e terça de Carnaval, Sexta-feira
 * Santa e Corpus Christi. Feriados estaduais e municipais NÃO entram.
 */

const FIXOS = ["01-01", "04-21", "05-01", "09-07", "10-12", "11-02", "11-15", "12-25"];

/** Domingo de Páscoa (algoritmo de Meeus/Jones/Butcher), como AAAA-MM-DD. */
export function pascoa(ano: number): string {
  const a = ano % 19;
  const b = Math.floor(ano / 100);
  const c = ano % 100;
  const d = Math.floor(b / 4);
  const e = b % 4;
  const f = Math.floor((b + 8) / 25);
  const g = Math.floor((b - f + 1) / 3);
  const h = (19 * a + b - d - g + 15) % 30;
  const i = Math.floor(c / 4);
  const k = c % 4;
  const l = (32 + 2 * e + 2 * i - h - k) % 7;
  const m = Math.floor((a + 11 * h + 22 * l) / 451);
  const mes = Math.floor((h + l - 7 * m + 114) / 31);
  const dia = ((h + l - 7 * m + 114) % 31) + 1;
  return `${ano}-${String(mes).padStart(2, "0")}-${String(dia).padStart(2, "0")}`;
}

/** Soma dias a uma data AAAA-MM-DD (em UTC, sem fuso). */
export function somarDias(iso: string, dias: number): string {
  const d = new Date(`${iso}T00:00:00Z`);
  d.setUTCDate(d.getUTCDate() + dias);
  return d.toISOString().slice(0, 10);
}

const cache = new Map<number, Set<string>>();

/** Dias sem expediente bancário (nacionais) do ano. */
export function feriadosNacionais(ano: number): Set<string> {
  const pronto = cache.get(ano);
  if (pronto) return pronto;
  const p = pascoa(ano);
  const dias = new Set([
    ...FIXOS.map((md) => `${ano}-${md}`),
    // Consciência Negra virou feriado nacional pela Lei 14.759/2023 (a partir de 2024).
    ...(ano >= 2024 ? [`${ano}-11-20`] : []),
    somarDias(p, -48), // segunda de Carnaval
    somarDias(p, -47), // terça de Carnaval
    somarDias(p, -2), // Sexta-feira Santa
    somarDias(p, 60), // Corpus Christi
  ]);
  cache.set(ano, dias);
  return dias;
}

/** true se a data (AAAA-MM-DD) tem expediente bancário: dia de semana e não feriado. */
export function ehDiaUtil(iso: string): boolean {
  const semana = new Date(`${iso}T00:00:00Z`).getUTCDay();
  if (semana === 0 || semana === 6) return false;
  return !feriadosNacionais(Number(iso.slice(0, 4))).has(iso);
}

/** A própria data, se for dia útil; senão, o próximo dia útil. */
export function proximoDiaUtil(iso: string): string {
  let d = iso;
  while (!ehDiaUtil(d)) d = somarDias(d, 1);
  return d;
}

/** Último dia útil do mês AAAA-MM. */
export function ultimoDiaUtil(mes: string): string {
  const [a, m] = mes.split("-").map(Number) as [number, number];
  let d = new Date(Date.UTC(a, m, 0)).toISOString().slice(0, 10);
  while (!ehDiaUtil(d)) d = somarDias(d, -1);
  return d;
}
