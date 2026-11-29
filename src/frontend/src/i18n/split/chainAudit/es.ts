import type en from "./en";

const es: typeof en = {
  title: "Verificar la cadena",
  description:
    "Su navegador descarga todos los bloques, recalcula cada hash, comprueba que cada bloque apunta al hash del anterior y luego comprueba la firma de la red en el último bloque. El contrato no calcula nada; la verificación no depende de él.",
  button: "Verificar la cadena",
  running: "Verificando…",
  stop: "Detener",
  again: "Verificar de nuevo",
  phaseCertificate: "Comprobando la firma de la red…",
  progress: (done: string, total: string) =>
    `${done} de ${total} bloques verificados`,
  ok: (count: string, last: string) =>
    `Cadena intacta: ${count} bloques verificados hasta el bloque ${last}. El hash del último bloque coincide con el certificado firmado por la red.`,
  legacy: (count: string, last: string) =>
    `Los bloques 0 a ${last} (${count} bloques) provienen de las versiones de prueba: formato antiguo, no encadenados, no verificados.`,
  legacyLinked:
    "El primer bloque en formato estándar apunta al hash del último bloque en formato antiguo.",
  legacyUnlinked:
    "El primer bloque en formato estándar no apunta al hash del último bloque en formato antiguo.",
  failNoCertificate:
    "El ledger no devolvió ningún certificado del último bloque. La cadena no puede verificarse con la firma de la red.",
  failCertificate: (detail: string) =>
    `La firma de la red en el certificado del último bloque no es válida. Detalles: ${detail}`,
  failCertifiedData:
    "El certificado firmado por la red no coincide con el último bloque servido por el ledger.",
  failBlockMissing: (index: string) =>
    `El ledger no devolvió el bloque ${index}.`,
  failArchived: (index: string) =>
    `El bloque ${index} está en un archivo; esta verificación solo lee el propio ledger.`,
  failBrokenLink: (index: string) =>
    `Cadena rota en el bloque ${index}: no apunta al hash del bloque anterior.`,
  failTip: (index: string) =>
    `El hash del bloque ${index} no coincide con el certificado firmado por la red.`,
  failNetwork: (detail: string) =>
    `La verificación se detuvo antes de terminar. Detalles: ${detail}`,
  expectedFound: (expected: string, found: string) =>
    `Se esperaba ${expected}, se encontró ${found}.`,
};

export default es;
