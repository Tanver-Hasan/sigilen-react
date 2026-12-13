# @verifyx/react

React bindings for [`@verifyx/auth`](https://github.com/Tanver-Hasan/verifyx-js): a provider, hooks and a route guard. The protocol, token handling and security rules live in the core and in [CONTRACT.md](./CONTRACT.md); this package adds no protocol logic.

## Status

Pre-release. The package scaffolds the toolchain only; nothing is exported yet.

## Install

`@verifyx/auth` is a peer dependency and is not on npm yet; install it from the GitHub Release tarball. This package is not released yet either.

```bash
npm install https://github.com/Tanver-Hasan/verifyx-js/releases/download/v0.1.0-alpha.0/verifyx-auth-0.1.0-alpha.0.tgz
```

## Develop

Node 22 or later.

```bash
npm install
npm test
npm run typecheck
npm run build
```
