import { useSuiClient, useCurrentAccount } from '@mysten/dapp-kit';
import { useQuery } from '@tanstack/react-query';
import { PACKAGE_ID, DEFAULT_CHARACTER_ID, DEFAULT_SSU_ID } from '../constants';

// Deployer address — has pre-known Character and SSU on testnet
const DEPLOYER = '0x10cbd0edc25327240d17348b3ddf8f93de9ee23dbdbe995a0998b147accad4cc';

/**
 * Auto-detects the connected wallet's Character and SSU objects on testnet.
 *
 * Character — shared object; located by querying CharacterCreatedEvent where
 *             character_address == connectedWallet (case-insensitive).
 *
 * SSU       — shared object; located by querying the wallet's owned
 *             OwnerCap<StorageUnit> and reading authorized_object_id.
 */
export function useWalletGameObjects() {
  const client  = useSuiClient();
  const account = useCurrentAccount();
  const address = account?.address?.toLowerCase();

  // ── Character ──────────────────────────────────────────────────────────────
  const {
    data: characterId,
    isLoading: charLoading,
    error: charError,
    isFetched: charFetched,
  } = useQuery({
    queryKey: ['walletCharacter', address, PACKAGE_ID],
    enabled: !!address,
    staleTime: 60_000,
    queryFn: async () => {
      // Short-circuit for the known deployer wallet — use Alice (1001) character
      if (address === DEPLOYER.toLowerCase()) return DEFAULT_CHARACTER_ID;

      let cursor: Parameters<typeof client.queryEvents>[0]['cursor'] = undefined;
      for (;;) {
        const page = await client.queryEvents({
          query: { MoveEventType: `${PACKAGE_ID}::character::CharacterCreatedEvent` },
          cursor,
          limit: 50,
        });
        const hit = page.data.find(
          e => (e.parsedJson as any)?.character_address?.toLowerCase() === address,
        );
        if (hit) return (hit.parsedJson as any).character_id as string;
        if (!page.hasNextPage) return null;
        cursor = page.nextCursor ?? undefined;
      }
    },
  });

  // ── SSU ────────────────────────────────────────────────────────────────────
  const {
    data: ssuId,
    isLoading: ssuLoading,
    error: ssuError,
    isFetched: ssuFetched,
  } = useQuery({
    queryKey: ['walletSsu', address, PACKAGE_ID],
    enabled: !!address,
    staleTime: 60_000,
    queryFn: async () => {
      // Short-circuit for the known deployer wallet
      if (address === DEPLOYER.toLowerCase()) return DEFAULT_SSU_ID;

      const capType =
        `${PACKAGE_ID}::access::OwnerCap<${PACKAGE_ID}::storage_unit::StorageUnit>`;
      const result = await client.getOwnedObjects({
        owner: account!.address,
        filter: { StructType: capType },
        options: { showContent: true },
      });
      if (!result.data.length) return null;
      const fields = (result.data[0].data?.content as any)?.fields;
      return (fields?.authorized_object_id as string) ?? null;
    },
  });

  const walletConnected = !!address;

  return {
    characterId:  characterId  ?? null,
    ssuId:        ssuId        ?? null,
    isLoading:    !!address && (charLoading || ssuLoading),
    notFound: {
      // Only show "not found" if wallet is connected, query finished, and result was null
      character: walletConnected && charFetched && !charLoading && !charError && characterId == null,
      ssu:       walletConnected && ssuFetched  && !ssuLoading  && !ssuError  && ssuId      == null,
    },
  };
}

/** Validates that an object ID exists on-chain and matches the expected type substring. */
export async function validateObject(
  client: ReturnType<typeof useSuiClient>,
  id: string,
  typeSubstring: string,
): Promise<string | null> {
  if (!id) return 'Object ID is empty.';
  try {
    const obj = await client.getObject({ id, options: { showType: true } });
    if (obj.error || !obj.data) return `Object ${id.slice(0, 10)}… not found on chain.`;
    if (!obj.data.type?.includes(typeSubstring))
      return `Object ${id.slice(0, 10)}… is not a ${typeSubstring}.`;
    return null;
  } catch {
    return `Could not fetch object ${id.slice(0, 10)}….`;
  }
}
