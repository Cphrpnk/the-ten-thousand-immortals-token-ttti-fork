import type en from "./en";

const ptBR: typeof en = {
  title: "Verificar a cadeia",
  description:
    "Seu navegador baixa todos os blocos, recalcula cada hash, verifica que cada bloco aponta para o hash do anterior e depois verifica a assinatura da rede no último bloco. O contrato não calcula nada; a verificação não depende dele.",
  button: "Verificar a cadeia",
  running: "Verificando…",
  stop: "Parar",
  again: "Verificar novamente",
  phaseCertificate: "Verificando a assinatura da rede…",
  progress: (done: string, total: string) =>
    `${done} de ${total} blocos verificados`,
  ok: (count: string, last: string) =>
    `Cadeia intacta: ${count} blocos verificados até o bloco ${last}. O hash do último bloco corresponde ao certificado assinado pela rede.`,
  legacy: (count: string, last: string) =>
    `Os blocos 0 a ${last} (${count} blocos) vêm das versões de teste: formato antigo, não encadeados, não verificados.`,
  legacyLinked:
    "O primeiro bloco no formato padrão aponta para o hash do último bloco no formato antigo.",
  legacyUnlinked:
    "O primeiro bloco no formato padrão não aponta para o hash do último bloco no formato antigo.",
  failNoCertificate:
    "O ledger não retornou nenhum certificado do último bloco. A cadeia não pode ser verificada com a assinatura da rede.",
  failCertificate: (detail: string) =>
    `A assinatura da rede no certificado do último bloco é inválida. Detalhes: ${detail}`,
  failCertifiedData:
    "O certificado assinado pela rede não corresponde ao último bloco servido pelo ledger.",
  failBlockMissing: (index: string) =>
    `O bloco ${index} não foi retornado pelo ledger.`,
  failArchived: (index: string) =>
    `O bloco ${index} está em um arquivo; esta verificação lê apenas o próprio ledger.`,
  failBrokenLink: (index: string) =>
    `Cadeia rompida no bloco ${index}: ele não aponta para o hash do bloco anterior.`,
  failTip: (index: string) =>
    `O hash do bloco ${index} não corresponde ao certificado assinado pela rede.`,
  failNetwork: (detail: string) =>
    `A verificação parou antes do fim. Detalhes: ${detail}`,
  expectedFound: (expected: string, found: string) =>
    `Esperado ${expected}, encontrado ${found}.`,
};

export default ptBR;
