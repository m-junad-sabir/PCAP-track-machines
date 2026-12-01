# Database Design

## Platform

- PostgreSQL 16
- PostGIS 3.4
- Docker image: `postgis/postgis:16-3.4`
- Local service port: `5432`

## Current schema

`db/migrations/001_init.sql` creates the PostGIS and `pgcrypto` extensions, user and review enums, and the core application tables for districts, tehsils, manufacturers, users, assignments, certificates, QIC inspections, attachments, DIC inspections, surveys, TPV records, and audit logs. `005_machine_bookings.sql` adds manufacturer-wise machine booking records with farmer allocation and booking status.

Seeded users, districts, manufacturers, assignments, and certificates are created separately by `apps/api/src/database/seed.ts`.

## Entity relationship diagram

The diagram reflects the schema created by the migrations. It shows primary and foreign keys and selected domain columns; flexible `jsonb` payloads and non-key metadata are omitted for readability.

```mermaid
erDiagram
    DISTRICTS {
        int id PK
        text name UK
        text division
        text convener
        geometry geom
    }

    TEHSILS {
        int id PK
        int district_id FK
        text name
        geometry geom
    }

    MANUFACTURERS {
        int id PK
        int district_id FK
        text name
    }

    USERS {
        uuid id PK
        text username UK
        text full_name
        user_role role
        boolean active
    }

    ASSIGNMENTS {
        int id PK
        uuid user_id FK
        int district_id FK
        text machine_type
        int total_machines
    }

    MACHINE_BOOKINGS {
        int id PK
        int district_id FK
        int manufacturer_id FK
        text farmer_name
        text farmer_cnic
        int machine_quantity
        text status
    }

    CERTIFICATES {
        int id PK
        int district_id FK
        text machine_id UK
        text unique_id
        text punched_code
        text imei
    }

    QIC_INSPECTIONS {
        uuid id PK
        uuid engineer_id FK
        int district_id FK
        int manufacturer_id FK
        int certificate_id FK
        uuid reviewed_by FK
        qic_decision decision
        review_status status
    }

    ATTACHMENTS {
        uuid id PK
        uuid inspection_id FK
        text kind
        int slot
        text file_path
    }

    DIC_INSPECTIONS {
        uuid id PK
        uuid engineer_id FK
        uuid qic_inspection_id FK
        review_status status
    }

    DIC_ATTACHMENTS {
        uuid id PK
        uuid inspection_id FK
        text kind
        int slot
        text file_path
    }

    SURVEY_RESPONSES {
        uuid id PK
        uuid engineer_id FK
        text round
    }

    TPV_RECORDS {
        uuid id PK
        uuid engineer_id FK
        review_status status
    }

    AUDIT_LOG {
        bigint id PK
        uuid user_id
        text action
        text entity
        text entity_id
    }

    DISTRICTS ||--o{ TEHSILS : contains
    DISTRICTS ||--o{ MANUFACTURERS : has
    USERS ||--o{ ASSIGNMENTS : receives
    DISTRICTS ||--o{ ASSIGNMENTS : covers
    DISTRICTS ||--o{ MACHINE_BOOKINGS : groups
    MANUFACTURERS ||--o{ MACHINE_BOOKINGS : books
    DISTRICTS ||--o{ CERTIFICATES : registers
    USERS ||--o{ QIC_INSPECTIONS : engineers
    DISTRICTS ||--o{ QIC_INSPECTIONS : locates
    MANUFACTURERS ||--o{ QIC_INSPECTIONS : manufactures
    CERTIFICATES o|--o{ QIC_INSPECTIONS : cross_checks
    USERS o|--o{ QIC_INSPECTIONS : reviews
    QIC_INSPECTIONS ||--o{ ATTACHMENTS : has
    USERS ||--o{ DIC_INSPECTIONS : engineers
    QIC_INSPECTIONS o|--o{ DIC_INSPECTIONS : links_to
    DIC_INSPECTIONS ||--o{ DIC_ATTACHMENTS : has
    USERS ||--o{ SURVEY_RESPONSES : submits
    USERS ||--o{ TPV_RECORDS : submits
```

`QIC_INSPECTIONS.certificate_id`, `QIC_INSPECTIONS.reviewed_by`, and `DIC_INSPECTIONS.qic_inspection_id` are nullable. The schema does not declare a foreign key for `AUDIT_LOG.user_id`, so no enforced relationship is shown for it.

## Seed identities and assignments

The seed contains fixed QIC and DIC field engineer accounts. Shared engineers retain one account with both QIC and DIC activities. Every seeded account uses `pcap123` during development and stores a bcrypt password hash; production credentials must be replaced.

QIC attachments are stored in `attachments` with an inspection, kind, slot, MIME type, location, and captured-time metadata. Migration `006_qic_certificate_attachment.sql` extends the QIC attachment kinds to include an optional uploaded certificate image. DIC uploads use the equivalent `dic_attachments` structure. Migration `002_dic_attachments.sql` creates the DIC attachment storage for existing databases.

District assignments are stored through `assignments`. Staff created or edited from the dashboard can receive one or more districts. Removing a staff account is implemented as deactivation, preserving audit and historical record relationships.

Machine bookings are maintained by project leads and administrators in the dashboard. Each row represents a manufacturer's booking allocation to a farmer in a district, including machine quantity and status (`booked`, `allocated`, `delivered`, or `cancelled`). Field engineers receive booking rows for their assigned districts through `/field/lookups`; the field app caches those rows for display during Lot and Firm, including while offline.

## Repository domain folders

The API module directories indicate planned areas for:

- assignments
- audit
- authentication and users
- certificates
- DIC
- discrepancies
- GIS and boundaries
- manufacturers
- QIC
- reports
- surveys
- synchronization
- TPV
- uploads

These folders do not imply that matching database tables have been created.

## Migration policy

- Add application schema changes through numbered SQL migrations in `db/migrations`.
- Do not change a migration after it has been deployed; add a new migration instead.
- Keep schema migrations in `db/migrations`.
- Keep seed implementation and seed execution separate from migration files.

## QIC certificate master fields

The `certificates` table stores administrator-maintained QIC reference rows for existing records:

- District
- Allottee name
- CNIC
- Mailing address
- Tehsil
- Unique ID
- Punched 7-digit code
- Tracker IMEI

`003_certificate_unique_fields.sql` adds `unique_id` and `punched_code` to existing databases. `004_certificate_district_unique_ids.sql` normalizes legacy/seed values with the district short code and machine ID. Unique IDs are validated against the selected district; Okara uses `OKR`, while the remaining Punjab districts use their configured short-form codes. The current field workflow stores the inspected QIC certificate as an image attachment.
