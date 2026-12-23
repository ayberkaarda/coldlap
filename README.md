# DİREKSİYON

A car that drives the track you draw, the first time it sees it. The policy is trained on a CPU with a PPO written from scratch, tested on tracks it has never seen, and compared with a computed reference lap.

> **Status: in development.** The simulator, the learning code and the playground are being built in this order. No results exist yet.

## Development

Needs [uv](https://docs.astral.sh/uv/) 0.13.9, Node.js 26.15.1, pnpm 12.30.1 and [just](https://just.systems/) 1.60.0.

```sh
just setup   # install the locked packages
just check   # format, lint, types, tests, build and browser tests
```

The reasons behind the design are in [docs/adr](docs/adr) and [docs/DECISIONS.md](docs/DECISIONS.md).

## Licence

[Apache-2.0](LICENSE)
