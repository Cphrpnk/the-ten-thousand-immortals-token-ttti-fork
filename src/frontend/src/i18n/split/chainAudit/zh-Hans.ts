import type en from "./en";

const zhHans: typeof en = {
  title: "验证链",
  description:
    "您的浏览器会下载所有区块，重新计算每个哈希，检查每个区块是否指向前一个区块的哈希，然后检查最后一个区块上的网络签名。合约不进行任何计算；验证不依赖合约。",
  button: "验证链",
  running: "验证中…",
  stop: "停止",
  again: "重新验证",
  phaseCertificate: "正在检查网络签名…",
  progress: (done: string, total: string) => `已验证 ${done} / ${total} 个区块`,
  ok: (count: string, last: string) =>
    `链完整：已验证截至区块 ${last} 的 ${count} 个区块。最后一个区块的哈希与网络签名的证书一致。`,
  legacy: (count: string, last: string) =>
    `区块 0 至 ${last}（${count} 个区块）来自测试版本：旧格式，未链接，未验证。`,
  legacyLinked: "第一个标准格式区块指向最后一个旧格式区块的哈希。",
  legacyUnlinked: "第一个标准格式区块未指向最后一个旧格式区块的哈希。",
  failNoCertificate: "账本未返回最后区块证书。无法根据网络签名验证该链。",
  failCertificate: (detail: string) =>
    `最后区块证书上的网络签名无效。详情：${detail}`,
  failCertifiedData: "网络签名的证书与账本提供的最后区块不一致。",
  failBlockMissing: (index: string) => `账本未返回区块 ${index}。`,
  failArchived: (index: string) =>
    `区块 ${index} 位于归档中；此验证只读取账本本身。`,
  failBrokenLink: (index: string) =>
    `链在区块 ${index} 处断开：它未指向前一个区块的哈希。`,
  failTip: (index: string) => `区块 ${index} 的哈希与网络签名的证书不一致。`,
  failNetwork: (detail: string) => `验证在完成前停止。详情：${detail}`,
  expectedFound: (expected: string, found: string) =>
    `预期 ${expected}，实际 ${found}。`,
};

export default zhHans;
