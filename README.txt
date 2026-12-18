MARKETING CRM (LEAD DESK)  -  Tritorc / Ozat
=================================

START IT
--------
1. On ONE computer (the "server") install Node.js 16 or newer from https://nodejs.org
2. Double-click  start.bat   (or run  node server.js  in this folder). Keep the window open.
3. On any computer on the office network open a browser (Chrome or Edge) and go to
       http://<server-computer-IP-address>:3000
   For example http://192.168.1.10:3000.  On the server itself: http://localhost:3000
   Do NOT double-click public\index.html - the page only works when it is opened from the server.

FIRST SIGN-IN
-------------
User ID  admin     Password  admin123
You are asked to choose your own password straight away.
Then open  Admin > Users  and add everybody else (see "Who can do what").

SIGN IN WITH AN E-MAILED CODE
-----------------------------
Besides user ID + password, people can click "Email me a sign-in code" on the sign-in screen, type their e-mail
address and get a 6-digit code (works once, for 10 minutes). Only addresses typed in the Email column of
Admin > Users work; leave it empty for password-only. User ID + password keeps working for everyone.
  - Fastest: send through Outlook / Microsoft 365. Under Admin > Users > "Sign-in code e-mail" enter a mailbox
    (for example noreply@tritorc.com) and its password, server smtp.office365.com, port 587, then press
    "Send me a test code e-mail". Microsoft 365 must allow "Authenticated SMTP" for that mailbox; the test says so
    if it does not. Kept in data\signin-mail-secrets.json (not in backups; the password is never shown again).
  - Otherwise, or when Outlook fails, the code is sent through Brevo with the same API key as Admin > Brevo e-mail
    (or BREVO_API_KEY).
  - Sender: contact@tritorc.net "TRITORC" by default; change with the environment variables MAIL_FROM and
    MAIL_FROM_NAME. The sender address must be a verified sender in that Brevo account.
  - Someone with a temporary password who signs in with a code is not asked to change the password.
  - Testing without Brevo: start the server with OTP_DEV_LOG=1 and the code is printed in the server window
    instead of e-mailed. Never set OTP_DEV_LOG on the live server.

WHO CAN DO WHAT
---------------
admin      Everything, including logins and passwords (Admin > Users).
marketing  The working team: fills in and edits EVERYTHING (all column groups), adds and deletes leads, imports,
           edits the dropdown lists, clean-up, exchange rates, backup and restore, reminder rules, Ask Claude and
           the logo finder. The one difference from admin: marketing cannot see or change users, logins and passwords.
sales      Updates the AMBER columns (follow-up after handover): status, disposition, quotation,
           order, delivery, reasons. For a sales user, choose their salesperson name in Admin > Users;
           they can then change only their own leads. The "My leads" button filters to them.
events     Works the Event, Webinar & Visit Prospects workspace: adds prospects, follows them up, converts them to
           RFQs. Read-only in the Marketing CRM itself.
viewer     Read only.

EVENT & WEBINAR PROSPECTS  (the pre-CRM)
----------------------------------------
Open it from the button at the top of the Marketing CRM ("Event & webinar prospects"), or go to
http://<server>:3000/events.html . Same sign-in, same users. The button "Marketing CRM" brings you back.

