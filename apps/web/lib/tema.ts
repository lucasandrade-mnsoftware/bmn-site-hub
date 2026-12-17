/**
 * Tema claro/escuro do site inteiro. As cores do Tailwind (@theme em globals.css) são
 * variáveis CSS: aqui o modo escuro troca o valor delas. Sem escolha salva, segue o sistema;
 * o botão do topo grava o cookie "modo" e o data-modo do <html>. Vai num <style> do layout.
 * O painel do cliente tem variáveis próprias (--p-*), que seguem o mesmo modo.
 */
export const CSS_TEMA = `
:root {
  --color-superficie: #ffffff;
  --color-titulo: #063755;
  color-scheme: light;
}
.painel-cliente {
  --p-fundo: #eef3f6;
  --p-cartao: #ffffff;
  --p-borda: #dde4ec;
  --p-borda-forte: #c5cfdb;
  --p-texto: #13233a;
  --p-suave: #4f5d72;
  --p-apagado: #7d889a;
  --p-botao: #f1f5f8;
  --p-botao-hover: #e4ecf2;
  --p-sutil: #f7f9fb;
  --p-trilho: #e5ebf1;
  --p-acento: #0f7f83;
  --p-acento-suave: #dff3f2;
  color-scheme: light;
}
html[data-modo="escuro"] {
  --color-papel: #061a27;
  --color-superficie: #0d2838;
  --color-titulo: #eef5f9;
  --color-linha: rgb(255 255 255 / 0.1);
  --color-grade: rgb(255 255 255 / 0.06);
  --color-tinta: #e8eef3;
  --color-suave: #a7b4c2;
  --color-apagado: #7d8c9b;
  --color-turquesa-suave: rgb(19 154 158 / 0.18);
  --color-ok: #2fbf8f;
  --color-ok-suave: rgb(47 191 143 / 0.15);
  --color-alerta-texto: #f3c46a;
  --color-alerta-suave: rgb(242 154 31 / 0.16);
  --color-critico: #ef6a60;
  --color-critico-suave: rgb(239 106 96 / 0.16);
  --color-serie-entrada: #4f8fe0;
  color-scheme: dark;
}
html[data-modo="escuro"] .painel-cliente {
  --p-fundo: #071d2b;
  --p-cartao: #0d2838;
  --p-borda: rgb(255 255 255 / 0.07);
  --p-borda-forte: rgb(255 255 255 / 0.15);
  --p-texto: #ffffff;
  --p-suave: rgb(255 255 255 / 0.62);
  --p-apagado: rgb(255 255 255 / 0.45);
  --p-botao: rgb(255 255 255 / 0.05);
  --p-botao-hover: rgb(255 255 255 / 0.09);
  --p-sutil: rgb(255 255 255 / 0.03);
  --p-trilho: rgb(255 255 255 / 0.07);
  --p-acento: #3fd0c9;
  --p-acento-suave: rgb(19 154 158 / 0.2);
  color-scheme: dark;
}
@media (prefers-color-scheme: dark) {
  html:not([data-modo="claro"]) {
    --color-papel: #061a27;
    --color-superficie: #0d2838;
  --color-titulo: #eef5f9;
    --color-linha: rgb(255 255 255 / 0.1);
    --color-grade: rgb(255 255 255 / 0.06);
    --color-tinta: #e8eef3;
    --color-suave: #a7b4c2;
    --color-apagado: #7d8c9b;
    --color-turquesa-suave: rgb(19 154 158 / 0.18);
    --color-ok: #2fbf8f;
    --color-ok-suave: rgb(47 191 143 / 0.15);
    --color-alerta-texto: #f3c46a;
    --color-alerta-suave: rgb(242 154 31 / 0.16);
    --color-critico: #ef6a60;
    --color-critico-suave: rgb(239 106 96 / 0.16);
    --color-serie-entrada: #4f8fe0;
    color-scheme: dark;
  }
  html:not([data-modo="claro"]) .painel-cliente {
    --p-fundo: #071d2b;
    --p-cartao: #0d2838;
    --p-borda: rgb(255 255 255 / 0.07);
    --p-borda-forte: rgb(255 255 255 / 0.15);
    --p-texto: #ffffff;
    --p-suave: rgb(255 255 255 / 0.62);
    --p-apagado: rgb(255 255 255 / 0.45);
    --p-botao: rgb(255 255 255 / 0.05);
    --p-botao-hover: rgb(255 255 255 / 0.09);
    --p-sutil: rgb(255 255 255 / 0.03);
    --p-trilho: rgb(255 255 255 / 0.07);
    --p-acento: #3fd0c9;
    --p-acento-suave: rgb(19 154 158 / 0.2);
    color-scheme: dark;
  }
}
`;

/** Roda antes de pintar a página: aplica o modo salvo no cookie, sem piscar. */
export const SCRIPT_TEMA = `(function(){try{var m=document.cookie.match(/(?:^|; )modo=(claro|escuro)/);if(m)document.documentElement.setAttribute("data-modo",m[1]);}catch(e){}})();`;
