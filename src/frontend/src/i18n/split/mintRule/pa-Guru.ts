import type en from "./en";

const share =
  "ਹਰ ਮਿੰਟ ਦੀ ਕੀਮਤ $10,000 ਰਿਜ਼ਰਵ ਪ੍ਰਿੰਸੀਪਲ ਅਤੇ ਜੋੜੀ ਤਰਲਤਾ ਹੈ, ਨਾਲ 1% ਸਿਰਜਣਹਾਰ ਫੀਸ। ਕੋਈ ਤਰਲਤਾ ਲਾਕ ਨਹੀਂ ਹੈ।";
const remainder =
  "ਰਾਹ A ਮਿੰਟ ਕੀਤੇ TTI ਨੂੰ ਜੋੜੀ ਸੰਪਤੀ ਨਾਲ ਪੂਲ ਵਿੱਚ ਪਾਉਂਦਾ ਹੈ ਅਤੇ ਤੁਹਾਨੂੰ IS ਦਿੰਦਾ ਹੈ। ਰਾਹ B TTI ਤੁਹਾਡੇ ਵਾਲਿਟ ਵਿੱਚ ਭੇਜਦਾ ਹੈ ਅਤੇ ਵੱਖਰਾ ਗੈਰ-TTI ਜੋੜਾ ਪੂਲ ਵਿੱਚ ਪਾਉਂਦਾ ਹੈ।";
const payment =
  "ਰਿਜ਼ਰਵ ਹਮੇਸ਼ਾ ਠੀਕ $10,000 × q ਪ੍ਰਾਪਤ ਕਰਦਾ ਹੈ। ਸਿਰਜਣਹਾਰ ਨੂੰ $20,000 × q ਆਧਾਰ ਦਾ 1% ਮਿਲਦਾ ਹੈ। ਬਾਕੀ ਤੁਹਾਡੀ ਤਰਲਤਾ ਹੈ, ਜੋ ਤੁਹਾਡੀ ਪੁਜ਼ੀਸ਼ਨ ਵਿੱਚ ਰਹਿੰਦੀ ਹੈ।";
const redemption =
  "TTI ਨੂੰ ਗਾਰੰਟੀ ਰਿਜ਼ਰਵ ਵਿੱਚ ਪ੍ਰਤੀ TTI $10,000 ਅਤੇ ਰਿਜ਼ਰਵ ਵਿੱਚ ਇਸਦੇ ਹਿੱਸੇ ਵਿੱਚੋਂ ਘੱਟ ਰਕਮ ਲਈ ਸੌਂਪਿਆ ਜਾ ਸਕਦਾ ਹੈ।";

const paGuru: typeof en = {
  share,
  remainder,
  payment,
  redemption,
  all: `${share} ${remainder} ${payment} ${redemption}`,
};

export default paGuru;