What it is for: people met at an exhibition stall or who attended a webinar are NOT RFQs yet. Here you track
the work done on each of them - called, answered, mailed, opened, meeting set - until it is clear whether
they have a requirement. Only then does a prospect become an RFQ in the Marketing CRM.

  1. Events & webinars tab: add each exhibition or webinar once (name, type, date, city, cost).
  2. Import / Export tab: import your follow-up sheet (Excel or CSV, one sheet per event). The layout with
     Name, Email, Contact no, Company and the Called / Answered / Mail Sent / Opened ticks is recognised. The
     event name is read from the top-left cell or the file name; you confirm it. Importing the same sheet
     again does not create copies. Phone numbers are kept exactly as typed. A missing country is filled from
     the phone code or e-mail ending where that is reliable (for example +971 or .in).
     Or add people one by one with "+ New prospect". Every prospect belongs to ONE event: pick it in the first
     list of the form ("Event, exhibition, webinar or visit"). If the exhibition is not in the list yet, choose
     "+ New event, exhibition or webinar..." at the bottom of that list: you add it there and come straight back
     to the half-filled form. In the Events & webinars tab each event also has a "+ Prospect" button that opens
     the form with that event already chosen. "Save and add another" keeps the event and clears the person,
     which suits a stack of business cards. To move someone to another event later, change the Event column.
  3. Prospects tab: works like the Marketing CRM sheet - dropdowns, filters, search, columns, export. The
     buttons above the sheet are the daily work lists: Never contacted, Follow-up overdue, Due today, Due in 7
     days, Hot, RFQs. Ticks toggle with one click. A red follow-up date is overdue.
  4. Log every call or mail with the telephone button (or in the form, Follow-up tab): how, what happened, a
     note and the next follow-up date. This keeps the history, ticks the boxes (Called, Answered, Mail Sent,
     Mail Opened, Meeting Set), moves the stage forward (New > Contacted > In conversation) and sets the next
     follow-up. Stages such as "Not interested" are only ever changed by hand.
  5. "Already in Marketing CRM": a prospect whose email, company name or company e-mail domain matches earlier
     leads is marked, so an existing customer is not called as a cold contact. Press "Re-check everyone" in
     Admin after many new leads were added.
  6. RFQ received = hand-over to the Marketing CRM. Ticking "RFQ received" in the sheet, choosing the stage
     "RFQ received", or pressing "Convert to RFQ" in the form all open the same window. It first shows any
     leads that ALREADY exist in the Marketing CRM for that person or company (link to one of them instead of
     entering the RFQ twice), or you create a new lead there: contact, requirement, source, qualification
     answers and visit details travel along. Nothing is ticked until the lead really exists; cancel and nothing
     changes. The prospect then stays linked: its row shows what became of the RFQ (quotation sent, order won).
  7. Reports tab: Funnel (captured > contacted > responded > meeting > requirement > RFQ > quoted > won), Captured
     (by event, country, sector, person), Follow-up activity (contacts made, call results, days to first contact,
     not yet contacted) and Event ROI (cost, prospects, RFQs, quoted and won value per event). Same periods,
     hover values, presentation sizes, Excel and PDF as the Marketing reports.

Who can do what here: admin, marketing and events add and change everything and convert to RFQs (only admin and marketing delete prospects and events); sales can log
follow-ups and change the follow-up columns; viewer reads. Only admin and marketing delete prospects.
Data files (in the data folder): prospects.json, events.json, pmasters.json - copied daily into data\backups
like the leads, and before every sheet import. Nothing about hosting changes: it is the same program.

IN-PERSON VISITS  (a third source next to exhibitions and webinars)
--------------------------------------------------------------------
People met on sales visits are prospects too. They are filed under the standing event "In-person visits"
(created for you; add more, for example one per region, with the type "In-person visit"). Log a visit with the
telephone button: type "Visit", result Planned / Done / Cancelled. That sets the Visit status (Scheduled, Done),
counts as a contact, and the quick view "Visits planned" lists what is coming up. The visit fields (status, date,
who goes, purpose, outcome) are also columns in the sheet.

LEAD QUALITY, VISIT AND FOLLOW-THROUGH  (new columns in the Marketing CRM, taken from the Lead Desk screens)
------------------------------------------------------------------------------------------------------------
A third column group (green) and a third tab in the lead form, "Lead quality & visit". Sales AND marketing can
fill it (sales only on their own leads). Lead quality: company size, possible distributor, other verticals they
could buy, account type, province / region, worth doing business with, key account name. Sales visit: status,
date, who goes, purpose, outcome. Follow-through: purchase timeline, NEXT FOLLOW-UP DATE, next action required,
depth of discussion, salesperson's rating (1-5), expected value range, "lead opened on" (stamped automatically
when the assigned salesperson first opens the lead; days to open is calculated).
Lead score (0-100) and grade (A 70+, B 50+, C 30+, D) are calculated from the answers, live while the form is
filled, and appear as columns: company size up to 20, possible distributor 15, other verticals 10, account type
10, province 5, worth doing business with 20, purchase timeline 10, visit 5, rating 5. A grade appears once at
least two answers are given. NOTE: the points and the option lists are best guesses taken from the screenshots
(only some options were visible); the lists can be edited in Admin, Dropdown lists. The point values are
built in for now and can be changed on request. New filters: lead grade, company size, worth doing business
with, possible distributor, account type, visit status, purchase timeline, rating, follow-up overdue.

