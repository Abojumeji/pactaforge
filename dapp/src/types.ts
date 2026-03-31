export type ContractType = 'delivery' | 'bounty' | 'trade';

export interface DeliveryJob {
  type: 'delivery';
  id: string;
  agreementId: string | null;
  ssuId: string;
  employerKey: { itemId: string; tenant: string };
  employerAddress: string;
  courierKey: { itemId: string; tenant: string } | null;
  description: string;
  paymentMist: bigint;
  requiredTypeId: bigint;
  requiredQuantity: number;
  destinationSsuId: string;
  postedAtSecs: bigint;
  expirySecs: bigint;
  status: number;
}

export interface BountyContract {
  type: 'bounty';
  id: string;
  ssuId: string;
  posterKey: { itemId: string; tenant: string };
  posterAddress: string;
  targetKey: { itemId: string; tenant: string };
  description: string;
  hunterKey: { itemId: string; tenant: string } | null;
  rewardMist: bigint;
  postedAtSecs: bigint;
  expirySecs: bigint;
  status: number;
}

export interface TradeEscrow {
  type: 'trade';
  id: string;
  agreementId: string;
  ssuId: string;
  traderAKey: { itemId: string; tenant: string };
  traderAAddress: string;
  traderBKey: { itemId: string; tenant: string };
  aItemTypeId: bigint;
  aItemQuantity: number;
  bItemTypeId: bigint;
  bItemQuantity: number;
  expirySecs: bigint;
  status: number;
}

export type AnyContract = DeliveryJob | BountyContract | TradeEscrow;

export interface TxStatus {
  state: 'idle' | 'pending' | 'success' | 'error';
  digest?: string;
  error?: string;
}

export interface Killmail {
  id: string;
  killerKey: { itemId: string; tenant: string };
  victimKey: { itemId: string; tenant: string };
  killTimestamp: bigint;
  solarSystemKey: { itemId: string; tenant: string };
}

export interface GameItem {
  id: string;
  typeId: bigint;
  quantity: number;
  parentId: string;
}
