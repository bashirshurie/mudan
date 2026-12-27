"""Regenerate the five editable SVG figures with Python 3. No network or libraries."""
from pathlib import Path
from html import escape

def diagram(slug,title,rows):
    height = 130 + 126*len(rows)
    parts = [f"""<svg xmlns="http://www.w3.org/2000/svg" role="img" aria-labelledby="title" width="1100" height="{height}" viewBox="0 0 1100 {height}">
<title id="title">{title}</title>
<defs><marker id="arrow" orient="auto" markerWidth="7" markerHeight="7" refX="6" refY="3"><path d="M0 0 L6 3 L0 6Z" fill="#791e3e"/></marker></defs>
<rect width="1100" height="{height}" fill="#fffaf6"/>
<g font-family="Arial,sans-serif" fill="#421427">
<text x="40" y="54" font-size="30" font-weight="bold">{title}</text>
<text x="1060" y="54" text-anchor="end" font-size="18" letter-spacing="4">MUDAN</text>"""]
    for i,(source,relationship,target,note) in enumerate(rows):
        y=86+126*i
        for x,label in [(40,source),(730,target)]:
            parts.append(f'<rect x="{x}" y="{y}" width="330" height="60" rx="8" fill="#f4e3e6"/><text font-size="20" font-weight="bold" x="{x+165}" y="{y+37}" text-anchor="middle">{escape(label)}</text>')
        parts.append(f'<text x="550" y="{y+20}" text-anchor="middle" font-size="18">{escape(relationship)}</text><path d="M380 {y+35}h340" stroke="#791e3e" stroke-width="2" marker-end="url(#arrow)"/><text x="40" y="{y+92}" font-size="18" fill="#52424a">{escape(note)}</text>')
    Path(__file__).with_name(slug+'.svg').write_text(''.join(parts)+'</g></svg>',encoding='utf8')

diagram('architecture','System architecture',[
 ('Shopper browser','English or Somali','Next.js on 3001','The storefront renders catalog pages and handles account and checkout requests.'),
 ('Next.js','GraphQL Shop API','Vendure on 3000','The storefront uses the Shop session and channel for customer requests.'),
 ('Staff browser','Dashboard and Admin API','Vendure on 3000','Vendure checks the administrator’s permissions on each operation.'),
 ('Vendure and worker','Queries and queued jobs','PostgreSQL on 55434','The server and worker use the same pinned database. The API owns migration startup.'),
 ('Vendure','Reads and writes','Local files','Uploads and generated previews are separate from the database. Development email stays on disk.'),
 ('AI & Search plugin','Optional interpretation','Gemini','Only eligible requests with consent and enabled server settings may leave local processing.')])
diagram('erd','Core entity relationships',[
 ('Product','1 to many','Product variant','A product has translations and options. A variant identifies a SKU and option combination.'),
 ('Product','many to many','Asset','Ordered product_asset links describe the gallery. The featured asset is a separate reference.'),
 ('Product variant','1 to many','Product variant price','Channel and currency qualify the price. Stock levels separately reference variants and locations.'),
 ('Customer','0 or 1 linked user','User','A guest customer can exist without a login. Roles belong to users.'),
 ('Customer','1 to many','Order','An anonymous bag can exist before a customer is assigned.'),
 ('Order','1 to many','Order line','Each line references a product variant and keeps its own transaction values.'),
 ('Order','1 to many','Payment','A payment can have several refunds. Settled receipts and orders placed answer different questions.'),
 ('Order line','1 to many','Fulfillment line','Fulfillment lines link quantities to a fulfillment record.'),
 ('Customer','1 to many','MUDAN favorite','Each saved product belongs to the customer and channel. The variant choice is optional.'),
 ('Customer','1 to many','MUDAN follow-up','Staff track subjects, due dates and completion separately from communication preferences.')])
diagram('shopping','Customer shopping workflow',[
 ('Home or collection','Search or apply filters','Catalog results','Choose English or Somali. Load more results while preserving the query.'),
 ('Product details','Select available options','Variant','Inspect the actual image, price and availability for the choice.'),
 ('Variant','Optional sign-in','Favorites','Saving a choice reserves no stock. Only the current customer can view the saved list.'),
 ('Variant','Add quantity','Shopping bag','Guest and signed-in shoppers can review lines and prices.'),
 ('Shopping bag','Guest or customer','Checkout review','Choose delivery or pickup. Verify totals and the simulated payment method.'),
 ('Checkout review','Place order','Confirmation','If the quote changes, review it again. A signed-in shopper can open order history.')])
diagram('orders','Payment and fulfillment paths',[
 ('AddingItems','Server review','ArrangingPayment','The checkout plugin checks ownership, stock and the submitted price snapshot.'),
 ('Simulated mobile','Successful payment','PaymentSettled','A decline or error does not establish a settled receipt.'),
 ('Simulated cash','Cash due','PaymentAuthorized','Authorization records the amount still due at handoff.'),
 ('Paid or authorized order','Create fulfillment and ship','Shipped','Staff select the lines and quantities to fulfill.'),
 ('Shipped','Settle outstanding cash','Delivered','The cash handoff guard blocks delivery while collection is outstanding.'),
 ('Settled mobile payment','Optional refund','Settled refund','The simulation records a refund against the original payment. No funds move.')])
diagram('assistant','Shopping assistant decision paths',[
 ('Shopper message','Language and intent','Local policy check','A question about store policy can be answered locally in either language.'),
 ('Shopping request','Parse terms and filters','Local preferences','Size, price and selected filters constrain variant matching.'),
 ('Eligible request','Opt-in and server checks','Optional Gemini call','A disabled provider, absent permission or exhausted budget keeps the request local.'),
 ('Local or assisted terms','Check live variants','Vendure catalog','Provider failure falls back to local search. The provider cannot set prices or stock.'),
 ('Catalog candidates','Rank or ask to narrow','Shopper response','Follow the matching product link to inspect options before adding to the bag.')])
