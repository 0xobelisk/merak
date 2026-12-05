---
name: merak-maker
description: Start, check, or onboard the Merak Sui Testnet maker quote service on an operator's own server. Use when the user asks to install the Merak maker starter, open a testnet maker vault, verify the quote endpoint, or prepare public registration details.
---

# Merak maker

Use the extracted Merak Maker Starter directory containing `compose.yaml` and its README. If the current directory is elsewhere, locate that directory before running commands.

1. Run `node launch.mjs` with Node.js 22 and npm, or `docker compose up --build -d --wait` with Docker Compose. Leave the Node process running and use a second terminal for later commands. Query `http://127.0.0.1:8787/health` or use the configured loopback port. `awaiting_vault` is expected on first startup.
2. Print the public identity with `node maker.mjs identity`. With Compose, run the same command through `docker compose exec -T maker`. If asked to open a vault, get the operator's **Sui Testnet** address and planned MERAKQA amount, then run the README's `prepare-vault` command.
3. Give the prepared transaction to the operator for review and signing in their own wallet. Use the operator-supplied signature with `submit-vault`, or use `bind-vault` if it has already been broadcast. Keep the maker's asset wallet and quote key private. On low balance, ask the operator to fund the stated Testnet address with test SUI and MERAKQA.
4. Before registering, check the public HTTPS `/health` and `/identity` endpoints. Return the `/quote` URL, quote public key, vault ID, wallet address and opening digest. Registration in the Merak roster is performed by the Merak maintainer.

This workflow targets `sui:testnet`, with the package and router pinned in the bundle. Retain `.maker-data` or the Compose volume across restarts. Check the launcher terminal or `docker compose logs --tail 30 maker` to diagnose startup; report public identifiers and error summaries.
