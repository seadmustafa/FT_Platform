# Architecture decisions

**One server, not microservices.** One Spring Boot application with one PostgreSQL easily carries seven branches and a few hundred orders a day. The modules (`order`, `catalog`, `staff`…) are separate packages, so they can be split out later if needed.

**Plain SQL, no ORM.** The most important rules (history, dated prices) live in the database. `JdbcClient` keeps queries visible and reports simple.

**The database protects history, not the buttons.** PostgreSQL triggers block `UPDATE`, `DELETE` and `TRUNCATE` on orders, their lines, cancellations, prices and `audit_log`. A cancellation adds a correcting document; the order stays. The limit of this protection: whoever owns the database itself (superuser) can remove the triggers. So the database password belongs only to the person who runs the server, and backups are kept elsewhere.

**Prices come only from the server.** Apps send the product and the choices. The total they show is a preview.

**The device gives the order its ID.** Sending the same order twice returns the first one. This makes weak connections and offline work safe.

**Numbers 1–59 for the till, 60–99 for remote orders.** The till can hand out numbers offline without clashing with the app or WhatsApp.

**Sessions in the database, not JWT.** When someone leaves the company, their access ends at once. Tokens are stored only as hashes.

**The business day starts at 05:00.** Rr. Mine Peza closes at 02:00; that sale belongs to the day before.

**Tax number (NIPT).** Each branch is linked to a legal entity. One entity for all, or one per owner: the system supports both without a code change.

**The server speaks in codes, not sentences.** An error arrives as `second_person_required` and is translated in the app.

**Customers sign in with a phone number only.** The code lasts 10 minutes, works once and allows five attempts; numbers and IP addresses are rate limited. Customer tokens and staff tokens open separate doors.

**Points are a ledger.** Every earning, reversal and redemption is a row that never changes, and the balance is their sum. Points are given when the order is closed, not when it is placed, and are taken back when it is cancelled.

**One offer a week.** The server enforces the limit per customer, not the person who sends it.

**Notifications are written with the change.** The row goes into the same transaction as the order and is sent afterwards, so a failed push never breaks an order.

**Deleting an account.** Name, number, addresses and comments are removed. Orders and amounts stay, without a person.

**AI understands, the server decides.** Claude returns only product codes and the customer's intent, following a schema. The server checks the menu, calculates the total and writes the summary. No order is created without the customer's confirmation, and none is cooked until staff accept it.

**A person takes every sensitive case.** Allergies, complaints, refunds, voice messages, photos and any AI error go to staff. When staff write, the assistant stays quiet until the conversation is handed back.

**What Claude receives.** The menu, the customer's name and the messages of the conversation; not the phone number, unless the customer types it. The starting model is Claude Haiku 5.5, the cheapest; `AI_MODEL` changes it without touching the code. If the safety filter refuses a message, staff take the conversation (with Sonnet, another model is tried first). Our copies of conversations are deleted 90 days after the last message.

**The 24-hour window.** WhatsApp allows free text only within 24 hours of the customer's last message. After that, templates approved by Meta are needed, and these are not built yet.

**The till writes locally, then sends.** Every sale is saved to disk with its receipt number and joins a queue. The path is the same online and offline, so there is no "offline mode" that gets tested only on the day the network fails. The server recognises repeats by ID.

**IndexedDB, not SQLite.** The plan said SQLite. IndexedDB offers the same transactions and works the same in the browser and on Windows, with a single codebase. The limitation: data waiting to be sent exists only on that device.

**Each till has its own series and numbers.** Up to two tills per branch: 1–29 and 30–59. No number clashes offline. A replaced till gets a new series.

**What does not work offline.** A kitchen screen on another computer receives no new orders; the till prints paper tickets instead. Phone orders, payment of orders that have not arrived yet, cancellations and closing the shift wait for the network. The offline PIN works only for people who have already signed in on that till.

**The shift.** The cashier counts without knowing the expected amount. A difference above 100 L needs an explanation. When a till breaks, the manager closes the shift from the panel.

**Test fiscalization.** The till issues the receipt and its NSLF code; the server registers it within 48 hours and receives the NIVF code. Today only `TestFiscalProvider` does this, with codes that start with "TEST-". Codes, series and receipt layout must be adapted to the certified provider's requirements. The server does not start with any other `FISCAL_MODE`.