REMINDERS AND NOTIFICATIONS  (the "Reminders" button at the top of both workspaces)
-----------------------------------------------------------------------------------
A list of what needs attention today, with the context for each: salesperson, quotation value and date, the last
status noted, the next action noted, what was discussed, visit details. Each card has: Open (goes to that lead or
prospect), "Copy message to <salesperson>" (a ready note: "you told us this last time ... where are we and what
is the next step?" to paste into WhatsApp or e-mail), and Snooze (1 day, 3 days, 1 week; only for you).
  - Quotation sent N days ago with no update (default 3 days).  - Planned follow-up date reached or passed.
  - Lead assigned but no feedback from the salesperson (default 2 days).  - Lead not opened by the salesperson.
  - Sales visit due today or tomorrow, or date passed with no outcome.
  - Prospects: follow-up overdue, not contacted yet (one line per event), visit due.
A lead with its own "Next follow-up" date reminds on that date instead. Won, lost and rejected leads never remind;
leads older than 90 days are ignored. Anything more than 30 days overdue is not listed one by one (old backlog would
bury what can still be acted on): it is counted in one summary line per kind at the bottom, for example "198 leads
still waiting for feedback", and "Open" shows exactly those leads in the sheet. Admin can change the 30 days. Who sees what: marketing and admin see all leads and prospects; a salesperson
sees only their own leads (the user must be linked to the salesperson name); events sees prospects; viewers none.
Admin: Reminders, Rules... sets the days and the cut-offs.
Desktop notifications: the browser shows a pop-up for new reminders when the CRM tab is in the background, and
one summary when you open the CRM. Turn them on once, in the Reminders panel; the same panel has a button to turn them OFF again
(and back on) for the person and computer you are using. The browser's own permission stays, but the CRM stops showing pop-ups. IMPORTANT: browsers only allow
desktop notifications on a secure address: https, or the computer that runs the CRM (localhost). Colleagues who
open http://192.168.x.x:3000 will NOT get pop-ups; for them the Reminders list and the count in the browser tab
title ("(5) Marketing CRM") still work. Once the CRM is on AWS behind https, pop-ups work for everyone. Pop-ups
only appear while a CRM tab is open somewhere (not when the browser is closed). E-mail or WhatsApp alerts are not
built in yet.

WHAT IS NEW IN VERSION 3.9: ERPNEXT LINK (OPTIONAL) AND AWS HOSTING
---------------------------------------------------------------------
ERPNEXT LINK (Admin > ERPNext, admin users only; OFF until someone switches it on)
  Reads (never writes) Opportunities, Customers, Quotations and Sales Orders from ERPNext and fills on the matching
  leads: Deal No, Quotation No / value / currency / date, Sales Order No / order value / currency / booking date.
  Matching: the lead's Quotation No is an ERPNext quotation, or its ERP/CRM Ref No is an ERPNext lead (CRM-LEAD-...,
  TTS-LEAD-...) or opportunity (CRM-OPP-...). About 2,300 leads already carry such a reference.
  Safe by default: only EMPTY fields are filled; draft and cancelled ERPNext documents are ignored; "Preview changes"
  shows every field that would change before "Apply"; each change is recorded as made by "erpnext".
  Options: ERPNext wins (correct differing fields) · net or grand total · also match quotations made to the customer
  created from the ERPNext lead · move the disposition (Quotation Sent / Order Won; never touches Lost or Rejected).
  Several ERPNext sites can be added (one per country company). Keys: data\erpnext-secrets.json (not in backups).
  ERPNext side: create a user that may read Opportunity, Customer, Quotation and Sales Order, then User > API Access >
  Generate Keys. The lead form's Sales follow-up tab shows links to the matched ERPNext documents.
  NOTE: tested against a stand-in for ERPNext, not against your ERPNext. Run "Preview changes" first and check a few
  leads; if your ERPNext uses different field names (custom fields), tell the developer.

AWS HOSTING
  deploy\aws\AWS-SETUP.md is the step-by-step guide (Lightsail server, static IP, domain, HTTPS, time zone, backups).
  deploy\aws\setup-ubuntu.sh does the server set-up in one command; deploy\aws\update.sh installs new versions
  (data untouched, safety copy first). On the server the program is in /opt/marketing-crm, the data in
  /var/lib/marketing-crm, and the CRM only answers through HTTPS.

