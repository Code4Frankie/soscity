# Privacy and legal brief - DRAFT for review by a qualified person

**Status: draft prepared by the engineering assistant. Not legal advice. A qualified Nigerian data-protection lawyer must review it before launch.**

## What the app is likely to collect (to be finalised per phase)
Account phone number or email, role, provider business details and verification documents, request category and the area needed.
Location is requested only at the moment of a search or request, and no location history is kept.

## What phase 1 stores
Phone number (customers and providers), optional email (providers), password hash (never the password), role, sign-in security counters, hashed refresh tokens.
One-time codes are kept only as keyed hashes for a short time and then deleted automatically. Audit entries hold opaque ids, counts and a hashed IP, never names, phones or emails.

## What phase 2 stores (providers)
Business or trading name, description, service categories, coverage areas, public contact numbers and optional public email and address, CAC number (companies), opening hours.
These are meant to be shown to the public once a profile is verified, so providers must be told that clearly when they fill the form. Login phone numbers are kept separate and are never shown.

## Admin access (phase 3)
Admins can see a provider's private sign-in phone and email while verifying them. Each time is written to the audit log (who, when, which profile), and the audit log holds no personal values. Only the owner and one named staff member should hold admin accounts.
The web app keeps its sign-in in the browser until the tab closes. A customer or provider can choose to stay signed in on their own phone. Admins cannot.

## What phase 5 stores (help requests)
Mobile number, service and area, and if the customer chooses: name, landmark, a short description and one map point (only when they tap the location button; it is never followed or updated).
The area, service and description are shown to matching verified providers. The number, name, landmark and map point are shown only to the provider who accepts, and hidden again once the request is closed.
The whole record is deleted automatically after 30 days. The tracking code is stored only as a hash. **For the lawyer: is 30 days right?**

## What BangaSOS stores
Circle name, who is in it, the name each person chose, and the time of their last "I am OK". People in a circle can see each other's name and mobile number; the join page says so.
During a live alert: one map point, replaced by each update and wiped when the alert ends. Alerts nobody ends stop showing after 24 hours. The record is deleted after 30 days.
**For the lawyer:** consent wording on the join page, and use by people under 18.

## Clusters
A cluster holds up to 100 people (a street, estate, school, workplace, or circle of friends and mutuals). We store its name, each member's chosen name, who leads it and who is waiting to join.
Members see each other's names and the leaders' numbers. During a live alert every member sees the person's name, number and location until it ends. The join page says this before anyone agrees. This was the owner's decision.
Customers who sign up by email give an address, which other members never see, and a phone number that we do not check.
**For the lawyer:** consent wording for clusters, schools and people under 18, and the risk of a dishonest member.

## Messages (texts and email)
Texts go through Africa's Talking and emails through the company the owner chooses, so those companies receive the phone number or address and the words of each message.
- Provider alerts name the service and area only. Customer texts name the provider and their public number.
- A BangaSOS text holds the sender's chosen name and mobile number, never their location. It goes only to people in their circles and clusters, by text or email; the join page says so.
- We keep daily counts, not copies of messages.
**For the lawyer:** data-processing terms with both companies, and whether people may opt out of circle texts.

## Complaints
Reason, optional details and an optional phone number, seen by admins only and deleted after 180 days. **For the lawyer: is 180 days right?**

## What SOSemergency never collects
National ID numbers (NIN), BVN, card or bank account numbers, medical records or diagnoses, passport or driver's licence numbers, location history.
The API refuses these fields and a test enforces it.

## Points for the lawyer
- Nigeria Data Protection Act 2023: lawful basis, consent wording, notice, data subject rights, retention periods, breach notification, whether registration with the regulator is needed.
- Provider verification documents: storage, who may view them, retention.
- Terms of use, disclaimers (directory only, not an emergency or medical service), complaints process.
- Cross-border processing: hosting and SMS/email providers outside Nigeria.
