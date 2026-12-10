import mintRule from "../mintRule/es";
import type en from "./en";

const es: typeof en = {
  label: "Acuñación primaria",
  intro:
    "TTI es un derecho proporcional sobre la reserva de garantía. Usted hace un depósito y recibe TTI. El token es al portador: quien lo tiene puede devolverlo y recuperar su parte de la reserva común, con un tope de 10.000 USD por TTI mientras la acuñación primaria esté abierta. TTI no se convierte en otro token.",
  errorText:
    "Las cifras de la asignación en directo no están disponibles temporalmente.",
  retry: "Reintentar",
  statusComplete: "Acuñación terminada — el resto pasa a subastas selladas",
  statusPaused: "Acuñación en pausa",
  statusCurrent: "Acuñación en curso",
  pricePerToken: "Precio por TTI (antes de la comisión)",
  totalSupply: "Suministro total",
  remaining: "Restante",
  progressAria: (percent: string) =>
    `Suministro total: ${percent}% del suministro máximo`,
  totalSupplyLine: (
    total: string,
    max: string,
    symbol: string,
    percent: string,
  ) => `Suministro total: ${total} / ${max} ${symbol} (${percent}%)`,
  disclosuresTitle: "Declaraciones del creador",
  disclosure1: `${mintRule.all} El depósito de una solicitud de par rechazada, en cualquier token (TTI incluido), pasa a la liquidez permanente reservada. Las tenencias del creador están declaradas y son públicas: los importes que se mantienen para el creador, por token, figuran en la página Pools. El creador no defiende ningún precio ni opera para generar volumen. Cualquier persona, incluido el creador, puede aportar liquidez a su discreción y retirarla según las reglas de bloqueo. Confíe únicamente en lo que pueda verificar.`,
  disclosure2:
    "TTI y THAT tienen el mismo creador. TTI no tiene ningún vínculo con THAT: no puede intercambiarse por THAT, ni usarse dentro de THAT, ni convertirse en ninguna otra cosa.",
};

export default es;
