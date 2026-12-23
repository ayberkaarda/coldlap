set windows-shell := ["powershell.exe", "-NoLogo", "-NoProfile", "-Command"]

# List the available recipes.
default:
    @just --list

# Install the locked packages of both languages.
setup:
    uv sync --locked
    pnpm --dir playground install --frozen-lockfile

# Everything CI runs, except the scanners.
check: python playground e2e

# Format, lint, type-check and test the Python package.
python:
    uv run --locked ruff format --check
    uv run --locked ruff check
    uv run --locked mypy
    uv run --locked pytest

# Type-check, lint, test and build the playground.
playground:
    pnpm --dir playground types
    pnpm --dir playground lint
    pnpm --dir playground test
    pnpm --dir playground build

# Browser tests against the built playground, headless.
e2e: playground
    pnpm --dir playground e2e
