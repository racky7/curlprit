import { BlockList, isIPv4 } from 'node:net'

// The ranges that aren't on the internet: https://www.iana.org/assignments/iana-ipv4-special-registry
const privateAddresses = new BlockList()
privateAddresses.addSubnet('127.0.0.0', 8) // this machine
privateAddresses.addSubnet('0.0.0.0', 8) // this machine
privateAddresses.addSubnet('10.0.0.0', 8) // private networks
privateAddresses.addSubnet('172.16.0.0', 12) // private networks, and Docker
privateAddresses.addSubnet('192.168.0.0', 16) // private networks
privateAddresses.addSubnet('169.254.0.0', 16) // includes the credentials of cloud servers
privateAddresses.addSubnet('100.64.0.0', 10) // internet providers, and credentials on some clouds
privateAddresses.addSubnet('192.0.0.0', 24) // reserved
privateAddresses.addSubnet('198.18.0.0', 15) // reserved
privateAddresses.addSubnet('224.0.0.0', 3) // reserved

/** Whether an IPv4 address is on the internet, rather than on this machine or a private network. */
export function isPublicAddress(address: string): boolean {
  return isIPv4(address) && !privateAddresses.check(address)
}