WHAT IS NEW IN VERSION 3.8: DISCOVERY CALL QUESTIONS FOR PROSPECTS
--------------------------------------------------------------------
  The questions to ask on a call now sit in the prospect's "Log" window (next to the call outcome, with a
  "Save answers" button) and in the Follow-up tab of the full form, section "Discovery call: what to ask".
  Only the questions that fit appear. First choose the kind of customer (this field moved here from the captured
  details, so sales can set it too):
    Everyone:          project or contract in hand? · which make of tools today (Enerpac, Hytorc, ITH, Powermaster,
                       Torcstark, Plarad, SPX Flow, Others, None yet; "Others" asks for the name) · application and
                       industry · bolt sizes / flange range · needed by when · who decides
    If a project is in hand (or bidding): which project · execution / delivery site · commencement date
    End client:        asked of everyone except end users        EPC contractor: everyone except EPC companies
    Planned shutdowns: end users, contractors and EPC companies; "Yes" then asks when and which unit / what work
    Buy, rent or service by us · budget approved?: everyone except distributors
    Distributor / dealer: brands distributed now · territory covered · stock and service workshop
    EPC company:       projects they are bidding for or executing next
    Contractor:        number of bolting technicians / crews · jobs lined up in the next 6 months
    End user:          which plant / asset · who does their maintenance and shutdown work
    Manufacturer:      what they make where bolting is used
  Answers stay on the prospect, appear as columns in the Sheet view and in exports, and when you "Convert to RFQ"
  they are added to the requirement text of the new lead as one "Discovery call: ..." paragraph.
  The list of tool makes can be changed under Admin (list "Tool Make").

WHAT IS NEW IN VERSION 3.7
--------------------------
  - Event & webinar prospects now open as the "Prospect Desk", in the same look as the Lead Desk: page title with the
    section switch, the quick views (Never contacted, Follow-up overdue ...) as chips, five headline cards (Prospects,
    Contacted, Responded, Follow-up overdue, RFQs), and three views: Table, Cards and Sheet (the spreadsheet as before).
    In Table and Cards: click a person to open the form, "Log" records a call or mail, "Convert to RFQ" hands over.
  - Events & webinars: the form opens as a panel with an itemised cost table:
      Sr | Heading | Cost / unit | Qty | Base total | GST % | GST | Total
    Headings can be typed or picked from a list (Space and Stall, Printing Wall Banner, Travel, Gifts and Catalogues,
    Accommodation, Shipping of Equipment ... and every heading used before). GST is 18% by default and can be changed
    per line. The totals row adds up base, GST and total; the event's cost used in the reports (cost per prospect,
    cost per RFQ) is the total including GST. Hover over the cost in the events list to see the lines.
    Events saved before 3.7 with one total show it as a single line "Total cost (entered before itemised costs)";
    replace it with the real lines when you next edit the event.

WHAT IS NEW IN VERSION 3.6
--------------------------
  - Lead Desk: a "Financial year" row under the countries (All years, FY 26-27 (current), FY 25-26 ...).
  - Company logos: once a company's logo is added (in any lead or prospect form), it replaces the initials in the
    list, the cards and the form header, on every lead and prospect of that company.
  - E-mail column: under the Brevo status, the date the last e-mail was sent.
  - Table view, more columns: Quote value and Sale value, then CRM lead no., ERP / CRM ref, Deal no., Quotation no.
    and Sales order no. The table scrolls sideways; the star and the lead stay in place while you scroll.
  - Two new fields in "Sales follow-up": Deal No (section Status) and Sales Order No (section Order). Sales users fill
    them like the quotation number. Import files may use the headings "Deal No" and "Sales Order No" (or "SO No").
  - Forms (leads and event prospects) open as a panel from the right in the Lead Desk look: the person's name as the
    title with job title and company under it, a round close button, soft filled fields.
    Lead quality shows the points of each answer (+20/20) as you choose; short choices are buttons (visit status,
    possible distributor, ongoing, existing customer, priority); other verticals and similar short lists are chips;
    the salesperson's rating is five stars; phone and e-mail have Copy buttons; the follow-up tab starts with a
    Timeline (enquiry, lead opened, quotation sent, next follow-up, last e-mail, lead -> quote and sent -> opened days).
    Everything is still saved in the same fields as before.

LEAD DESK, STARS AND BREVO E-MAIL STATUS  (version 3.5)
-------------------------------------------------------
THE LEADS TAB IS NOW THE "LEAD DESK"
  - At the top: the page title, Ask Claude, Reminders and the section switch (Leads, Reports, Import / Export, Admin).
  - Country chips: All countries plus the 8 countries with most leads (KSA, UAE ...), the rest under "More countries".
    The counts follow every other filter you have set.
  - Five headline cards for what is on screen: Leads (paid / organic), Quoted (% of leads), Avg lead -> quote (days),
    Pipeline value (open quotations + orders won, in rupees) and Won / Lost with the win rate (won / (won + lost)).
  - Filters: search, salesperson, Paid / Organic, lead qualification A-D, team, date range (Today, Last 7 or 30 days,
    This month, This financial year, Custom), status, e-mail status, Starred. "All filters" opens the full filter bar
    (financial year, month, industry and 20 more) exactly as before. The filters are shared by all three views.
  - Three views (the choice is remembered): Table (one readable row per lead), Cards, and Sheet. Sheet is the spreadsheet
    you know, with every column and cell editing. Click a lead in Table or Cards to open its form. Column titles in Table sort.
  - Look: violet for the main buttons, Inter font (bundled in public\vendor, works without internet). The style lives in
    public\desk.css; the Event & webinar prospects workspace uses the same colours.

