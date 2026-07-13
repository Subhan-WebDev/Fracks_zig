import { apiFetch } from "./backend";
import type { TrexClient } from "./trex-client";

export type PlatformUser = {
  id: string;
  email: string;
  walletAddress?: string;
  roles: string[];
  requestedRole?: string;
  roleStatus: string;
};

export type ChainIntent = {
  kind: "execute";
  contract: string;
  label: string;
  msg: Record<string, unknown>;
  workflow: {
    type: string;
    id: string;
    actionType: string;
    purchaseRequestId?: string;
  };
};

export type OnboardingRequest = {
  id: string;
  requestedRole: string;
  status: string;
  profile: Record<string, unknown>;
  submittedAt: string;
  rejectionReason?: string;
  organization: { id: string; legalName: string; displayName: string; type: string; status: string };
  applicant?: { email: string; walletAddress?: string };
};

export type ProviderProfile = {
  id: string;
  kind: "KYC" | "COMPLIANCE";
  walletAddress: string;
  supportedTopics: number[];
  supportedCountries: string[];
  organization: { id: string; displayName: string; legalName: string };
};

export type AssetApplication = {
  id: string;
  status: string;
  referenceId: string;
  name: string;
  symbol: string;
  description: string;
  tokenMode: "PERMISSIONED" | "STANDARD";
  assetCategory?: string;
  decimals: number;
  legalOwner: string;
  tokenOwner: string;
  tokenIssuer: string;
  tokenController: string;
  complianceAgentWallet: string;
  mintingCap?: string;
  metadata?: Record<string, unknown>;
  documentMetadata?: { documents?: import("./backend").UploadedDocument[] };
  deploymentTxHash?: string;
  deployedFactoryAssetId?: number;
  requiredClaimTopics: number[];
  complianceConfig: Record<string, unknown>;
  deployedTokenContract?: string;
  rejectionReason?: string;
  issuerOrganization: { id: string; displayName: string };
  providers: Array<{ claimTopics: number[]; providerProfile: ProviderProfile }>;
  indexedAsset?: {
    id: string;
    factoryAssetId: number;
    tokenContract: string;
    identityRegistry: string;
    trustedIssuersRegistry: string;
    claimTopicsRegistry: string;
    complianceContract: string;
    complianceModules?: Array<{ address: string; name: string }>;
    tokenOwner?: string;
    tokenIssuer?: string;
    tokenController?: string;
    metadata?: Record<string, unknown>;
    deployedAt?: number;
  };
};

export type PurchaseRequest = {
  id: string;
  amount: string;
  status: string;
  missingClaimTopics: number[];
  settlementStatus: string;
  rejectionReason?: string;
  investorProfile?: {
    walletAddress: string;
    onchainIdAddress?: string;
    countryCode: string;
    fullLegalName?: string;
  };
  assetApplication: AssetApplication;
  claimReviews: Array<{ id: string; topic: number; status: string; claimTxHash?: string }>;
};

export type ClaimTask = {
  id: string;
  topic: number;
  status: string;
  purchaseRequest: PurchaseRequest & {
    investorProfile: NonNullable<PurchaseRequest["investorProfile"]>;
  };
  providerProfile: ProviderProfile;
};

export const platformApi = {
  me: () => apiFetch<PlatformUser>("/auth/me"),
  onboarding: () => apiFetch<OnboardingRequest[]>("/platform/onboarding/me"),
  adminOnboarding: () => apiFetch<OnboardingRequest[]>("/platform/admin/onboarding"),
  reviewOnboarding: (id: string, decision: "APPROVED" | "REJECTED", reason?: string) =>
    apiFetch<OnboardingRequest>(`/platform/admin/onboarding/${id}`, {
      method: "PATCH",
      body: JSON.stringify({ decision, reason }),
    }),
  providers: (kind?: string) =>
    apiFetch<ProviderProfile[]>(`/platform/providers${kind ? `?kind=${kind}` : ""}`),
  applications: () => apiFetch<AssetApplication[]>("/platform/asset-applications"),
  reviewApplication: (id: string, decision: "APPROVED" | "REJECTED", reason?: string) =>
    apiFetch<AssetApplication>(`/platform/admin/asset-applications/${id}`, {
      method: "PATCH",
      body: JSON.stringify({ decision, reason }),
    }),
  deploymentIntent: (id: string) =>
    apiFetch<ChainIntent | { status: string; reconciled: true; message: string }>(
      `/platform/admin/asset-applications/${id}/deployment-intent`,
      { method: "POST" },
    ),
  purchases: () => apiFetch<PurchaseRequest[]>("/platform/purchases"),
  providerTasks: () => apiFetch<ClaimTask[]>("/platform/provider/tasks"),
  decideClaim: (id: string, body: { decision: "APPROVED" | "REJECTED"; evidenceReference?: string; expiresAt?: number; reason?: string }) =>
    apiFetch<ChainIntent | { status: "REJECTED" }>(`/platform/provider/tasks/${id}`, {
      method: "PATCH",
      body: JSON.stringify(body),
    }),
  issuerIntent: (id: string, action: "REGISTER_IDENTITY" | "MINT") =>
    apiFetch<ChainIntent | { status: string; reconciled: true; message: string }>(
      `/platform/issuer/purchases/${id}/${action}`,
      { method: "POST" },
    ),
};

export async function signAndTrackIntent(
  client: TrexClient,
  actorWallet: string,
  intent: ChainIntent,
) {
  let result;
  try {
    result = await client.executeIntent(intent.contract, intent.msg, intent.label);
  } catch (error) {
    if (intent.workflow.actionType === "DEPLOY_TOKEN_SUITE" && intent.workflow.type === "asset-application") {
      await apiFetch(`/platform/admin/asset-applications/${intent.workflow.id}/release-deployment`, {
        method: "POST",
      }).catch(() => null);
    }
    if (intent.workflow.actionType === "MINT" && intent.workflow.type === "purchase-request") {
      await apiFetch(`/platform/issuer/purchases/${intent.workflow.id}/release-mint`, {
        method: "POST",
      }).catch(() => null);
    }
    throw error;
  }
  await apiFetch("/platform/transactions", {
    method: "POST",
    body: JSON.stringify({
      txHash: result.transactionHash,
      actionType: intent.workflow.actionType,
      actorWallet,
      workflowType: intent.workflow.type,
      workflowId: intent.workflow.id,
    }),
  });
  return result.transactionHash;
}
