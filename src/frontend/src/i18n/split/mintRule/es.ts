import type en from "./en";

const share =
  "Cada acuñación se valora con 10.000 USD de principal de reserva más la liquidez emparejada, con una comisión del creador del 1 %. No hay bloqueo de liquidez.";
const remainder =
  "La ruta A pone en pool los TTI acuñados con el activo emparejado y le da IS. La ruta B envía los TTI a su billetera y pone en pool un par no-TTI separado.";
const payment =
  "La reserva siempre recibe exactamente 10.000 USD × q. El creador recibe el 1 % de la base de 20.000 USD × q. El resto es la liquidez que usted aporta, que permanece en su posición.";
const redemption =
  "TTI puede cederse contra la reserva de garantía por el menor de 10.000 USD por TTI y su parte de la reserva.";

const es: typeof en = {
  share,
  remainder,
  payment,
  redemption,
  all: `${share} ${remainder} ${payment} ${redemption}`,
};

export default es;