STAR (IMPORTANT)
  - The star before every lead (Table, Cards, Sheet and the top of the lead form) marks it as important. One click on,
    one click off. Starred leads have a pale yellow row; the "Starred" button shows only them.
  - Stars are shared: everybody sees the same stars. Everyone except viewers can set or remove them.

E-MAIL STATUS FROM BREVO
  Each lead shows what happened to the newest e-mail sent to its address through Brevo:
    Read     opened, or a link in it clicked
    Unread   delivered, not opened
    Sent     accepted by Brevo, not delivered yet
    Bounced  bounced, blocked or invalid address
    Unsent   nothing sent to that address through Brevo
    Not checked  Brevo has not been asked about this address yet (see "first pass" below)
    No email     the lead has no e-mail address
  Click the status to see the recent e-mails (subject, sent and opened times, campaign or one-off) and "Check now",
  which asks Brevo about that lead straight away. A lead with several addresses shows the newest e-mail of any of them.
  NOTE: Apple Mail and some company mail systems open e-mails automatically. Brevo marks those, and the list says
  "opened by a mail privacy service": such an e-mail counts as Read although the person may not have seen it.
  SETTING IT UP (admin or marketing): Admin > Brevo e-mail.
    1. In Brevo: your name (top right) > SMTP & API > tab "API keys" > Generate a new API key. It starts with xkeysib-
       (an SMTP key, xsmtpsib-, does not work).
    2. Paste it, press Save key, then Test the connection, then Read Brevo now.
  The key is kept in data\brevo-secrets.json (not in backups, never shown again), or set the environment variable
  BREVO_API_KEY. The computer that runs the CRM needs internet access to api.brevo.com. The CRM only READS lead e-mail status from Brevo (the one thing it sends is the sign-in codes).
  HOW IT READS: one-off (transactional) e-mails are read in bulk for the last 90 days (changeable), then only the newest
  days on each run. Campaign e-mails can only be asked contact by contact, so each run checks 400 contacts (changeable),
  newest leads first, and every contact again after six hours. With about 7,000 addresses the FIRST full pass takes several
  hours of automatic runs (every 30 minutes); until an address has been checked it shows "Not checked", never a wrong "Unsent".
  Results are kept in data\brevo.json. Nothing is written into the leads.

ASK CLAUDE  (version 3.4)
-------------------------
For admin, marketing and events users. A button "Ask Claude" at the top of both workspaces opens a side panel where you
type questions in plain English: "Which quotations over 10 lakh have gone quiet?", "Top 5 countries this year", "Where do
we lose orders after quoting?". The answer comes with real numbers, says what it looked at, and lead numbers in it are
links that open the lead. Inside every lead and prospect form there is an "Ask Claude" tab that already knows which lead
you are looking at ("Summarise this lead", "What should we do next?", "Draft a message to the salesperson", "Draft a reply
to the customer"). "Copy" puts an answer on the clipboard for WhatsApp or e-mail.
The numbers come from the CRM, not from Claude's memory: Claude asks the CRM questions through read-only tools (headline
numbers with the same definitions as the Reports tab, breakdowns, lead search, one lead, company history, prospects, the
prospect funnel, your reminders). It can only READ: it cannot change, delete or send anything. It sees only what the person
asking may see. Text typed into leads is treated as data, never as instructions.
ASSESS WITH CLAUDE: in the "Lead quality & visit" tab of a lead (and the Follow-up tab of a prospect), press "Assess with
Claude". From the company name, country, place and enquiry, and from what the CRM already knows about the company, it suggests
company size, possible distributor, other verticals, worth doing business with, key account name and province. Account type
(new / existing / reactivated) comes from your own lead history, not from Claude. You see a table with a reason for each
answer and tick what to apply; answers you already filled in are not ticked; nothing is saved until you press Save. The
score then calculates itself.
SETTING IT UP (about two minutes, admin or marketing): Admin > Ask Claude. (1) At console.anthropic.com create an API key
and add some credit under Plans and billing (the API is paid by use and billed separately from the Claude chat subscription).
(2) Paste the key and press Save key. (3) Press Test the connection. The key is kept on the server in data\secrets.json (readable
only by the account that runs the CRM; it is NOT in the backups and never shown again: only the last four characters). Alternatively
set the environment variable ANTHROPIC_API_KEY before starting the CRM. If you move the CRM to another computer, copy
secrets.json with the data folder or paste the key again. The computer that runs the CRM needs internet access to api.anthropic.com.
The model name (default claude-sonnet-5-5) can be changed there; the test button shows the exact reason if a name is not accepted.
WHAT IS SENT TO ANTHROPIC: your question and the lead or prospect information Claude asks for (company names, countries, notes,
requirement texts, values). E-mail addresses and phone numbers are removed first, unless an admin ticks "Also send phone numbers and
e-mail addresses". Please read Anthropic's current terms on how API data is handled before deciding.
COST AND CONTROL: each person has a daily question limit (default 60; 0 = no limit). Admin > Ask Claude lists every question asked
(who, when, what it looked at, tokens used, success or failure), so use and cost can be watched. Switch it off there at any time.

