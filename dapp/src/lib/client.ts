import { SuiClient, getFullnodeUrl } from '@mysten/sui/client';
import { PACKAGE_ID } from '../constants';
import type { BountyContract, DeliveryJob, GameItem, Killmail, TradeEscrow } from '../types';

export const suiClient = new SuiClient({ url: getFullnodeUrl('testnet') });

function parseTenantItemId(raw: any): { itemId: string; tenant: string } {
  // Sui RPC wraps nested structs: { type, fields: { item_id, tenant } }
  const val = raw?.vec ? raw.vec[0] : raw;
  const f = val?.fields ?? val;
  return { itemId: String(f?.item_id ?? '0'), tenant: String(f?.tenant ?? '') };
}

function optTenantItemId(raw: any): { itemId: string; tenant: string } | null {
  if (!raw) return null;
  const inner = raw?.vec?.[0] ?? raw?.fields ?? raw;
  if (!inner) return null;
  const f = inner?.fields ?? inner;
  return { itemId: String(f.item_id ?? '0'), tenant: String(f.tenant ?? '') };
}

function optId(raw: any): string | null {
  // Option<ID> serialises as { vec: [] } or { vec: ["0x..."] }
  if (!raw) return null;
  const inner = raw?.vec?.[0];
  if (!inner) return null;
  return String(inner);
}

// ── Delivery Jobs ─────────────────────────────────────────────────────────────

export async function fetchDeliveryJobs(): Promise<DeliveryJob[]> {
  const events = await suiClient.queryEvents({
    query: { MoveEventType: `${PACKAGE_ID}::delivery_job::DeliveryJobPosted` },
    limit: 50,
    order: 'descending',
  });

  const ids = events.data.map(e => (e.parsedJson as any).job_id as string);
  if (ids.length === 0) return [];

  // payment_mist is in the event — also available from struct's payment Balance
  const paymentMap: Record<string, bigint> = {};
  for (const e of events.data) {
    const j = e.parsedJson as any;
    paymentMap[j.job_id] = BigInt(j.payment_mist ?? 0);
  }

  const objects = await suiClient.multiGetObjects({ ids, options: { showContent: true } });

  return objects
    .map(o => {
      if (o.error || !o.data?.content || o.data.content.dataType !== 'moveObject') return null;
      const f = (o.data.content as any).fields;
      const id = o.data.objectId;
      return {
        type: 'delivery' as const,
        id,
        agreementId: optId(f.agreement_id),   // Option<ID> — null until accepted
        ssuId: f.ssu_id,
        employerKey: parseTenantItemId(f.employer_key),
        employerAddress: f.employer_address,
        courierKey: optTenantItemId(f.courier_key),
        description: String(f.description ?? ''),
        paymentMist: paymentMap[id] ?? 0n,
        requiredTypeId: BigInt(f.required_type_id ?? 0),
        requiredQuantity: Number(f.required_quantity ?? 0),
        destinationSsuId: f.destination_ssu_id,
        postedAtSecs: BigInt(f.posted_at_secs ?? 0),
        expirySecs: BigInt(f.expiry_secs ?? 0),
        status: Number(f.status ?? 0),
      } satisfies DeliveryJob;
    })
    .filter(Boolean) as DeliveryJob[];
}

// ── Bounty Contracts ──────────────────────────────────────────────────────────

