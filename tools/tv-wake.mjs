// Wake the TV over the network (needs "Turn on via Wi-Fi" on the TV).
//   node tools/tv-wake.mjs <mac address>
import { createSocket } from 'node:dgram';

const mac = (process.argv[2] ?? '').split(/[:-]/);
if (mac.length !== 6) {
  console.error('Usage: node tools/tv-wake.mjs <mac address>');
  process.exit(1);
}
const bytes = Buffer.from(mac.map((h) => parseInt(h, 16)));
const packet = Buffer.concat([
  Buffer.alloc(6, 0xff),
  ...Array.from({ length: 16 }, () => bytes)
]);

const sock = createSocket('udp4');
sock.bind(() => {
  sock.setBroadcast(true);
  sock.send(packet, 9, '255.255.255.255', (err) => {
    console.log(err ? `failed: ${err.message}` : 'wake packet sent');
    sock.close();
  });
});
