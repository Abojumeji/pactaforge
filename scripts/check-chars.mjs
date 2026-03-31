import { SuiClient, getFullnodeUrl } from '@mysten/sui/client';
import { Ed25519Keypair } from '@mysten/sui/keypairs/ed25519';

const client = new SuiClient({ url: getFullnodeUrl('testnet') });

const COUNTERPARTY_SECRET = new Uint8Array(32).fill(0x42);
const keypairB  = Ed25519Keypair.fromSecretKey(COUNTERPARTY_SECRET);
const ADDRESS_B = keypairB.getPublicKey().toSuiAddress();
console.log('ADDRESS_B:', ADDRESS_B);

const ids = {
  charA: '0xddd6f8bd4eddb6779cdc8da47c4e62241b101acfb88d1bb61a768d9c874f2866',
  charH: '0x75f927d6a3d049cb4745ccff0022dc4c251cbc252ecceb1621f0f517cd561cb7',
};

for (const [name, id] of Object.entries(ids)) {
  const obj = await client.getObject({ id, options: { showContent: true } });
  const fields = obj.data?.content?.fields;
  console.log(`\n${name} (${id}):`);
  console.log('  character_address:', fields?.character_address);
  console.log('  key:', JSON.stringify(fields?.key));
}
