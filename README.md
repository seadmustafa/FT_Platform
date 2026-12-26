# French Tacos: platforma e rrjetit

Një sistem për të 7 filialet: menuja qendrore, porositë nga çdo kanal, anulime që nuk fshihen dhe xhiroja live.

## Fazat

Çdo fazë është një branch i ndërtuar mbi të mëparshmin.

| Branch | Çfarë sjell | Gjendja |
|---|---|---|
| `phase-1-base` | Serveri, menuja, stafi me role, porositë, anulimet, paneli web | Gati |
| `phase-2-customer-app` | Aplikacioni i klientit | Në radhë |
| `phase-3-whatsapp-ai` | Porosi nga WhatsApp me AI | Në radhë |
| `phase-4-pos-kitchen-fiscal` | Kasa online dhe offline, kuzhina, fiskalizimi në provë | Në radhë |
| `phase-5-inventory-reports` | Recetat, stoku, kostot, raportet, menaxheri në telefon | Në radhë |
| `phase-6-delivery` | Aplikacioni i motoristit, caktimi, cash-i | Në radhë |

## Provoje

Duhen Java 21, Node 22 dhe Docker.

```bash
docker run -d --name ft-db -p 5432:5432 -e POSTGRES_DB=frenchtacos -e POSTGRES_USER=frenchtacos -e POSTGRES_PASSWORD=frenchtacos postgres:16-alpine
cd backend && mvn spring-boot:run -Dspring-boot.run.profiles=demo   # http://localhost:8080/docs
npm install && npm run panel                                        # http://localhost:5173
```

Të gjitha bashkë: `cp .env.example .env && docker compose up --build`, pastaj http://localhost.

Përdoruesit e provës (fjalëkalimi `frenchtacos`):

| Përdoruesi | Roli | Sheh |
|---|---|---|
| `drita` | Qendra, PIN 9999 | Të gjitha filialet |
| `agron` | Pronar, PIN 8888 | Rr. e Kavajës, Komuna e Parisit |
| `mira` | Përgjegjëse, PIN 2222 | Rr. e Kavajës |
| `elira` | Arkëtare, PIN 1111 | Rr. e Kavajës |
| `ilir` | Kuzhinë, PIN 3333 | Rr. e Kavajës |

## Struktura

```
backend/          Java 21, Spring Boot, PostgreSQL, Flyway
apps/panel/       Paneli web i qendrës, i pronarëve dhe i përgjegjësve
packages/shared/  Tipat e API-së, shporta, gjuhët, ngjyrat, ilustrimet
packages/ui/      Komponentët web
```

Vendimet e arkitekturës janë te [docs/arkitektura.md](docs/arkitektura.md).

## Gjuhët dhe pamja

Shqipja është parazgjedhja, bashkë me anglishten dhe italishten. Për një gjuhë të re kopjo `packages/shared/src/i18n/sq.ts`, përktheje dhe shtoje te `LANGUAGES` në `index.ts`. Nëse mungon një tekst, projekti nuk kompilohet. Emrat e produkteve përkthehen te Katalogu.

Pamja e çelët dhe e errët ndjekin pajisjen ose zgjedhjen e personit. Ngjyrat janë te `packages/shared/src/theme.ts`.

## Testet

```bash
cd backend && mvn test     # API-ja kundrejt një Postgres-i të vërtetë (kërkon Docker)
npm run typecheck && npm test
npm run e2e                # kërkon serverin me profilin demo
```