**Cancelling a paid order.** The money leaves the open shift and a correcting document is issued in the `<branch>-K` series. The first receipt is untouched.

**Voice calls.** Recordings of 1–99 are on the device in Albanian, English, Italian, Turkish, Greek and Arabic. The hall screen needs one touch when it starts, because browsers do not allow sound without it.

**Standard cost.** Each ingredient has a cost without VAT, set by head office. The supplier's price is stored separately and raises an alert when it goes above the cost, but does not change it: margins never move behind your back. The cost of a sale stays as it was that day.

**Versioned recipes.** A menu contains other products, one level deep only. Meat and sauce come from the customer's choice, multiplied by the portion for the size.

**Stock is a ledger of movements.** Sales, deliveries, waste, transfers and counts are rows that never change. Stock can go below zero: this points to a delivery nobody entered, and does not stop the sale.

**What is left.** Revenue without VAT, minus ingredients sold, waste, shortages, expenses and the Wolt commission. Payments for goods (the Goods category) are not subtracted, otherwise goods would count twice. Salaries and rent are spread over the days they cover. The figure is before taxes and does not replace an accountant.

**The weekly comment.** Claude writes a few sentences about the report. The server compares every number in the text with the table, and rejects the text when a number is not there. Without a key, the panel shows rule-based remarks.

**The manager's phone app is the panel.** The same code, installable on the home screen, with encrypted Web Push alerts. The phone gets everything the computer has and needs no store approval. The keys are created on first start and stored in the database.

**Business invoices.** The buyer is saved on first use; the tax register is not connected. After issue, the only change possible is a correction for the full amount.

**Couriers belong to every branch.** A courier is not tied to one branch. When a branch accepts an order, the kitchen sees it and, at the same time, the offer goes to one courier: the one who can get there first. They have 30 seconds to answer, then the offer moves on. A courier with orders from the same branch can take more, up to three. The manager can assign an order by hand at any moment.

**Lock order.** Assignment always locks the order first and then the delivery queue, so two couriers never get the same order.

**A courier without signal.** Each step has its own unique ID and the time it happened. It is saved on the phone and sent in order; the same step sent twice counts once. Accepting an offer needs the network, because someone else may have taken it.

**The receipt is issued on delivery.** The money is collected at the door, so the delivery receipt is issued at that moment, in a separate series per branch. A returned order has no receipt.

**One envelope per branch.** Customers' money belongs to the branch that cooked, not to the courier and not to another branch. The courier hands over the amount, someone at the branch counts and accepts it, and only then does it enter the drawer. Anything missing stays as the courier's debt, and the shift does not close until it is settled.

**The customer who does not open the door.** A message goes out by itself through WhatsApp, the app or SMS. The courier waits 5 minutes before returning the order; the branch decides whether to send it again or cancel it.

**Location.** Read only during a shift and with the app open. Only the last position is stored, not the route.

## What the client must confirm

- The delivery receipt: on delivery, as now, or when it leaves the branch. Ask the accountant.
- Delivery limits: 20,000 L carried, 30 seconds to answer, 5 minutes at the door, three orders at once.
- The couriers' employment status, and who is responsible when money is missing.
- How couriers are paid: the system does not calculate wages or a fee per delivery.
- The real recipes, portions and ingredient costs.
- The Wolt commission: it is 0 until confirmed, so profit looks higher than it is. Set it under Branches.
- Limits: 55% margin, 3% stock difference, goods ordered for 3 days, till offline for 30 minutes.
- Meats, sauces and how many meats each size allows. Names and prices come from the public Wolt page (Komuna e Parisit, December 2026).
- The exact opening hours of each branch, especially on Fridays and weekends.
- The name and address of the seventh branch.
- The 1,000 L limit for two-person cancellation and the 200 L delivery fee.
- 1 point for every 10 L, the point rewards and the 4 km delivery radius.
- Who pays for offer discounts when owners differ: the branch where the coupon is used, or head office.
- The text that tells WhatsApp customers that an assistant is answering and how conversations are stored.
- The certified fiscalization provider and the tax number of each branch.
- The 100 L limit for drawer differences, and whether two tills per branch are enough.
- The printer models, and whether branches have card terminals.
- The voices: today's synthetic ones or a human recording.
