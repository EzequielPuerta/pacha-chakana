import { messagesDocConformance } from '@pacha-cms/core/testing';
import { chakanaMessages } from '../src/lib/messages/index.js';

// docs/messages.md is made from the messages themselves: when they change, this fails until `pnpm docs:messages` is run.
messagesDocConformance(new URL('..', import.meta.url), chakanaMessages);
