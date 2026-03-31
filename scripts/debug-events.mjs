import { suiClient } from './shared.mjs';

const PACKAGE_ID = '0x422fb3c20425ac07dffc3e97b4fffdd01f85489af4c0872bb8c715fa5aebe84c';
const TARGET_ADDRESS = '0x10cbd0edc25327240d17348b3ddf8f93de9ee23dbdbe995a0998b147accad4cc';

const page = await suiClient.queryEvents({
  query: { MoveEventType: `${PACKAGE_ID}::character::CharacterCreatedEvent` },
  limit: 10,
});

console.log('Events found:', page.data.length);
for (const e of page.data) {
  console.log('\nparsedJson:', JSON.stringify(e.parsedJson, null, 2));
  const addr = e.parsedJson?.character_address;
  console.log('address match:', addr === TARGET_ADDRESS, '| stored:', addr, '| expected:', TARGET_ADDRESS);
}
