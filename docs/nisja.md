# Nisja dhe prova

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

## Kontrollet para një ndryshimi

```bash
cd backend && mvn verify      # testet e serverit, me PostgreSQL të vërtetë në Docker
npm run typecheck && npm test # tipat, gjuhët dhe llogaritjet e përbashkëta
npm run build && npm run e2e  # provat në shfletues, me serverin në profilin demo
```
