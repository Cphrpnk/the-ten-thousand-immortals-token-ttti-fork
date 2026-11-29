import { useQuery } from "@tanstack/react-query";
import {
  EthError,
  ethCall,
  getEthBalance,
  getEthereumProvider,
} from "../lib/ethereum";
import { encodeBalanceOf } from "../lib/ethereumCalldata";

/**
 * Balance of the connected Ethereum account: native ETH when `tokenContract`
 * is null, otherwise the ERC-20 balance. Read through the wallet, no write.
 */
export function useEthereumBalance(
  account: string | null,
  enabled: boolean,
  tokenContract: string | null,
) {
  return useQuery<bigint>({
    queryKey: ["ethWalletBalance", account, tokenContract],
    queryFn: async () => {
      const provider = getEthereumProvider();
      if (!provider || !account) throw new EthError("noWallet");
      return tokenContract
        ? ethCall(provider, tokenContract, encodeBalanceOf(account))
        : getEthBalance(provider, account);
    },
    enabled: enabled && account !== null,
    retry: 1,
  });
}
