// PactaContracts + World contracts — open marketplace deployment 2026-03-30
// Includes: pactacontracts (open marketplace), world (character, killmail, inventory, ssu, etc.)
export const PACKAGE_ID =
  '0xf492c4300f6095ff03bda0275313d0d456a17aa3fa7aaa9bd0683b5a26a1c499';

// Shared objects from this deployment
export const ADMIN_ACL_ID     = '0xf7219c602ca0753ca0644b6d4336c993b0c7cf866dbceabb5c438bd178c40e62';
export const KILLMAIL_REG_ID  = '0x5828200ca7104f08e05cd891ec6049b1b9d827b51fd2e78872ef8efad8c08b20';
export const OBJECT_REG_ID    = '0x9d0a08436122a0399179146fa7febc21f32b2196eb57c54b87f5b321e265675c';
export const UPGRADE_CAP_ID   = '0xd1f07165ee0f8ab64a6c0a97b6586f89f8ca35e2bfa1182e42521cb7a530cbfb';

export const CLOCK_ID = '0x6';

// Demo objects — Alice (1001) character and SSU on testnet (open marketplace deployment)
export const DEFAULT_CHARACTER_ID = '0xddd6f8bd4eddb6779cdc8da47c4e62241b101acfb88d1bb61a768d9c874f2866';
export const DEFAULT_SSU_ID       = '0x21520e59b841beb1206ed733d0b604c14ce5074a34ef08ffc35ca83ab2926c78';

export const MIST_PER_SUI = 1_000_000_000n;

export const NETWORK = 'testnet';

// Contract status codes (must match Move constants)
export const STATUS_OPEN       = 0;
export const STATUS_ACCEPTED   = 1;
export const STATUS_DELIVERED  = 2; // delivery only
export const STATUS_CLAIMED    = 3; // delivery only
export const STATUS_SETTLED    = 1; // trade only
export const STATUS_CANCELLED  = 4;

// Well-known EVE Frontier item type IDs (for display)
export const EVE_ITEM_TYPES: Record<number, string> = {
  35:   'Tritanium',
  36:   'Pyerite',
  37:   'Mexallon',
  38:   'Isogen',
  39:   'Nocxium',
  40:   'Zydrine',
  41:   'Megacyte',
  34:   'Mineral',
};

export function itemTypeName(typeId: number | bigint): string {
  const id = Number(typeId);
  return EVE_ITEM_TYPES[id] ?? `Item #${id}`;
}
