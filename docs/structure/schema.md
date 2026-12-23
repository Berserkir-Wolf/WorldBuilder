# Database Schema

## Core tables

- `users`: application users and permissions.
- `applicationsettings`: application configuration values such as app name, base URL, and db version.
- `locations`: location records used by the world/campaign.
- `characters`: character records, including optional affiliation/location links.
- `entityimages`: JPEG or PNG image data attached to one character or location and removed with its parent entity.
- `characterdetails`: supplemental detail fields for supported character types.
- `reputation`: relationship adjustments between characters.
- `characternotes`: freeform notes linked to characters.
- `locationnotes`: freeform notes linked to locations.
- `sessionnotes`: session-log entries with timestamped notes.

## Session notes table

`sessionnotes` stores campaign/session log text.

- `id`: integer primary key (auto-increment)
- `created_at`: datetime populated automatically when a record is created
- `notes`: large text field for long-form notes (supports line breaks)

## Entity images

Each character or location can have one JPEG or PNG image stored as binary data in `entityimages`. Uploads are limited to 4096 pixels per dimension and 25 MiB. The entity detail page shows a thumbnail that opens the original image in a new tab; users with write access can upload or replace it.
