"use client";

import { useId, useState } from "react";

const tamanho = (bytes: number) =>
  bytes < 1024 ? `${bytes} B` : `${(bytes / 1024).toFixed(1).replace(".", ",")} KB`;

/**
 * Área para escolher o certificado: clique ou arraste o .pfx. Controlado por `arquivo`
 * (null limpa a escolha, ex.: depois de enviar).
 */
export function CampoArquivoPfx({
  arquivo,
  aoMudar,
}: {
  arquivo: File | null;
  aoMudar: (f: File | null) => void;
}) {
  const id = useId();
  const [arrastando, setArrastando] = useState(false);

  return (
    <div>
      <span className="mb-1 block text-xs font-medium text-suave">Arquivo do certificado</span>
      <label
        htmlFor={id}
        onDragOver={(e) => {
          e.preventDefault();
          setArrastando(true);
        }}
        onDragLeave={() => setArrastando(false)}
        onDrop={(e) => {
          e.preventDefault();
          setArrastando(false);
          const f = e.dataTransfer.files[0];
          if (f) aoMudar(f);
        }}
        className={`flex min-h-[46px] cursor-pointer items-center gap-3 rounded-lg border border-dashed px-3 py-2 text-sm transition-colors ${
          arrastando
            ? "border-turquesa bg-turquesa-suave"
            : arquivo
              ? "border-turquesa/60 bg-turquesa-suave/50"
              : "border-linha bg-papel hover:border-turquesa hover:bg-turquesa-suave/40"
        }`}
      >
        <span
          aria-hidden
          className="grid size-7 shrink-0 place-items-center rounded-md bg-(--color-superficie) text-turquesa shadow-sm"
        >
          <svg
            viewBox="0 0 24 24"
            fill="none"
            stroke="currentColor"
            strokeWidth="1.8"
            strokeLinecap="round"
            strokeLinejoin="round"
            className="size-4"
          >
            {arquivo ? <path d="m5 12 5 5L20 7" /> : <path d="M12 16V4M7 9l5-5 5 5M5 20h14" />}
          </svg>
        </span>
        {arquivo ? (
          <span className="min-w-0 flex-1">
            <span className="block truncate font-medium text-tinta">{arquivo.name}</span>
            <span className="text-xs text-suave">{tamanho(arquivo.size)} · clique para trocar</span>
          </span>
        ) : (
          <span className="flex-1 text-suave">
            <span className="font-medium text-turquesa">Escolher arquivo</span> ou arraste o .pfx
            aqui
          </span>
        )}
        {arquivo && (
          <button
            type="button"
            onClick={(e) => {
              e.preventDefault();
              aoMudar(null);
            }}
            className="rounded-md px-2 py-1 text-xs text-suave hover:bg-(--color-superficie) hover:text-critico"
          >
            Remover
          </button>
        )}
      </label>
      <input
        id={id}
        // key: limpa o input nativo quando a escolha é removida.
        key={arquivo ? "com" : "sem"}
        type="file"
        accept=".pfx,.p12,application/x-pkcs12"
        className="sr-only"
        onChange={(e) => aoMudar(e.target.files?.[0] ?? null)}
      />
    </div>
  );
}
