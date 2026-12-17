// Once a day: remove the rooms that are over from the store (sweepRooms in ../lib/rooms.mjs says why that is safe).
// Netlify runs a scheduled function on the published site only, never on a preview, and it cannot be called by address.
import { blobsAdapter } from './room.mjs';
import { sweepRooms } from '../lib/rooms.mjs';

export default async () => {
  const out = await sweepRooms(blobsAdapter(), Date.now());
  console.log(`rooms swept: ${JSON.stringify(out)}`);   // counts only: no code and no name
};

// 09:30 UTC, the small hours in Kansas City. (Schedules are in UTC.)
export const config = { schedule: '30 9 * * *' };
