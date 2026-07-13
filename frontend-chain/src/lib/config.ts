export const chainConfig = {
  chainId: process.env.NEXT_PUBLIC_CHAIN_ID ?? "zig-test-2",
  rpcEndpoint:
    process.env.NEXT_PUBLIC_RPC_ENDPOINT ??
    "https://public-zigchain-testnet-rpc.numia.xyz/",
  denom: process.env.NEXT_PUBLIC_DENOM ?? "uzig",
  factoryAddress: process.env.NEXT_PUBLIC_FACTORY_ADDRESS ?? "zig1j2rlxne0yuce8akduv90dtaa4xy2ect5y5pfm565kenm7v3ym4zqs0hmge",
  identityStorageAddress: process.env.NEXT_PUBLIC_IDENTITY_STORAGE_ADDRESS ?? "",
  onchainIdCodeId: Number(process.env.NEXT_PUBLIC_ONCHAINID_CODE_ID ?? 0),
};

export type ContractAddresses = {
  factory: string;
  identityStorage: string;
  onchainIdCodeId: number;
};

export const configuredContracts: ContractAddresses = {
  factory: chainConfig.factoryAddress,
  identityStorage: chainConfig.identityStorageAddress,
  onchainIdCodeId: chainConfig.onchainIdCodeId,
};
