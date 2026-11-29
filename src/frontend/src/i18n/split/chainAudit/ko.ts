import type en from "./en";

const ko: typeof en = {
  title: "체인 검증",
  description:
    "브라우저가 모든 블록을 내려받아 각 해시를 다시 계산하고, 각 블록이 이전 블록의 해시를 가리키는지 확인한 다음, 마지막 블록에 대한 네트워크 서명을 확인합니다. 컨트랙트는 아무것도 계산하지 않으며, 검증은 컨트랙트에 의존하지 않습니다.",
  button: "체인 검증",
  running: "검증 중…",
  stop: "중지",
  again: "다시 검증",
  phaseCertificate: "네트워크 서명 확인 중…",
  progress: (done: string, total: string) =>
    `${total}개 중 ${done}개 블록 검증됨`,
  ok: (count: string, last: string) =>
    `체인 무결: 블록 ${last}까지 ${count}개 블록이 검증되었습니다. 마지막 블록의 해시가 네트워크가 서명한 인증서와 일치합니다.`,
  legacy: (count: string, last: string) =>
    `블록 0부터 ${last}까지(${count}개)는 테스트 버전에서 온 것입니다: 이전 형식, 체인 연결 없음, 검증 대상 아님.`,
  legacyLinked:
    "표준 형식의 첫 블록은 이전 형식의 마지막 블록 해시를 가리킵니다.",
  legacyUnlinked:
    "표준 형식의 첫 블록은 이전 형식의 마지막 블록 해시를 가리키지 않습니다.",
  failNoCertificate:
    "원장이 마지막 블록 인증서를 반환하지 않았습니다. 네트워크 서명으로 체인을 검증할 수 없습니다.",
  failCertificate: (detail: string) =>
    `마지막 블록 인증서의 네트워크 서명이 유효하지 않습니다. 상세: ${detail}`,
  failCertifiedData:
    "네트워크가 서명한 인증서가 원장이 제공한 마지막 블록과 일치하지 않습니다.",
  failBlockMissing: (index: string) =>
    `원장이 블록 ${index}을(를) 반환하지 않았습니다.`,
  failArchived: (index: string) =>
    `블록 ${index}은(는) 아카이브에 있습니다. 이 검증은 원장 자체만 읽습니다.`,
  failBrokenLink: (index: string) =>
    `블록 ${index}에서 체인이 끊어졌습니다: 이전 블록의 해시를 가리키지 않습니다.`,
  failTip: (index: string) =>
    `블록 ${index}의 해시가 네트워크가 서명한 인증서와 일치하지 않습니다.`,
  failNetwork: (detail: string) =>
    `검증이 끝나기 전에 중단되었습니다. 상세: ${detail}`,
  expectedFound: (expected: string, found: string) =>
    `예상 ${expected}, 실제 ${found}.`,
};

export default ko;
