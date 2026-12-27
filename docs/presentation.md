# MUDAN live presentation
## Ten-minute speaker guide and demonstration

Open the English and Somali storefronts in a clean browser session. Sign in to the Dashboard privately before recording. Close developer tools, email, autofill suggestions and notifications. Use the packaged review/screens images for customer, order and reporting examples. Keep real records off camera. All figures in the Dashboard examples are synthetic.

### 0:00–0:50 · The problem
Show the English homepage. “A customer asks for a black abaya in medium under seventy dollars. The store has several sizes and colours. If black exists only in small, a search result for medium in another colour could mislead her. I built MUDAN to connect the language of that request to a particular purchasable variant.”

### 0:50–1:45 · One store in two languages
Switch from /en to /so. Compare the hero and navigation. Use the mobile screenshot to show the alternative composition. “The store has twelve products but 156 distinct variants. English and Somali shoppers use the same stock. Translating the screen does not create another SKU.”

### 1:45–2:45 · Intelligent discovery
Open Ask MUDAN. Keep external interpretation off. Ask about delivery, then enter “black abaya size M under $70”. Open the result or explain the empty state. “Policy questions can be answered locally. A shopper may opt in to extra interpretation. The commerce server still checks price and stock.” Show the assistant diagram if the room is offline.

### 2:45–3:45 · Product and account
Open a product, inspect its photograph, change an option and show the price. Explain the heart and guest sign-in prompt. “A favorite saves a selection for this account. It never reserves inventory. In this private installation the shopper can return before mailbox verification. The production policy disables this classroom exception.”

### 3:45–4:50 · The bag and checkout
Use the shopping workflow diagram or an isolated test account. Explain the quantity, method and final review. “If the price or stock changes, the server can reject an old review. A guest and a registered shopper can both order. Only the authenticated owner sees account history.” Avoid submitting a new order to the installed store during recording.

### 4:50–6:00 · Staff operations
Show the gallery and Homepage screenshots. “Staff can change the first photograph independently from the order of the remaining photographs. Publication is separate from the bilingual preview. The server also checks the administrator’s permissions.” Explain how the restricted product reader was denied edits and customer data.

### 6:00–7:05 · Simulated settlement
Use the order diagram. Trace mobile settlement, then cash authorization. “The driver can carry the parcel before cash is collected. The system blocks delivery completion until staff record payment. The refund exercise also used a simulation. No money moved.”

### 7:05–8:00 · Reading a report
Show the fixture Business Reports screenshot. “Two sample orders of 68 dollars each give 136 dollars placed. Only the mobile payment has settled at this point. The 68 dollars still due explains why the placed and collected figures differ.” Distinguish the example from the owner’s ledger. Show how date filtering changes the period.

### 8:00–9:10 · Implementation and evaluation
Show the architecture and ERD figures. Point to the Shop and Admin APIs and the database. “I verified the catalog, used temporary schemas for transactions and tested account isolation. All 154 regression tests passed. Restoring the backup into a separate database let me check 95 table counts without replacing the store.”

### 9:10–10:00 · Limits and conclusion
Return to the homepage. “This is a supervised Windows demonstration. The dependency audit, database initialization and remote hosting configuration still need work before deployment. The main result is a bilingual journey whose product choice, payment status and business report can be traced to the same underlying records.” Invite questions.

## Rehearsal and synthetic data

**Prepared installation.** Follow [local operation](local-development.md). Run `.\MUDAN.ps1 status` and `.\MUDAN.ps1 check` before recording. Use the [Dashboard walkthrough](phase09-2.md). Keep the store on loopback. Never display the owner’s credentials, customer lists or order references.

**Portable source review.** On a separate Windows machine use Node 24 and npm 11. From the extracted submission root, inspect the package manifests and run `npm.cmd ci --ignore-scripts --no-audit --no-fund` and `npm.cmd run catalog:test`. These validate the supplied catalog inputs without a database. The 14 WebP files comprise the approved product and hero images. Review the bilingual changes in scripts/catalog/phase09-content.cjs and phase09-names.json. The archive does not contain a runnable copy of the owner's private installation. Use the figures, screenshots and source tests for offline review.

**Synthetic transaction recipe.** Use only a disposable initialized test installation. Configure the default channel for USD, English and Somali, the demo shipping calculator, pickup, mobile and cash handlers. Through the Dashboard create a test product with one size M variant, a unique test SKU, price USD 68.00 and ten units. Assign an existing approved photo. Keep the demonstration customer separate from any genuine shopper. Use a new random password held by the tester.

1. Use Sample Pickup with pickup@example.invalid for a verified test account or an approved private signup. Add one unit and choose simulated mobile success with pickup. Confirm the order appears in that account.
2. In a fresh guest session use Sample Handoff with handoff@example.invalid. Order another unit using cash at pickup. With no tax, shipping charge or discount, compare the placed and settled totals described above.
3. From a test administrator session create a manual fulfillment for each order and ship. Try delivery before recording cash. Confirm the block, settle the simulated cash, then deliver. Refund USD 1.00 on the settled mobile payment and check the refund record.
4. Create a separate product reader and confirm customer and sales queries are denied. Use a new empty group to demonstrate organization without adding a membership. Discard only the temporary installation under its operator’s supervision.
