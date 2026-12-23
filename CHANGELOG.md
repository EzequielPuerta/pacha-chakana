# Changelog

All notable changes to this project are documented here. The format follows [Keep a Changelog](https://keepachangelog.com/en/1.1.0/) and the project adheres to [Semantic Versioning](https://semver.org/).

## [0.1.1] - 2026-12-23

### Changed

- **The photo field of users only takes images** (`accept: 'image/*'`), which viracocha 2.1.0 needs to keep showing the avatar. The optional peer `viracocha` is now `^2.1.0`.

## [0.1.0] - 2026-12-21

### Added

- **Users, roles and permissions** on pacha's collections, with sessions, API tokens and optional tenants.
- **Sign-in and administration screens** (`@pacha-cms/chakana/client`) for users and roles, with their texts in Spanish and English.
- **The root entry is the server** (`@pacha-cms/chakana`) and `@pacha-cms/chakana/client` is the browser. Texts are overridden through `createPacha({ messages })`; every key is listed in `docs/messages.md`.
