# Application Flow

## Field QIC workflow
The field app supports QIC activity sign-in and the complete QIC inspection journey:

Intimation details are entered on the QIC home page before a new inspection starts:
- Capture the notification method, letter/notice date, meeting/inspection date, manufacturer, and machine inspection information
- Require the intimation date to be at least one day before the meeting/inspection date

1. Lot and firm
2. Eligibility gate: record total and eligible machine counts for the lot. Non-eligible machines are deferred, and the remaining eligible machines continue through inspection.
3. Worksheet for technical specification compliance
4. QIC certificate image
5. Geo-tagged photos
6. Sign-off

QIC inspections are saved locally and synchronized through the API. Field sign-in includes a hide/show password control.

At QIC certificate image, field engineers must capture or choose a certificate image from the gallery. The image is stored offline with the inspection, synchronized on submission, and displayed in the dashboard record and map details.

The Lot and Firm step shows district booking totals grouped by manufacturer, with each farmer's CNIC, machine quantity, and booking status. Booking data is refreshed and cached with field lookups so assigned-district details remain available offline.

## Dashboard flow

The dashboard provides:

- overview metrics and machine lifecycle
- QIC record review, filtered Excel/PDF exports, individual record PDF downloads, and QIC evidence ZIP downloads
- DIC record listing, Excel/PDF exports, and uploaded-file ZIP downloads
- discrepancies
- reports
- machine-type configuration reference
- machine bookings by district and manufacturer, with farmer-level quantities and status management
- master-data staff CRUD
- map view

The dashboard login uses a full-window PCAP agricultural background, a controlled glass-blur overlay, and a centered sign-in card. It also includes a hide/show password control and the NESPAK “developed by” logo.

PCAP administrators and system administrators can create, update, reactivate, deactivate, and assign staff from Master data. Staff records can be assigned QIC and/or DIC activities and multiple districts from a searchable, alphabetized checkbox list. Password fields for add and edit operations include hide/show controls.

Master Data maintains QIC certificate reference rows for existing records. In the current field workflow, the FE captures or selects a certificate image at step 4/6; it is saved with the inspection and displayed in dashboard record and map details.

Master Data displays staff directly without a staff accordion. Staff can be viewed through All, QIC, and DIC category buttons, while the staff table uses the available panel space. The QIC certificate section starts without a district list; selecting a district immediately displays only that district's certificate records. Certificate Unique IDs must begin with the selected district short code, such as `OKR` for Okara.

## API flow

The API implements authentication, QIC synchronization and review, GIS locations, QIC/DIC Excel and PDF reports, attachment downloads, DIC record listing, and administrator staff CRUD across these domain areas:

- assignments, audit, auth, and users
- certificates and discrepancies
- DIC, QIC, and TPV
- GIS and uploads
- manufacturers, reports, surveys, and synchronization