export async function fetchBountyContracts(): Promise<BountyContract[]> {
  const events = await suiClient.queryEvents({
    query: { MoveEventType: `${PACKAGE_ID}::bounty_contract::BountyPosted` },
    limit: 50,
    order: 'descending',
  });

  const ids = events.data.map(e => (e.parsedJson as any).bounty_id as string);
  if (ids.length === 0) return [];

  const rewardMap: Record<string, bigint> = {};
  for (const e of events.data) {
    const j = e.parsedJson as any;
    rewardMap[j.bounty_id] = BigInt(j.reward_mist ?? 0);
  }

  const objects = await suiClient.multiGetObjects({ ids, options: { showContent: true } });

  return objects
    .map(o => {
      if (o.error || !o.data?.content || o.data.content.dataType !== 'moveObject') return null;
      const f = (o.data.content as any).fields;
      const id = o.data.objectId;
      return {
        type: 'bounty' as const,
        id,
        ssuId: f.ssu_id,
        posterKey: parseTenantItemId(f.poster_key),
        posterAddress: f.poster_address,
        targetKey: parseTenantItemId(f.target_key),
        description: String(f.description ?? ''),
        hunterKey: optTenantItemId(f.hunter_key),
        rewardMist: rewardMap[id] ?? 0n,
        postedAtSecs: BigInt(f.posted_at_secs ?? 0),
        expirySecs: BigInt(f.expiry_secs ?? 0),
        status: Number(f.status ?? 0),
      } satisfies BountyContract;
    })
    .filter(Boolean) as BountyContract[];
}

// ── Trade Escrows ─────────────────────────────────────────────────────────────

export async function fetchTradeEscrows(): Promise<TradeEscrow[]> {
  const events = await suiClient.queryEvents({
    query: { MoveEventType: `${PACKAGE_ID}::trade_escrow::TradeProposed` },
    limit: 50,
    order: 'descending',
  });

  const ids = events.data.map(e => (e.parsedJson as any).escrow_id as string);
  if (ids.length === 0) return [];

  const objects = await suiClient.multiGetObjects({ ids, options: { showContent: true } });

  return objects
    .map(o => {
      if (o.error || !o.data?.content || o.data.content.dataType !== 'moveObject') return null;
      const f = (o.data.content as any).fields;
      return {
        type: 'trade' as const,
        id: o.data.objectId,
        agreementId: String(f.agreement_id ?? ''),
        ssuId: f.ssu_id,
        traderAKey: parseTenantItemId(f.trader_a_key),
        traderAAddress: f.trader_a_address,
        traderBKey: parseTenantItemId(f.trader_b_key),
        aItemTypeId: BigInt(f.a_item_type_id ?? 0),
        aItemQuantity: Number(f.a_item_quantity ?? 0),
        bItemTypeId: BigInt(f.b_item_type_id ?? 0),
        bItemQuantity: Number(f.b_item_quantity ?? 0),
        expirySecs: BigInt(f.expiry_secs ?? 0),
        status: Number(f.status ?? 0),
      } satisfies TradeEscrow;
    })
    .filter(Boolean) as TradeEscrow[];
}

// ── Killmails ─────────────────────────────────────────────────────────────────

export async function fetchKillmailsForHunter(_walletAddress: string): Promise<Killmail[]> {
  const events = await suiClient.queryEvents({
    query: { MoveEventType: `${PACKAGE_ID}::killmail::KillmailCreatedEvent` },
    limit: 100,
    order: 'descending',
  });

  return events.data.map(e => {
    const json = e.parsedJson as any;
    return {
      id: json.key?.item_id ?? '',
      killerKey: parseTenantItemId(json.killer_id),
      victimKey: parseTenantItemId(json.victim_id),
      killTimestamp: BigInt(json.kill_timestamp ?? 0),
      solarSystemKey: parseTenantItemId(json.solar_system_id),
    } satisfies Killmail;
  });
}

// ── Game Items owned by a wallet ──────────────────────────────────────────────

export async function fetchGameItems(owner: string): Promise<GameItem[]> {
  const objects = await suiClient.getOwnedObjects({
    owner,
    filter: { StructType: `${PACKAGE_ID}::inventory::Item` },
    options: { showContent: true },
  });

  return objects.data
    .map(o => {
      if (!o.data?.content || o.data.content.dataType !== 'moveObject') return null;
      const f = (o.data.content as any).fields;
      return {
        id: o.data.objectId,
        typeId: BigInt(f.type_id ?? 0),
        quantity: Number(f.quantity ?? 0),
        parentId: f.parent_id ?? '',
      } satisfies GameItem;
    })
    .filter(Boolean) as GameItem[];
}
