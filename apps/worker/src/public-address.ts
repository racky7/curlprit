import { BlockList, isIP } from 'node:net'

const blockedIPv4 = new BlockList()
blockedIPv4.addSubnet('0.0.0.0', 8) // this machine
blockedIPv4.addSubnet('10.0.0.0', 8) // private networks
blockedIPv4.addSubnet('100.64.0.0', 10) // internet providers' networks, and some clouds' credentials
blockedIPv4.addSubnet('127.0.0.0', 8) // this machine
blockedIPv4.addSubnet('169.254.0.0', 16) // the local network, and most clouds' credentials
blockedIPv4.addSubnet('172.16.0.0', 12) // private networks, and Docker's
blockedIPv4.addSubnet('192.0.0.0', 24) // reserved
blockedIPv4.addSubnet('192.168.0.0', 16) // private networks
blockedIPv4.addSubnet('198.18.0.0', 15) // reserved for tests
blockedIPv4.addSubnet('224.0.0.0', 3) // multicast, reserved and broadcast

const publicIPv6 = new BlockList()
publicIPv6.addSubnet('2000::', 3, 'ipv6')

// Public, but can contain a private IPv4 address.
const tunnelIPv6 = new BlockList()
tunnelIPv6.addSubnet('2001::', 32, 'ipv6')
tunnelIPv6.addSubnet('2002::', 16, 'ipv6')

/** Whether an IP address is on the internet, rather than on this machine or a private network. */
export function isPublicAddress(address: string): boolean {
  switch (isIP(address)) {
    case 4:
      return !blockedIPv4.check(address)
    case 6:
      return publicIPv6.check(address, 'ipv6') && !tunnelIPv6.check(address, 'ipv6')
    default:
      return false
  }
}
