# French Tacos: platforma e rrjetit

Një sistem për të 7 filialet: menuja qendrore, porositë nga çdo kanal, anulime që nuk fshihen dhe xhiroja live.

## Fazat

Çdo fazë është një branch i ndërtuar mbi të mëparshmin.

| Branch | Çfarë sjell | Gjendja |
|---|---|---|
| `phase-1-base` | Serveri, menuja, stafi me role, porositë, anulimet, paneli web | Gati |
| `phase-2-customer-app` | Aplikacioni i klientit, pikët, kuponët, ofertat, njoftimet, vlerësimet | Gati |
| `phase-3-whatsapp-ai` | Porosi nga WhatsApp me AI, biseda për stafin | Gati |
| `phase-4-pos-kitchen-fiscal` | Arka online dhe offline, kuzhina, salla me zë, fiskalizimi në provë | Gati |
| `phase-5-inventory-reports` | Recetat, stoku, kostot, raportet, menaxheri në telefon | Gati |
| `phase-6-delivery` | Aplikacioni i motoristit, caktimi, dorëzimi, cash-i | Gati |

## Provoje

Duhen Java 21, Node 22 dhe Docker.

```bash
docker run -d --name ft-db -p 5432:5432 -e POSTGRES_DB=frenchtacos -e POSTGRES_USER=frenchtacos -e POSTGRES_PASSWORD=frenchtacos postgres:16-alpine
cd backend && mvn spring-boot:run -Dspring-boot.run.profiles=demo   # http://localhost:8080/docs
npm install && npm run panel                                        # http://localhost:5173
npm run pos                                                         # http://localhost:5174, arka, kuzhina dhe salla
npm run customer                                                    # http://localhost:8081, ose skano kodin QR me Expo Go
npm run courier                                                     # http://localhost:8082, aplikacioni i motoristit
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
| `sara` | Motoriste, jashtë turnit | Vetëm porositë e veta |
| `ardit`, `erion`, `gent`, `klea` | Motoristë në turn | Vetëm porositë e veta |

Aplikacioni i klientit: hyr me `069 555 0177` dhe kodin `123456`. Në profilin demo ky kod vlen për çdo numër dhe asnjë SMS nuk dërgohet. Nga një telefon i vërtetë, nise me adresën e kompjuterit në rrjet: `EXPO_PUBLIC_API_URL=http://192.168.1.10:8080 npm run customer`.

Arka: hap `http://localhost:5174`, hyr një herë si `mira` dhe zgjidh **Arka**, pastaj puno me PIN-in e `elira`. Kuzhina dhe salla lidhen njësoj nga një dritare private ose një kompjuter tjetër. Për ta provuar pa internet, fike rrjetin nga mjetet e shfletuesit: shitja vazhdon dhe dërgohet kur ta ndezësh.

Motoristi: hyr si `sara`, nis turnin dhe te paneli krijo një porosi me dërgesë. Oferta i vjen motoristit më të afërt të lirë; te **Dërgesat** mund ta caktosh edhe vetë. Fike internetin pas nisjes: dorëzimi ruhet në telefon dhe dërgohet kur kthehet sinjali. Adresa e serverit vendoset me `EXPO_PUBLIC_API_URL`, si te aplikacioni i klientit.

WhatsApp pa llogari të Meta-s: te paneli hap **WhatsApp** dhe shtyp **Provo si klient**. Pa `ANTHROPIC_API_KEY`, profili demo kupton vetëm fjali të thjeshta si "2 medium me döner pule dhe garlic, te rruga e elbasanit". Me çelësin, përgjigjet Claude.

Recetat dhe kostot e profilit demo janë shembuj për provë, jo të dhëna të French Tacos. Në një instalim të ri lista e përbërësve nis bosh.

Njoftimet në telefon: hap panelin me HTTPS, në iPhone shtoje më parë te ekrani bazë, pastaj ndizi te **Njoftimet**.

## Struktura

```
backend/          Java 21, Spring Boot, PostgreSQL, Flyway
apps/customer/    Aplikacioni i klientit, iOS dhe Android (Expo)
apps/courier/     Aplikacioni i motoristit, iOS dhe Android (Expo)
apps/pos/         Arka, kuzhina dhe ekrani i sallës (web dhe Windows me Tauri)
apps/panel/       Paneli web i qendrës, i pronarëve dhe i përgjegjësve
packages/shared/  Tipat e API-së, shporta, gjuhët, ngjyrat, ilustrimet
packages/ui/      Komponentët web
packages/native/  Komponentët për telefon
```

Vendimet e arkitekturës janë te [docs/arkitektura.md](docs/arkitektura.md).

## Gjuhët dhe pamja

Shqipja është parazgjedhja, bashkë me anglishten dhe italishten. Për një gjuhë të re kopjo `packages/shared/src/i18n/sq.ts`, përktheje dhe shtoje te `LANGUAGES` në `index.ts`. Nëse mungon një tekst, projekti nuk kompilohet. Emrat e produkteve përkthehen te Katalogu.

Pamja e çelët dhe e errët ndjekin pajisjen ose zgjedhjen e personit. Ngjyrat janë te `packages/shared/src/theme.ts`.

## Aplikacioni në telefonat e klientëve

1. Llogaria e Expo-s: `cd apps/customer && npx eas-cli init` shton ID-në e projektit, që u duhet njoftimeve.
2. Vendos adresën e serverit te `eas.json` (`EXPO_PUBLIC_API_URL`), pastaj `npx eas-cli build --profile preview` për provë dhe `--profile production` për dyqanet.
3. Publikimi kërkon llogari Apple Developer dhe Google Play Console.
4. SMS-të shkojnë me Twilio: plotëso `TWILIO_*` te `.env`. Pa to askush nuk hyn dot jashtë profilit demo.
5. WhatsApp: krijo një aplikacion te Meta for Developers, plotëso `WHATSAPP_*` te `.env` dhe vendos webhook-un `https://<domeni>/api/public/whatsapp/webhook` me fushën `messages`. `WHATSAPP_VERIFY_TOKEN` e zgjedh vetë, të tjerat i jep Meta.
6. Asistenti: `ANTHROPIC_API_KEY` nga [Claude Console](https://platform.claude.com). Pa të, çdo bisedë i kalon stafit.

## Arka në filial

1. Në server arka hapet te `https://<domeni>/arka/`. Pas hapjes së parë punon edhe pa internet.
2. Printimi i drejtpërdrejtë kërkon aplikacionin për Windows. E ndërton GitHub Actions te **Arka për Windows** (nis me dorë dhe shkruaj adresën e serverit), ose `VITE_API_URL=https://<domeni> npm run desktop:build -w @ft/pos` në një kompjuter me Rust.
3. Te **Cilësimet** shkruaj adresat IP të printerëve termikë 80 mm (ESC/POS, porta 9100).
4. Kuponët janë **provë, pa vlerë fiskale**. Për të vërtetë duhen certifikata e NIPT-it dhe një ofrues i certifikuar, që lidhet te `FiscalProvider`.
5. Zërat e sallës janë sintetikë (`tools/voice/generate.py`). Mund t'i zëvendësosh me regjistrime njerëzore, me të njëjtat emra skedarësh.

## Testet

```bash
cd backend && mvn test     # API-ja kundrejt një Postgres-i të vërtetë (kërkon Docker)
npm run typecheck && npm test
npm run e2e                # kërkon serverin me profilin demo
```
