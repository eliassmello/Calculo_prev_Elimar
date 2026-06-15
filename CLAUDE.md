# CLAUDE.md

This file provides guidance to Claude Code (claude.ai/code) when working with code in this repository.

## Project Overview

**PrevCalc** is a Brazilian Social Security (Previdência Social) calculator PWA for lawyers and legal practitioners. It imports CNIS (Cadastro Nacional de Informações Sociais) PDFs from Meu INSS, computes contribution time and benefit values, and generates litigation reports (valor da causa, liquidação, planejamento de aposentadoria).

## Development Workflow

There is **no build process**. The entire application is a single self-contained file (`index.html`, ~10,700 lines). All JavaScript modules and third-party libraries are embedded inline.

To run locally, serve the directory with any HTTP server:
```bash
python -m http.server 8080
# or
npx http-server .
```

To force browsers to pick up changes, increment `CACHE_VERSION` in `sw.js`.

## Architecture

### Single-File SPA

All application code lives inside `index.html` as sequential `<script>` blocks. The modules are loaded in dependency order — later modules call functions defined in earlier ones. There is no module bundler or import system; everything is global scope.

Supporting files:
- `sw.js` — Service Worker, cache strategy, proxies BCB API for CORS
- `manifest.json` — PWA manifest
- `icon-192.png`, `icon-512.png` — App icons

### Module Map (by line number in `index.html`)

| Line | Module | Responsibility |
|------|--------|---------------|
| ~2148 | `tabelas.js` | Static reference tables: historical currencies (Cr$, NCz$, R$), minimum wage, RGPS ceiling per competência |
| ~2471 | `correcao.js` | Monetary correction factors (INPC, IPCA-E) for updating past values |
| ~3430 | `inpc_sb.js` | INPC-accumulated indices for PBC (salário-de-benefício) calculation |
| ~4020 | `reajustes.js` | Annual benefit adjustment percentages (portarias MPS/MTP) |
| ~4170 | `calculo.js` | **Core engine**: eligibility analysis, contribution time, PBC, RMI |
| ~5688 | `evolucao.js` | Monthly RMI evolution with adjustments, floor (salário mínimo), ceiling (teto) |
| ~5914 | `liquidacao.js` | Arrears calculation: IPCA-E correction + SELIC interest for legal execution |
| ~6305 | `atualizacao.js` | Value updates per EC 113/2021 SELIC regime |
| ~6632 | `planejamento.js` | Future retirement projections, eligibility timelines |
| ~6944 | `cnisParser.js` | PDF extraction via pdf.js — parses segurado data, vínculos, salários-de-contribuição |
| ~7305 | `browser-api.js` | IndexedDB adapter, BCB REST API fetch, print window |
| ~7773 | `app.js` | **UI controller**: page navigation, segurado CRUD, CNIS import flow |
| ~9207 | `relatorios-render.js` | HTML/PDF templates for all report types |
| ~9841 | `relatorios.js` | Report orchestration: loads data, fetches live indices, invokes calc modules, saves results |

### Data Flow

```
CNIS PDF upload
  → cnisParser.js  (pdf.js extracts text, parser structures it)
  → app.js         (stores segurado + vínculos + SCs in IndexedDB via browser-api.js)

Report generation (tipo: "valor_causa" | "liquidacao" | "planejamento")
  → relatorios.js  (loads segurado from IndexedDB, fetches BCB indices via browser-api.js)
  → calculo.js     (analisarElegibilidade, calcularTempoContribuicao, calcularSB/RMI)
  → evolucao.js    (monthly RMI evolution with adjustments and floor/ceiling)
  → liquidacao.js or atualizacao.js  (monetary correction + interest)
  → relatorios-render.js  (DOM/HTML template)
  → window.print() (browser PDF export)
```

### Persistence

IndexedDB (via `browser-api.js`) stores three object stores:
- **segurados** — parsed CNIS data per person
- **cálculos** — saved report results
- **índices** — cached BCB indices (INPC, IPCA-E, SELIC) to avoid redundant API calls

Live indices are fetched from the BCB (Banco Central do Brasil) REST API on each report generation; the Service Worker proxies these requests.

## Critical Invariants ("Regras de Ouro")

These rules encode legal requirements and must be preserved:

1. **tabelas.js**: Monetary unit (moeda) is identified by **competência** (YYYY-MM), never by nominal value. One competência → one currency.

2. **calculo.js**: Contribution time uses the **UNION** of remuneration dates and explicit vínculo periods. This handles the public servant edge case where remuneration history and employment records diverge.

3. **evolucao.js**: If a portaria (annual adjustment) is missing for a period, surface a warning — never silently use a fallback or invent a value.

4. **liquidacao.js**:
   - SELIC accumulated for EC 113/2021: use **SOMA** (simple sum), not compounding
   - IPCA-E for STF Theme 810: use **COMPOSIÇÃO** (multiplicative chaining), not simple sum

5. **planejamento.js**: All projected future values must be clearly labeled as estimates (projeções), not guaranteed amounts.

## Legal Framework

The calculation logic encodes these Brazilian laws and court rulings:

- **Lei 8.213/91** — Fundamental Social Security Law (PBC, RMI, benefit types)
- **EC 103/2019** — New Social Security Reform (new eligibility rules, transition rules)
- **Lei 11.960/2009** — Monetary correction and interest rates for court judgments
- **EC 113/2021** — SELIC as the single interest+correction index for federal court judgments post-2021
- **STF Tema 810** — IPCA-E as correction index for pre-2021 Social Security arrears
- **CPC art. 260** — Causa de pedir value calculation rules for litigation

## Report Types

| Type | Key Modules | Description |
|------|------------|-------------|
| `valor_causa` | calculo.js → relatorios-render.js | CPC art. 260 litigation value |
| `liquidacao` | calculo.js → evolucao.js → liquidacao.js → relatorios-render.js | Full arrears with IPCA-E + SELIC (SECAJ/court execution) |
| `planejamento` | calculo.js → planejamento.js → relatorios-render.js | Retirement eligibility projection |

## External Dependencies

All libraries are **inlined** in `index.html` (no CDN at runtime):
- **pdf.js** — CNIS PDF parsing
- **SheetJS (cptable)** — XLSX parsing for index spreadsheets

The only runtime network calls go to:
- **BCB (api.bcb.gov.br)** — live INPC, IPCA-E, and SELIC series
