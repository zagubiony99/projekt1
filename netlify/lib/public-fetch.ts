// fetch() that only connects to public IP addresses. On Netlify the functions run on ordinary
// servers, so a public-looking host name could point at an internal address. The check happens
// at connection time, on the address that is really used, so changing DNS midway does not help.
import { lookup as dnsLookup, type LookupAddress, type LookupOptions } from 'node:dns';
import { BlockList, isIPv4 } from 'node:net';
import { Agent, fetch as undiciFetch } from 'undici';

const blocked4 = new BlockList();
for (const [net, bits] of [
  ['0.0.0.0', 8], ['10.0.0.0', 8], ['100.64.0.0', 10], ['127.0.0.0', 8], ['169.254.0.0', 16], ['172.16.0.0', 12],
  ['192.0.0.0', 24], ['192.0.2.0', 24], ['192.88.99.0', 24], ['192.168.0.0', 16], ['198.18.0.0', 15],
  ['198.51.100.0', 24], ['203.0.113.0', 24], ['224.0.0.0', 4], ['240.0.0.0', 4],
] as const) blocked4.addSubnet(net, bits, 'ipv4');

// IPv6: only global unicast (2000::/3) is public; minus documentation, Teredo and 6to4 ranges
const global6 = new BlockList();
global6.addSubnet('2000::', 3, 'ipv6');
const blocked6 = new BlockList();
for (const [net, bits] of [['2001::', 23], ['2001:db8::', 32], ['2002::', 16]] as const) blocked6.addSubnet(net, bits, 'ipv6');

export const isPublicIp = (ip: string): boolean =>
  isIPv4(ip) ? !blocked4.check(ip, 'ipv4') : global6.check(ip, 'ipv6') && !blocked6.check(ip, 'ipv6');

function lookup(host: string, options: LookupOptions, cb: (err: Error | null, address?: any, family?: number) => void) {
  dnsLookup(host, { ...options, all: true }, (err, found) => {
    if (err) return cb(err);
    const ok = (found as LookupAddress[]).filter((a) => isPublicIp(a.address));
    if (!ok.length) return cb(new Error('Address not allowed'));
    if (options.all) cb(null, ok);
    else cb(null, ok[0].address, ok[0].family);
  });
}

const dispatcher = new Agent({ connect: { lookup: lookup as any } });
export const publicFetch = ((url: string, init: any) => undiciFetch(url, { ...init, dispatcher })) as unknown as typeof fetch;
