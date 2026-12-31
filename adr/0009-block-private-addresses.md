# 0009: Block private addresses

- Status: accepted
- Date: 2026-12-31

## Context

Anyone can sign up (see 0006) and choose the address that a check calls. The worker calls it from inside the
server's network and saves the response. So a stranger could read internal services, or the address that gives cloud
servers their credentials (`169.254.169.254`). This is known as server-side request forgery (SSRF).

## Decision

- **The worker only calls public addresses.** It looks up the host name and checks the IP address behind it, as a
  harmless name can point to a private one.
- **The request goes to the address that was checked**, with the original host name in the `Host` header and in the
  certificate check. A second lookup could give another address.
- **Redirects are followed one at a time**, each checked in the same way.
- **`ALLOW_PRIVATE_ADDRESSES` turns this off** for local development. The default is to block.

The alternatives were a proxy that refuses private addresses, which is one more service to run, and firewall rules on
the server, which a new server could miss.

## Consequences

- A blocked run fails with the error type `blocked`, and opens an incident like any other failure.
- Only IPv4 is supported, which keeps the list of private ranges short. A host with only an IPv6 address fails as
  not found.
- Only one address of a host is called. `fetch` could try the others if that one is down.
- The error differs from the one for an unknown host, so a user can find out that an internal name exists.
- Telling Bun which host the certificate is for uses an option of its own `fetch`. Node ignores it, so those tests
  start Bun.
- Each user's checks still need a limit before Curlprit goes public.
