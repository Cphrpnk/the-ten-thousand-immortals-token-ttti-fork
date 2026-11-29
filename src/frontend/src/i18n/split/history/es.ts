import type en from "./en";

const es: typeof en = {
  dateLocale: "es-ES",
  title: "Historial de transacciones",
  subtitle:
    "Actividad del ledger en orden cronológico, las más recientes primero.",
  totalBlocks: (count: string) => `${count} bloques`,
  errorTitle: "No se pudo cargar el registro de bloques",
  errorDescription:
    "El ledger no respondió. Comprueba tu conexión e inténtalo de nuevo.",
  retry: "Reintentar",
  tipTitle: "Certificado del tip",
  tipCertified: "Certificado",
  tipNoCertificate: "Sin certificado",
  tipDescription:
    "Datos del tip devueltos por el ledger. Se muestran como referencia y no se verifican criptográficamente en este navegador.",
  tipEmptyLog:
    "El registro de bloques está vacío, por lo que todavía no hay ningún tip que certificar. Aparecerá un certificado después de la primera transacción.",
  tipMissing: "El ledger no devolvió un certificado del tip.",
  tipIndex: "Índice del tip",
  tipCertificateSize: "Tamaño del certificado",
  tipBytes: (size: string) => `${size} bytes`,
  tipLastBlockHash: "Hash del último bloque",
  tipDecodeError: "No se pudo decodificar el hash tree",
  tipReturnedBy: "Devuelto por el ledger.",
  kindTransfer: "Transferencia",
  kindMint: "Mint",
  kindBurn: "Ajuste del ledger",
  kindApprove: "Aprobación",
  kindLegacyUnknown: "Bloque",
  transferFromTitle: "Transferencia realizada por un spender aprobado",
  noFee: "Sin comisión",
  feeCollectorTitle: (account: string) =>
    `Abonado al recaudador de comisiones ${account}`,
  toFeeCollector: "al recaudador de comisiones",
  detailSpender: "Spender",
  detailMemo: "Memo",
  detailCreated: "Creado",
  detailExpires: "Caduca",
  detailExpectedAllowance: "Allowance esperada",
  legacyBadge: "antiguo",
  legacyBadgeTitle: (decimals: string) =>
    `Registrado antes de la actualización con ${decimals} decimales`,
  parentHashTitle: (hash: string) => `Hash padre ${hash}`,
  parentHashAria: (hash: string, block: string) =>
    `Hash padre ${hash}, ir al bloque ${block}`,
  blockHash: "Hash del bloque",
  blockHashCopy: "Copiar el hash del bloque",
  blockHashCopied: "Copiado",
  minted: "Minteado",
  ledger: "Ledger",
  spenderNote: "spender",
  via: (account: string) => `vía ${account}`,
  allowance: "Allowance",
  amount: "Importe",
  from: "De",
  to: "A",
  spender: "Spender",
  fee: "Comisión",
  feeCollector: "Recaudador de comisiones",
  time: "Fecha",
  emptyTitle: "Aún no hay transacciones",
  emptyDescription:
    "La actividad registrada del ledger aparecerá aquí en cuanto se registre el primer bloque.",
  emptyBack: "Volver a la presentación del token",
  pageLatest: "Bloques más recientes",
  pageNewerBlocks: "Bloques más nuevos",
  pageOlderBlocks: "Bloques más antiguos",
  pageOldest: "Primeros bloques",
  pageNewer: "Más nuevos",
  pageOlder: "Más antiguos",
  paginationAria: "Páginas del historial de bloques",
  pageOf: (range: string, page: string, total: string) =>
    `${range} · Página ${page} de ${total}`,
  rangeBlocks: (newest: string, oldest: string, total: string) =>
    `Bloques #${newest}–#${oldest} de ${total}`,
  rangeEmpty: (total: string) => `0 de ${total} bloques`,
  colBlock: "Bloque",
  colType: "Tipo",
  colFrom: "De",
  colTo: "A",
  colAmount: (symbol: string) => `Importe (${symbol})`,
  colFee: "Comisión",
  colTime: "Fecha",
  legacyNote: (boundary: string, legacy: string, current: string) =>
    `Los bloques anteriores al #${boundary} usan ${legacy} decimales; los posteriores, ${current}.`,
  legacyChainNote: (boundary: string, last: string) =>
    `Los bloques 0 a ${last} provienen de las versiones de prueba (formato de texto antiguo, no encadenados). La cadena ICRC-3 empieza en el bloque #${boundary}, que apunta al hash del último bloque antiguo.`,
};

export default es;
