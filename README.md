<div align="center">

# French Tacos

**Një platformë për të 7 filialet në Tiranë: nga porosia e klientit te kuponi, kuzhina, motoristi dhe raporti i pronarit.**

<a href="https://github.com/seadmustafa/FT_Platform/actions/workflows/ci.yml"><img alt="CI" src="https://github.com/seadmustafa/FT_Platform/actions/workflows/ci.yml/badge.svg?branch=main"></a>
<img alt="Gjuhët sq en it" src="https://img.shields.io/badge/Gjuhët-sq%20en%20it-FFC72C?style=flat-square">
<img alt="Pamja e çelët dhe e errët" src="https://img.shields.io/badge/Pamja-e%20çelët%20dhe%20e%20errët-24120D?style=flat-square">
<img alt="Fiskalizimi vetëm provë" src="https://img.shields.io/badge/Fiskalizimi-vetëm%20provë-B3261E?style=flat-square">
<img alt="Licenca MIT" src="https://img.shields.io/badge/Licenca-MIT-555555?style=flat-square">

[Pse](#pse) · [Pamjet](#pamjet) · [Si funksionon](#si-funksionon) · [Teknologjitë](#teknologjitë) · [Cilësimet](#cilësimet) · [Gjendja](#gjendja) · [Nisja](docs/nisja.md) · [Vendimet](docs/arkitektura.md)

<p><img src="docs/pamje/paneli.webp" alt="Paneli i qendrës: xhiroja e ditës, filialet dhe çfarë kërkon vëmendje" width="900"></p>

</div>

> [!NOTE]
> Emrat, porositë dhe shifrat në pamje janë të dhëna prove. Logoja është e përkohshme.

## Pse

Rrjeti ka 7 filiale me pronarë të ndryshëm, por klienti sheh një emër të vetëm. Porositë vijnë nga arka, telefoni, WhatsApp-i, aplikacioni dhe Wolt. Kur çdo filial i mban veç, askush nuk e di sa u shit, çfarë mungon dhe pse u anulua një porosi. Platforma i mbledh në një vend.

| Problemi | Si zgjidhet |
|---|---|
| Çdo filial ka emra e çmime të ndryshme | Një katalog qendror, me disponueshmëri dhe çmime për filial |
| Anulimet zhduken | Anulimi është dokument më vete. Baza e të dhënave nuk lejon fshirje nga historiku |
| Bie interneti dhe ndalet puna | Arka shet, printon dhe numëron pa internet, pastaj i dërgon vetë |
| Porositë në WhatsApp shkruhen me dorë | Asistenti e kthen bisedën në porosi, stafi vetëm e pranon |
| Çdo filial kërkon motoristin e vet | Motoristë të përbashkët. Oferta i shkon atij që arrin më shpejt |
| Fitimi dihet në fund të muajit | Receta, stoku dhe shpenzimet japin sa mbetet çdo ditë |

### Për kë është

| Kush | Çfarë përdor | Çfarë bën |
|---|---|---|
| **Klienti** | Aplikacioni ose WhatsApp | Porosit, ndjek porosinë, mbledh pikë, vlerëson |
| **Arkëtari** | Arka | Shet, pranon porosi, mban sirtarin |
| **Kuzhina** | Ekrani i kuzhinës dhe i sallës | Gatuan sipas radhës, numri thirret me zë |
| **Motoristi** | Aplikacioni i motoristit | Pranon, dorëzon, sjell paratë |
| **Përgjegjësi** | Paneli | Drejton një filial: stokun, turnet, dërgesat, anulimet |
| **Pronari** | Paneli në kompjuter ose telefon | Sheh vetëm filialet e veta: xhiron, raportet, njoftimet |
| **Qendra** | Paneli | Katalogun, recetat, stafin, ofertat dhe rregullat e rrjetit |

## Pamjet

### Aplikacioni i klientit

Zakonshmja me një prekje, tacos-i sipas dëshirës, porosia live dhe pikët.

<p><img src="docs/pamje/klienti.webp" alt="Kreu, ndërtimi i tacos-it, ndjekja e porosisë dhe pikët" width="100%"></p>

### Arka, kuzhina dhe salla

Tre ekrane nga i njëjti program. Numri kalon nga arka te kuzhina dhe thirret në sallë.

<p><img src="docs/pamje/arka.webp" alt="Arka me produktet dhe porosinë në vazhdim" width="100%"></p>

| Kuzhina | Salla |
|---|---|
| <img src="docs/pamje/kuzhina.webp" alt="Bonat e kuzhinës me minutat e pritjes"> | <img src="docs/pamje/salla.webp" alt="Ekrani i sallës me numrat gati"> |

### Aplikacioni i motoristit

Një vendim në çdo ekran, me butona që shtypen edhe me doreza.

<p><img src="docs/pamje/motoristi.webp" alt="Oferta, marrja në filial dhe dorëzimi" width="75%"></p>

### Paneli

| Dërgesat e të gjitha filialeve | WhatsApp me asistent |
|---|---|
| <img src="docs/pamje/dergesat.webp" alt="Motoristët në një vijë kohore"> | <img src="docs/pamje/whatsapp.webp" alt="Biseda me klientin dhe porosia që pret pranimin"> |
| **Recetat dhe marzhi** | **Inventari dhe çfarë duhet porositur** |
| <img src="docs/pamje/recetat.webp" alt="Produktet me çmim, kosto dhe marzh"> | <img src="docs/pamje/inventari.webp" alt="Numërimi i stokut"> |

Raporti i javës në anglisht dhe me pamje të errët:

<p><img src="docs/pamje/raporti.webp" alt="Raporti i javës, anglisht, pamje e errët" width="100%"></p>

### Paneli në telefon

E njëjta faqe, e shtuar te ekrani bazë. Majtas shqip, djathtas italisht.

<p><img src="docs/pamje/menaxheri.webp" alt="Xhiroja dhe njoftimet në telefon" width="50%"></p>

## Si funksionon

### Sistemi

Një server i vetëm vendos çmimet, numrat dhe lejet. Aplikacionet janë dritaret e tij.

```mermaid
flowchart TB
  K["Aplikacioni<br/>i klientit"] --> C
  M["Aplikacioni<br/>i motoristit"] --> C
  A["Arka, kuzhina<br/>dhe salla"] --> C
  P["Paneli"] --> C
  C["Caddy: HTTPS dhe faqet"]
  subgraph S["Serveri, Spring Boot"]
    W["WhatsApp<br/>dhe asistenti"]
    D["Dërgesat<br/>dhe njoftimet"]
    O["Porositë, arka<br/>dhe fiskalizimi"]
    R["Stoku, paratë<br/>dhe raportet"]
  end
  C --> W & D & O & R
  W --> META(["Meta"]) & AI(["Claude"])
  D --> SMS(["Twilio, SMS"]) & PUSH(["Expo, Web Push"])
  O --> FISK(["Fiskalizimi, provë"])
  W & D & O & R --> DB[("PostgreSQL")]
```

### Rruga e një porosie me dërgesë

Kuzhina dhe motoristi njoftohen në të njëjtën kohë, që ushqimi të mos presë.

```mermaid
sequenceDiagram
  autonumber
  actor K as Klienti
  participant S as Serveri
  participant F as Filiali
  participant Z as Kuzhina
  actor M as Motoristi
  K->>S: Porosit nga aplikacioni ose WhatsApp
  S->>S: Kontrollon menunë, llogarit shumën
  S->>F: Porosia pret pranim
  F->>S: E pranon, me minutat e gatimit
  par Njëkohësisht
    S->>Z: Bona në ekran
  and
    S->>M: Oferta, 30 sekonda për përgjigje
  end
  M->>S: E pranon
  Z->>S: Gati
  M->>S: E mora, u nisa
  S-->>K: Motoristi po vjen, me orën
  M->>S: Mora paratë, u dorëzua
  S->>S: Lëshon kuponin e provës
  M->>F: Dorëzon zarfin e filialit
  F->>S: E numëron dhe e pranon në sirtar
```

### Gjendjet e porosisë

```mermaid
stateDiagram-v2
  state "Pret pranimin" as P
  state "Në kuzhinë" as G
  state "Gati" as R
  state "Në rrugë" as O
  state "E mbyllur" as C
  state "E refuzuar" as X
  state "E anuluar" as N
  [*] --> P: aplikacioni, WhatsApp
  [*] --> G: arka, telefoni
  P --> G: pranohet
  P --> X: refuzohet me arsye
  G --> R: kuzhina
  R --> C: merret në filial
  R --> O: niset motoristi
  O --> C: dorëzohet
  O --> R: kthehet në filial
  C --> N: anulohet me dokument korrigjues
```

Anulohet edhe një porosi që s'është mbyllur ende. Mbi 1.000 L duhen dy persona, dhe porosia mbetet gjithmonë në historik.

### Arka pa internet

Rruga është e njëjta me rrjet dhe pa të, ndaj nuk ka një mënyrë rezervë që provohet vetëm ditën e keqe.

```mermaid
flowchart LR
  S["Shitja"] --> L[("Ruhet në arkë<br/>IndexedDB")]
  L --> K["Kuponi dhe bona<br/>printohen"]
  L --> Q["Radha e dërgimit"]
  Q --> I{"Ka internet?"}
  I -- po --> V["Serveri e regjistron<br/>një herë të vetme"]
  I -- jo --> Q
  V --> T["Raportet, stoku,<br/>fiskalizimi"]
```

### Asistenti në WhatsApp

Claude kupton fjalinë. Çmimet dhe vendimet i merr serveri, dhe rastet e ndjeshme i merr një person.

```mermaid
flowchart LR
  T["Mesazhi i klientit"] --> A["Claude: produkte<br/>dhe qëllimi"]
  A --> B{"Alergji, ankesë<br/>ose paqartësi?"}
  B -- po --> H["Stafi e merr bisedën"]
  B -- jo --> S["Serveri: menuja,<br/>shuma, përmbledhja"]
  S --> K{"Klienti<br/>konfirmon?"}
  K -- jo --> T
  K -- po --> F["Filiali e pranon<br/>ose e refuzon"]
```

### Të dhënat kryesore

Baza ka 66 tabela. Këto janë ato që mbajnë punën e përditshme.

```mermaid
erDiagram
  SUBJEKTI ||--|{ FILIALI : "ka NIPT për"
  FILIALI ||--o{ POROSIA : "gatuan"
  KLIENTI |o--o{ POROSIA : "bën"
  POROSIA ||--|{ RRESHTI : "përmban"
  PRODUKTI ||--o{ RRESHTI : "shitet si"
  PRODUKTI ||--o{ RECETA : "ka versione"
  RECETA ||--|{ PERBERESI : "përdor"
  PERBERESI ||--o{ LEVIZJA_E_STOKUT : "lëviz si"
  POROSIA ||--o| ANULIMI : "mund të ketë"
  POROSIA ||--o{ PAGESA : "paguhet me"
  POROSIA ||--o{ KUPONI : "lëshon"
  TURNI ||--o{ PAGESA : "mbledh"
  POROSIA ||--o| DERGESA : "mund të ketë"
  MOTORISTI ||--o{ DERGESA : "çon"
```

### Siguria dhe besimi

- **Historiku mbrohet nga baza.** Porositë, anulimet, çmimet dhe veprimet nuk ndryshohen as nga qendra.
- **Çdo rol sheh vetëm punën e vet.** Pronari sheh filialet e tij, motoristi vetëm porositë që ka marrë.
- **Hyrja mbyllet në çast** kur dikush largohet nga puna.
- **Claude nuk merr numrin e telefonit** të klientit, përveç kur ai e shkruan vetë në bisedë. Bisedat fshihen pas 90 ditësh.
- **Vendndodhja e motoristit** lexohet vetëm gjatë turnit dhe ruhet vetëm pika e fundit.
- **Klienti e fshin llogarinë vetë.** Emri, numri, adresat dhe komentet hiqen.

## Teknologjitë

**Serveri**

<p>
<img alt="Java 21" src="https://img.shields.io/badge/Java-21-ED8B00?style=flat-square&logo=openjdk&logoColor=white">
<img alt="Spring Boot 4.2" src="https://img.shields.io/badge/Spring%20Boot-4.2-6DB33F?style=flat-square&logo=springboot&logoColor=white">
<img alt="Spring Security sesione" src="https://img.shields.io/badge/Spring%20Security-sesione-6DB33F?style=flat-square&logo=springsecurity&logoColor=white">
<img alt="PostgreSQL 16" src="https://img.shields.io/badge/PostgreSQL-16-4169E1?style=flat-square&logo=postgresql&logoColor=white">
<img alt="Flyway migrime" src="https://img.shields.io/badge/Flyway-migrime-CC0200?style=flat-square&logo=flyway&logoColor=white">
<img alt="OpenAPI springdoc 3" src="https://img.shields.io/badge/OpenAPI-springdoc%203-6BA539?style=flat-square&logo=openapiinitiative&logoColor=white">
<img alt="Maven ndërtimi" src="https://img.shields.io/badge/Maven-ndërtimi-C71A36?style=flat-square&logo=apachemaven&logoColor=white">
</p>

**Paneli dhe arka**

<p>
<img alt="TypeScript 6.0" src="https://img.shields.io/badge/TypeScript-6.0-3178C6?style=flat-square&logo=typescript&logoColor=white">
<img alt="React 19.3" src="https://img.shields.io/badge/React-19.3-20232A?style=flat-square&logo=react&logoColor=61DAFB">
<img alt="Vite 8" src="https://img.shields.io/badge/Vite-8-9135FF?style=flat-square&logo=vite&logoColor=white">
<img alt="TanStack Query 5" src="https://img.shields.io/badge/TanStack%20Query-5-FF4154?style=flat-square&logo=reactquery&logoColor=white">
<img alt="React Router 7" src="https://img.shields.io/badge/React%20Router-7-CA4245?style=flat-square&logo=reactrouter&logoColor=white">
<img alt="PWA offline" src="https://img.shields.io/badge/PWA-offline-5A0FC8?style=flat-square&logo=pwa&logoColor=white">
<img alt="Tauri 2" src="https://img.shields.io/badge/Tauri-2-24C8D8?style=flat-square&logo=tauri&logoColor=black">
</p>

**Telefonat**

<p>
<img alt="React Native 0.88" src="https://img.shields.io/badge/React%20Native-0.88-20232A?style=flat-square&logo=react&logoColor=61DAFB">
<img alt="Expo SDK 58" src="https://img.shields.io/badge/Expo-SDK%2058-1C2024?style=flat-square&logo=expo&logoColor=white">
<img alt="iOS po" src="https://img.shields.io/badge/iOS-po-000000?style=flat-square&logo=apple&logoColor=white">
<img alt="Android po" src="https://img.shields.io/badge/Android-po-3DDC84?style=flat-square&logo=android&logoColor=black">
</p>

**Shërbimet e jashtme**

<p>
<img alt="Claude Haiku 5.5" src="https://img.shields.io/badge/Claude-Haiku%205.5-D97757?style=flat-square&logo=claude&logoColor=white">
<img alt="WhatsApp Cloud API" src="https://img.shields.io/badge/WhatsApp-Cloud%20API-25D366?style=flat-square&logo=whatsapp&logoColor=white">
<img alt="Twilio SMS" src="https://img.shields.io/badge/Twilio-SMS-F22F46?style=flat-square">
<img alt="Web Push njoftime" src="https://img.shields.io/badge/Web%20Push-njoftime-4285F4?style=flat-square&logo=googlechrome&logoColor=white">
</p>

**Cilësia dhe serveri i punës**

<p>
<img alt="JUnit 79 teste" src="https://img.shields.io/badge/JUnit-79%20teste-25A162?style=flat-square&logo=junit5&logoColor=white">
<img alt="Testcontainers PostgreSQL" src="https://img.shields.io/badge/Testcontainers-PostgreSQL-291A3F?style=flat-square">
<img alt="Vitest 36 teste" src="https://img.shields.io/badge/Vitest-36%20teste-00A35C?style=flat-square&logo=vitest&logoColor=white">
<img alt="Playwright 15 prova" src="https://img.shields.io/badge/Playwright-15%20prova-2EAD33?style=flat-square">
<img alt="GitHub Actions CI" src="https://img.shields.io/badge/GitHub%20Actions-CI-2088FF?style=flat-square&logo=githubactions&logoColor=white">
<img alt="Docker Compose" src="https://img.shields.io/badge/Docker-Compose-2496ED?style=flat-square&logo=docker&logoColor=white">
<img alt="Caddy HTTPS vetvetiu" src="https://img.shields.io/badge/Caddy-HTTPS%20vetvetiu-1F88C0?style=flat-square&logo=caddy&logoColor=white">
</p>

| Zgjedhja | Pse |
|---|---|
| Një server Spring Boot, jo mikroshërbime | Shtatë filiale i mban lehtë, dhe mirëmbahet nga një ekip i vogël |
| SQL i drejtpërdrejtë mbi PostgreSQL | Rregullat e historikut jetojnë në bazë, raportet mbeten të lexueshme |
| Një gjuhë, TypeScript, në të gjitha ekranet | Tipat, përkthimet, shporta dhe ngjyrat shkruhen një herë |
| Tauri për arkën | Program i lehtë në Windows, me të njëjtin kod që hapet në shfletues |
| Expo për telefonat | Një kod për iPhone dhe Android |
| Claude Haiku 5.5 | Modeli më i lirë. Ndërrohet me një cilësim |

### Pjesët e projektit

| Dosja | Çfarë ka |
|---|---|
| [`backend`](backend) | Serveri: rregullat, të dhënat, lidhjet me jashtë |
| [`apps/panel`](apps/panel) | Paneli i qendrës, pronarëve dhe përgjegjësve |
| [`apps/pos`](apps/pos) | Arka, kuzhina dhe salla, në shfletues dhe Windows |
| [`apps/customer`](apps/customer) | Aplikacioni i klientit |
| [`apps/courier`](apps/courier) | Aplikacioni i motoristit |
| [`packages/shared`](packages/shared) | Tipat, gjuhët, llogaritjet, ngjyrat dhe ilustrimet |
| [`packages/ui`](packages/ui), [`packages/native`](packages/native) | Komponentët për web dhe për telefon |
| [`deploy`](deploy), [`e2e`](e2e) | Vendosja në server dhe provat nga fillimi në fund |

## Cilësimet

Si niset platforma, me komandat dhe përdoruesit e provës, është te [docs/nisja.md](docs/nisja.md).

### Kur ngrihet serveri

Vendosen një herë, në një skedar që nuk hyn kurrë në Git. Lista me vlera bosh është te [`.env.example`](.env.example).

| Cilësimi | Për çfarë shërben | Pa të |
|---|---|---|
| `DB_PASSWORD` | Fjalëkalimi i bazës së të dhënave | Platforma nuk ndizet me Docker |
| `PROFILE` | `demo` mbush të dhëna prove. **Kurrë në punë reale** | Baza nis bosh |
| `BOOTSTRAP_USERNAME`, `BOOTSTRAP_PASSWORD` | Personi i parë i qendrës, vetëm kur baza është bosh | Askush nuk hyn dot në një bazë të re |
| `SITE_ADDRESS` | Domeni. Certifikata HTTPS merret vetë | Hapet vetëm pa HTTPS |
| `ANTHROPIC_API_KEY`, `AI_MODEL` | Asistenti i WhatsApp-it dhe komenti i javës | Bisedat i merr stafi, komenti del me rregulla |
| `WHATSAPP_PHONE_NUMBER_ID`, `WHATSAPP_TOKEN`, `WHATSAPP_APP_SECRET`, `WHATSAPP_VERIFY_TOKEN` | Lidhja me numrin e WhatsApp-it te Meta | Punon vetëm prova brenda panelit |
| `TWILIO_ACCOUNT_SID`, `TWILIO_AUTH_TOKEN`, `TWILIO_FROM` | Kodet e hyrjes dhe mesazhet te dera me SMS | Klientët nuk hyjnë dot, përveç në demo |
| `PUSH_CONTACT` | Kontakti që kërkojnë Apple dhe Google për njoftimet | Përdoret një adresë shembull |
| `FISCAL_MODE` | Mënyra e fiskalizimit. Sot ekziston vetëm `test` | Mbetet provë |

Për raste të veçanta serveri pranon edhe `CORS_ORIGINS` (adresat e lejuara), `SMS_PREFIXES` (shtetet ku lejohen SMS), `PUSH_ENABLED` dhe `API_DOCS`. Aplikacionet e telefonit e marrin adresën e serverit nga `EXPO_PUBLIC_API_URL`, programi i arkës nga `VITE_API_URL`.

### Nga paneli, pa prekur serverin

Qendra i ndryshon te **Filialet**. Vlerat më poshtë janë fillestaret dhe disa duhen konfirmuar.

| Fusha | Cilësimi | Vlera |
|---|---|---|
| **Anulimet** | Shuma mbi të cilën duhen dy persona | 1.000 L |
| | Gjithmonë dy persona | Jo |
| **Arka** | Diferenca e sirtarit që kërkon shpjegim | 100 L |
| | Njofto kur arka është pa lidhje | 30 minuta |
| **Pikët dhe ofertat** | Lekë për një pikë | 10 L |
| | Ditë mes dy ofertave për të njëjtin klient | 7 |
| **Dërgesa** | Tarifa dhe rrezja | 200 L, 4 km |
| | Koha që i thuhet klientit | 30 minuta |
| | Mbi këtë kohë ofrohet vetëm marrja në filial | 50 minuta |
| **Motoristët** | Koha për t'iu përgjigjur ofertës | 30 sekonda |
| | Porosi njëherësh | 3 |
| | Paratë më të shumta me vete | 20.000 L |
| | Pritja kur klienti nuk hap | 5 minuta |
| | Porositë me orar: kur kërkohet motoristi | 40 minuta para |
| | Njofto kur një porosi pret motorist | 10 minuta |
| **Stoku dhe fitimi** | Diferenca e numërimit që kërkon shpjegim | 3% |
| | Ditë që mbulon porosia e mallit | 3 |
| | Marzhi më i ulët i pranuar | 55% |
| | Komisioni i Wolt | 0%, pa u konfirmuar |
| **Privatësia** | Sa ditë mbahen bisedat e WhatsApp-it | 90 |

### Gjuhët dhe pamja

Shqipja është parazgjedhja, me anglishten dhe italishten të plota. Gjuha e re shtohet si një skedar përkthimi te [`packages/shared/src/i18n`](packages/shared/src/i18n), dhe projekti nuk ndërtohet nëse mungon qoftë edhe një tekst. Pamja e çelët ose e errët ndjek pajisjen, ose zgjedhjen e personit.

## Gjendja

| Faza | Çfarë solli | Kodi |
|---|---|---|
| 1 | Serveri, menuja, stafi me role, porositë, anulimet, paneli | Gati |
| 2 | Aplikacioni i klientit, pikët, kuponët, ofertat, vlerësimet | Gati |
| 3 | Porosi nga WhatsApp me asistent | Gati |
| 4 | Arka me dhe pa internet, kuzhina, salla me zë, fiskalizimi në provë | Gati |
| 5 | Recetat, stoku, kostot, raportet, paneli në telefon | Gati |
| 6 | Aplikacioni i motoristit, caktimi, paratë në dorë | Gati |

> [!WARNING]
> **Ende jo për punë reale.** Kodi kalon testet automatike, por nuk është provuar në telefona, printerë dhe arka të vërteta.

Para hapjes duhen:

- [ ] Ofrues i certifikuar i fiskalizimit. Kuponët e sotëm nisin me "TEST-" dhe nuk shkojnë te tatimet.
- [ ] Llogaritë te Meta, Twilio, Claude, Apple dhe Google.
- [ ] Provë me printer termik, me Windows dhe me telefona të vërtetë.
- [ ] Recetat dhe kostot e vërteta. Ato të provës janë shembuj.
- [ ] Logoja dhe zërat përfundimtarë.

Lista e plotë e pyetjeve për klientin është në fund të [docs/arkitektura.md](docs/arkitektura.md#çfarë-duhet-konfirmuar-nga-klienti).

## Licenca

[MIT](LICENSE). Emri dhe marka French Tacos u përkasin pronarëve të tyre.