LOGO FINDER  (an option)
------------------------
In a lead or prospect form, "Find logo automatically" (next to "Add logo") looks for the company's logo on the web from its
name and shows what it found: the Wikipedia/Wikidata logo, icons from the company's own website (found from the e-mail addresses on
your leads, from Wikidata, or as a last resort from Claude's guess, which is flagged as a guess) and a small site icon. Nothing
is saved until you press "Use this logo"; SVG logos are converted to PNG. Admin > Logo finder has two switches: the finder itself
(on/off) and "suggest a logo by itself when a company name is typed" (OFF by default). The CRM server only ever visits public
websites (never private or internal addresses), with size and time limits, and at most 40 searches per person per hour.
The company name goes to Wikidata; the website address goes to the company's website and to a site-icon service (Google). The
live Wikipedia, Wikidata and Google services could not be tested from where this was built; the finder was tested against stand-ins.

PHOTOS AND COMPANY LOGOS  (version 3.3)
---------------------------------------
Open any lead or prospect: the first section of the form is "Contact photo and company logo".
  - Photo: one per lead (for a prospect it is the "Photo or business card"). Add / Replace / Remove. Click the
    picture to see it full size (useful for reading a business card). A prospect's photo or card is copied to the
    lead when you "Convert to RFQ". The round picture (or the person's initials) and the company logo also show at the
    top of the form.
  - Company logo: ONE per company, shown on every lead and prospect of that company ("Larsen & Toubro Ltd", "Larsen
    and Toubro" and "L&T" count as the same company). Only admin, marketing and events users can change it.
  - Pictures are shrunk in the browser before they are sent (photos to 1200 pixels, logos to 600), so a big phone
    photo becomes about 60-150 KB. Only JPEG and PNG are accepted (never SVG); at most 4 MB. Photos of people are
    personal data: they stay inside the data folder and are only shown to signed-in users.
  - Who can add a photo: admin, marketing, a salesperson on their own leads, events and sales on prospects. Viewers can see.
  - Where they are kept: data\uploads (one file per picture, named by its content, so the same picture is stored once)
    and the list of which picture belongs to what in data\media.json. The daily backup copies media.json; the picture
    files themselves are never changed once written, so copying the whole data folder (as in the update routine) or an
    AWS snapshot of it covers them. After a restore of an old backup, pictures added after that date simply show as missing.

PDF REPORTS now carry the Tritorc logo at the top right of every page (in a white badge on the cover).

LOOK AND FEEL  (version 3.2)
----------------------------
White pages, the Tritorc logo at the top left, and red (the logo red) used only for the main buttons (+ New lead, Save,
Open) and for the tab you are on. Text is larger than before (15 px; nothing smaller than 13 px) and every control that
used to be a small icon now says what it does: "Open" at the start of a row, "Log" for a call, email or visit.
Status is shown as a small coloured label: Disposition (grey/amber = waiting, blue = quotation sent, green = order
won, dark = lost), lead grade A to D, prospect stage, priority, visit status. Red is NOT used for any status, so it
never looks like a warning; overdue dates are orange. The row of boxes under the column titles (type to filter one
column) is hidden until you press "Filter columns" (the choice is remembered). The top bar has two workspace tabs:
Marketing CRM and Event & webinar prospects. Delete is a quiet text link at the bottom of a form, and still asks first.
All of this lives in one file, public\look.css (plus public\look.js for the labels). To go back to the old look,
delete the line  <link rel="stylesheet" href="look.css">  from public\index.html and public\events.html.

THE LEADS TAB (works like a spreadsheet)
----------------------------------------
* Lead No., Date, Month and Day stay visible on the left while you scroll.
* Click a cell to select it. Double-click or press Enter to edit it; Esc cancels; arrows move.
* Cells with a small arrow are real dropdown lists. Grey cells cannot be edited by your role.
* Main Category -> Product Category -> Product Name (and Service Category for services) follow the
  ERP "products and services" structure. Change the parent and the lists below it follow.
* Rejected Reason and Lost Disposition allow several choices. Hover a choice to see its meaning.
* Typing an amount and choosing a currency fills in the rupee value automatically, using the rate for
  the quotation-sent date (quotes) or booking date (orders), or today's rate if there is no date.
* The pencil opens the full form with two tabs: Lead details (blue) and Sales follow-up (amber).
  "Save and add another" is there for entering many leads in a row.
* Filters sit at the top: entity, financial year (April-March), year, month, day, team, salesperson,
  disposition, country, industry, and 20 more under "More filters", plus a date range and a search
  across every column. Each column also has its own filter box and can be sorted.
* Rows: choose 100 / 250 / 500 / 1,000 or All at the top right. "All" puts every lead in one scrolling
  list (it stays fast because only the rows on screen are drawn).
* Columns > choose a preset (Essential / Lead details / Sales follow-up / All) or tick columns.

LEAD NUMBERS
------------
Each lead gets a Lead No. when saved, e.g. TT/26-27/0001  (TT = Tritorc, OZ = Ozat; 26-27 = financial
year April 2026 - March 2027; then a running number). Old leads were numbered by date when imported.
Your existing "ERP / CRM Ref. No." column is kept as it was. To change the prefixes edit LEAD_PREFIX
near the top of server.js.

REPORTS
-------
The 21 metrics of the "ERP Based CRM Monthly and Annual Report Format", in its five tabs.

Choosing the period
  * Period: Financial year, Quarter (Q1 = Apr-Jun ...), Month, Week, Day, or a Date range.
  * The arrows step to the previous / next period; "Quick select" jumps to today, this week, last month,
    this quarter, last financial year, last 30 days and so on.
  * "Trend by" groups the trend chart by day, week, month, quarter or financial year. Automatic picks a
    sensible one (a month shows days, a year shows months).
  * The pies, Pareto charts, map and tables cover the whole selected period.
  * "Quote -> order" at the top is by value: rupees of orders won divided by rupees quoted in the period
    (hover it to see the percentage by number of orders as well).
  * Quotes are counted on the quotation-sent date and sales on the booking date; everything else on the
    lead's date. A note under a title tells you when some leads had no such date.

Choosing teams
  * Click one or more team buttons (India/Domestic, UAE, UAE (Exports), APAC, USA, EU/Europe, LATAM) to
    compare them; "All teams" clears the choice. This is the same Team filter as in the top bar.
  * "Trend lines: By team" draws one line per team for any metric.
  * "Other / unassigned" collects leads whose Team is blank or an old stray value (see Admin > Clean-up).

Reading the charts
  * Hover over a pie slice, a bar, a country or any month/day on a trend chart to see exact values; on trend
    charts every line's value for that period is listed.
  * Chart size: Normal / Large / Presentation. "Present" opens one chart full screen (Esc closes).
  * Goal per month: type a goal (admin and marketing users); it is drawn as a dotted line and scaled
    automatically when the trend is grouped by day, week, quarter or year.

Downloading
  * Download PDF > "This section" gives a landscape A4 PDF of the open tab: cover page with the period,
    teams and totals, then for each metric a chart page (pie, Pareto / map, trend) and a statistics page
    (numbers by category and by period). "All 5 sections" makes one PDF of everything. The Quotation and
    Revenue PDF also lists the ongoing quotations.
  * Excel gives every metric as a sheet (categories by period) for further work.

IMPORT / EXPORT
---------------
Import (admin): Import / Export > choose Marketing_Activities.xlsx. You see a preview per sheet first.
Importing the same file again does not create copies. A backup is made automatically before an import.
Export: whatever the Leads tab currently shows, as Excel or CSV.

EXCHANGE RATES
--------------
Rates are fetched by the server from free public sources and remembered. If none can be reached the
fallback rate (Admin > Exchange rates) is used and the form says so. Use "Test a lookup" there to
check that your server can reach the internet. Gulf currencies (AED, SAR, QAR, OMR, BHD) can also be
worked out from the US-dollar rate using their official pegs.

YOUR DATA
---------
Everything is in the  data  folder next to server.js:  leads.json (all leads), prospects.json and events.json (event & webinar
prospects), media.json and the uploads folder (photos and logos), users.json (logins,
passwords are stored scrambled, never in plain text), settings, and  backups  (one dated copy of the leads
per day even if the server runs for weeks, one before every import or clean-up, and a complete copy of
ALL data before every program update - the folders named pre-upgrade-...).
To move to another computer: stop the server, copy the whole folder, start it there.
To restore: stop the server, copy a file from data\backups over data\leads.json, start the server.

UPGRADING FROM THE FIRST VERSION
--------------------------------
Copy your old data.json next to server.js before the first start. It is carried over automatically,
and lead numbers, month/day and financial year are added.

UPDATING THE PROGRAM (installing a new version)
-----------------------------------------------
An update only ever replaces PROGRAM files (server.js, the public folder, seed-masters.json, package.json,
start.bat, README.txt). It never contains your data, so your data folder is not touched.

One-time tip, safest: keep the data away from the program folder
  1. Stop the CRM (close the black window). Move the  data  folder to  C:\CRM-data
  2. In Command Prompt run once:   setx CRM_DATA "C:\CRM-data"      then sign out of Windows and back in.
  3. Start start.bat. From now on you may replace or even delete the whole program folder without risk.

Every update
  1. Choose a quiet time. People are signed out when the CRM restarts (about 5 seconds) and anything they
     were half-way through typing in an open form is lost - warn them first.
  2. Stop the CRM (close the black window or press Ctrl+C).
  3. Copy the data folder somewhere safe (your own backup; takes a few seconds).
  4. Unzip the new version and copy its contents over the old program folder, choosing "Replace". Never
     delete or replace the data folder.
  5. Start start.bat. The black window should say "Update detected ... a full copy of your data was saved
     in ...backups\pre-upgrade-...". Existing leads are upgraded automatically if the new version needs it.
  6. Sign in, click your name (top right): "Program version" shows the new number. Open the Leads tab
     and a report to check. If a page looks odd, press Ctrl+F5 once.

Going back
  Stop the CRM, put the old program files back and start it. If the new version changed your data and you
  want it exactly as before, also copy the files from  data\backups\pre-upgrade-<old>-to-<new>-...  over
  the data folder. Anything entered after the update would be lost, so decide quickly.

Trying an update first (recommended for big changes)
  Copy the data folder to  C:\CRM-test  and start the new version with
     set PORT=3001 && set CRM_DATA=C:\CRM-test && node server.js
  then open http://localhost:3001 . Your real CRM on port 3000 is not affected. Close it when done.

RUNNING ON AWS (or any Linux server)
------------------------------------
  node server.js                      (try it)
  npm install -g pm2 && pm2 start server.js --name crm && pm2 save && pm2 startup
Open port 3000 in the security group. The sign-in is NOT encrypted on plain http: for anything
outside your office network put HTTPS in front of it (an Application Load Balancer or Nginx).
Set PORT or HOST with environment variables if needed. Behind Nginx or a load balancer also set
TRUST_PROXY=1 so the login lockout tells computers apart (the app reads the LAST address in X-Forwarded-For,
which Nginx or a load balancer adds). To update: pm2 stop crm, copy the data folder aside,
copy the new files over the program folder (not data), then pm2 start crm. Set CRM_DATA to keep the data
folder outside the program folder.

NOTES ON PDF TEXT
-----------------
The PDF uses the standard Helvetica font, so letters outside the Latin alphabet (for example Arabic or
Chinese company names) appear as ? and the rupee sign is written Rs.  The on-screen reports and the
Excel download show every character.

IF THE SCREEN SHOWS NO LEADS
----------------------------
Your leads are never stored in the browser, so refreshing the page cannot remove them. If the Leads tab
looks empty, check in this order:
  1. Does it say "No leads match the filters at the top"?  Then press "Show all leads" (or Reset).
     Filters, the search box and the column boxes are remembered when you refresh.
  2. Does it say "There are no leads in this CRM" and show a data folder? Then the CRM was started from a
     different folder, for example a freshly unzipped copy with an empty data folder. Close its black window
     and start start.bat from the folder that holds your data. The black window also prints
     "Data folder: ..." and the number of leads every time it starts.
  3. If leads really were lost or changed by mistake: Admin > Backup > Restore. Daily copies, copies before
     imports and clean-ups, and a copy before every program update are listed with their lead counts.
Starting a second copy while one is already running is blocked: the new window says so and changes nothing.

PROBLEMS?
---------
"Cannot reach the CRM server"   Open the page from the server's address (http://...:3000), and make
                                sure the black window running node server.js is still open.
Others cannot connect           Allow Node.js / port 3000 through the Windows firewall on the server.
Forgot the admin password       Stop the server, delete data\users.json, start again (admin / admin123
                                is created again; other users must be re-added).

FONT: public\vendor\InterVariable.woff2 is the Inter typeface by Rasmus Andersson, free under the SIL Open Font License 1.1.
