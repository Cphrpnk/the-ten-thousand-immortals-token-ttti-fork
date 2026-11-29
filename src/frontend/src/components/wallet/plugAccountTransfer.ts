import type { ActorSubclass } from "@icp-sdk/core/agent";
import type { Principal } from "@icp-sdk/core/principal";
import { Backend } from "../../backend";
import type { TransferArgs } from "../../backend";
import { type _SERVICE, idlFactory } from "../../declarations/backend.did";
import { readyPlug } from "../../hooks/usePlug";

const unsupportedBlob = async (): Promise<never> => {
  throw new Error("File transfer is not available through a wallet actor.");
};

/**
 * Plug-signed icrc1_transfer that keeps the recipient's subaccount (the
 * context's requestTransfer always sends to the default subaccount).
 */
export async function plugTransferToAccount(
  ledgerId: Principal,
  args: TransferArgs,
) {
  const plug = await readyPlug(ledgerId.toText());
  const raw = await plug.createActor<ActorSubclass<_SERVICE>>({
    canisterId: ledgerId.toText(),
    interfaceFactory: idlFactory,
  });
  return new Backend(raw, unsupportedBlob, unsupportedBlob).icrc1_transfer(
    args,
  );
}
