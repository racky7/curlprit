import { expect, test } from 'vite-plus/test'

import { isPublicAddress } from './public-address'

test.each(['8.8.8.8', '100.63.255.255', '172.15.0.1', '172.32.0.1', '192.167.1.1'])(
  '%s is public',
  (address) => {
    expect(isPublicAddress(address)).toBe(true)
  },
)

test.each([
  ['0.0.0.0', 'this machine'],
  ['127.0.0.1', 'this machine'],
  ['10.0.0.1', 'a private network'],
  ['172.16.0.1', 'a private network'],
  ['172.31.255.255', 'a private network'],
  ['192.168.1.1', 'a private network'],
  ['169.254.169.254', 'cloud credentials'],
  ['100.100.100.200', 'cloud credentials'],
  ['192.0.0.1', 'reserved'],
  ['198.18.0.1', 'reserved'],
  ['224.0.0.1', 'multicast'],
  ['255.255.255.255', 'broadcast'],
  ['::1', 'IPv6, which is never looked up'],
  ['not an address', 'unknown'],
])('%s is not public: %s', (address) => {
  expect(isPublicAddress(address)).toBe(false)
})
