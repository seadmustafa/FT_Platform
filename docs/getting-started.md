# Getting started

You need Java 21, Node 22 and Docker.

```bash
docker run -d --name ft-db -p 5432:5432 -e POSTGRES_DB=frenchtacos -e POSTGRES_USER=frenchtacos -e POSTGRES_PASSWORD=frenchtacos postgres:16-alpine
cd backend && mvn spring-boot:run -Dspring-boot.run.profiles=demo   # http://localhost:8080/docs
npm install && npm run panel                                        # http://localhost:5173
npm run pos                                                         # http://localhost:5174, till, kitchen and hall screen
npm run customer                                                    # http://localhost:8081, or scan the QR code with Expo Go
npm run courier                                                     # http://localhost:8082, the courier app
```

Everything at once: `cp .env.example .env && docker compose up --build`, then open http://localhost.

Every app opens in Albanian. Switch to English in the panel's side menu, or under **Unë** in the phone apps.

Demo users (password `frenchtacos`):

| User | Role | Sees |
|---|---|---|
| `drita` | Head office, PIN 9999 | Every branch |
| `agron` | Owner, PIN 8888 | Rr. e Kavajës, Komuna e Parisit |
| `mira` | Manager, PIN 2222 | Rr. e Kavajës |
| `elira` | Cashier, PIN 1111 | Rr. e Kavajës |
| `ilir` | Kitchen, PIN 3333 | Rr. e Kavajës |
| `sara` | Courier, off shift | Only their own orders |
| `ardit`, `erion`, `gent`, `klea` | Couriers on shift | Only their own orders |

**Customer app.** Sign in with `069 555 0177` and the code `123456`. In the demo profile this code works for any number and no SMS is sent. On a real phone, start it with your computer's network address: `EXPO_PUBLIC_API_URL=http://192.168.1.10:8080 npm run customer`.

**Till.** Open `http://localhost:5174`, sign in once as `mira` and choose **Till**, then work with the PIN of `elira`. Connect the kitchen and the hall screen the same way, from a private window or another computer. To try it offline, turn the network off in the browser's developer tools: sales continue, and are sent when you turn it back on.

**Courier.** Sign in as `sara`, start the shift, then create a delivery order in the panel. The offer goes to the free courier who can get there first; you can also assign it yourself under **Deliveries**. Turn the network off after setting off: the delivery is saved on the phone and sent when the signal returns. The server address is set with `EXPO_PUBLIC_API_URL`, as in the customer app.

**WhatsApp without a Meta account.** In the panel, open **WhatsApp** and press **Try as a customer**. Without `ANTHROPIC_API_KEY`, the demo profile understands only simple sentences such as "I want 2 medium with doner and garlic". With the key, Claude answers.

**Recipes.** Recipes and costs in the demo profile are samples, not French Tacos data. A new installation starts with an empty ingredient list.

**Phone alerts.** Open the panel over HTTPS. On iPhone, add it to the home screen first. Then turn alerts on under **Alerts**.

## Checks before a change

```bash
cd backend && mvn verify      # server tests, against a real PostgreSQL in Docker
npm run typecheck && npm test # types, languages and shared calculations
npm run build && npm run e2e  # browser tests, with the server in the demo profile
```
