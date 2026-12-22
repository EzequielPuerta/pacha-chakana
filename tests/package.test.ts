import { packageConformance } from '@pacha-cms/core/testing';

// '.' is the server and './client' is the browser: see pacha's docs/writing-plugins.md.
packageConformance(new URL('..', import.meta.url));
