# Changelog

All notable changes to WorldBuilder are documented on this page.

The application version is maintained in [`app/web-app/package.json`](https://github.com/Berserkir-Wolf/WorldBuilder/blob/node/app/web-app/package.json).

## [Unreleased]

Changes that have not yet been included in a versioned release.

## [0.0.10] - 2026-12-28

### Changed

- Redirect requests to `/` to the configured base URL path when a prefix is set.
- Dismiss the mobile navigation drawer when the user taps outside it.

### Fixed

- Seed sample characters and locations only during first initialization of an empty database; subsequent startup no longer recreates deleted examples or overwrites existing entities.
- Show location parents and affiliated characters by name rather than database ID, and omit the parent detail when no parent is set.

## [0.0.9] - 2026-12-28

### Added

- Added an administrator Settings page for the base URL and trusted proxy IP addresses or CIDR ranges.
- Added trusted RFC 7239 `Forwarded` and `X-Forwarded-*` header support and secure cookies for HTTPS terminated at a trusted proxy.

## [0.0.8] - 2026-12-28

### Changed

- Increased the maximum character and location image dimensions to 8000 by 8000 pixels. The 25 MiB file-size limit remains unchanged.
- Enabled image uploads and replacements from character and location edit forms for users with write access.
- Added Markdown session notes with explicit and automatic character/location links and lists of locations of interest and entities encountered.
- Moved character, location, and session view/edit navigation into a persistent desktop icon rail that expands over the page; on mobile, navigation opens as a dismissible drawer.
- Grouped the six ability scores under Character Stats on character view and edit pages.

## [0.0.7] - 2026-12-23

Entity image uploads for character and location details.

### Added

- Added database-backed JPEG and PNG images for characters and locations, limited to 4096 pixels per dimension and 25 MiB.
- Added detail-page thumbnails that open the original image in a new tab.
- Added database migration `1.6.0` for entity image storage.

## [0.0.5] - 2026-11-01

Session notes, dedicated view/edit routes, and viewer/edit navigation refinements.

### Added

- Added a `sessionnotes` database table and Prisma model with auto-incrementing `id`, auto-populated `created_at` datetime, and large-text `notes` content.
- Added database migration `1.4.0` to create `sessionnotes` for SQLite and MySQL.
- Added backend API resource support for session notes (`/api/sessionnotes`).
- Added dedicated frontend routes for session notes viewing and editing: `/sessions` and `/edit/sessions`.

### Changed

- Updated viewer-page navigation to include a Sessions link alongside Character and Location.
- Updated edit-page navigation to include direct access to `/edit/sessions`.
- Updated the sessions viewer to render full session entries directly (datetime header + full notes body) instead of a separate selectable list/detail split.
- Removed the "Tables" heading above the view/edit navigation button row.

### Fixed

- Fixed duplicate session entry display on the sessions viewer page.

## [0.0.4] - 2026-11-01

Navigation, routing, Docker, SQLite URL handling, and Material UI updates.

### Added

- Added HTTP error-status activity logging for web requests (including 404 responses).
- Added Vuetify-based Material UI styling and components across login, reset-password, view/edit, and admin screens.
- Added a user menu in the header with actions to change password and sign out.

### Changed

- Updated Docker Compose defaults to use `berserkirwolf/worldbuilder:latest` without requiring `APP_VERSION` arguments.
- Updated the Docker image build workflow to also tag successful version builds as `latest`.
- Updated main navigation so the hamburger trigger is at top-left and opens as a left sidebar overlay.
- Updated dark-mode theming to follow system preference by default and apply through Vuetify theme state.
- Updated authenticated password change flow to require current password verification.

### Fixed

- Fixed base URL seeding so `applicationsettings.baseurl` defaults to `/` only when missing and no longer overwrites existing values.
- Fixed SPA startup routing so loading the raw configured base URL serves the application entry page reliably.
- Fixed a frontend initialization-order issue that could leave the UI blank on load.
- Fixed SQLite Docker defaults/docs to support plain file paths by normalizing to Prisma `file:` URLs at container startup.

## [0.0.3]

Routing, administration, logging, and reverse-proxy base URL enhancements.

### Added

- Added dedicated `/edit` page for database editing while keeping `/` as view-only.
- Added hamburger-menu navigation for switching between Home, Edit, and Admin pages.
- Added administrator controls for base URL (`baseurl`) management, including lock-state visibility when provided by environment variables.
- Added administrator read-only version display for application and database versions.
- Added activity logging entries for user creation, modification, and deletion.

### Changed

- Restricted general table browsing to exclude `users` and `applicationsettings`.
- Moved user-table management fully into the admin page with existing-user selection/editing support.
- Enforced administrator-only read/write access for `users` and `applicationsettings` API resources.
- Updated startup behavior to resolve route base path from `BASE_URL` (env override) or persisted `applicationsettings.baseurl`.
- Updated route mounting and frontend navigation/API paths to respect base URL prefixes for reverse-proxy hosting.

### Fixed

- Fixed password reset flow and session handling issues that prevented `mustResetPassword` from being cleared reliably.
- Fixed admin user creation and route-structure regressions in server route registration.

## [0.0.2]

Authentication, authorization, administration, and database-management improvements.

### Added

- Added `/login`, `/`, and `/admin` application routes with redirect-back behavior after successful authentication.
- Added a records page that lets authenticated users view records from each supported table.
- Added administrator user and application-name management at `/admin`.

### Changed

- Limited record creation, editing, and deletion to users with write privileges while retaining read access for authenticated read-only users.
- Added persistent Prisma-backed session storage for authenticated sessions.
- Updated the application title and interface header from the configured application name.
- Incremented the application and Docker image version to 0.0.2.

### Fixed

- Made the 1.1.0 database migration idempotent when `prisma db push` has already created the new permission columns and sessions table.
- Corrected password-hash parsing used during administrator authentication.

## [0.0.1]

Initial development version.

### Added

- Express.js backend with Prisma and SQLite database support.
- Vue.js frontend for managing worldbuilder records.
- API-based database access for users, settings, locations, characters, character details, and reputation records.
- Swagger UI API documentation at `/api-docs`.
- Installation and project documentation.

<!--
When releasing a new version:
1. Update the version in app/web-app/package.json.
2. Rename the Unreleased section to the new version and add its release date.
3. Add a new Unreleased section above it.
4. Group changes under Added, Changed, Fixed, Removed, or Security.
-->
